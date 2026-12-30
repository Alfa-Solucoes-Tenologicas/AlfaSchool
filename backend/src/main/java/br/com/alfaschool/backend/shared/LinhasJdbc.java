package br.com.alfaschool.backend.shared;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

/**
 * Conserta o horario das consultas que devolvem {@code Map} direto do JDBC.
 *
 * <p>O driver entrega DATETIME como {@code LocalDateTime}, sem fuso. Os dados
 * sao gravados em UTC, entao o JSON saia "15:00" sem o "Z" e a tela mostrava
 * 15:00 para uma saida que aconteceu ao meio-dia. Nas entidades isso nao
 * ocorre porque o campo e' {@code Instant}.
 */
public final class LinhasJdbc {

    private LinhasJdbc() {
    }

    /** Troca, no lugar, cada DATETIME pelo instante correspondente. DATE e TIME ficam como estao. */
    public static List<Map<String, Object>> comInstantes(List<Map<String, Object>> linhas) {
        linhas.forEach(l -> l.replaceAll((coluna, valor) -> instante(valor)));
        return linhas;
    }

    private static Object instante(Object valor) {
        if (valor instanceof LocalDateTime ldt) {
            return ldt.toInstant(ZoneOffset.UTC);
        }
        return valor instanceof Timestamp ts ? Instant.ofEpochMilli(ts.getTime()) : valor;
    }
}
