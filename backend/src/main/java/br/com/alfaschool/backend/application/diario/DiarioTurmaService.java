package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.AlunoDiarioResponse;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.MatriculaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A lista da turma no diario: quem tem matricula ATIVA, com o nome.
 *
 * <p>Existe porque o professor nao tem (e nao deve ter) permissao de ver o
 * cadastro de matriculas, e as telas do diario montavam a chamada por la':
 * davam 403 para ele, cortavam a turma em 20 alunos (paginacao padrao) e
 * traziam junto quem ja' tinha cancelado.
 */
@Service
@Transactional(readOnly = true)
public class DiarioTurmaService {

    private final MatriculaRepository matriculaRepository;
    private final TurmaRepository turmaRepository;

    public DiarioTurmaService(MatriculaRepository matriculaRepository, TurmaRepository turmaRepository) {
        this.matriculaRepository = matriculaRepository;
        this.turmaRepository = turmaRepository;
    }

    /** Turma inteira, sem paginacao, em ordem alfabetica. */
    public List<AlunoDiarioResponse> listarAlunos(UUID turmaId) {
        UUID tenantId = requiredTenant();
        turmaDoTenant(tenantId, turmaId);
        return matriculaRepository.listarAlunosAtivos(tenantId, turmaId).stream()
                .map(l -> new AlunoDiarioResponse(
                        l.getMatriculaId(), l.getAlunoId(), l.getNome(), l.getNumeroMatricula()))
                .toList();
    }

    /** A mesma lista, indexada por aluno: e' como nota e chamada acham a matricula. */
    public Map<UUID, AlunoDiarioResponse> alunosPorId(UUID turmaId) {
        Map<UUID, AlunoDiarioResponse> mapa = new LinkedHashMap<>();
        listarAlunos(turmaId).forEach(a -> mapa.putIfAbsent(a.alunoId(), a));
        return mapa;
    }

    private Turma turmaDoTenant(UUID tenantId, UUID turmaId) {
        return turmaRepository.findById(turmaId)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
