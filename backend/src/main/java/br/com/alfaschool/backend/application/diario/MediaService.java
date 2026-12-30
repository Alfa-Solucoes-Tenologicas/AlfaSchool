package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.MediaResponse;
import br.com.alfaschool.backend.application.diario.strategy.EducationRuleFactory;
import br.com.alfaschool.backend.application.diario.strategy.EducationRuleStrategy;
import br.com.alfaschool.backend.domain.avaliacao.Avaliacao;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.domain.diario.Media;
import br.com.alfaschool.backend.domain.diario.RegraAprovacao;
import br.com.alfaschool.backend.domain.diario.StatusFrequencia;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.nota.Nota;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.*;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.TenantReferencia;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Service CENTRAL para cálculo de médias e situação do aluno.
 * Toda lógica de cálculo deve estar centralizada aqui.
 *
 * <p>A media e' um dado DERIVADO de nota, chamada e avaliacao. Quem altera
 * qualquer um dos tres chama {@link #recalcular} na mesma transacao: se o
 * recalculo falhar, a alteracao tambem volta — nota nova com media velha e'
 * boletim errado, e ninguem fica sabendo.
 */
@Service
public class MediaService {

    private final MediaRepository mediaRepository;
    private final NotaRepository notaRepository;
    private final AvaliacaoRepository avaliacaoRepository;
    private final FrequenciaRepository frequenciaRepository;
    private final MatriculaRepository matriculaRepository;
    private final TurmaRepository turmaRepository;
    private final CursoRepository cursoRepository;
    private final DisciplinaRepository disciplinaRepository;
    private final RegraAprovacaoService regraAprovacaoService;
    private final EducationRuleFactory educationRuleFactory;

    public MediaService(
            MediaRepository mediaRepository,
            NotaRepository notaRepository,
            AvaliacaoRepository avaliacaoRepository,
            FrequenciaRepository frequenciaRepository,
            MatriculaRepository matriculaRepository,
            TurmaRepository turmaRepository,
            CursoRepository cursoRepository,
            DisciplinaRepository disciplinaRepository,
            RegraAprovacaoService regraAprovacaoService,
            EducationRuleFactory educationRuleFactory) {
        this.mediaRepository = mediaRepository;
        this.notaRepository = notaRepository;
        this.avaliacaoRepository = avaliacaoRepository;
        this.frequenciaRepository = frequenciaRepository;
        this.matriculaRepository = matriculaRepository;
        this.turmaRepository = turmaRepository;
        this.cursoRepository = cursoRepository;
        this.disciplinaRepository = disciplinaRepository;
        this.regraAprovacaoService = regraAprovacaoService;
        this.educationRuleFactory = educationRuleFactory;
    }

    /**
     * Calcula a média do aluno em uma disciplina, em um período
     * ({@code null} = o ano inteiro).
     */
    @Transactional
    public MediaResponse calcularMedia(UUID matriculaId, UUID disciplinaId, String periodo) {
        UUID tenantId = requiredTenant();
        Matricula matricula = matriculaDoTenant(tenantId, matriculaId);
        TenantReferencia.exigir(disciplinaRepository, disciplinaId, "Disciplina não encontrada nesta escola.");
        String chave = periodo == null || periodo.isBlank() ? null : periodo.trim();
        return calcular(tenantId, matricula, disciplinaId, regrasDaTurma(tenantId, matricula.getTurmaId()),
                Collections.singleton(chave)).get(0);
    }

    /**
     * Refaz a média destas matrículas na disciplina: a do ano e a de cada
     * período que tenha nota ou média gravada. Chamado sempre que nota, chamada
     * ou avaliação muda.
     */
    @Transactional
    public List<MediaResponse> recalcular(Collection<UUID> matriculaIds, UUID disciplinaId) {
        UUID tenantId = requiredTenant();
        Set<UUID> ids = matriculaIds.stream().filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));
        if (ids.isEmpty()) {
            return List.of();
        }
        Map<UUID, Regras> regrasPorTurma = new HashMap<>();
        List<MediaResponse> resultado = new ArrayList<>();
        for (Matricula m : matriculaRepository.findAllById(ids)) {
            if (!tenantId.equals(m.getTenantId()) || Boolean.TRUE.equals(m.getDeleted())) {
                continue;
            }
            Regras regras = regrasPorTurma.computeIfAbsent(m.getTurmaId(), t -> regrasDaTurma(tenantId, t));
            resultado.addAll(calcular(tenantId, m, disciplinaId, regras, null));
        }
        return resultado;
    }

    /** Refaz a média de todos os alunos ativos da turma na disciplina. */
    @Transactional
    public List<MediaResponse> recalcularTurma(UUID turmaId, UUID disciplinaId) {
        UUID tenantId = requiredTenant();
        regrasDaTurma(tenantId, turmaId);
        TenantReferencia.exigir(disciplinaRepository, disciplinaId, "Disciplina não encontrada nesta escola.");
        return recalcular(matriculaRepository.listarAlunosAtivos(tenantId, turmaId).stream()
                .map(MatriculaRepository.AlunoDaTurma::getMatriculaId).toList(), disciplinaId);
    }

    /**
     * Recalcula todas as médias de uma matrícula: as que já existem e as das
     * disciplinas em que ela tem nota ou chamada mas ainda não tem média.
     */
    @Transactional
    public List<MediaResponse> recalcularTodasMedias(UUID matriculaId) {
        UUID tenantId = requiredTenant();
        Matricula matricula = matriculaDoTenant(tenantId, matriculaId);
        Regras regras = regrasDaTurma(tenantId, matricula.getTurmaId());

        Set<UUID> disciplinas = new LinkedHashSet<>();
        mediaRepository.findByTenantIdAndMatriculaIdAndDeletedFalse(tenantId, matriculaId)
                .forEach(m -> disciplinas.add(m.getDisciplinaId()));
        disciplinas.addAll(avaliacaoRepository.disciplinasDaMatricula(tenantId, matriculaId));
        disciplinas.addAll(frequenciaRepository.disciplinasDaMatricula(tenantId, matriculaId));

        List<MediaResponse> resultado = new ArrayList<>();
        for (UUID disciplinaId : disciplinas) {
            resultado.addAll(calcular(tenantId, matricula, disciplinaId, regras, null));
        }
        return resultado;
    }

    /**
     * Lista médias de uma turma.
     */
    public List<MediaResponse> listByTurma(UUID turmaId, UUID disciplinaId) {
        UUID tenantId = requiredTenant();
        return mediaRepository
                .findByTenantIdAndTurmaIdAndDisciplinaIdAndDeletedFalse(tenantId, turmaId, disciplinaId)
                .stream()
                .map(MediaResponse::from)
                .toList();
    }

    /**
     * Lista médias de uma matrícula.
     */
    public List<MediaResponse> listByMatricula(UUID matriculaId) {
        UUID tenantId = requiredTenant();
        return mediaRepository
                .findByTenantIdAndMatriculaIdAndDeletedFalse(tenantId, matriculaId)
                .stream()
                .map(MediaResponse::from)
                .toList();
    }

    // ==================== MÉTODOS PRIVADOS ====================

    /** O que decide a aprovação na turma: vem do nível do curso. */
    private record Regras(RegraAprovacao regra, EducationRuleStrategy strategy) {}

    /** Nota já casada com o período da avaliação dela. */
    private record Lancamento(String periodo, EducationRuleStrategy.NotaComPeso nota) {}

    /** {@code periodos} nulo = o ano mais todo período com nota ou média gravada. */
    private List<MediaResponse> calcular(UUID tenantId, Matricula matricula, UUID disciplinaId,
                                         Regras regras, Set<String> periodos) {
        Map<String, Media> existentes = new HashMap<>();
        mediaRepository.findByTenantIdAndMatriculaIdAndDisciplinaIdAndDeletedFalse(
                tenantId, matricula.getId(), disciplinaId).forEach(m -> existentes.put(m.getPeriodo(), m));
        List<Lancamento> lancamentos = coletarNotasComPeso(tenantId, matricula.getId(), disciplinaId);
        Map<StatusFrequencia, Long> chamadas = new HashMap<>();
        frequenciaRepository.contarPorStatus(tenantId, matricula.getId(), disciplinaId)
                .forEach(c -> chamadas.merge(c.getStatus(), c.getTotal(), Long::sum));

        Set<String> alvo = new LinkedHashSet<>();
        if (periodos != null) {
            alvo.addAll(periodos);
        } else {
            alvo.add(null);
            alvo.addAll(existentes.keySet());
            lancamentos.forEach(l -> alvo.add(l.periodo()));
        }

        List<MediaResponse> resultado = new ArrayList<>();
        for (String periodo : alvo) {
            Media media = existentes.get(periodo);
            if (media == null) {
                media = new Media();
                media.setTenantId(tenantId);
                media.setMatriculaId(matricula.getId());
                media.setDisciplinaId(disciplinaId);
                media.setPeriodo(periodo);
            }
            // Acompanha a transferencia de turma: a media pertence a matricula, e
            // precisa aparecer na lista da turma em que o aluno esta' hoje.
            media.setTurmaId(matricula.getTurmaId());
            aplicarFrequencia(media, chamadas);
            aplicarNotas(media, regras, lancamentos.stream()
                    .filter(l -> periodo == null || periodo.equals(l.periodo()))
                    .map(Lancamento::nota).toList());
            resultado.add(MediaResponse.from(mediaRepository.save(media)));
        }
        return resultado;
    }

    private void aplicarNotas(Media media, Regras regras, List<EducationRuleStrategy.NotaComPeso> notasComPeso) {
        EducationRuleStrategy strategy = regras.strategy();
        RegraAprovacao regra = regras.regra();

        // A media NUMERICA e' a do nivel (infantil devolve null de proposito); a
        // `base` e' uma media ponderada auxiliar para derivar conceito e situacao
        // mesmo no infantil — sem ela o boletim do infantil ficava totalmente
        // vazio (media e conceito nulos).
        BigDecimal mediaNotas = notasComPeso.isEmpty() ? null : strategy.calcularMedia(notasComPeso);
        BigDecimal base = mediaNotas != null
                ? mediaNotas
                : (notasComPeso.isEmpty() ? null : mediaBase(notasComPeso));

        media.setMedia(strategy.usaNotaNumerica(regra) ? mediaNotas : null);
        media.setSituacao(strategy.determinarSituacao(base, media.getPercentualFrequencia(), regra));
        // Sempre atribuido: se a escola deixa de usar conceito, o antigo some do
        // boletim em vez de ficar congelado ao lado da nota nova.
        media.setConceito(!strategy.usaNotaNumerica(regra) || Boolean.TRUE.equals(regra.getUsaConceito())
                ? strategy.converterParaConceito(base, regra)
                : null);
    }

    private void aplicarFrequencia(Media media, Map<StatusFrequencia, Long> chamadas) {
        long total = chamadas.values().stream().mapToLong(Long::longValue).sum();
        long justificadas = chamadas.getOrDefault(StatusFrequencia.JUSTIFICADO, 0L);
        // Falta justificada nao reprova: conta como presenca no percentual.
        long presencas = chamadas.getOrDefault(StatusFrequencia.PRESENTE, 0L)
                + chamadas.getOrDefault(StatusFrequencia.ATRASADO, 0L) + justificadas;

        media.setTotalAulas((int) total);
        media.setTotalPresencas((int) presencas);
        media.setTotalFaltas(chamadas.getOrDefault(StatusFrequencia.AUSENTE, 0L).intValue());
        media.setTotalJustificadas((int) justificadas);
        media.setPercentualFrequencia(total == 0 ? null : BigDecimal.valueOf(presencas)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(total), 2, RoundingMode.HALF_UP));
    }

    /**
     * Notas da matrícula na disciplina, com peso e nota máxima da avaliação.
     *
     * Busca pela matricula, nao pela turma atual: quem e' transferido no meio
     * do ano leva as notas que ja' tirou. Pela turma, elas sumiam da media.
     */
    private List<Lancamento> coletarNotasComPeso(UUID tenantId, UUID matriculaId, UUID disciplinaId) {
        List<Nota> notas = notaRepository.findByMatriculaAndDisciplina(tenantId, matriculaId, disciplinaId)
                .stream().filter(n -> n.getNotaFinal() != null).toList();
        if (notas.isEmpty()) {
            return List.of();
        }
        Map<UUID, Avaliacao> avaliacoes = avaliacaoRepository
                .findAllById(notas.stream().map(Nota::getAvaliacaoId).toList()).stream()
                .collect(Collectors.toMap(Avaliacao::getId, Function.identity(), (a, b) -> a));
        return notas.stream()
                .filter(n -> avaliacoes.containsKey(n.getAvaliacaoId()))
                .map(n -> {
                    Avaliacao av = avaliacoes.get(n.getAvaliacaoId());
                    return new Lancamento(av.getPeriodo(),
                            new EducationRuleStrategy.NotaComPeso(n, av.getPeso(), av.getNotaMaxima()));
                })
                .toList();
    }

    /** Media ponderada normalizada para 0-10. Base para derivar CONCEITO e
     *  situacao quando o nivel nao usa nota numerica (ex.: infantil). */
    private BigDecimal mediaBase(List<EducationRuleStrategy.NotaComPeso> notas) {
        BigDecimal somaPonderada = BigDecimal.ZERO;
        BigDecimal somaPesos = BigDecimal.ZERO;
        for (EducationRuleStrategy.NotaComPeso item : notas) {
            if (item == null || item.nota() == null || item.nota().getNotaFinal() == null || item.peso() == null) {
                continue;
            }
            BigDecimal nota = item.nota().getNotaFinal();
            if (item.notaMaxima() != null
                    && item.notaMaxima().compareTo(BigDecimal.ZERO) > 0
                    && item.notaMaxima().compareTo(BigDecimal.TEN) != 0) {
                nota = nota.multiply(BigDecimal.TEN).divide(item.notaMaxima(), 2, RoundingMode.HALF_UP);
            }
            somaPonderada = somaPonderada.add(nota.multiply(item.peso()));
            somaPesos = somaPesos.add(item.peso());
        }
        if (somaPesos.compareTo(BigDecimal.ZERO) == 0) {
            return null;
        }
        return somaPonderada.divide(somaPesos, 2, RoundingMode.HALF_UP);
    }

    private Matricula matriculaDoTenant(UUID tenantId, UUID matriculaId) {
        return matriculaRepository.findById(matriculaId)
                .filter(m -> tenantId.equals(m.getTenantId()) && !Boolean.TRUE.equals(m.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Matrícula não encontrada"));
    }

    private Regras regrasDaTurma(UUID tenantId, UUID turmaId) {
        Turma turma = turmaRepository.findById(turmaId)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
        Curso curso = cursoRepository.findById(turma.getCursoId())
                .filter(c -> tenantId.equals(c.getTenantId()) && !Boolean.TRUE.equals(c.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Curso não encontrado"));
        return new Regras(
                regraAprovacaoService.efetiva(tenantId, educationRuleFactory.tipoPorNivel(curso.getNivel())),
                educationRuleFactory.getStrategyByNivel(curso.getNivel()));
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }
        return tenantId;
    }
}
