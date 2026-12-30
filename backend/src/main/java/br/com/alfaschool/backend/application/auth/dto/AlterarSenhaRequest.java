package br.com.alfaschool.backend.application.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Mesma regua do cadastro de usuario: 8 a 72 (limite do BCrypt). */
public record AlterarSenhaRequest(
        @NotBlank(message = "Informe a senha atual") String senhaAtual,
        @NotBlank(message = "Informe a nova senha")
        @Size(min = 8, max = 72, message = "A nova senha precisa ter ao menos 8 caracteres") String novaSenha
) {
}
