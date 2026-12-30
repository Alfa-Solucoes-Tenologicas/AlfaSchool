package br.com.alfaschool.backend.application.financeiro.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

public record ContratoRequest(
        @NotNull(message = "Aluno é obrigatório") UUID alunoId,
        UUID responsavelId,
        @NotNull(message = "Plano é obrigatório") UUID planoId,
        UUID matriculaId,
        @NotNull(message = "Data de início é obrigatória") LocalDate dataInicio,
        LocalDate dataFim,
        @Size(max = 2000, message = "Observações devem ter no máximo 2000 caracteres") String obs
) {}
