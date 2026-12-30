package br.com.alfaschool.backend.application.turma;

import br.com.alfaschool.backend.infrastructure.persistence.repository.AvaliacaoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorTurmaDisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.MatriculaRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.application.turma.dto.TurmaRequest;
import br.com.alfaschool.backend.application.turma.dto.TurmaResponse;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class TurmaService {

    private final TurmaRepository turmaRepository;
    private final UnitRepository unitRepository;
    private final CursoRepository cursoRepository;
    private final MatriculaRepository matriculaRepository;
    private final ProfessorTurmaDisciplinaRepository vinculoRepository;
    private final AvaliacaoRepository avaliacaoRepository;

    public TurmaService(TurmaRepository turmaRepository,
                        UnitRepository unitRepository,
                        CursoRepository cursoRepository,
                        MatriculaRepository matriculaRepository,
                        ProfessorTurmaDisciplinaRepository vinculoRepository,
                        AvaliacaoRepository avaliacaoRepository) {
        this.matriculaRepository = matriculaRepository;
        this.vinculoRepository = vinculoRepository;
        this.avaliacaoRepository = avaliacaoRepository;
        this.turmaRepository = turmaRepository;
        this.unitRepository = unitRepository;
        this.cursoRepository = cursoRepository;
    }

    public Page<TurmaResponse> list(String q, UUID cursoId, Integer anoLetivo, Pageable pageable) {
        return turmaRepository.search(requiredTenant(), q == null || q.isBlank() ? null : q.trim(),
                cursoId, anoLetivo, pageable).map(TurmaResponse::from);
    }

    public TurmaResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        Turma turma = turmaRepository.findById(id)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
        return TurmaResponse.from(turma);
    }

    @Transactional
    public TurmaResponse create(TurmaRequest request) {
        UUID tenantId = requiredTenant();
        TenantReferencia.exigir(cursoRepository, request.cursoId(), "Curso não encontrado nesta escola.");
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        Turma turma = new Turma();
        turma.setTenantId(tenantId);
        applyRequest(turma, request);
        return TurmaResponse.from(turmaRepository.save(turma));
    }

    @Transactional
    public TurmaResponse update(UUID id, TurmaRequest request) {
        UUID tenantId = requiredTenant();
        Turma turma = turmaRepository.findById(id)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
        TenantReferencia.exigir(cursoRepository, request.cursoId(), "Curso não encontrado nesta escola.");
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        applyRequest(turma, request);
        return TurmaResponse.from(turmaRepository.save(turma));
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Turma turma = turmaRepository.findById(id)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
        // Matricula de qualquer situacao, inclusive concluida: o boletim de quem ja'
        // se formou ainda precisa da turma.
        if (matriculaRepository.existsByTenantIdAndTurmaIdAndDeletedFalse(tenantId, id)) {
            throw emUso("A turma tem matrículas. Transfira os alunos antes ou apenas encerre a turma.");
        }
        if (avaliacaoRepository.existsByTenantIdAndTurmaIdAndDeletedFalse(tenantId, id)) {
            throw emUso("A turma tem avaliações cadastradas. Encerre a turma em vez de excluir.");
        }
        if (vinculoRepository.existsByTenantIdAndTurmaIdAndDeletedFalse(tenantId, id)) {
            throw emUso("A turma tem professores vinculados. Remova os vínculos antes de excluir.");
        }
        turma.setDeleted(true);
        turmaRepository.save(turma);
    }

    private static ResponseStatusException emUso(String motivo) {
        return new ResponseStatusException(HttpStatus.CONFLICT, motivo);
    }

    private void applyRequest(Turma turma, TurmaRequest request) {
        // Igual e' valido: existe turma de um dia so' (oficina, intensivo). O
        // que nao pode e' terminar antes de comecar.
        if (request.dataInicio() != null && request.dataFim() != null
                && request.dataFim().isBefore(request.dataInicio())) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "A data de fim não pode ser anterior à data de início.");
        }
        turma.setCursoId(request.cursoId());
        turma.setNome(request.nome().trim());
        turma.setCodigo(request.codigo() == null || request.codigo().isBlank() ? null : request.codigo().trim());
        turma.setAnoLetivo(request.anoLetivo());
        turma.setTurno(request.turno() != null && !request.turno().isBlank() ? request.turno() : "manha");
        turma.setProfessorResponsavel(request.professorResponsavel());
        turma.setCapacidadeMaxima(request.capacidadeMaxima() != null ? request.capacidadeMaxima() : 40);
        turma.setDataInicio(request.dataInicio());
        turma.setDataFim(request.dataFim());
        if (request.status() != null && !request.status().isBlank()) turma.setStatus(request.status());
        turma.setUnitId(request.unitId());
        if (request.ativa() != null) {
            turma.setAtiva(request.ativa());
        }
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }
        return tenantId;
    }
}
