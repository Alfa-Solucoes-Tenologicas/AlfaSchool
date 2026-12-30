package br.com.alfaschool.backend.application.diario.dto;

import br.com.alfaschool.backend.domain.diario.StatusFrequencia;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * DTO para lançamento de frequência em lote (toda a turma de uma vez)
 */
public record FrequenciaLoteRequest(
        @NotNull(message = "Turma é obrigatória") UUID turmaId,
        @NotNull(message = "Disciplina é obrigatória") UUID disciplinaId,
        @NotNull(message = "Data é obrigatória") LocalDate data,
        @Min(value = 1, message = "O número da aula começa em 1")
        @Max(value = 20, message = "O número da aula deve ser até 20") Integer numeroAula,
        @NotEmpty(message = "A chamada precisa de ao menos um aluno") List<@Valid @NotNull FrequenciaAlunoItem> frequencias
) {
    public record FrequenciaAlunoItem(
            @NotNull(message = "Aluno é obrigatório") UUID alunoId,
            UUID matriculaId,
            StatusFrequencia status,
            @Size(max = 255, message = "Observação deve ter no máximo 255 caracteres") String obs
    ) {}
}
