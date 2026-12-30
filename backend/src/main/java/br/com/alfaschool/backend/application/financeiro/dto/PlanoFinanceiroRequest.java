package br.com.alfaschool.backend.application.financeiro.dto;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * @param valor         valor de CADA cobranca emitida, nunca o total do contrato
 * @param periodicidade de quanto em quanto tempo a cobranca se repete — ver
 *                      FinanceiroService.vencimentoNaCompetencia
 */
public record PlanoFinanceiroRequest(
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres") String nome,
        @NotNull(message = "Valor é obrigatório")
        @Positive(message = "Valor deve ser positivo")
        @Digits(integer = 8, fraction = 2, message = "Valor deve ter no máximo 8 dígitos e 2 casas decimais") BigDecimal valor,
        // "único" com acento e' o que a tela antiga mandava; o service grava "unico".
        @Pattern(regexp = "mensal|trimestral|semestral|anual|unico|único",
                message = "Periodicidade deve ser mensal, trimestral, semestral, anual ou unico") String periodicidade,
        @Size(max = 2000, message = "Descrição deve ter no máximo 2000 caracteres") String descricao,
        Boolean ativo
) {}
