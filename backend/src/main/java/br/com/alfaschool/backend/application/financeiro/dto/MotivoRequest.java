package br.com.alfaschool.backend.application.financeiro.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Cancelar e estornar mexem em dinheiro: sem motivo escrito, ninguem explica depois. */
public record MotivoRequest(
        @NotBlank(message = "Motivo é obrigatório")
        @Size(min = 5, max = 255, message = "Motivo deve ter entre 5 e 255 caracteres") String motivo
) {}
