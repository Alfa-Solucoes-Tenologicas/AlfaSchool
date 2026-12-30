package br.com.alfaschool.backend.application.access.biometria;

import br.com.alfaschool.backend.application.access.biometria.dto.FaceEquipamentoDto;
import br.com.alfaschool.backend.application.access.biometria.dto.FaceResumoDto;
import br.com.alfaschool.backend.domain.access.shared.TitularTipo;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Leituras da tela de biometria, com o nome do titular e do equipamento
 * resolvidos em uma consulta so'. Nao devolve chave de foto: a imagem vai como
 * endereco assinado e com prazo.
 */
@Component
public class FaceConsultaJdbc {

    public enum Situacao { VALIDA, SEM_CONSENTIMENTO, REVOGADA }

    private static final String DE = """
              FROM acc_faces f
              LEFT JOIN alunos al ON f.titular_tipo = 'ALUNO'
                   AND al.id = f.titular_id AND al.tenant_id = f.tenant_id
              LEFT JOIN responsaveis re ON f.titular_tipo = 'RESPONSAVEL'
                   AND re.id = f.titular_id AND re.tenant_id = f.tenant_id
              LEFT JOIN acc_pessoas_autorizadas pa ON f.titular_tipo = 'AUTORIZADA'
                   AND pa.id = f.titular_id AND pa.tenant_id = f.tenant_id
              LEFT JOIN users us ON f.titular_tipo = 'COLABORADOR'
                   AND us.id = f.titular_id AND us.tenant_id = f.tenant_id
             WHERE f.tenant_id = ? AND f.deleted = FALSE
            """;
    private static final String NOME = "COALESCE(al.nome, re.nome, pa.nome, us.name)";

    private final JdbcTemplate jdbc;
    private final FotoUrlAssinada fotoUrl;

    public FaceConsultaJdbc(JdbcTemplate jdbc, FotoUrlAssinada fotoUrl) {
        this.jdbc = jdbc;
        this.fotoUrl = fotoUrl;
    }

    public Page<FaceResumoDto> listar(UUID tenantId, TitularTipo tipo, String q, Situacao situacao,
                                      Pageable pageable) {
        StringBuilder where = new StringBuilder(DE);
        List<Object> args = new ArrayList<>();
        args.add(tenantId.toString());
        if (tipo != null) {
            where.append(" AND f.titular_tipo = ? ");
            args.add(tipo.name());
        }
        if (q != null && !q.isBlank()) {
            where.append(" AND ").append(NOME).append(" LIKE ? ");
            args.add("%" + q.trim() + "%");
        }
        if (situacao != null) {
            where.append(switch (situacao) {
                case VALIDA -> " AND f.consentimento_obtido = TRUE AND f.consentimento_revogado_em IS NULL "
                        + "AND f.base_legal IS NOT NULL AND f.base_legal <> '' ";
                case SEM_CONSENTIMENTO -> " AND f.consentimento_revogado_em IS NULL "
                        + "AND (f.consentimento_obtido = FALSE OR f.base_legal IS NULL OR f.base_legal = '') ";
                case REVOGADA -> " AND f.consentimento_revogado_em IS NOT NULL ";
            });
        }
        Long total = jdbc.queryForObject("SELECT COUNT(*) " + where, Long.class, args.toArray());
        if (total == null || total == 0L) {
            return new PageImpl<>(List.of(), pageable, 0);
        }
        String sql = "SELECT f.*, " + NOME + " AS titular_nome, "
                + contar("s.status = 'ACEITA'") + " AS aceitos, "
                + contar("s.status IN ('PENDENTE', 'ENVIADA')") + " AS pendentes, "
                + contar("s.status = 'RECUSADA'") + " AS recusados, "
                + contar("(s.codigo_erro = 'REVOGACAO_FALHOU' OR s.status = 'REMOCAO_PENDENTE')") + " AS remocoes "
                + where + " ORDER BY titular_nome, f.id LIMIT ? OFFSET ?";
        args.add(pageable.getPageSize());
        args.add(pageable.getOffset());
        return new PageImpl<>(jdbc.query(sql, (rs, i) -> resumo(rs), args.toArray()), pageable, total);
    }

    private static String contar(String condicao) {
        return "(SELECT COUNT(*) FROM acc_face_sync s WHERE s.face_id = f.id AND s.tenant_id = f.tenant_id AND "
                + condicao + ")";
    }

    /**
     * Todos os leitores da escola, inclusive os que nunca receberam o rosto, e
     * os ja excluidos do cadastro que ainda o tem: e' la' que ele fica esquecido.
     */
    public List<FaceEquipamentoDto> equipamentos(UUID tenantId, UUID faceId) {
        return jdbc.query("""
                SELECT d.id, d.nome, d.ativo, d.deleted, d.modo_sync,
                       s.status, s.codigo_erro, s.detalhe, s.tentativas, s.sincronizado_em
                  FROM dispositivos d
                  LEFT JOIN acc_face_sync s
                         ON s.dispositivo_id = d.id AND s.tenant_id = d.tenant_id AND s.face_id = ?
                 WHERE d.tenant_id = ?
                   AND (d.deleted = FALSE OR (s.id IS NOT NULL AND s.status <> 'REMOVIDA'))
                 ORDER BY d.nome
                """, (rs, i) -> new FaceEquipamentoDto(
                        UUID.fromString(rs.getString("id")),
                        rs.getString("nome"),
                        rs.getBoolean("ativo") && !rs.getBoolean("deleted"),
                        rs.getString("modo_sync"),
                        rs.getString("status"),
                        rs.getString("codigo_erro"),
                        rs.getString("detalhe"),
                        rs.getInt("tentativas"),
                        instante(rs, "sincronizado_em")),
                faceId.toString(), tenantId.toString());
    }

    private FaceResumoDto resumo(ResultSet rs) throws SQLException {
        return new FaceResumoDto(
                UUID.fromString(rs.getString("id")),
                TitularTipo.valueOf(rs.getString("titular_tipo")),
                UUID.fromString(rs.getString("titular_id")),
                rs.getString("titular_nome"),
                fotoUrl.emitir(rs.getString("foto_key")),
                rs.getString("base_legal"),
                rs.getBoolean("consentimento_obtido"),
                instante(rs, "consentimento_em"),
                rs.getString("consentimento_versao"),
                rs.getString("consentimento_origem"),
                rs.getString("consentimento_por"),
                instante(rs, "consentimento_revogado_em"),
                rs.getString("consentimento_revogado_motivo"),
                rs.getBoolean("ativo"),
                rs.getInt("aceitos"),
                rs.getInt("pendentes"),
                rs.getInt("recusados"),
                rs.getInt("remocoes"),
                instante(rs, "updated_at"));
    }

    private static Instant instante(ResultSet rs, String coluna) throws SQLException {
        Timestamp ts = rs.getTimestamp(coluna);
        return ts == null ? null : ts.toInstant();
    }
}
