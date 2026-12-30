package br.com.alfaschool.backend.application.professor;

import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorTurmaDisciplinaRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.shared.validacao.CpfUtils;
import br.com.alfaschool.backend.application.professor.dto.ProfessorRequest;
import br.com.alfaschool.backend.application.professor.dto.ProfessorResponse;
import br.com.alfaschool.backend.domain.professor.Professor;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class ProfessorService {

    private final ProfessorRepository professorRepository;
    private final UnitRepository unitRepository;
    private final ProfessorTurmaDisciplinaRepository vinculoRepository;

    public ProfessorService(ProfessorRepository professorRepository,
                            UnitRepository unitRepository,
                            ProfessorTurmaDisciplinaRepository vinculoRepository) {
        this.vinculoRepository = vinculoRepository;
        this.professorRepository = professorRepository;
        this.unitRepository = unitRepository;
    }

    public Page<ProfessorResponse> list(String q, Pageable pageable) {
        UUID tenantId = requiredTenant();
        if (q != null && !q.isBlank()) {
            return professorRepository.search(tenantId, q, pageable).map(ProfessorResponse::from);
        }
        return professorRepository.findByTenantIdAndDeletedFalse(tenantId, pageable).map(ProfessorResponse::from);
    }

    public ProfessorResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        return professorRepository.findById(id)
                .filter(p -> tenantId.equals(p.getTenantId()) && !Boolean.TRUE.equals(p.getDeleted()))
                .map(ProfessorResponse::from)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Professor não encontrado"));
    }

    @Transactional
    public ProfessorResponse create(ProfessorRequest request) {
        UUID tenantId = requiredTenant();
        String cpf = cpfNormalizado(request);
        if (cpf != null) {
            professorRepository.findByTenantIdAndCpfAndDeletedFalse(tenantId, cpf).ifPresent(p -> {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Já existe um professor cadastrado com este CPF: " + p.getNome() + ".");
            });
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        Professor professor = new Professor();
        professor.setTenantId(tenantId);
        applyRequest(professor, request, cpf);
        return ProfessorResponse.from(professorRepository.save(professor));
    }

    @Transactional
    public ProfessorResponse update(UUID id, ProfessorRequest request) {
        UUID tenantId = requiredTenant();
        Professor professor = professorRepository.findById(id)
                .filter(p -> tenantId.equals(p.getTenantId()) && !Boolean.TRUE.equals(p.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Professor não encontrado"));
        String cpf = cpfNormalizado(request);
        if (cpf != null && !cpf.equals(professor.getCpf())) {
            professorRepository.findByTenantIdAndCpfAndDeletedFalse(tenantId, cpf).ifPresent(p -> {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Já existe um professor cadastrado com este CPF: " + p.getNome() + ".");
            });
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        applyRequest(professor, request, cpf);
        return ProfessorResponse.from(professorRepository.save(professor));
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Professor professor = professorRepository.findById(id)
                .filter(p -> tenantId.equals(p.getTenantId()) && !Boolean.TRUE.equals(p.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Professor não encontrado"));
        if (vinculoRepository.existsByTenantIdAndProfessorIdAndDeletedFalse(tenantId, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "O professor está vinculado a turmas. Remova os vínculos antes ou marque-o como inativo.");
        }
        professor.setDeleted(true);
        professorRepository.save(professor);
    }

    /** Ver {@code AlunoService#cpfNormalizado}: mesma regra, mesmo motivo. */
    private String cpfNormalizado(ProfessorRequest request) {
        String cpf = CpfUtils.normalizar(request.cpf());
        if (cpf == null) {
            return null;
        }
        if (!CpfUtils.valido(cpf)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "CPF inválido. Confira os números digitados.");
        }
        return cpf;
    }

    private void applyRequest(Professor p, ProfessorRequest req, String cpfNormalizado) {
        p.setNome(req.nome().trim());
        p.setCpf(cpfNormalizado);
        p.setEmail(req.email());
        p.setTelefone(req.telefone());
        p.setEspecialidade(req.especialidade());
        p.setDataNascimento(req.dataNascimento());
        p.setDataContratacao(req.dataContratacao());
        p.setUnitId(req.unitId());
        // O pattern aceita "Licença" e "licenca"; guarda-se uma forma so', senao o
        // mesmo status conta como dois em filtro e relatorio.
        if (req.status() != null) p.setStatus(req.status().toLowerCase().replace("ç", "c"));
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
