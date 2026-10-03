package br.com.alfaschool.backend.application.aluno.dto;

import br.com.alfaschool.backend.shared.validacao.Formatos;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Formato e faixa ficam aqui, nao no service: o Bean Validation devolve todos
 * os campos errados numa resposta so', e o service fica com o que e' regra de
 * negocio (duplicidade de CPF, referencia que pertence a outra escola).
 *
 * O CPF nao leva {@code @Pattern}: ele pode chegar com ou sem mascara, e quem
 * decide se e' valido e' o digito verificador, conferido no service.
 */
public record AlunoRequest(
    @NotBlank(message = "Informe o nome do aluno") @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres") String nome,
    @Size(max = 14, message = "CPF deve ter no máximo 14 caracteres") String cpf,
    @Size(max = 20, message = "RG deve ter no máximo 20 caracteres") String rg,
    @Email(message = "E-mail do aluno inválido") @Size(max = 160, message = "E-mail deve ter no máximo 160 caracteres") String email,
    @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
    @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres") String telefone,
    @PastOrPresent(message = "A data de nascimento não pode estar no futuro") LocalDate dataNascimento,
    @Size(max = 10, message = "Sexo deve ter no máximo 10 caracteres") String sexo,
    @Size(max = 255, message = "Endereço deve ter no máximo 255 caracteres") String endereco,
    @Size(max = 120, message = "Cidade deve ter no máximo 120 caracteres") String cidade,
    @Pattern(regexp = Formatos.UF, message = Formatos.UF_MENSAGEM) String estado,
    @Pattern(regexp = Formatos.CEP, message = Formatos.CEP_MENSAGEM) String cep,
    @Size(max = 120, message = "Nome do responsável deve ter no máximo 120 caracteres") String nomeResponsavel,
    @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
    @Size(max = 20, message = "Telefone do responsável deve ter no máximo 20 caracteres") String telefoneResponsavel,
    @Email(message = "E-mail do responsável inválido") @Size(max = 160, message = "E-mail do responsável deve ter no máximo 160 caracteres") String emailResponsavel,
    String foto,
    String observacoesMedicas,
    UUID unitId,
    Boolean ativo
) {}
