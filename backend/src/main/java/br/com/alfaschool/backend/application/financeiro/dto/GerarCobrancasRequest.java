package br.com.alfaschool.backend.application.financeiro.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record GerarCobrancasRequest(
        @NotBlank(message = "Competência é obrigatória")
        @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "Competência deve estar no formato AAAA-MM") String competencia
) {}
