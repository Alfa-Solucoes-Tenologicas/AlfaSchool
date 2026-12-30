package br.com.alfaschool.backend.application.financeiro.dto;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Cobranca fora de contrato: matricula, material, passeio, hora excedente. */
public record CobrancaAvulsaRequest(
        @NotNull(message = "Aluno é obrigatório") UUID alunoId,
        @NotBlank(message = "Descrição é obrigatória")
        @Size(max = 160, message = "Descrição deve ter no máximo 160 caracteres") String descricao,
        @NotNull(message = "Valor é obrigatório")
        @Positive(message = "Valor deve ser positivo")
        @Digits(integer = 8, fraction = 2, message = "Valor deve ter no máximo 8 dígitos e 2 casas decimais") BigDecimal valor,
        @NotNull(message = "Vencimento é obrigatório") LocalDate vencimento
) {}
