package br.com.alfaschool.backend.application.access.portal.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

/** Contratos da tela que da' a uma familia o acesso ao portal. */
public final class PortalVinculoDtos {

    private PortalVinculoDtos() {
    }

    /**
     * Um responsavel e a situacao do acesso dele. {@code emailRepetido} conta
     * quantos cadastros usam o mesmo e-mail: com mais de um, o portal so'
     * abre depois de vinculado aqui.
     */
    public record AcessoResponsavel(
            UUID responsavelId,
            String nome,
            String email,
            String alunos,
            UUID userId,
            String userNome,
            String userEmail,
            boolean userAtivo,
            boolean podeAcessarPortal,
            Instant ultimoLogin,
            boolean emailRepetido
    ) {
    }

    public record CriarAcessoRequest(
            @NotNull(message = "Informe o responsável") UUID responsavelId,
            /** Nulo usa o e-mail do cadastro do responsavel. */
            @Email(message = "E-mail inválido") @Size(max = 160) String email
    ) {
    }

    /** A senha provisoria existe so' nesta resposta: no banco fica o hash. */
    public record AcessoCriadoResponse(UUID responsavelId, UUID userId, String email, String senhaProvisoria) {
    }
}
