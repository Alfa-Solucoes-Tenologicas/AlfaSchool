package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.BoletimResponse;
import br.com.alfaschool.backend.application.diario.dto.BoletimResponse.AvaliacaoBoletim;
import br.com.alfaschool.backend.application.diario.dto.BoletimResponse.DisciplinaBoletim;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.domain.avaliacao.Avaliacao;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.domain.diario.Media;
import br.com.alfaschool.backend.domain.diario.SituacaoAluno;
import br.com.alfaschool.backend.domain.disciplina.Disciplina;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.matriz.MatrizCurricular;
import br.com.alfaschool.backend.domain.nota.Nota;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.*;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Service para geração do boletim do aluno.
 */
@Service
public class BoletimService {

    private final MatriculaRepository matriculaRepository;
    private final TurmaRepository turmaRepository;
    private final CursoRepository cursoRepository;
    private final AlunoRepository alunoRepository;
    private final DisciplinaRepository disciplinaRepository;
    private final MediaRepository mediaRepository;
    private final AvaliacaoRepository avaliacaoRepository;
    private final NotaRepository notaRepository;
    private final MatrizCurricularRepository matrizCurricularRepository;
    private final MediaService mediaService;

    public BoletimService(
            MatriculaRepository matriculaRepository,
            TurmaRepository turmaRepository,
            CursoRepository cursoRepository,
            AlunoRepository alunoRepository,
            DisciplinaRepository disciplinaRepository,
            MediaRepository mediaRepository,
            AvaliacaoRepository avaliacaoRepository,
            NotaRepository notaRepository,
            MatrizCurricularRepository matrizCurricularRepository,
            MediaService mediaService) {
        this.matriculaRepository = matriculaRepository;
        this.turmaRepository = turmaRepository;
        this.cursoRepository = cursoRepository;
        this.alunoRepository = alunoRepository;
        this.disciplinaRepository = disciplinaRepository;
        this.mediaRepository = mediaRepository;
        this.avaliacaoRepository = avaliacaoRepository;
        this.notaRepository = notaRepository;
        this.matrizCurricularRepository = matrizCurricularRepository;
        this.mediaService = mediaService;
    }

    /**
     * Gera o boletim completo de uma matrícula.
     */
    @Transactional
    public BoletimResponse gerarBoletim(UUID matriculaId, String periodoInformado) {
        UUID tenantId = requiredTenant();
        String periodo = periodoInformado == null || periodoInformado.isBlank() ? null : periodoInformado.trim();

        // Buscar matrícula
        Matricula matricula = matriculaRepository.findById(matriculaId)
                .filter(m -> tenantId.equals(m.getTenantId()) && !Boolean.TRUE.equals(m.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Matrícula não encontrada"));

        // Buscar aluno
        // Defesa em profundidade: findById nao passa pelo filtro de tenant do
        // Hibernate, entao confirmamos o tenant na mao. A validacao na escrita
        // ja impede a matricula cruzada; isto fecha a porta tambem na leitura.
        Aluno aluno = alunoRepository.findById(matricula.getAlunoId())
                .filter(a -> tenantId.equals(a.getTenantId()) && !Boolean.TRUE.equals(a.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Aluno não encontrado"));

        // Buscar turma
        Turma turma = turmaRepository.findById(matricula.getTurmaId())
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));

        // Buscar curso
        Curso curso = cursoRepository.findById(turma.getCursoId())
                .filter(c -> tenantId.equals(c.getTenantId()) && !Boolean.TRUE.equals(c.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Curso não encontrado"));

        // Buscar disciplinas do curso
        List<Disciplina> disciplinas = disciplinasDoBoletim(tenantId, matricula, curso);

        // Buscar médias existentes ou calcular
        List<DisciplinaBoletim> disciplinasBoletim = new ArrayList<>();
        BigDecimal somaMedias = BigDecimal.ZERO;
        BigDecimal somaFrequencias = BigDecimal.ZERO;
        int disciplinasComMedia = 0;
        int disciplinasComFrequencia = 0;
        int totalAprovados = 0;
        int totalReprovados = 0;
        int totalRecuperacao = 0;

        boolean ativa = "ativa".equalsIgnoreCase(matricula.getStatus());

        for (Disciplina disc : disciplinas) {
            Media media = mediaRepository
                    .findByTenantIdAndMatriculaIdAndDisciplinaIdAndPeriodoAndDeletedFalse(
                            tenantId, matriculaId, disc.getId(), periodo)
                    .orElse(null);

            // Matricula ativa e' recalculada na leitura: a regra de aprovacao da
            // escola pode ter mudado desde a ultima nota. A encerrada guarda o
            // resultado da epoca — mudar a regra este ano nao reprova quem ja'
            // concluiu.
            if (media == null || ativa) {
                mediaService.calcularMedia(matriculaId, disc.getId(), periodo);
                media = mediaRepository
                        .findByTenantIdAndMatriculaIdAndDisciplinaIdAndPeriodoAndDeletedFalse(
                                tenantId, matriculaId, disc.getId(), periodo)
                        .orElse(null);
            }

            // Notas da matricula (inclusive as da turma anterior, em caso de
            // transferencia) mais as avaliacoes da turma ainda sem nota.
            List<AvaliacaoBoletim> avaliacoesBoletim = new ArrayList<>();
            List<Nota> notas = notaRepository.findByMatriculaAndDisciplina(tenantId, matriculaId, disc.getId());
            List<Avaliacao> avaliacoes = Stream.concat(
                            avaliacaoRepository.findByTenantIdAndTurmaIdAndDisciplinaIdAndDeletedFalse(
                                    tenantId, turma.getId(), disc.getId()).stream(),
                            avaliacaoRepository.findAllById(
                                    notas.stream().map(Nota::getAvaliacaoId).toList()).stream())
                    .collect(Collectors.toMap(Avaliacao::getId, Function.identity(), (a, b) -> a, LinkedHashMap::new))
                    .values().stream()
                    .filter(a -> periodo == null || periodo.equals(a.getPeriodo()))
                    .sorted(Comparator.comparing(Avaliacao::getDataAvaliacao,
                            Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();

            for (Avaliacao av : avaliacoes) {
                Nota nota = notas.stream()
                        .filter(n -> n.getAvaliacaoId().equals(av.getId()))
                        .findFirst()
                        .orElse(null);

                avaliacoesBoletim.add(new AvaliacaoBoletim(
                        av.getId(),
                        av.getNome(),
                        av.getTipo(),
                        av.getPeso(),
                        av.getNotaMaxima(),
                        nota != null ? nota.getNota() : null,
                        nota != null ? nota.getNotaRecuperacao() : null,
                        nota != null ? nota.getNotaFinal() : null
                ));
            }

            DisciplinaBoletim discBoletim = new DisciplinaBoletim(
                    disc.getId(),
                    disc.getNome(),
                    disc.getCodigo(),
                    disc.getCargaHoraria(),
                    media != null ? media.getMedia() : null,
                    media != null ? media.getPercentualFrequencia() : null,
                    media != null ? media.getTotalAulas() : 0,
                    media != null ? media.getTotalPresencas() : 0,
                    media != null ? media.getTotalFaltas() : 0,
                    media != null ? media.getTotalJustificadas() : 0,
                    media != null ? media.getSituacao() : SituacaoAluno.CURSANDO,
                    media != null ? media.getConceito() : null,
                    media != null ? media.getObservacaoDescritiva() : null,
                    avaliacoesBoletim
            );

            disciplinasBoletim.add(discBoletim);

            // Acumular para média geral
            if (media != null && media.getMedia() != null) {
                somaMedias = somaMedias.add(media.getMedia());
                disciplinasComMedia++;
            }
            if (media != null && media.getPercentualFrequencia() != null) {
                somaFrequencias = somaFrequencias.add(media.getPercentualFrequencia());
                disciplinasComFrequencia++;
            }
            if (media != null) {
                if (media.getSituacao() == SituacaoAluno.APROVADO) totalAprovados++;
                if (media.getSituacao() == SituacaoAluno.REPROVADO ||
                    media.getSituacao() == SituacaoAluno.REPROVADO_FREQUENCIA ||
                    media.getSituacao() == SituacaoAluno.REPROVADO_NOTA) totalReprovados++;
                if (media.getSituacao() == SituacaoAluno.RECUPERACAO) totalRecuperacao++;
            }
        }

        // Calcular média geral
        BigDecimal mediaGeral = disciplinasComMedia > 0
                ? somaMedias.divide(BigDecimal.valueOf(disciplinasComMedia), 2, RoundingMode.HALF_UP)
                : null;

        BigDecimal frequenciaGeral = disciplinasComFrequencia > 0
                ? somaFrequencias.divide(BigDecimal.valueOf(disciplinasComFrequencia), 2, RoundingMode.HALF_UP)
                : null;

        // Determinar situação geral (Bug #13 fix: incluir recuperação no cálculo)
        SituacaoAluno situacaoGeral = determinarSituacaoGeral(totalAprovados, totalReprovados, totalRecuperacao, disciplinas.size());

        return new BoletimResponse(
                aluno.getId(),
                aluno.getNome(),
                matricula.getNumeroMatricula(),
                turma.getId(),
                turma.getNome(),
                turma.getAnoLetivo(),
                turma.getTurno(),
                curso.getId(),
                curso.getNome(),
                curso.getNivel(),
                periodo,
                disciplinas.size(),
                mediaGeral,
                frequenciaGeral,
                situacaoGeral,
                disciplinasBoletim
        );
    }

    /**
     * Disciplinas do curso, mais as da matriz curricular, mais aquelas em que o
     * aluno ja' tem nota. So' as "do curso" deixavam de fora a disciplina
     * compartilhada entre cursos, que se liga pela matriz — e a nota lancada
     * nela nao aparecia em boletim nenhum.
     */
    private List<Disciplina> disciplinasDoBoletim(UUID tenantId, Matricula matricula, Curso curso) {
        Map<UUID, Disciplina> porId = new LinkedHashMap<>();
        disciplinaRepository.findByTenantIdAndCursoIdAndAtivaAndDeletedFalse(tenantId, curso.getId(), true)
                .forEach(d -> porId.put(d.getId(), d));

        List<UUID> daMatriz = matrizCurricularRepository
                .findByTenantIdAndCursoIdAndDeletedFalse(tenantId, curso.getId())
                .stream().map(MatrizCurricular::getDisciplinaId).toList();
        disciplinaRepository.findAllById(daMatriz).stream()
                .filter(d -> visivel(tenantId, d) && d.isAtiva())
                .forEach(d -> porId.putIfAbsent(d.getId(), d));

        disciplinaRepository.findAllById(avaliacaoRepository.disciplinasDaMatricula(tenantId, matricula.getId()))
                .stream().filter(d -> visivel(tenantId, d))
                .forEach(d -> porId.putIfAbsent(d.getId(), d));

        return porId.values().stream()
                .sorted(Comparator.comparing(Disciplina::getNome, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    private static boolean visivel(UUID tenantId, Disciplina d) {
        return tenantId.equals(d.getTenantId()) && !Boolean.TRUE.equals(d.getDeleted());
    }

    // Bug #13 fix: Incluir recuperação no cálculo de situação geral
    private SituacaoAluno determinarSituacaoGeral(int aprovados, int reprovados, int emRecuperacao, int total) {
        if (total == 0) return SituacaoAluno.CURSANDO;
        if (reprovados > 0) return SituacaoAluno.REPROVADO;
        if (emRecuperacao > 0) return SituacaoAluno.RECUPERACAO;
        if (aprovados == total) return SituacaoAluno.APROVADO;
        return SituacaoAluno.CURSANDO;
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }
        return tenantId;
    }
}
