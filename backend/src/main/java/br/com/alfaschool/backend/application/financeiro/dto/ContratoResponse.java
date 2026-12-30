package br.com.alfaschool.backend.application.financeiro.dto;

import br.com.alfaschool.backend.domain.financeiro.Contrato;
import br.com.alfaschool.backend.domain.financeiro.PlanoFinanceiro;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record ContratoResponse(
        UUID id, UUID tenantId,
        UUID alunoId, String alunoNome,
        UUID responsavelId, String responsavelNome,
        UUID planoId, String planoNome, BigDecimal planoValor, String planoPeriodicidade,
        UUID matriculaId,
        LocalDate dataInicio, LocalDate dataFim,
        String status, String obs,
        Instant createdAt, Instant updatedAt
) {
    /** {@code plano} pode vir nulo em contrato antigo cujo plano nao e' desta escola. */
    public static ContratoResponse from(Contrato c, String alunoNome, String responsavelNome, PlanoFinanceiro plano) {
        return new ContratoResponse(
                c.getId(), c.getTenantId(),
                c.getAlunoId(), alunoNome,
                c.getResponsavelId(), responsavelNome,
                c.getPlanoId(),
                plano == null ? null : plano.getNome(),
                plano == null ? null : plano.getValor(),
                plano == null ? null : plano.getPeriodicidade(),
                c.getMatriculaId(),
                c.getDataInicio(), c.getDataFim(),
                c.getStatus(), c.getObs(),
                c.getCreatedAt(), c.getUpdatedAt()
        );
    }
}
