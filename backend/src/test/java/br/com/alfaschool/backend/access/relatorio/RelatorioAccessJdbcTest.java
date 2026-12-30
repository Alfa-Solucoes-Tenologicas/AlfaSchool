package br.com.alfaschool.backend.access.relatorio;

import br.com.alfaschool.backend.application.access.relatorio.RelatorioAccessJdbc;
import br.com.alfaschool.backend.shared.LinhasJdbc;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RelatorioAccessJdbcTest {

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final RelatorioAccessJdbc relatorios = new RelatorioAccessJdbc(jdbc);
    private final LocalDate dia = LocalDate.of(2026, 9, 18);

    @Test
    @DisplayName("horario do banco sai como instante UTC, nao como hora local")
    void horarioSaiComFuso() {
        Map<String, Object> linha = new HashMap<>();
        linha.put("dataHora", LocalDateTime.of(2026, 9, 18, 15, 0));
        linha.put("nome", null);

        LinhasJdbc.comInstantes(List.of(linha));

        assertThat(linha.get("dataHora")).isEqualTo(Instant.parse("2026-09-18T15:00:00Z"));
        assertThat(linha).containsEntry("nome", null);
    }

    @Test
    @DisplayName("o dia do filtro e' o da escola, nao o de UTC")
    void diaDaEscola() {
        when(jdbc.queryForList(any(String.class), any(Object[].class))).thenReturn(List.of());
        relatorios.retiradas(UUID.randomUUID(), new RelatorioAccessJdbc.Filtros(dia, dia, null, null, null));

        ArgumentCaptor<Object[]> args = ArgumentCaptor.forClass(Object[].class);
        verify(jdbc).queryForList(any(String.class), args.capture());
        assertThat(args.getAllValues().toString() + java.util.Arrays.deepToString(args.getAllValues().toArray()))
                .contains(Timestamp.from(Instant.parse("2026-09-18T03:00:00Z")).toString())
                .contains(Timestamp.from(Instant.parse("2026-09-19T03:00:00Z")).toString());
    }

    @Test
    @DisplayName("dia inconsistente fica fora dos totais de permanencia")
    void inconsistenteForaDoTotal() {
        when(jdbc.queryForList(any(String.class), any(Object[].class))).thenReturn(List.of());
        relatorios.permanencia(UUID.randomUUID(), new RelatorioAccessJdbc.Filtros(dia, dia, null, null, null));

        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(sql.capture(), any(Object[].class));
        for (String coluna : List.of("minutos_permanencia", "minutos_previstos", "minutos_excedente")) {
            assertThat(sql.getValue())
                    .contains("CASE WHEN pr.status <> 'INCONSISTENTE' THEN pr." + coluna)
                    .doesNotContain("SUM(pr." + coluna);
        }
    }
}
