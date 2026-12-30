package br.com.alfaschool.backend.application.disciplina.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * As faixas acompanham {@code CursoRequest} de proposito: as duas telas sao
 * gemeas, e a disciplina aceitava carga horaria negativa enquanto o curso
 * recusava. Validacao diferente para o mesmo campo faz a secretaria achar que
 * errou a tela, nao o valor.
 */
public record DisciplinaRequest(
        // 120, nao 255: a coluna e' varchar(120). O limite de 255 que estava
        // aqui deixava passar o nome longo para o banco recusar depois.
        @NotBlank(message = "Nome é obrigatório")
        @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres")
        String nome,

        @Size(max = 20, message = "Código deve ter no máximo 20 caracteres") String codigo,

        @Min(value = 1, message = "Carga horária deve ser maior que zero")
        Integer cargaHoraria,

        String descricao,
        UUID cursoId,

        @Size(max = 30, message = "Tipo deve ter no máximo 30 caracteres") String tipo,

        @DecimalMin(value = "0.0", message = "Nota máxima não pode ser negativa")
        @DecimalMax(value = "100.0", message = "Nota máxima não pode passar de 100") BigDecimal notaMaxima,

        @DecimalMin(value = "0.0", message = "Peso não pode ser negativo")
        @DecimalMax(value = "999.99", message = "Peso deve ser até 999,99") BigDecimal peso,

        Boolean permiteRecuperacao,

        @Size(max = 30, message = "Tipo de avaliação deve ter no máximo 30 caracteres") String tipoAvaliacao,

        Boolean ativa
) {}
