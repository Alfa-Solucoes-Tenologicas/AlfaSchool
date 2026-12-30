package br.com.alfaschool.backend.application.frequencia;

import br.com.alfaschool.backend.application.diario.DiarioTurmaService;
import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.application.diario.dto.AlunoDiarioResponse;
import br.com.alfaschool.backend.application.diario.dto.FrequenciaLoteRequest;
import br.com.alfaschool.backend.application.frequencia.dto.FrequenciaRequest;
import br.com.alfaschool.backend.application.frequencia.dto.FrequenciaResponse;
import br.com.alfaschool.backend.domain.diario.StatusFrequencia;
import br.com.alfaschool.backend.domain.frequencia.Frequencia;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.FrequenciaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class FrequenciaService {

    private final FrequenciaRepository frequenciaRepository;
    private final TurmaRepository turmaRepository;
    private final DiarioTurmaService diarioTurmaService;
    private final MediaService mediaService;
    private final DisciplinaRepository disciplinaRepository;

    public FrequenciaService(
            FrequenciaRepository frequenciaRepository,
            TurmaRepository turmaRepository,
            DiarioTurmaService diarioTurmaService,
            DisciplinaRepository disciplinaRepository,
            MediaService mediaService) {
        this.frequenciaRepository = frequenciaRepository;
        this.turmaRepository = turmaRepository;
        this.diarioTurmaService = diarioTurmaService;
        this.disciplinaRepository = disciplinaRepository;
        this.mediaService = mediaService;
    }

    public List<FrequenciaResponse> listByAluno(UUID alunoId) {
        UUID tenantId = requiredTenant();
        return frequenciaRepository.findByTenantIdAndAlunoIdAndDeletedFalse(tenantId, alunoId)
                .stream().map(FrequenciaResponse::from).toList();
    }

    public List<FrequenciaResponse> listByTurmaAndDisciplina(UUID turmaId, UUID disciplinaId, LocalDate inicio, LocalDate fim) {
        UUID tenantId = requiredTenant();
        return frequenciaRepository.findByTurmaAndDisciplinaAndPeriodo(tenantId, turmaId, disciplinaId, inicio, fim)
                .stream().map(FrequenciaResponse::from).toList();
    }

    public List<FrequenciaResponse> listByTurmaAndDisciplinaAndData(UUID turmaId, UUID disciplinaId, LocalDate data) {
        UUID tenantId = requiredTenant();
        return frequenciaRepository.findByTenantIdAndTurmaIdAndDisciplinaIdAndDataAndDeletedFalse(
                        tenantId, turmaId, disciplinaId, data)
                .stream().map(FrequenciaResponse::from).toList();
    }

    @Transactional
    public FrequenciaResponse registrar(FrequenciaRequest request) {
        UUID tenantId = requiredTenant();
        exigirAulaValida(tenantId, request.turmaId(), request.disciplinaId(), request.data());

        UUID matriculaId = matriculaDe(diarioTurmaService.alunosPorId(request.turmaId()), request.alunoId());
        if (request.matriculaId() != null && !request.matriculaId().equals(matriculaId)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "A matrícula informada não é a deste aluno nesta turma.");
        }

        // Verificar duplicidade (mesmo aluno + data + aula)
        int numeroAula = request.numeroAula() != null ? request.numeroAula() : 1;
        frequenciaRepository.findByTenantIdAndAlunoIdAndTurmaIdAndDisciplinaIdAndDataAndNumeroAulaAndDeletedFalse(
                        tenantId, request.alunoId(), request.turmaId(), request.disciplinaId(), request.data(), numeroAula)
                .ifPresent(f -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "Frequência já registrada para este aluno/data/aula");
                });

        Frequencia f = nova(tenantId, request.alunoId(), request.turmaId(), request.disciplinaId(),
                request.data(), numeroAula);
        f.setMatriculaId(matriculaId);
        if (request.status() != null) {
            f.setStatus(request.status());
        } else {
            f.setStatus(request.presente() != null && request.presente()
                    ? StatusFrequencia.PRESENTE
                    : StatusFrequencia.AUSENTE);
        }
        f.setObs(request.obs());
        Frequencia salva = frequenciaRepository.save(f);
        mediaService.recalcular(List.of(matriculaId), request.disciplinaId());
        return FrequenciaResponse.from(salva);
    }

    /**
     * Registra frequência em lote para toda a turma de uma vez.
     */
    @Transactional
    public List<FrequenciaResponse> registrarLote(FrequenciaLoteRequest request) {
        UUID tenantId = requiredTenant();
        exigirAulaValida(tenantId, request.turmaId(), request.disciplinaId(), request.data());

        int numeroAula = request.numeroAula() != null ? request.numeroAula() : 1;
        Map<UUID, AlunoDiarioResponse> alunos = diarioTurmaService.alunosPorId(request.turmaId());
        Map<UUID, Frequencia> daAula = chamadaDaAula(tenantId, request.turmaId(), request.disciplinaId(),
                request.data(), numeroAula);

        List<Frequencia> salvas = new ArrayList<>();
        for (FrequenciaLoteRequest.FrequenciaAlunoItem item : request.frequencias()) {
            Frequencia f = daAula.computeIfAbsent(item.alunoId(), aluno -> nova(tenantId, aluno,
                    request.turmaId(), request.disciplinaId(), request.data(), numeroAula));
            // Chamada ja' feita mantem a matricula dela: corrigir a presenca de um
            // dia passado tem de continuar possivel depois que o aluno saiu.
            if (f.getMatriculaId() == null) {
                f.setMatriculaId(matriculaDe(alunos, item.alunoId()));
            }
            f.setStatus(item.status() != null ? item.status() : StatusFrequencia.PRESENTE);
            f.setObs(item.obs());
            salvas.add(frequenciaRepository.save(f));
        }
        return concluir(salvas, request.disciplinaId());
    }

    /**
     * Marca todos os alunos como presentes para uma turma/disciplina/data.
     */
    @Transactional
    public List<FrequenciaResponse> marcarTodosPresentes(UUID turmaId, UUID disciplinaId, LocalDate data, Integer numeroAula) {
        UUID tenantId = requiredTenant();
        exigirAulaValida(tenantId, turmaId, disciplinaId, data);

        Map<UUID, AlunoDiarioResponse> alunos = diarioTurmaService.alunosPorId(turmaId);
        if (alunos.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Nenhuma matrícula ativa encontrada");
        }
        int aula = numeroAula != null ? numeroAula : 1;
        Map<UUID, Frequencia> daAula = chamadaDaAula(tenantId, turmaId, disciplinaId, data, aula);

        List<Frequencia> salvas = new ArrayList<>();
        for (AlunoDiarioResponse aluno : alunos.values()) {
            Frequencia f = daAula.computeIfAbsent(aluno.alunoId(),
                    id -> nova(tenantId, id, turmaId, disciplinaId, data, aula));
            if (f.getMatriculaId() == null) {
                f.setMatriculaId(aluno.matriculaId());
            }
            f.setStatus(StatusFrequencia.PRESENTE);
            salvas.add(frequenciaRepository.save(f));
        }
        return concluir(salvas, disciplinaId);
    }

    @Transactional
    public FrequenciaResponse atualizar(UUID id, FrequenciaRequest request) {
        Frequencia f = frequenciaDoTenant(requiredTenant(), id);

        if (request.status() != null) {
            f.setStatus(request.status());
        } else if (request.presente() != null) {
            f.setStatus(request.presente() ? StatusFrequencia.PRESENTE : StatusFrequencia.AUSENTE);
        }

        if (request.numeroAula() != null) {
            f.setNumeroAula(request.numeroAula());
        }

        f.setObs(request.obs());
        return concluir(List.of(frequenciaRepository.save(f)), f.getDisciplinaId()).get(0);
    }

    @Transactional
    public void delete(UUID id) {
        Frequencia f = frequenciaDoTenant(requiredTenant(), id);
        f.setDeleted(true);
        concluir(List.of(frequenciaRepository.save(f)), f.getDisciplinaId());
    }

    // ------------------------------------------------------------------

    /** Toda mudanca de chamada muda o percentual de frequencia do boletim. */
    private List<FrequenciaResponse> concluir(List<Frequencia> salvas, UUID disciplinaId) {
        mediaService.recalcular(salvas.stream().map(Frequencia::getMatriculaId).toList(), disciplinaId);
        return salvas.stream().map(FrequenciaResponse::from).toList();
    }

    private Map<UUID, Frequencia> chamadaDaAula(UUID tenantId, UUID turmaId, UUID disciplinaId,
                                                LocalDate data, int numeroAula) {
        Map<UUID, Frequencia> porAluno = new HashMap<>();
        frequenciaRepository.findByTenantIdAndTurmaIdAndDisciplinaIdAndDataAndDeletedFalse(
                        tenantId, turmaId, disciplinaId, data).stream()
                .filter(f -> f.getNumeroAula() == null || f.getNumeroAula() == numeroAula)
                .forEach(f -> porAluno.put(f.getAlunoId(), f));
        return porAluno;
    }

    private static Frequencia nova(UUID tenantId, UUID alunoId, UUID turmaId, UUID disciplinaId,
                                   LocalDate data, int numeroAula) {
        Frequencia f = new Frequencia();
        f.setTenantId(tenantId);
        f.setAlunoId(alunoId);
        f.setTurmaId(turmaId);
        f.setDisciplinaId(disciplinaId);
        f.setData(data);
        f.setNumeroAula(numeroAula);
        return f;
    }

    /**
     * Turma e disciplina desta escola e data dentro do periodo letivo da turma.
     * O "todos presentes" pulava as tres checagens.
     */
    private void exigirAulaValida(UUID tenantId, UUID turmaId, UUID disciplinaId, LocalDate data) {
        Turma turma = turmaRepository.findById(turmaId)
                .filter(t -> tenantId.equals(t.getTenantId()) && !Boolean.TRUE.equals(t.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Turma não encontrada"));
        TenantReferencia.exigir(disciplinaRepository, disciplinaId, "Disciplina não encontrada nesta escola.");
        if (turma.getDataInicio() != null && data.isBefore(turma.getDataInicio())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Data anterior ao início da turma");
        }
        if (turma.getDataFim() != null && data.isAfter(turma.getDataFim())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Data posterior ao fim da turma");
        }
    }

    /** So' entra na chamada quem tem matricula ativa na turma — o que tambem barra aluno de outra escola. */
    private static UUID matriculaDe(Map<UUID, AlunoDiarioResponse> alunos, UUID alunoId) {
        AlunoDiarioResponse aluno = alunos.get(alunoId);
        if (aluno == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "A lista tem aluno sem matrícula ativa nesta turma. Recarregue a chamada e tente de novo.");
        }
        return aluno.matriculaId();
    }

    private Frequencia frequenciaDoTenant(UUID tenantId, UUID id) {
        return frequenciaRepository.findById(id)
                .filter(x -> tenantId.equals(x.getTenantId()) && !Boolean.TRUE.equals(x.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Frequência não encontrada"));
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
