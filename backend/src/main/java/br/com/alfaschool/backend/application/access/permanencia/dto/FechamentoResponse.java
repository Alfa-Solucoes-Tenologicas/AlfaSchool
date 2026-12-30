package br.com.alfaschool.backend.application.access.permanencia.dto;

import br.com.alfaschool.backend.domain.access.permanencia.AccFechamento;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

public record FechamentoResponse(
        UUID id,
        UUID unitId,
        String competencia,
        LocalDate dataInicio,
        LocalDate dataFim,
        String status,
        UUID fechadoPor,
        Instant fechadoEm,
        int presencasAfetadas,
        String unitNome,
        String fechadoPorNome,
        Instant reabertoEm,
        String reabertoPorNome,
        String motivoReabertura
) {
    public static FechamentoResponse from(AccFechamento f, int presencasAfetadas,
                                          Map<UUID, String> unidades, Map<UUID, String> usuarios) {
        return new FechamentoResponse(f.getId(), f.getUnitId(), f.getCompetencia(), f.getDataInicio(),
                f.getDataFim(), f.getStatus(), f.getFechadoPor(), f.getFechadoEm(), presencasAfetadas,
                f.getUnitId() == null ? null : unidades.get(f.getUnitId()),
                f.getFechadoPor() == null ? null : usuarios.get(f.getFechadoPor()),
                f.getReabertoEm(),
                f.getReabertoPor() == null ? null : usuarios.get(f.getReabertoPor()),
                f.getMotivoReabertura());
    }
}
