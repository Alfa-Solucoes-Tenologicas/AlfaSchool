package br.com.alfaschool.backend.application.access.permanencia.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Reabrir muda valor que ja pode ter ido para fatura: sem motivo, nao reabre. */
public record ReaberturaRequest(
        @NotBlank(message = "Informe o motivo da reabertura")
        @Size(min = 5, max = 255, message = "O motivo deve ter de 5 a 255 caracteres")
        String motivo
) {
}
