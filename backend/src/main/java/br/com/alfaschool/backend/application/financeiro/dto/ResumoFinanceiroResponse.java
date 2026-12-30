package br.com.alfaschool.backend.application.financeiro.dto;

import java.math.BigDecimal;

/** {@code quantidadeVencida} e' o mesmo numero de "Inadimplencias" do dashboard. */
public record ResumoFinanceiroResponse(
        BigDecimal aVencer, long quantidadeAVencer,
        BigDecimal vencido, long quantidadeVencida,
        BigDecimal recebidoNoMes, long quantidadeRecebidaNoMes
) {}
