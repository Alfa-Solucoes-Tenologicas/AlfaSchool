package br.com.alfaschool.backend.application.matriz.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record MatrizRequest(
        @NotNull(message = "Curso é obrigatório")
        UUID cursoId,

        @NotNull(message = "Disciplina é obrigatória")
        UUID disciplinaId,

        @NotBlank(message = "Período é obrigatório")
        @Size(max = 60, message = "Período deve ter no máximo 60 caracteres")
        String periodo,

        @Min(value = 1, message = "Carga horária deve ser maior que zero")
        Integer cargaHoraria,
        Boolean obrigatoria
) {}
