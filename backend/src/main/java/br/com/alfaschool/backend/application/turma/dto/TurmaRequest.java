package br.com.alfaschool.backend.application.turma.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record TurmaRequest(
    @NotNull(message = "Informe o curso da turma") UUID cursoId,
    @NotBlank(message = "Informe o nome da turma") @Size(max = 80, message = "Nome deve ter no máximo 80 caracteres") String nome,
    @Size(max = 20, message = "Código deve ter no máximo 20 caracteres") String codigo,

    // Faixa estreita de proposito: ano letivo e' usado para agrupar boletim e
    // matricula. "99999" entrava no cadastro e sumia de qualquer filtro por ano.
    @NotNull(message = "Informe o ano letivo")
    @Min(value = 2000, message = "Ano letivo deve ser a partir de 2000")
    @Max(value = 2100, message = "Ano letivo deve ser até 2100")
    Integer anoLetivo,

    // Valor canonico, minusculo e sem acento — o mesmo que o banco ja guarda e
    // que o backend assume como padrao. A tela traduz para "Manha", "Tarde"...
    @Pattern(regexp = "^$|^(manha|tarde|noite|integral)$",
            message = "Turno deve ser manha, tarde, noite ou integral")
    String turno,

    @Size(max = 120, message = "Professor responsável deve ter no máximo 120 caracteres") String professorResponsavel,

    @Min(value = 1, message = "A capacidade da turma deve ser de pelo menos 1 aluno")
    @Max(value = 1000, message = "A capacidade da turma não pode passar de 1000 alunos")
    Integer capacidadeMaxima,

    LocalDate dataInicio,
    LocalDate dataFim,

    @Pattern(regexp = "^$|^(planejada|em_andamento|encerrada|suspensa)$",
            message = "Status deve ser planejada, em_andamento, encerrada ou suspensa")
    String status,

    UUID unitId,
    Boolean ativa
) {}
