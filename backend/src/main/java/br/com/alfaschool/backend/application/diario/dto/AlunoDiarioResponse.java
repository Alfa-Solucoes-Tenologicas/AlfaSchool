package br.com.alfaschool.backend.application.diario.dto;

import java.util.UUID;

/** Uma linha da lista da turma no diario: o suficiente para chamar e lancar nota. */
public record AlunoDiarioResponse(
        UUID matriculaId,
        UUID alunoId,
        String nome,
        String numeroMatricula
) {}
