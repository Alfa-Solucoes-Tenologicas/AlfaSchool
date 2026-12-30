package br.com.alfaschool.backend.application.access.portal.dto;

import java.time.Instant;
import java.time.LocalDate;

public record PortalPermanenciaDia(
        LocalDate data,
        Instant entrada,
        Instant saida,
        Integer permanenciaMinutos,
        Integer jornadaContratadaMinutos,
        Double percentualCumprido,
        Integer excedenteMinutos,
        /** ABERTA, FECHADA, AJUSTADA ou INCONSISTENTE (fora dos totais). */
        String status
) {
}
