package br.com.alfaschool.backend.application.avaliacao.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record AvaliacaoRequest(
        @NotNull(message = "Turma é obrigatória")      UUID turmaId,
        @NotNull(message = "Disciplina é obrigatória") UUID disciplinaId,
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres") String nome,
        @Size(max = 40, message = "Tipo deve ter no máximo 40 caracteres") String tipo,
        // Peso zero deixaria a media sem divisor: a nota existiria e nao contaria.
        @DecimalMin(value = "0.01", message = "Peso deve ser maior que zero")
        @DecimalMax(value = "999.99", message = "Peso deve ser até 999,99") BigDecimal peso,
        LocalDate dataAvaliacao,
        @DecimalMin(value = "0.01", message = "Nota máxima deve ser maior que zero")
        @DecimalMax(value = "999.99", message = "Nota máxima deve ser até 999,99") BigDecimal notaMaxima,
        @Size(max = 20, message = "Período deve ter no máximo 20 caracteres") String periodo,
        @DecimalMin(value = "0.0", message = "Nota mínima não pode ser negativa") BigDecimal notaMinima,
        @Size(max = 20, message = "Status deve ter no máximo 20 caracteres") String status,
        String descricao,
        String criterios,
        LocalDate dataEntrega,
        Boolean permiteRecuperacao
) {}
