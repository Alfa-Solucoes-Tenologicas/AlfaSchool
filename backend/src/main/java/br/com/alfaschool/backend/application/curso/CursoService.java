package br.com.alfaschool.backend.application.curso;

import br.com.alfaschool.backend.infrastructure.persistence.repository.MatrizCurricularRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.application.curso.dto.CursoRequest;
import br.com.alfaschool.backend.application.curso.dto.CursoResponse;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class CursoService {

    private final CursoRepository cursoRepository;
    private final UnitRepository unitRepository;
    private final TurmaRepository turmaRepository;
    private final DisciplinaRepository disciplinaRepository;
    private final MatrizCurricularRepository matrizRepository;

    public CursoService(CursoRepository cursoRepository,
                        UnitRepository unitRepository,
                        TurmaRepository turmaRepository,
                        DisciplinaRepository disciplinaRepository,
                        MatrizCurricularRepository matrizRepository) {
        this.cursoRepository = cursoRepository;
        this.unitRepository = unitRepository;
        this.turmaRepository = turmaRepository;
        this.disciplinaRepository = disciplinaRepository;
        this.matrizRepository = matrizRepository;
    }

    public Page<CursoResponse> list(String q, String modalidade, Pageable pageable) {
        return cursoRepository.search(requiredTenant(), textoOuNulo(q), textoOuNulo(modalidade), pageable)
                .map(CursoResponse::from);
    }

    private static String textoOuNulo(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    public CursoResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        Curso curso = cursoRepository.findById(id)
                .filter(c -> tenantId.equals(c.getTenantId()) && !Boolean.TRUE.equals(c.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Curso não encontrado"));
        return CursoResponse.from(curso);
    }

    @Transactional
    public CursoResponse create(CursoRequest request) {
        UUID tenantId = requiredTenant();
        String nome = request.nome().trim();
        if (cursoRepository.existsByTenantIdAndNomeIgnoreCaseAndDeletedFalse(tenantId, nome)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um curso com este nome.");
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        Curso curso = new Curso();
        curso.setTenantId(tenantId);
        applyRequest(curso, request);
        return CursoResponse.from(cursoRepository.save(curso));
    }

    @Transactional
    public CursoResponse update(UUID id, CursoRequest request) {
        UUID tenantId = requiredTenant();
        Curso curso = cursoRepository.findById(id)
                .filter(c -> tenantId.equals(c.getTenantId()) && !Boolean.TRUE.equals(c.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Curso não encontrado"));
        if (cursoRepository.existsByTenantIdAndNomeIgnoreCaseAndDeletedFalseAndIdNot(
                tenantId, request.nome().trim(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um curso com este nome.");
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        applyRequest(curso, request);
        return CursoResponse.from(cursoRepository.save(curso));
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Curso curso = cursoRepository.findById(id)
                .filter(c -> tenantId.equals(c.getTenantId()) && !Boolean.TRUE.equals(c.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Curso não encontrado"));
        // Exclusao logica nao aciona chave estrangeira: sem esta checagem o curso
        // sumia e o boletim de todas as turmas dele passava a dar "Curso nao
        // encontrado".
        if (turmaRepository.existsByTenantIdAndCursoIdAndDeletedFalse(tenantId, id)) {
            throw emUso("O curso tem turmas. Exclua as turmas antes ou apenas desative o curso.");
        }
        if (disciplinaRepository.existsByTenantIdAndCursoIdAndDeletedFalse(tenantId, id)
                || matrizRepository.existsByTenantIdAndCursoIdAndDeletedFalse(tenantId, id)) {
            throw emUso("O curso tem disciplinas ligadas a ele. Retire-as antes ou apenas desative o curso.");
        }
        curso.setDeleted(true);
        cursoRepository.save(curso);
    }

    private static ResponseStatusException emUso(String motivo) {
        return new ResponseStatusException(HttpStatus.CONFLICT, motivo);
    }

    private void applyRequest(Curso curso, CursoRequest request) {
        if (request.idadeMinima() != null && request.idadeMaxima() != null
                && request.idadeMinima() >= request.idadeMaxima()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Idade mínima deve ser menor que a idade máxima");
        }
        curso.setNome(request.nome().trim());
        curso.setCodigo(textoOuNulo(request.codigo()));
        curso.setDescricao(request.descricao());
        curso.setCargaHoraria(request.cargaHoraria());
        curso.setModalidade(textoOuNulo(request.modalidade()) != null ? request.modalidade().trim() : "presencial");
        curso.setNivel(request.nivel());
        curso.setTipo(request.tipo());
        curso.setDuracaoMeses(request.duracaoMeses());
        curso.setIdadeMinima(request.idadeMinima());
        curso.setIdadeMaxima(request.idadeMaxima());
        curso.setPrecoBase(request.precoBase());
        curso.setNotaMinimaAprovacao(request.notaMinimaAprovacao());
        curso.setFrequenciaMinimaAprovacao(request.frequenciaMinimaAprovacao());
        curso.setUnitId(request.unitId());
        if (request.ativo() != null) {
            curso.setAtivo(request.ativo());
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
