package br.com.alfaschool.backend.application.avaliacao;

import br.com.alfaschool.backend.application.avaliacao.dto.AvaliacaoRequest;
import br.com.alfaschool.backend.application.avaliacao.dto.AvaliacaoResponse;
import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.application.nota.NotaService;
import br.com.alfaschool.backend.domain.avaliacao.Avaliacao;
import br.com.alfaschool.backend.domain.nota.Nota;
import br.com.alfaschool.backend.infrastructure.persistence.repository.NotaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AvaliacaoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;


@Service
public class AvaliacaoService {

    private final AvaliacaoRepository avaliacaoRepository;
    private final TurmaRepository turmaRepository;
    private final DisciplinaRepository disciplinaRepository;
    private final NotaRepository notaRepository;
    private final NotaService notaService;
    private final MediaService mediaService;

    public AvaliacaoService(AvaliacaoRepository avaliacaoRepository,
                            TurmaRepository turmaRepository,
                            DisciplinaRepository disciplinaRepository,
                            NotaRepository notaRepository,
                            NotaService notaService,
                            MediaService mediaService) {
        this.avaliacaoRepository = avaliacaoRepository;
        this.turmaRepository = turmaRepository;
        this.disciplinaRepository = disciplinaRepository;
        this.notaRepository = notaRepository;
        this.notaService = notaService;
        this.mediaService = mediaService;
    }

    public Page<AvaliacaoResponse> search(UUID turmaId, UUID disciplinaId, String periodo, String status,
                                          String tipo, Pageable pageable) {
        UUID tenantId = requiredTenant();
        return comContagem(tenantId, avaliacaoRepository.search(
                tenantId, turmaId, disciplinaId, textoOuNulo(periodo), textoOuNulo(status), textoOuNulo(tipo), pageable));
    }

    public AvaliacaoResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        Avaliacao a = doTenant(tenantId, id);
        return AvaliacaoResponse.from(a, contarNotas(tenantId, List.of(a)).getOrDefault(id, 0L));
    }

    @Transactional
    public AvaliacaoResponse create(AvaliacaoRequest request) {
        Avaliacao a = new Avaliacao();
        a.setTenantId(requiredTenant());
        applyRequest(a, request);
        return AvaliacaoResponse.from(avaliacaoRepository.save(a), 0);
    }

    @Transactional
    public AvaliacaoResponse update(UUID id, AvaliacaoRequest request) {
        UUID tenantId = requiredTenant();
        Avaliacao a = doTenant(tenantId, id);
        List<Nota> notas = notaRepository.findByTenantIdAndAvaliacaoIdAndDeletedFalse(tenantId, id);
        if (!notas.isEmpty()) {
            exigirCoerenciaComNotas(a, request, notas);
        }
        applyRequest(a, request);
        Avaliacao salva = avaliacaoRepository.save(a);
        // Peso, nota maxima e periodo entram na conta da media.
        mediaService.recalcular(notas.stream().map(Nota::getMatriculaId).toList(), salva.getDisciplinaId());
        return AvaliacaoResponse.from(salva, notas.stream().filter(n -> n.getNotaFinal() != null).count());
    }

    /** Leva as notas junto (com historico) e refaz a media de quem as tinha. */
    @Transactional
    public void delete(UUID id) {
        Avaliacao a = doTenant(requiredTenant(), id);
        List<UUID> matriculas = notaService.excluirDaAvaliacao(id);
        a.setDeleted(true);
        avaliacaoRepository.save(a);
        mediaService.recalcular(matriculas, a.getDisciplinaId());
    }

    /**
     * Depois que ha' nota, a avaliacao nao pode mudar de lugar nem encolher: a
     * nota ficaria presa a uma turma onde o aluno nao esta', ou valeria mais
     * que o maximo e puxaria a media acima de 10.
     */
    private void exigirCoerenciaComNotas(Avaliacao a, AvaliacaoRequest req, List<Nota> notas) {
        if (!a.getTurmaId().equals(req.turmaId()) || !a.getDisciplinaId().equals(req.disciplinaId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Esta avaliação já tem notas lançadas. Para mudar a turma ou a disciplina, crie outra avaliação.");
        }
        BigDecimal novaMaxima = req.notaMaxima() != null ? req.notaMaxima() : BigDecimal.TEN;
        BigDecimal maior = notas.stream().flatMap(n -> Stream.of(n.getNota(), n.getNotaRecuperacao()))
                .filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(BigDecimal.ZERO);
        if (maior.compareTo(novaMaxima) > 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Já existe nota " + maior + " lançada nesta avaliação. A nota máxima não pode ser menor que isso.");
        }
        if (Boolean.FALSE.equals(req.permiteRecuperacao())
                && notas.stream().anyMatch(n -> n.getNotaRecuperacao() != null)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Já existe nota de recuperação lançada. Remova-a antes de desligar a recuperação.");
        }
    }

    private Page<AvaliacaoResponse> comContagem(UUID tenantId, Page<Avaliacao> pagina) {
        Map<UUID, Long> notas = contarNotas(tenantId, pagina.getContent());
        return pagina.map(a -> AvaliacaoResponse.from(a, notas.getOrDefault(a.getId(), 0L)));
    }

    private Map<UUID, Long> contarNotas(UUID tenantId, List<Avaliacao> avaliacoes) {
        if (avaliacoes.isEmpty()) {
            return Map.of();
        }
        return notaRepository.contarPorAvaliacao(tenantId, avaliacoes.stream().map(Avaliacao::getId).toList())
                .stream().collect(Collectors.toMap(
                        NotaRepository.ContagemPorAvaliacao::getAvaliacaoId,
                        NotaRepository.ContagemPorAvaliacao::getTotal));
    }

    private Avaliacao doTenant(UUID tenantId, UUID id) {
        return avaliacaoRepository.findByIdAndTenantIdAndDeletedFalse(id, tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Avaliação não encontrada"));
    }

    /** "" e null sao o mesmo "sem periodo"; gravados diferentes, viravam duas medias. */
    private static String textoOuNulo(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private void applyRequest(Avaliacao a, AvaliacaoRequest req) {
        // Turma e disciplina precisam ser desta escola (evita avaliacao que
        // referencia dados de outro tenant e vaza nomes no recalculo/boletim).
        TenantReferencia.exigir(turmaRepository, req.turmaId(), "Turma não encontrada nesta escola.");
        TenantReferencia.exigir(disciplinaRepository, req.disciplinaId(), "Disciplina não encontrada nesta escola.");
        a.setTurmaId(req.turmaId());
        a.setDisciplinaId(req.disciplinaId());
        BigDecimal maxima = req.notaMaxima() != null ? req.notaMaxima() : BigDecimal.TEN;
        // Sem minima informada, metade da maxima — o 5,00 fixo nao fazia sentido
        // numa avaliacao que vale 4.
        BigDecimal minima = req.notaMinima() != null
                ? req.notaMinima()
                : maxima.divide(new BigDecimal("2"), 2, RoundingMode.HALF_UP);
        if (minima.compareTo(maxima) > 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "A nota mínima não pode ser maior que a nota máxima.");
        }
        a.setNome(req.nome().trim());
        if (textoOuNulo(req.tipo()) != null) a.setTipo(req.tipo().trim());
        a.setPeso(req.peso() != null ? req.peso() : BigDecimal.ONE);
        a.setDataAvaliacao(req.dataAvaliacao());
        a.setNotaMaxima(maxima);
        a.setPeriodo(textoOuNulo(req.periodo()));
        a.setNotaMinima(minima);
        if (textoOuNulo(req.status()) != null) a.setStatus(req.status().trim());
        a.setDescricao(req.descricao());
        a.setCriterios(req.criterios());
        a.setDataEntrega(req.dataEntrega());
        a.setPermiteRecuperacao(req.permiteRecuperacao() != null ? req.permiteRecuperacao() : true);
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
