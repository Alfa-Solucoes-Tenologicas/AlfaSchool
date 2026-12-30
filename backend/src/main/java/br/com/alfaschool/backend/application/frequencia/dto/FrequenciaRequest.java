package br.com.alfaschool.backend.application.frequencia.dto;

import br.com.alfaschool.backend.domain.diario.StatusFrequencia;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record FrequenciaRequest(
        @NotNull(message = "Aluno é obrigatório")      UUID alunoId,
        UUID matriculaId,
        @NotNull(message = "Turma é obrigatória")      UUID turmaId,
        @NotNull(message = "Disciplina é obrigatória") UUID disciplinaId,
        @NotNull(message = "Data é obrigatória")       LocalDate data,
        @Min(value = 1, message = "O número da aula começa em 1")
        @Max(value = 20, message = "O número da aula deve ser até 20") Integer numeroAula,
        Boolean presente,
        StatusFrequencia status,
        @Size(max = 255, message = "Observação deve ter no máximo 255 caracteres") String obs
) {}
