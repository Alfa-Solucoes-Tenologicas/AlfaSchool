package br.com.alfaschool.backend.application.professor.dto;

import br.com.alfaschool.backend.shared.validacao.Formatos;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record ProfessorRequest(
        UUID unitId,

        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String nome,

        @Size(max = 14, message = "CPF deve ter no máximo 14 caracteres") String cpf,

        @Email(message = "E-mail inválido")
        @Size(max = 160, message = "E-mail deve ter no máximo 160 caracteres") String email,

        @Pattern(regexp = Formatos.TELEFONE, message = Formatos.TELEFONE_MENSAGEM)
        @Size(max = 20, message = "Telefone deve ter no máximo 20 caracteres") String telefone,

        @Size(max = 120, message = "Especialidade deve ter no máximo 120 caracteres") String especialidade,

        @PastOrPresent(message = "A data de nascimento não pode estar no futuro")
        LocalDate dataNascimento,

        // Contratacao futura e' recusada de proposito: professor com data de
        // admissao a frente entra na lista de quem pode lancar nota hoje.
        @PastOrPresent(message = "A data de contratação não pode estar no futuro")
        LocalDate dataContratacao,

        // Mesmos valores que a tela de Professores oferece.
        @Pattern(regexp = "(?i)^(ativo|inativo|licença|licenca)$",
                message = "Status deve ser ativo, inativo ou licença")
        String status
) {}
