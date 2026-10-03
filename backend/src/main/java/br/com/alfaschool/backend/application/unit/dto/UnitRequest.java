package br.com.alfaschool.backend.application.unit.dto;

import br.com.alfaschool.backend.shared.validacao.Formatos;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Os campos estao em ingles porque a tabela {@code units} e' das mais antigas
 * do projeto; renomear mexeria na tela de Escolas e no payload do SaaS. O que
 * faltava era validacao: a unidade aceitava "nao eh email" como e-mail e
 * "zzzzz" como CEP, e e' dela que sai o contato que a escola imprime.
 */
public record UnitRequest(
    @NotBlank(message = "Informe o nome da unidade") @Size(max = 160, message = "Nome deve ter no máximo 160 caracteres") String name,
    @Size(max = 255, message = "Endereço deve ter no máximo 255 caracteres") String address,
    @Size(max = 120, message = "Cidade deve ter no máximo 120 caracteres") String city,
    @Pattern(regexp = Formatos.UF, message = Formatos.UF_MENSAGEM) String state,
    @Pattern(regexp = Formatos.CEP, message = Formatos.CEP_MENSAGEM) String cep,
    @Email(message = "E-mail inválido") @Size(max = 160, message = "E-mail deve ter no máximo 160 caracteres") String email,
    @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
    @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres") String telefone,
    Boolean active
) {}
