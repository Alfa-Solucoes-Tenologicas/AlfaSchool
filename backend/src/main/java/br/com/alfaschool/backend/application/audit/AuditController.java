package br.com.alfaschool.backend.application.audit;

import br.com.alfaschool.backend.application.audit.dto.AuditLogResponse;
import br.com.alfaschool.backend.domain.shared.AuditLog;
import br.com.alfaschool.backend.domain.user.UserAccount;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AuditLogRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UserRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import br.com.alfaschool.backend.shared.web.Paginacao;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/auditoria")
public class AuditController {

    private static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");

    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    public AuditController(AuditLogRepository auditLogRepository, UserRepository userRepository) {
        this.auditLogRepository = auditLogRepository;
        this.userRepository = userRepository;
    }

    @GetMapping
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_AUDITORIA_VER')")
    public ResponseEntity<ApiResponse<Page<AuditLogResponse>>> list(
            @RequestParam(required = false) String modulo,
            @RequestParam(required = false) String acao,
            @RequestParam(required = false) String usuario,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {

        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }

        Pageable pageable = Paginacao.de(page, size, Sort.by("timestamp").descending());

        // O dia e' o da escola, nao o de Greenwich: em UTC, o que aconteceu
        // depois das 21h aparecia no filtro do dia seguinte.
        Instant from = dateFrom != null ? dateFrom.atStartOfDay(FUSO).toInstant() : null;
        Instant to = dateTo != null ? dateTo.plusDays(1).atStartOfDay(FUSO).toInstant() : null;

        Page<AuditLog> logs = auditLogRepository.findFiltered(tenantId, textoOuNulo(acao), textoOuNulo(modulo),
                textoOuNulo(usuario), from, to, pageable);

        // Uma consulta para a pagina inteira, e nao uma por linha.
        Set<UUID> autores = logs.stream().map(AuditLog::getUserId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<UUID, UserAccount> porId = autores.isEmpty() ? Map.of()
                : userRepository.findAllById(autores).stream()
                        .collect(Collectors.toMap(UserAccount::getId, Function.identity()));

        Page<AuditLogResponse> result = logs.map(log -> {
            UserAccount autor = log.getUserId() == null ? null : porId.get(log.getUserId());
            return AuditLogResponse.from(log, nomeDoAutor(log, autor), autor == null ? null : autor.getEmail());
        });

        return ResponseEntity.ok(ApiResponse.of(200, "Logs de auditoria listados com sucesso", result));
    }

    /** Autor que nao e' desta escola so' pode ser a equipe da plataforma. */
    private static String nomeDoAutor(AuditLog log, UserAccount autor) {
        if (log.getUserId() == null) {
            return "Sistema";
        }
        return autor == null ? "Suporte AlfaSchool" : autor.getName();
    }

    private static String textoOuNulo(String valor) {
        return valor == null || valor.isBlank() ? null : valor.trim();
    }
}
