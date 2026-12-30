package br.com.alfaschool.backend.application.access.retirada.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * Coordenacao abrindo retirada sem leitura biometrica.
 *
 * O motivo e' obrigatorio porque toda retirada manual gera ocorrencia de
 * auditoria: e' o caminho que contorna o controle, e contornar o controle
 * sem justificativa e' o que se quer impedir.
 */
public record RetiradaManualRequest(
        @NotNull(message = "Informe o aluno") UUID alunoId,
        UUID unitId,
        UUID portariaId,
        /** Quando quem retira ja' esta' cadastrado, vem o id; senao, so' o nome. */
        UUID pessoaAutorizadaId,
        @Size(max = 160, message = "O nome deve ter no maximo 160 caracteres") String retiradoPorNome,
        @Size(max = 40, message = "O documento deve ter no maximo 40 caracteres") String retiradoPorDocumento,
        @NotBlank(message = "Informe o motivo da retirada manual")
        @Size(max = 255, message = "O motivo deve ter no maximo 255 caracteres") String motivo,
        @Size(max = 1000, message = "A observacao deve ter no maximo 1000 caracteres") String observacao
) {
}
