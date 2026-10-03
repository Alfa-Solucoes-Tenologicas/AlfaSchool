package br.com.alfaschool.backend.application.matricula.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

public record MatriculaRequest(
    @NotNull(message = "Informe o aluno") UUID alunoId,
    @NotNull(message = "Informe a turma") UUID turmaId,
    LocalDate dataMatricula,
    LocalDate dataConclusao,
    String obs,

    // Os quatro valores que a tela de Matriculas oferece (TIPOS_MATRICULA).
    @Pattern(regexp = "^$|^(regular|transferencia|rematricula|especial)$",
            message = "Tipo deve ser regular, transferência, rematrícula ou especial")
    @Size(max = 30, message = "Tipo deve ter no máximo 30 caracteres") String tipo,

    // Sem @Pattern de proposito: nao existe no sistema um vocabulario definido
    // para status academico. A tela nao oferece o campo e o banco so' tem
    // "cursando". Travar numa lista aqui seria inventar a regra.
    @Size(max = 30, message = "Status acadêmico deve ter no máximo 30 caracteres") String statusAcademico,

    @DecimalMin(value = "0.0", message = "Desconto não pode ser negativo")
    @DecimalMax(value = "100.0", message = "Desconto não pode passar de 100%") BigDecimal desconto,
    UUID unitId
) {}
