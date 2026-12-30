package br.com.alfaschool.backend.application.vinculo;

import java.util.stream.Collectors;
import java.util.function.Function;
import java.util.Comparator;
import java.util.Map;
import org.springframework.data.jpa.repository.JpaRepository;
import br.com.alfaschool.backend.domain.shared.BaseEntity;
import br.com.alfaschool.backend.domain.disciplina.Disciplina;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.domain.professor.Professor;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.application.vinculo.dto.VinculoRequest;
import br.com.alfaschool.backend.application.vinculo.dto.VinculoResponse;
import br.com.alfaschool.backend.domain.vinculo.ProfessorTurmaDisciplina;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorTurmaDisciplinaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@Service
public class VinculoService {

    private final ProfessorTurmaDisciplinaRepository vinculoRepository;

    private final ProfessorRepository professorRepository;
    private final TurmaRepository turmaRepository;
    private final DisciplinaRepository disciplinaRepository;

    public VinculoService(ProfessorTurmaDisciplinaRepository vinculoRepository,
                          ProfessorRepository professorRepository,
                          TurmaRepository turmaRepository,
                          DisciplinaRepository disciplinaRepository) {
        this.vinculoRepository = vinculoRepository;
        this.professorRepository = professorRepository;
        this.turmaRepository = turmaRepository;
        this.disciplinaRepository = disciplinaRepository;
    }

    /**
     * Ja' com os nomes: quem ve turma nem sempre pode ver o cadastro de
     * professores, entao a tela nao tem como traduzir o id sozinha.
     */
    public List<VinculoResponse> list(UUID turmaId, UUID professorId) {
        UUID tenantId = requiredTenant();
        List<ProfessorTurmaDisciplina> vinculos;
        if (turmaId != null) {
            vinculos = vinculoRepository.findByTenantIdAndTurmaIdAndDeletedFalse(tenantId, turmaId).stream()
                    .filter(v -> professorId == null || professorId.equals(v.getProfessorId())).toList();
        } else if (professorId != null) {
            vinculos = vinculoRepository.findByTenantIdAndProfessorIdAndDeletedFalse(tenantId, professorId);
        } else {
            vinculos = vinculoRepository.findByTenantIdAndDeletedFalse(tenantId);
        }

        Map<UUID, String> professores = nomes(tenantId, professorRepository, vinculos,
                ProfessorTurmaDisciplina::getProfessorId, Professor::getNome);
        Map<UUID, String> turmas = nomes(tenantId, turmaRepository, vinculos,
                ProfessorTurmaDisciplina::getTurmaId, Turma::getNome);
        Map<UUID, String> disciplinas = nomes(tenantId, disciplinaRepository, vinculos,
                ProfessorTurmaDisciplina::getDisciplinaId, Disciplina::getNome);
        Comparator<String> alfabetica = Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER);
        return vinculos.stream()
                .map(v -> VinculoResponse.from(v, professores.get(v.getProfessorId()),
                        turmas.get(v.getTurmaId()), disciplinas.get(v.getDisciplinaId())))
                .sorted(Comparator.comparing(VinculoResponse::turmaNome, alfabetica)
                        .thenComparing(VinculoResponse::disciplinaNome, alfabetica)
                        .thenComparing(VinculoResponse::professorNome, alfabetica))
                .toList();
    }

    private static <T extends BaseEntity> Map<UUID, String> nomes(
            UUID tenantId, JpaRepository<T, UUID> repo, List<ProfessorTurmaDisciplina> vinculos,
            Function<ProfessorTurmaDisciplina, UUID> id, Function<T, String> nome) {
        return repo.findAllById(vinculos.stream().map(id).collect(Collectors.toSet())).stream()
                .filter(e -> tenantId.equals(e.getTenantId()))
                .collect(Collectors.toMap(BaseEntity::getId, nome));
    }

    @Transactional
    public VinculoResponse create(VinculoRequest request) {
        UUID tenantId = requiredTenant();
        Professor professor = TenantReferencia.exigir(professorRepository, request.professorId(), "Professor não encontrado nesta escola.");
        Turma turma = TenantReferencia.exigir(turmaRepository, request.turmaId(), "Turma não encontrada nesta escola.");
        Disciplina disciplina = TenantReferencia.exigir(disciplinaRepository, request.disciplinaId(), "Disciplina não encontrada nesta escola.");
        if (vinculoRepository.existsByTenantIdAndProfessorIdAndTurmaIdAndDisciplinaIdAndDeletedFalse(
                tenantId, request.professorId(), request.turmaId(), request.disciplinaId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Professor já vinculado a esta disciplina/turma");
        }
        ProfessorTurmaDisciplina v = new ProfessorTurmaDisciplina();
        v.setTenantId(tenantId);
        v.setProfessorId(request.professorId());
        v.setTurmaId(request.turmaId());
        v.setDisciplinaId(request.disciplinaId());
        return VinculoResponse.from(vinculoRepository.save(v), professor.getNome(), turma.getNome(), disciplina.getNome());
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        ProfessorTurmaDisciplina v = vinculoRepository.findById(id)
                .filter(x -> tenantId.equals(x.getTenantId()) && !Boolean.TRUE.equals(x.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Vínculo não encontrado"));
        v.setDeleted(true);
        vinculoRepository.save(v);
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
