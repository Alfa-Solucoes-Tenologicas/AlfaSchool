package br.com.alfaschool.backend.application.access.retirada.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Cancelar e negar exigem motivo: sem ele a fila vira caixa-preta. */
public record MotivoRequest(
        @NotBlank(message = "Informe o motivo")
        @Size(max = 255, message = "O motivo deve ter no maximo 255 caracteres") String motivo
) {
}
