package br.com.alfaschool.backend.application.nota;

import br.com.alfaschool.backend.application.access.retirada.ContextoAcesso;
import br.com.alfaschool.backend.application.diario.DiarioTurmaService;
import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.application.diario.dto.AlunoDiarioResponse;
import br.com.alfaschool.backend.application.nota.dto.NotaLoteRequest;
import br.com.alfaschool.backend.application.nota.dto.NotaRequest;
import br.com.alfaschool.backend.application.nota.dto.NotaResponse;
import br.com.alfaschool.backend.domain.avaliacao.Avaliacao;
import br.com.alfaschool.backend.domain.diario.HistoricoNota;
import br.com.alfaschool.backend.domain.nota.Nota;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AvaliacaoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.HistoricoNotaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.NotaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Lancamento de notas.
 *
 * <p>A matricula e' resolvida AQUI, pela turma da avaliacao. A tela mandava
 * (ou esquecia de mandar) esse id, e nota sem matricula nao entra em media
 * nenhuma: o professor via "salvo com sucesso" e o boletim continuava vazio.
 *
 * <p>Historico e media vao na mesma transacao da nota, sem engolir falha: nota
 * alterada sem rastro de quem alterou e' exatamente o que a escola nao
 * consegue explicar para a familia depois.
 */
@Service
public class NotaService {

    private final NotaRepository notaRepository;
    private final AvaliacaoRepository avaliacaoRepository;
    private final HistoricoNotaRepository historicoNotaRepository;
    private final DiarioTurmaService diarioTurmaService;
    private final MediaService mediaService;

    public NotaService(
            NotaRepository notaRepository,
            AvaliacaoRepository avaliacaoRepository,
            HistoricoNotaRepository historicoNotaRepository,
            DiarioTurmaService diarioTurmaService,
            MediaService mediaService) {
        this.notaRepository = notaRepository;
        this.avaliacaoRepository = avaliacaoRepository;
        this.historicoNotaRepository = historicoNotaRepository;
        this.diarioTurmaService = diarioTurmaService;
        this.mediaService = mediaService;
    }

    public List<NotaResponse> listByAluno(UUID alunoId) {
        UUID tenantId = requiredTenant();
        return notaRepository.findByTenantIdAndAlunoIdAndDeletedFalse(tenantId, alunoId)
                .stream().map(NotaResponse::from).toList();
    }

    public List<NotaResponse> listByMatricula(UUID matriculaId) {
        UUID tenantId = requiredTenant();
        return notaRepository.findByTenantIdAndMatriculaIdAndDeletedFalse(tenantId, matriculaId)
                .stream().map(NotaResponse::from).toList();
    }

    public List<NotaResponse> listByAvaliacao(UUID avaliacaoId) {
        UUID tenantId = requiredTenant();
        return notaRepository.findByTenantIdAndAvaliacaoIdAndDeletedFalse(tenantId, avaliacaoId)
                .stream().map(NotaResponse::from).toList();
    }

    @Transactional
    public NotaResponse lancar(NotaRequest request) {
        UUID tenantId = requiredTenant();
        Avaliacao avaliacao = avaliacaoDoTenant(tenantId, request.avaliacaoId());
        exigirNotasValidas(avaliacao, request.nota(), request.notaRecuperacao());

        Nota existente = notaRepository.findByTenantIdAndAlunoIdAndAvaliacaoIdAndDeletedFalse(
                tenantId, request.alunoId(), request.avaliacaoId()).orElse(null);
        UUID matriculaId = resolverMatricula(existente, request.alunoId(),
                diarioTurmaService.alunosPorId(avaliacao.getTurmaId()));
        if (request.matriculaId() != null && !request.matriculaId().equals(matriculaId)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "A matrícula informada não é a deste aluno na turma da avaliação.");
        }

        Nota saved = gravar(tenantId, avaliacao, existente, request.alunoId(), matriculaId,
                request.nota(), request.notaRecuperacao(), request.obs());
        mediaService.recalcular(List.of(matriculaId), avaliacao.getDisciplinaId());
        return NotaResponse.from(saved);
    }

    /**
     * Lanca as notas da turma de uma vez, tudo ou nada.
     *
     * Antes a tela disparava um POST por aluno e ignorava os que falhavam. Aqui
     * qualquer nota recusada devolve a lista de quem precisa ser corrigido, com
     * o nome, e nada e' gravado pela metade.
     */
    @Transactional
    public List<NotaResponse> lancarLote(NotaLoteRequest request) {
        UUID tenantId = requiredTenant();
        Avaliacao avaliacao = avaliacaoDoTenant(tenantId, request.avaliacaoId());
        Map<UUID, AlunoDiarioResponse> alunos = diarioTurmaService.alunosPorId(avaliacao.getTurmaId());
        Map<UUID, Nota> existentes = notaRepository
                .findByTenantIdAndAvaliacaoIdAndDeletedFalse(tenantId, avaliacao.getId()).stream()
                .collect(Collectors.toMap(Nota::getAlunoId, Function.identity(), (a, b) -> a));

        Map<UUID, UUID> matriculaPorAluno = new LinkedHashMap<>();
        List<String> erros = new ArrayList<>();
        for (NotaLoteRequest.Item item : request.notas()) {
            try {
                exigirNotasValidas(avaliacao, item.nota(), item.notaRecuperacao());
                UUID matriculaId = resolverMatricula(existentes.get(item.alunoId()), item.alunoId(), alunos);
                if (matriculaPorAluno.put(item.alunoId(), matriculaId) != null) {
                    erros.add(nomeDe(alunos, item.alunoId()) + ": aparece mais de uma vez no envio");
                }
            } catch (ResponseStatusException e) {
                erros.add(nomeDe(alunos, item.alunoId()) + ": " + e.getReason());
            }
        }
        if (!erros.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Nenhuma nota foi salva. Corrija: " + String.join("; ", erros) + ".");
        }

        List<NotaResponse> resultado = new ArrayList<>();
        for (NotaLoteRequest.Item item : request.notas()) {
            Nota existente = existentes.get(item.alunoId());
            boolean vazio = item.nota() == null && item.notaRecuperacao() == null
                    && (item.obs() == null || item.obs().isBlank());
            // Campo em branco de quem nunca teve nota nao e' nota zero nem
            // registro: e' so' um aluno que ainda nao foi avaliado.
            if (existente == null && vazio) {
                continue;
            }
            resultado.add(NotaResponse.from(gravar(tenantId, avaliacao, existente, item.alunoId(),
                    matriculaPorAluno.get(item.alunoId()), item.nota(), item.notaRecuperacao(), item.obs())));
        }
        mediaService.recalcular(resultado.stream().map(NotaResponse::matriculaId).toList(),
                avaliacao.getDisciplinaId());
        return resultado;
    }

    /**
     * Lançar nota de recuperação separadamente.
     */
    @Transactional
    public NotaResponse lancarRecuperacao(UUID notaId, BigDecimal notaRecuperacao) {
        UUID tenantId = requiredTenant();
        Nota nota = notaDoTenant(tenantId, notaId);
        Avaliacao avaliacao = avaliacaoDoTenant(tenantId, nota.getAvaliacaoId());
        exigirNotasValidas(avaliacao, null, notaRecuperacao);

        Nota saved = gravar(tenantId, avaliacao, nota, nota.getAlunoId(), nota.getMatriculaId(),
                nota.getNota(), notaRecuperacao, nota.getObs());
        mediaService.recalcular(Collections.singletonList(saved.getMatriculaId()),
                avaliacao.getDisciplinaId());
        return NotaResponse.from(saved);
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Nota n = notaDoTenant(tenantId, id);
        excluir(n);
        avaliacaoRepository.findByIdAndTenantIdAndDeletedFalse(n.getAvaliacaoId(), tenantId)
                .ifPresent(a -> mediaService.recalcular(
                        Collections.singletonList(n.getMatriculaId()), a.getDisciplinaId()));
    }

    /**
     * Exclui as notas de uma avaliacao que esta' sendo removida e devolve as
     * matriculas afetadas, para quem chama recalcular as medias.
     */
    @Transactional
    public List<UUID> excluirDaAvaliacao(UUID avaliacaoId) {
        List<Nota> notas = notaRepository.findByTenantIdAndAvaliacaoIdAndDeletedFalse(requiredTenant(), avaliacaoId);
        notas.forEach(this::excluir);
        return notas.stream().map(Nota::getMatriculaId).toList();
    }

    // ------------------------------------------------------------------

    private void excluir(Nota n) {
        registrarHistorico(n, n.getNota(), null, "EXCLUSAO");
        n.setDeleted(true);
        notaRepository.save(n);
    }

    private Nota gravar(UUID tenantId, Avaliacao avaliacao, Nota existente, UUID alunoId, UUID matriculaId,
                        BigDecimal novaNota, BigDecimal novaRecuperacao, String obs) {
        Nota nota = existente;
        if (nota == null) {
            nota = new Nota();
            nota.setTenantId(tenantId);
            nota.setAlunoId(alunoId);
            nota.setAvaliacaoId(avaliacao.getId());
        }
        BigDecimal notaAnterior = nota.getNota();
        BigDecimal recuperacaoAnterior = nota.getNotaRecuperacao();

        nota.setMatriculaId(matriculaId);
        nota.setNota(novaNota);
        nota.setNotaRecuperacao(novaRecuperacao);
        nota.setObs(obs);
        nota.calcularNotaFinal();
        Nota saved = notaRepository.save(nota);

        if (mudou(notaAnterior, novaNota)) {
            registrarHistorico(saved, notaAnterior, novaNota, notaAnterior == null ? "LANCAMENTO" : "ALTERACAO");
        }
        if (mudou(recuperacaoAnterior, novaRecuperacao)) {
            registrarHistorico(saved, recuperacaoAnterior, novaRecuperacao, "RECUPERACAO");
        }
        return saved;
    }

    /** compareTo, e nao equals: 8.5 e 8.50 sao a mesma nota. */
    private static boolean mudou(BigDecimal antes, BigDecimal depois) {
        if (antes == null || depois == null) {
            return antes != depois;
        }
        return antes.compareTo(depois) != 0;
    }

    private void exigirNotasValidas(Avaliacao avaliacao, BigDecimal nota, BigDecimal recuperacao) {
        exigirNaFaixa("Nota", nota, avaliacao.getNotaMaxima());
        if (recuperacao != null) {
            if (Boolean.FALSE.equals(avaliacao.getPermiteRecuperacao())) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "Esta avaliação não permite recuperação");
            }
            exigirNaFaixa("Nota de recuperação", recuperacao, avaliacao.getNotaMaxima());
        }
    }

    private static void exigirNaFaixa(String rotulo, BigDecimal valor, BigDecimal maxima) {
        if (valor == null) {
            return;
        }
        if (valor.compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, rotulo + " não pode ser negativa");
        }
        if (maxima != null && valor.compareTo(maxima) > 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    rotulo + " " + valor + " excede a nota máxima da avaliação (" + maxima + ")");
        }
    }

    /**
     * Nota que ja' existe mantem a matricula dela (o aluno pode ter saido da
     * turma depois). Nota nova exige matricula ativa na turma da avaliacao — e'
     * isso que impede lancar nota para aluno de outra turma ou de outra escola.
     */
    private static UUID resolverMatricula(Nota existente, UUID alunoId, Map<UUID, AlunoDiarioResponse> alunos) {
        if (existente != null && existente.getMatriculaId() != null) {
            return existente.getMatriculaId();
        }
        AlunoDiarioResponse aluno = alunos.get(alunoId);
        if (aluno == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Aluno sem matrícula ativa na turma desta avaliação");
        }
        return aluno.matriculaId();
    }

    private static String nomeDe(Map<UUID, AlunoDiarioResponse> alunos, UUID alunoId) {
        AlunoDiarioResponse aluno = alunos.get(alunoId);
        return aluno != null ? aluno.nome() : "Aluno fora da turma";
    }

    private Avaliacao avaliacaoDoTenant(UUID tenantId, UUID avaliacaoId) {
        return avaliacaoRepository.findByIdAndTenantIdAndDeletedFalse(avaliacaoId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Avaliação não encontrada"));
    }

    private Nota notaDoTenant(UUID tenantId, UUID id) {
        return notaRepository.findById(id)
                .filter(n -> tenantId.equals(n.getTenantId()) && !Boolean.TRUE.equals(n.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Nota não encontrada"));
    }

    private void registrarHistorico(Nota nota, BigDecimal notaAnterior, BigDecimal notaNova, String tipoAlteracao) {
        HistoricoNota historico = new HistoricoNota();
        historico.setTenantId(nota.getTenantId());
        historico.setNotaId(nota.getId());
        historico.setNotaAnterior(notaAnterior);
        historico.setNotaNova(notaNova);
        historico.setTipoAlteracao(tipoAlteracao);
        // O usuario logado. Antes gravava nota.updatedBy, que ninguem preenche, e
        // caia no id da ESCOLA: o historico dizia que "a escola" mudou a nota.
        UUID usuario = ContextoAcesso.userIdOuNulo();
        historico.setAlteradoPor(usuario != null ? usuario : nota.getTenantId());
        historico.setAlteradoEm(Instant.now());
        historicoNotaRepository.save(historico);
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
