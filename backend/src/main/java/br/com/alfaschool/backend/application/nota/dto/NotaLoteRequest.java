package br.com.alfaschool.backend.application.nota.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Notas de uma avaliacao para varios alunos: ou grava tudo, ou nada. */
public record NotaLoteRequest(
        @NotNull(message = "Avaliação é obrigatória") UUID avaliacaoId,
        @NotEmpty(message = "Informe ao menos uma nota") List<@Valid @NotNull Item> notas
) {
    public record Item(
            @NotNull(message = "Aluno é obrigatório") UUID alunoId,
            @DecimalMin(value = "0.0", message = "Nota mínima é 0")
            @Digits(integer = 3, fraction = 2, message = "Nota aceita até 2 casas decimais")
            BigDecimal nota,
            @DecimalMin(value = "0.0", message = "Nota de recuperação mínima é 0")
            @Digits(integer = 3, fraction = 2, message = "Nota de recuperação aceita até 2 casas decimais")
            BigDecimal notaRecuperacao,
            @Size(max = 255, message = "Observação deve ter no máximo 255 caracteres")
            String obs
    ) {}
}
