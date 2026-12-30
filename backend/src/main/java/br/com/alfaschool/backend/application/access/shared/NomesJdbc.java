package br.com.alfaschool.backend.application.access.shared;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Troca id por nome, em lote, para as respostas do modulo de acesso.
 *
 * Uma tela que mostra "quem fez" com um UUID nao informa ninguem, e uma
 * consulta por linha multiplicaria o custo da lista. O tenant entra em toda
 * consulta: id de outra escola volta sem nome, nunca com o nome alheio.
 */
@Component
public class NomesJdbc {

    private final JdbcTemplate jdbc;

    public NomesJdbc(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<UUID, String> usuarios(UUID tenantId, Collection<UUID> ids) {
        return buscar("users", "name", tenantId, ids);
    }

    public Map<UUID, String> unidades(UUID tenantId, Collection<UUID> ids) {
        return buscar("units", "name", tenantId, ids);
    }

    public Map<UUID, String> alunos(UUID tenantId, Collection<UUID> ids) {
        return buscar("alunos", "nome", tenantId, ids);
    }

    public Map<UUID, String> responsaveis(UUID tenantId, Collection<UUID> ids) {
        return buscar("responsaveis", "nome", tenantId, ids);
    }

    public Map<UUID, String> pessoasAutorizadas(UUID tenantId, Collection<UUID> ids) {
        return buscar("acc_pessoas_autorizadas", "nome", tenantId, ids);
    }

    public Map<UUID, String> dispositivos(UUID tenantId, Collection<UUID> ids) {
        return buscar("dispositivos", "nome", tenantId, ids);
    }

    /** Tabela e coluna sao literais desta classe; nada disso vem de fora. */
    /** Turma da matricula ativa de cada aluno. */
    public Map<UUID, String> turmaDosAlunos(UUID tenantId, Collection<UUID> alunoIds) {
        List<String> chaves = alunoIds == null ? List.of()
                : alunoIds.stream().filter(Objects::nonNull).distinct().map(UUID::toString).toList();
        if (tenantId == null || chaves.isEmpty()) {
            return Map.of();
        }
        String sql = "SELECT m.aluno_id AS id, t.nome AS nome FROM matriculas m "
                + "JOIN turmas t ON t.id = m.turma_id AND t.deleted = FALSE "
                + "WHERE m.tenant_id = ? AND m.deleted = FALSE AND m.status = 'ativa' AND m.aluno_id IN ("
                + String.join(",", Collections.nCopies(chaves.size(), "?")) + ")";
        Object[] args = new Object[chaves.size() + 1];
        args[0] = tenantId.toString();
        for (int i = 0; i < chaves.size(); i++) {
            args[i + 1] = chaves.get(i);
        }
        Map<UUID, String> turmas = new HashMap<>();
        jdbc.query(sql, rs -> {
            turmas.put(UUID.fromString(rs.getString("id")), rs.getString("nome"));
        }, args);
        return turmas;
    }

    private Map<UUID, String> buscar(String tabela, String coluna, UUID tenantId, Collection<UUID> ids) {
        List<String> chaves = ids == null ? List.of()
                : ids.stream().filter(Objects::nonNull).distinct().map(UUID::toString).toList();
        if (tenantId == null || chaves.isEmpty()) {
            return Map.of();
        }
        String sql = "SELECT id, " + coluna + " AS nome FROM " + tabela + " WHERE tenant_id = ? AND id IN ("
                + String.join(",", Collections.nCopies(chaves.size(), "?")) + ")";
        Object[] args = new Object[chaves.size() + 1];
        args[0] = tenantId.toString();
        for (int i = 0; i < chaves.size(); i++) {
            args[i + 1] = chaves.get(i);
        }
        Map<UUID, String> nomes = new HashMap<>();
        jdbc.query(sql, rs -> {
            nomes.put(UUID.fromString(rs.getString("id")), rs.getString("nome"));
        }, args);
        return nomes;
    }
}
