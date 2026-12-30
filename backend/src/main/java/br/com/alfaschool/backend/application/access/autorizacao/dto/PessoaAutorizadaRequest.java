package br.com.alfaschool.backend.application.access.autorizacao.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * As tres permissoes chegam separadas e sem default implicito no request.
 * Quando nulas o service aplica o default do schema (podeRetirar=true,
 * as outras duas false) — jamais copia uma da outra.
 */
public record PessoaAutorizadaRequest(
        UUID responsavelId,
        @NotBlank @Size(max = 120) String nome,
        @Size(max = 40) String parentesco,
        @Size(max = 14) String cpf,
        @Size(max = 20) String rg,
        @Size(max = 20) String telefone,
        @Email @Size(max = 160) String email,
        /**
         * Foto nova em data-URI/base64. Nula preserva a atual; em branco remove.
         * A chave de storage nao entra mais pelo corpo: com ela bastava enviar a
         * chave da foto de outra escola para receber de volta uma URL assinada.
         */
        String foto,
        String observacoes,
        Boolean podeRetirar,
        Boolean podeAcessarPortal,
        Boolean recebeNotificacao,
        Boolean ativo
) {
}
