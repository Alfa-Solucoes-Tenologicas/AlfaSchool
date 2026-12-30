package br.com.alfaschool.backend.application.matricula;

import java.util.stream.Collectors;
import java.util.function.Function;
import java.util.Map;
import java.util.Collection;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.jpa.repository.JpaRepository;
import br.com.alfaschool.backend.domain.shared.BaseEntity;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.application.matricula.dto.MatriculaRequest;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.application.matricula.dto.MatriculaResponse;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.MatriculaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.Year;
import java.util.List;
import java.util.UUID;

@Service
public class MatriculaService {

    /** Matricula ativa ocupa vaga; cancelada e concluida nao. */
    private static final String STATUS_ATIVA = "ativa";

    private final MatriculaRepository matriculaRepository;
    private final AlunoRepository alunoRepository;
    private final TurmaRepository turmaRepository;
    private final UnitRepository unitRepository;
    private final CursoRepository cursoRepository;
    private final MediaService mediaService;

    public MatriculaService(MatriculaRepository matriculaRepository,
                            AlunoRepository alunoRepository,
                            TurmaRepository turmaRepository,
                            UnitRepository unitRepository,
                            CursoRepository cursoRepository,
                            MediaService mediaService) {
        this.matriculaRepository = matriculaRepository;
        this.alunoRepository = alunoRepository;
        this.turmaRepository = turmaRepository;
        this.unitRepository = unitRepository;
        this.cursoRepository = cursoRepository;
        this.mediaService = mediaService;
    }

    /**
     * Aluno, turma e unidade precisam ser da propria escola. Sem isto, uma
     * matricula nascia apontando para o aluno de outro tenant e o nome dele
     * vazava no boletim/dashboard. Ver {@link TenantReferencia}.
     */
    private void exigirReferenciasDoTenant(MatriculaRequest request) {
        TenantReferencia.exigir(alunoRepository, request.alunoId(), "Aluno não encontrado nesta escola.");
        TenantReferencia.exigir(turmaRepository, request.turmaId(), "Turma não encontrada nesta escola.");
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
    }

    /**
     * Todos os filtros no servidor e sempre paginado. Antes, com turma ou aluno
     * a lista vinha inteira e ignorava pagina, situacao e ano letivo — a tela
     * mandava os quatro e so' um valia.
     */
    public Page<MatriculaResponse> list(UUID alunoId, UUID turmaId, String status, Integer anoLetivo,
                                        String q, Pageable pageable) {
        UUID tenantId = requiredTenant();
        Page<Matricula> pagina = matriculaRepository.search(tenantId, alunoId, turmaId,
                textoOuNulo(status), anoLetivo, textoOuNulo(q), pageable);
        List<MatriculaResponse> comNomes = comNomes(tenantId, pagina.getContent());
        return new PageImpl<>(comNomes, pageable, pagina.getTotalElements());
    }

    public MatriculaResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        return comNomes(tenantId, List.of(doTenant(tenantId, id))).get(0);
    }

    /** Nome do aluno, da turma e do curso, em tres consultas para a pagina toda. */
    private List<MatriculaResponse> comNomes(UUID tenantId, List<Matricula> matriculas) {
        Map<UUID, Aluno> alunos = porId(tenantId, alunoRepository, matriculas, Matricula::getAlunoId);
        Map<UUID, Turma> turmas = porId(tenantId, turmaRepository, matriculas, Matricula::getTurmaId);
        Map<UUID, Curso> cursos = porId(tenantId, cursoRepository, turmas.values(), Turma::getCursoId);
        return matriculas.stream().map(m -> {
            Turma turma = turmas.get(m.getTurmaId());
            return MatriculaResponse.from(m, alunos.get(m.getAlunoId()), turma,
                    turma == null ? null : cursos.get(turma.getCursoId()));
        }).toList();
    }

    private static <T extends BaseEntity, O> Map<UUID, T> porId(
            UUID tenantId, JpaRepository<T, UUID> repo, Collection<O> origem, Function<O, UUID> id) {
        return repo.findAllById(origem.stream().map(id).collect(Collectors.toSet())).stream()
                .filter(e -> tenantId.equals(e.getTenantId()))
                .collect(Collectors.toMap(BaseEntity::getId, Function.identity()));
    }

    private static String textoOuNulo(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private Matricula doTenant(UUID tenantId, UUID id) {
        return matriculaRepository.findById(id)
                .filter(m -> tenantId.equals(m.getTenantId()) && !Boolean.TRUE.equals(m.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Matrícula não encontrada"));
    }

    @Transactional
    public MatriculaResponse create(MatriculaRequest request) {
        UUID tenantId = requiredTenant();
        exigirReferenciasDoTenant(request);
        if (matriculaRepository.existsByTenantIdAndAlunoIdAndTurmaIdAndDeletedFalse(tenantId, request.alunoId(), request.turmaId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Aluno já matriculado nesta turma");
        }
        exigirVagaNaTurma(tenantId, request.turmaId());
        Matricula matricula = new Matricula();
        matricula.setTenantId(tenantId);
        matricula.setAlunoId(request.alunoId());
        matricula.setTurmaId(request.turmaId());
        matricula.setUnitId(request.unitId());
        matricula.setDataMatricula(request.dataMatricula() != null ? request.dataMatricula() : LocalDate.now());
        matricula.setDataConclusao(request.dataConclusao());
        matricula.setObs(request.obs());
        matricula.setTipo(request.tipo() != null ? request.tipo() : "regular");
        matricula.setStatusAcademico(request.statusAcademico() != null ? request.statusAcademico() : "cursando");
        matricula.setDesconto(request.desconto());
        matricula.setStatus("ativa");
        matricula.setNumeroMatricula(generateNumero(tenantId));
        return MatriculaResponse.from(matriculaRepository.save(matricula));
    }

    @Transactional
    public MatriculaResponse update(UUID id, MatriculaRequest request) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        exigirReferenciasDoTenant(request);
        // Notas, chamadas e boletim sao da matricula. Trocar o aluno aqui daria o
        // historico escolar de uma crianca a outra.
        if (!request.alunoId().equals(matricula.getAlunoId())) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "O aluno de uma matrícula não pode ser trocado. Cancele esta e crie outra para o aluno certo.");
        }
        // O create barrava a matricula repetida e o update nao: bastava editar
        // uma matricula apontando para o par (aluno, turma) de outra para ter o
        // mesmo aluno duas vezes na mesma turma — e duas vagas ocupadas, dois
        // boletins e duas cobrancas para a mesma crianca.
        if (matriculaRepository.existsByTenantIdAndAlunoIdAndTurmaIdAndDeletedFalseAndIdNot(
                tenantId, request.alunoId(), request.turmaId(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Aluno já matriculado nesta turma");
        }
        boolean mudouDeTurma = !request.turmaId().equals(matricula.getTurmaId());
        if (mudouDeTurma && STATUS_ATIVA.equalsIgnoreCase(matricula.getStatus())) {
            exigirVagaNaTurma(tenantId, request.turmaId());
        }
        matricula.setTurmaId(request.turmaId());
        matricula.setUnitId(request.unitId());
        if (request.dataMatricula() != null) {
            matricula.setDataMatricula(request.dataMatricula());
        }
        matricula.setDataConclusao(request.dataConclusao());
        matricula.setObs(request.obs());
        if (request.tipo() != null) matricula.setTipo(request.tipo());
        if (request.statusAcademico() != null) matricula.setStatusAcademico(request.statusAcademico());
        // Desconto nulo LIMPA: a tela sempre manda o campo, e sem isto o desconto
        // apagado pela secretaria continuava valendo.
        matricula.setDesconto(request.desconto());
        Matricula salva = matriculaRepository.save(matricula);
        if (mudouDeTurma) {
            // O curso (e com ele a regra de aprovacao) pode ser outro.
            mediaService.recalcularTodasMedias(id);
        }
        return MatriculaResponse.from(salva);
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        matricula.setDeleted(true);
        matriculaRepository.save(matricula);
    }

    @Transactional
    public MatriculaResponse cancelar(UUID id) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        matricula.setStatus("cancelada");
        return MatriculaResponse.from(matriculaRepository.save(matricula));
    }

    @Transactional
    public MatriculaResponse trancar(UUID id) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        matricula.setStatus("trancada");
        return MatriculaResponse.from(matriculaRepository.save(matricula));
    }

    @Transactional
    public MatriculaResponse reativar(UUID id) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        // Enquanto estava trancada ou cancelada, a vaga foi liberada — e pode ter
        // sido ocupada por outro aluno.
        if (!STATUS_ATIVA.equalsIgnoreCase(matricula.getStatus())) {
            exigirVagaNaTurma(tenantId, matricula.getTurmaId());
        }
        matricula.setStatus("ativa");
        return MatriculaResponse.from(matriculaRepository.save(matricula));
    }

    @Transactional
    public MatriculaResponse concluir(UUID id) {
        UUID tenantId = requiredTenant();
        Matricula matricula = doTenant(tenantId, id);
        matricula.setStatus("concluida");
        matricula.setStatusAcademico("aprovado");
        if (matricula.getDataConclusao() == null) {
            matricula.setDataConclusao(LocalDate.now());
        }
        return MatriculaResponse.from(matriculaRepository.save(matricula));
    }

    @Transactional
    public MatriculaResponse updateStatus(UUID id, String novoStatus) {
        if (novoStatus == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe a nova situação da matrícula.");
        }
        return switch (novoStatus) {
            case "ativa"     -> reativar(id);
            case "trancada"  -> trancar(id);
            case "cancelada" -> cancelar(id);
            case "concluida" -> concluir(id);
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Status inválido: " + novoStatus);
        };
    }

    /**
     * A turma tem capacidade maxima desde o inicio, aparece no cadastro e no
     * relatorio — mas nada a conferia: dava para matricular 40 alunos numa
     * turma de 20. A sala fisica nao cresce; quem descobria era a coordenacao,
     * no primeiro dia de aula.
     *
     * Na transferencia NAO se desconta a propria matricula: ela ocupa a turma de
     * origem, nao a de destino. O desconto que havia aqui deixava entrar um
     * aluno alem da capacidade a cada transferencia.
     */
    private void exigirVagaNaTurma(UUID tenantId, UUID turmaId) {
        Turma turma = turmaRepository.findById(turmaId)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "A turma informada não existe nesta escola."));
        Integer capacidade = turma.getCapacidadeMaxima();
        if (capacidade == null || capacidade <= 0) {
            return;
        }
        long ocupadas = matriculaRepository
                .countByTenantIdAndTurmaIdAndStatusAndDeletedFalse(tenantId, turmaId, STATUS_ATIVA);
        if (ocupadas >= capacidade) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A turma " + turma.getNome() + " já está lotada: "
                            + capacidade + (capacidade == 1 ? " vaga ocupada" : " vagas ocupadas")
                            + ". Aumente a capacidade da turma ou escolha outra.");
        }
    }

    /**
     * Numero de matricula sequencial por escola e por ano.
     *
     * Antes era {@code count() + 1} sobre a tabela inteira: a primeira
     * matricula de uma escola nova nascia com o numero da enesima matricula do
     * sistema, e duas matriculas simultaneas calculavam o mesmo numero e
     * batiam na chave unica {@code uk_matriculas_numero}.
     *
     * Ler o maior numero e gravar continua nao sendo atomico, entao duas
     * matriculas no mesmo instante ainda podem colidir — e quem barra e' a
     * chave unica {@code uk_matriculas_numero}, que responde 409. Isso e'
     * aceitavel: a janela e' de milissegundos e a secretaria repete a acao.
     * Resolver de vez pede uma tabela de sequencia por (tenant, ano).
     */
    private String generateNumero(UUID tenantId) {
        String prefixo = String.format("%d%s", Year.now().getValue(),
                tenantId.toString().replace("-", "").substring(0, 4).toUpperCase());
        String maior = matriculaRepository.maiorNumeroComPrefixo(tenantId, prefixo);
        long proximo = 1;
        if (maior != null && maior.length() > prefixo.length()) {
            try {
                proximo = Long.parseLong(maior.substring(prefixo.length())) + 1;
            } catch (NumberFormatException e) {
                // Numero fora do formato (base importada, por exemplo): recomeca
                // do fim da sequencia em vez de abortar a matricula.
                proximo = matriculaRepository.countByTenantIdAndStatusAndDeletedFalse(tenantId, STATUS_ATIVA) + 1;
            }
        }
        return String.format("%s%05d", prefixo, proximo);
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }
        return tenantId;
    }
}
