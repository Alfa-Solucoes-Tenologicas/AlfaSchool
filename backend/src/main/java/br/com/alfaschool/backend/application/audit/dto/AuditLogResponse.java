package br.com.alfaschool.backend.application.audit.dto;

import br.com.alfaschool.backend.domain.shared.AuditLog;

import java.time.Instant;
import java.util.UUID;

/**
 * Uma linha da trilha. Traz nome e e-mail de quem fez porque a tela responde
 * "quem mexeu nisto?" — um UUID nao responde.
 */
public record AuditLogResponse(
    UUID id, UUID userId, String usuarioNome, String usuarioEmail,
    String action, String entity, UUID entityId, Instant timestamp, String ipAddress
) {
    public static AuditLogResponse from(AuditLog log, String usuarioNome, String usuarioEmail) {
        return new AuditLogResponse(
            log.getId(), log.getUserId(), usuarioNome, usuarioEmail,
            log.getAction(), log.getEntity(), log.getEntityId(),
            log.getTimestamp(), log.getIpAddress()
        );
    }
}
