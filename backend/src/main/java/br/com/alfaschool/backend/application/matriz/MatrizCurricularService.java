package br.com.alfaschool.backend.application.matriz;

import java.util.stream.Collectors;
import java.util.Comparator;
import java.util.Map;
import br.com.alfaschool.backend.domain.disciplina.Disciplina;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.application.matriz.dto.MatrizRequest;
import br.com.alfaschool.backend.application.matriz.dto.MatrizResponse;
import br.com.alfaschool.backend.domain.matriz.MatrizCurricular;
import br.com.alfaschool.backend.infrastructure.persistence.repository.MatrizCurricularRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@Service
public class MatrizCurricularService {

    private final MatrizCurricularRepository matrizRepository;

    private final CursoRepository cursoRepository;
    private final DisciplinaRepository disciplinaRepository;

    public MatrizCurricularService(MatrizCurricularRepository matrizRepository,
                                   CursoRepository cursoRepository,
                                   DisciplinaRepository disciplinaRepository) {
        this.matrizRepository = matrizRepository;
        this.cursoRepository = cursoRepository;
        this.disciplinaRepository = disciplinaRepository;
    }

    public List<MatrizResponse> listByCurso(UUID cursoId) {
        UUID tenantId = requiredTenant();
        List<MatrizCurricular> itens = matrizRepository.findByTenantIdAndCursoIdAndDeletedFalse(tenantId, cursoId);
        Map<UUID, String> nomes = disciplinaRepository
                .findAllById(itens.stream().map(MatrizCurricular::getDisciplinaId).collect(Collectors.toSet()))
                .stream().filter(d -> tenantId.equals(d.getTenantId()))
                .collect(Collectors.toMap(Disciplina::getId, Disciplina::getNome));
        return itens.stream()
                .map(m -> MatrizResponse.from(m, nomes.get(m.getDisciplinaId())))
                .sorted(Comparator.comparing(MatrizResponse::periodo, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(MatrizResponse::disciplinaNome,
                                Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)))
                .toList();
    }

    @Transactional
    public MatrizResponse create(MatrizRequest request) {
        UUID tenantId = requiredTenant();
        if (matrizRepository.existsByTenantIdAndCursoIdAndDisciplinaIdAndPeriodoAndDeletedFalse(
                tenantId, request.cursoId(), request.disciplinaId(), request.periodo().trim())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Disciplina já vinculada neste período do curso");
        }
        MatrizCurricular m = new MatrizCurricular();
        m.setTenantId(tenantId);
        return aplicar(m, request);
    }

    @Transactional
    public MatrizResponse update(UUID id, MatrizRequest request) {
        UUID tenantId = requiredTenant();
        MatrizCurricular m = doTenant(tenantId, id);
        if (matrizRepository.existsByTenantIdAndCursoIdAndDisciplinaIdAndPeriodoAndDeletedFalseAndIdNot(
                tenantId, request.cursoId(), request.disciplinaId(), request.periodo().trim(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Disciplina já vinculada neste período do curso");
        }
        return aplicar(m, request);
    }

    private MatrizResponse aplicar(MatrizCurricular m, MatrizRequest request) {
        TenantReferencia.exigir(cursoRepository, request.cursoId(), "Curso não encontrado nesta escola.");
        Disciplina disciplina = TenantReferencia.exigir(disciplinaRepository, request.disciplinaId(),
                "Disciplina não encontrada nesta escola.");
        m.setCursoId(request.cursoId());
        m.setDisciplinaId(request.disciplinaId());
        m.setPeriodo(request.periodo().trim());
        m.setCargaHoraria(request.cargaHoraria());
        if (request.obrigatoria() != null) m.setObrigatoria(request.obrigatoria());
        return MatrizResponse.from(matrizRepository.save(m), disciplina.getNome());
    }

    private MatrizCurricular doTenant(UUID tenantId, UUID id) {
        return matrizRepository.findById(id)
                .filter(x -> tenantId.equals(x.getTenantId()) && !Boolean.TRUE.equals(x.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Vínculo não encontrado"));
    }

    @Transactional
    public void delete(UUID id) {
        MatrizCurricular m = doTenant(requiredTenant(), id);
        m.setDeleted(true);
        matrizRepository.save(m);
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
