package br.com.alfaschool.backend.application.role.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateRoleRequest(
        @NotBlank(message = "Informe o nome do perfil")
        @Size(max = 60, message = "O nome do perfil pode ter até 60 caracteres")
        String name,

        String description
) {
}
