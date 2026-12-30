package br.com.alfaschool.backend.application.diario.dto;

import br.com.alfaschool.backend.domain.diario.TipoEnsino;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record RegraAprovacaoRequest(
        @NotNull(message = "Tipo de ensino é obrigatório") TipoEnsino tipoEnsino,
        Boolean usaNotaNumerica,
        Boolean usaConceito,
        Boolean usaAvaliacaoDescritiva,
        @DecimalMin(value = "0.0", message = "Nota mínima não pode ser negativa")
        @DecimalMax(value = "10.0", message = "Nota mínima não pode passar de 10") BigDecimal notaMinimaAprovacao,
        @DecimalMin(value = "0.0", message = "Frequência mínima não pode ser negativa")
        @DecimalMax(value = "100.0", message = "Frequência mínima não pode passar de 100%") BigDecimal frequenciaMinimaAprovacao,
        Boolean permiteRecuperacao,
        Boolean calculaMediaAritmetica,
        Boolean calculaMediaPonderada,
        Boolean exigeProjetoFinal,
        Boolean aprovacaoPorDisciplina,
        Boolean aprovacaoPorModulo,
        @Size(max = 50, message = "A lista de conceitos deve ter no máximo 50 caracteres") String conceitosPossiveis,
        String conceitoMinimoAprovacao
) {}
