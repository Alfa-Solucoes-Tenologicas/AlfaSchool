package br.com.alfaschool.backend.application.vinculo.dto;

import br.com.alfaschool.backend.domain.vinculo.ProfessorTurmaDisciplina;
import java.time.Instant;
import java.util.UUID;

public record VinculoResponse(
        UUID id,
        UUID tenantId,
        UUID professorId,
        UUID turmaId,
        UUID disciplinaId,
        String professorNome,
        String turmaNome,
        String disciplinaNome,
        Instant createdAt
) {
    public static VinculoResponse from(ProfessorTurmaDisciplina v, String professorNome,
                                       String turmaNome, String disciplinaNome) {
        return new VinculoResponse(
                v.getId(), v.getTenantId(),
                v.getProfessorId(), v.getTurmaId(), v.getDisciplinaId(),
                professorNome, turmaNome, disciplinaNome,
                v.getCreatedAt()
        );
    }
}
