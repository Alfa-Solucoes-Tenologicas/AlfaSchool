package br.com.alfaschool.backend.application.responsavel.dto;

import br.com.alfaschool.backend.shared.validacao.Formatos;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Os limites de tamanho acompanham as colunas de {@code responsaveis}. Sem
 * eles o campo longo demais so' era barrado pelo banco, e a mensagem que
 * voltava trazia o nome tecnico da coluna em vez do rotulo do campo — o
 * usuario nao sabia onde mexer.
 */
public record ResponsavelRequest(
        UUID alunoId,

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String nome,

        @Size(max = 14, message = "CPF deve ter no máximo 14 caracteres") String cpf,
        @Size(max = 20, message = "RG deve ter no máximo 20 caracteres") String rg,

        @PastOrPresent(message = "A data de nascimento não pode estar no futuro")
        LocalDate dataNascimento,

        @Size(max = 10, message = "Sexo deve ter no máximo 10 caracteres") String sexo,
        @Size(max = 20, message = "Estado civil deve ter no máximo 20 caracteres") String estadoCivil,
        @Size(max = 100, message = "Profissão deve ter no máximo 100 caracteres") String profissao,
        @Size(max = 120, message = "Empresa deve ter no máximo 120 caracteres") String empresa,

        @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
        @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres") String telefone,

        @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
        @Size(max = 20, message = "Telefone 2 deve ter no máximo 20 caracteres") String telefone2,

        @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
        @Size(max = 20, message = "WhatsApp deve ter no máximo 20 caracteres") String whatsapp,

        @Email(message = "E-mail inválido")
        @Size(max = 160, message = "E-mail deve ter no máximo 160 caracteres") String email,

        @Email(message = "E-mail alternativo inválido")
        @Size(max = 160, message = "E-mail alternativo deve ter no máximo 160 caracteres") String emailAlternativo,

        @Size(max = 255, message = "Logradouro deve ter no máximo 255 caracteres") String logradouro,
        @Size(max = 20, message = "Número deve ter no máximo 20 caracteres") String numeroEndereco,
        @Size(max = 100, message = "Complemento deve ter no máximo 100 caracteres") String complemento,
        @Size(max = 100, message = "Bairro deve ter no máximo 100 caracteres") String bairro,
        @Size(max = 120, message = "Cidade deve ter no máximo 120 caracteres") String cidade,

        @Pattern(regexp = Formatos.UF, message = Formatos.UF_MENSAGEM) String estado,
        @Pattern(regexp = Formatos.CEP, message = Formatos.CEP_MENSAGEM) String cep,

        String foto,
        String observacoes,

        @Size(max = 20, message = "Tipo deve ter no máximo 20 caracteres") String tipo,
        Boolean principal
) {}
