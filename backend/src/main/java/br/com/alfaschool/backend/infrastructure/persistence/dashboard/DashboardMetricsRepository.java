package br.com.alfaschool.backend.infrastructure.persistence.dashboard;

import br.com.alfaschool.backend.domain.dashboard.DashboardSnapshot;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

@Repository
public class DashboardMetricsRepository {

    private static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");

    private final JdbcTemplate jdbcTemplate;

    public DashboardMetricsRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public DashboardSnapshot buildSnapshot(UUID tenantId, UUID unitId) {
        String tid = tenantId.toString();
        LocalDate hoje = LocalDate.now(FUSO);

        long totalStudents = count(
            "SELECT COUNT(*) FROM alunos WHERE tenant_id = ? AND deleted = false AND ativo = true", tid);

        long totalStaff = count(
            "SELECT COUNT(*) FROM professores WHERE tenant_id = ? AND deleted = false", tid);

        long attendanceToday = count(
            "SELECT COUNT(*) FROM frequencias WHERE tenant_id = ? AND data = ? AND presente = true AND deleted = false",
            tid, hoje);

        // Data da escola, nao CURRENT_DATE: o banco roda em UTC, e das 21h a'
        // meia-noite a cobranca que vence hoje ja contava como atrasada aqui
        // e nao na tela Financeiro.
        long overduePayments = count(
            "SELECT COUNT(*) FROM cobrancas WHERE tenant_id = ? AND vencimento < ? AND status = 'pendente' AND deleted = false",
            tid, hoje);

        // Era um zero fixo no codigo: o cartao dizia "0 acessos" com a
        // catraca funcionando. data_hora e' gravada em UTC.
        long accessToday = count(
            "SELECT COUNT(*) FROM acc_eventos WHERE tenant_id = ? AND resultado = 'PERMITIDO' "
                + "AND data_hora >= ? AND data_hora < ?",
            tid, utc(hoje), utc(hoje.plusDays(1)));

        return new DashboardSnapshot(totalStudents, totalStaff, attendanceToday, overduePayments, accessToday);
    }

    private static LocalDateTime utc(LocalDate dia) {
        return LocalDateTime.ofInstant(dia.atStartOfDay(FUSO).toInstant(), ZoneOffset.UTC);
    }

    private long count(String sql, Object... parametros) {
        try {
            Long value = jdbcTemplate.queryForObject(sql, Long.class, parametros);
            return value == null ? 0L : value;
        } catch (DataAccessException e) {
            return 0L;
        }
    }
}
