package br.com.alfaschool.backend.application.financeiro.dto;

import br.com.alfaschool.backend.domain.financeiro.Cobranca;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * @param status   o que esta gravado: pendente, pago ou cancelado
 * @param situacao o que a pessoa ve: a_vencer, vencido, pago ou cancelado —
 *                 "vencido" depende da data de hoje, por isso nao e' gravado
 */
public record CobrancaResponse(
        UUID id, UUID tenantId,
        UUID contratoId, UUID alunoId, String alunoNome,
        BigDecimal valor, String descricao,
        LocalDate vencimento, LocalDate dataPagamento,
        String status, String situacao, String competencia,
        String cancelamentoMotivo, String estornoMotivo, LocalDate estornoPagamentoEm,
        Instant createdAt, Instant updatedAt
) {
    public static CobrancaResponse from(Cobranca c, String alunoNome, LocalDate hoje) {
        String situacao = !"pendente".equals(c.getStatus()) ? c.getStatus()
                : c.getVencimento().isBefore(hoje) ? "vencido" : "a_vencer";
        return new CobrancaResponse(
                c.getId(), c.getTenantId(),
                c.getContratoId(), c.getAlunoId(), alunoNome,
                c.getValor(), c.getDescricao(),
                c.getVencimento(), c.getDataPagamento(),
                c.getStatus(), situacao, c.getCompetencia(),
                c.getCancelamentoMotivo(), c.getEstornoMotivo(), c.getEstornoPagamentoEm(),
                c.getCreatedAt(), c.getUpdatedAt()
        );
    }
}
