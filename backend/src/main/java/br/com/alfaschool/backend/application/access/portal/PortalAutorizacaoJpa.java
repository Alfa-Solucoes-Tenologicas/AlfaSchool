package br.com.alfaschool.backend.application.access.portal;

import br.com.alfaschool.backend.shared.validacao.CpfUtils;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import br.com.alfaschool.backend.application.access.portal.dto.PortalAutorizacaoResumo;
import br.com.alfaschool.backend.application.access.portal.dto.PortalSolicitacaoAutorizacaoRequest;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Tuple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Autorizacoes de retirada vistas pelo portal, sobre {@code acc_pessoas_autorizadas}
 * e {@code acc_autorizacoes_retirada} (V35).
 *
 * <p>Consultas NATIVAS: essas tabelas sao da fatia de autorizacoes e nao ganham
 * entidade JPA aqui.
 *
 * <h2>A regra mais importante desta classe</h2>
 * {@link #solicitar} NAO LIBERA NADA. Grava com {@code origem = 'PORTAL'} e
 * {@code status = 'PENDENTE'}, e a portaria ignora autorizacao que nao esteja
 * ATIVA. Se o portal pudesse liberar sozinho, uma conta de responsavel
 * comprometida bastaria para alguem retirar uma crianca.
 */
@Component
public class PortalAutorizacaoJpa implements PortalAutorizacaoPort {

    private static final Logger log = LoggerFactory.getLogger(PortalAutorizacaoJpa.class);

    private static final java.time.ZoneId FUSO = java.time.ZoneId.of("America/Sao_Paulo");

    @PersistenceContext
    private EntityManager entityManager;

    @Override
    @Transactional(readOnly = true)
    public List<PortalAutorizacaoResumo> listar(UUID tenantId, UUID alunoId) {
        List<Tuple> linhas = entityManager.createNativeQuery("""
                        SELECT CAST(aut.id AS CHAR(36)) AS id,
                               pa.nome                  AS nome,
                               COALESCE(pa.parentesco,
                                        CASE WHEN aut.origem = 'PORTAL' AND aut.status = 'PENDENTE'
                                             THEN aut.motivo END) AS parentesco,
                               pa.cpf                   AS cpf,
                               aut.status               AS status,
                               aut.origem               AS origem,
                               aut.vigencia_fim         AS vigencia_fim,
                               aut.vigencia_inicio      AS vigencia_inicio,
                               aut.dias_semana          AS dias_semana,
                               CAST(aut.hora_inicio AS CHAR(8)) AS hora_inicio,
                               CAST(aut.hora_fim AS CHAR(8))    AS hora_fim,
                               CASE WHEN aut.status IN ('SUSPENSA', 'REVOGADA')
                                    THEN aut.motivo END AS motivo_escola
                        FROM acc_autorizacoes_retirada aut
                        JOIN acc_pessoas_autorizadas pa ON pa.id = aut.pessoa_autorizada_id
                        WHERE aut.tenant_id = :tenantId
                          AND aut.aluno_id = :alunoId
                          AND aut.deleted = FALSE
                          AND pa.deleted = FALSE
                        ORDER BY aut.status, pa.nome
                        """, Tuple.class)
                .setParameter("tenantId", tenantId.toString())
                .setParameter("alunoId", alunoId.toString())
                .getResultList();

        List<PortalAutorizacaoResumo> saida = new ArrayList<>();
        for (Tuple t : linhas) {
            saida.add(new PortalAutorizacaoResumo(
                    texto(t, "id") == null ? null : UUID.fromString(texto(t, "id")),
                    texto(t, "nome"),
                    texto(t, "parentesco"),
                    mascararDocumento(texto(t, "cpf")),
                    texto(t, "status"),
                    texto(t, "origem"),
                    data(t, "vigencia_fim"),
                    data(t, "vigencia_inicio"),
                    texto(t, "dias_semana"),
                    hora(t, "hora_inicio"),
                    hora(t, "hora_fim"),
                    texto(t, "motivo_escola")));
        }
        return saida;
    }

    @Override
    @Transactional
    public UUID solicitar(UUID tenantId, UUID alunoId, UUID solicitanteResponsavelId,
                          PortalSolicitacaoAutorizacaoRequest request) {
        validarJanela(request);
        String cpf = CpfUtils.valido(request.documento()) ? CpfUtils.normalizar(request.documento()) : null;
        UUID existente = cpf == null ? null : pessoaComCpf(tenantId, cpf);
        UUID pessoaId = existente != null ? existente : UUID.randomUUID();
        UUID autorizacaoId = UUID.randomUUID();
        Timestamp agora = Timestamp.from(Instant.now());

        // A pessoa nasce sem NENHUMA permissao efetiva: nao retira, nao acessa
        // o portal, nao recebe aviso. Quem concede e' a escola, na aprovacao.
        // responsavel_id fica NULO: ele diz que a pessoa E' aquele responsavel,
        // e a portaria passava a ver "mae" no cartao do tio.
        // CPF ja cadastrado reaproveita a pessoa: dois cadastros com o mesmo
        // CPF fariam a restricao judicial acertar um e deixar o outro passar.
        if (existente == null) {
            entityManager.createNativeQuery("""
                        INSERT INTO acc_pessoas_autorizadas
                            (id, tenant_id, nome, parentesco, cpf, rg, telefone,
                             pode_retirar, pode_acessar_portal, recebe_notificacao,
                             ativo, created_at, updated_at, created_by, deleted)
                        VALUES
                            (:id, :tenantId, :nome, :parentesco, :cpf, :rg, :telefone,
                             FALSE, FALSE, FALSE,
                             TRUE, :agora, :agora, :responsavelId, FALSE)
                        """)
                .setParameter("id", pessoaId.toString())
                .setParameter("tenantId", tenantId.toString())
                .setParameter("responsavelId", solicitanteResponsavelId == null
                        ? null : solicitanteResponsavelId.toString())
                .setParameter("nome", request.nome().trim())
                .setParameter("parentesco", request.parentesco())
                .setParameter("cpf", cpf)
                .setParameter("rg", cpf == null ? request.documento() : null)
                .setParameter("telefone", request.telefone())
                .setParameter("agora", agora)
                .executeUpdate();
        }

        // Regra 4: autorizacao temporaria EXIGE data de fim, para nunca virar
        // permanente por esquecimento. Sem data, o pedido e' de permanente — e
        // permanente tambem depende de aprovacao da escola.
        boolean permanente = request.validoAte() == null;

        entityManager.createNativeQuery("""
                        INSERT INTO acc_autorizacoes_retirada
                            (id, tenant_id, aluno_id, pessoa_autorizada_id, permanente,
                             vigencia_inicio, vigencia_fim, dias_semana, hora_inicio, hora_fim,
                             status, origem, motivo, observacao,
                             created_at, updated_at, created_by, deleted)
                        VALUES
                            (:id, :tenantId, :alunoId, :pessoaId, :permanente,
                             :vigenciaInicio, :vigenciaFim, :diasSemana, :horaInicio, :horaFim,
                             'PENDENTE', 'PORTAL', :motivo, :observacao,
                             :agora, :agora, :responsavelId, FALSE)
                        """)
                .setParameter("id", autorizacaoId.toString())
                .setParameter("tenantId", tenantId.toString())
                .setParameter("alunoId", alunoId.toString())
                .setParameter("pessoaId", pessoaId.toString())
                .setParameter("permanente", permanente)
                .setParameter("vigenciaInicio", permanente
                        ? null
                        : (request.validoDe() != null ? request.validoDe() : LocalDate.now(FUSO)).toString())
                .setParameter("vigenciaFim", permanente ? null : request.validoAte().toString())
                .setParameter("diasSemana", request.diasSemana())
                .setParameter("horaInicio", request.horaInicio() == null ? null : request.horaInicio().toString())
                .setParameter("horaFim", request.horaFim() == null ? null : request.horaFim().toString())
                .setParameter("motivo", null)
                .setParameter("observacao", request.justificativa())
                .setParameter("agora", agora)
                .setParameter("responsavelId", solicitanteResponsavelId == null
                        ? null : solicitanteResponsavelId.toString())
                .executeUpdate();

        log.info("Solicitacao de autorizacao pelo portal: tenant={} aluno={} pessoa={} status=PENDENTE",
                tenantId, alunoId, pessoaId);
        return autorizacaoId;
    }

    private UUID pessoaComCpf(UUID tenantId, String cpf) {
        List<?> ids = entityManager.createNativeQuery("""
                        SELECT CAST(p.id AS CHAR(36)) FROM acc_pessoas_autorizadas p
                        WHERE p.tenant_id = :tenantId AND p.cpf = :cpf AND p.deleted = FALSE
                        """)
                .setParameter("tenantId", tenantId.toString())
                .setParameter("cpf", cpf)
                .getResultList();
        return ids.isEmpty() ? null : UUID.fromString(ids.get(0).toString().trim());
    }

    /** As mesmas regras da secretaria: pedido impossivel nao pode ir para a fila dela. */
    static void validarJanela(PortalSolicitacaoAutorizacaoRequest request) {
        if (request.validoAte() == null && request.validoDe() != null) {
            throw recusado("Informe até quando a autorização vale");
        }
        if (request.validoAte() != null && request.validoAte().isBefore(LocalDate.now(FUSO))) {
            throw recusado("A data final já passou");
        }
        if (request.validoAte() != null && request.validoDe() != null
                && request.validoAte().isBefore(request.validoDe())) {
            throw recusado("A data final não pode ser anterior à inicial");
        }
        if (request.horaInicio() != null && request.horaFim() != null
                && request.horaFim().isBefore(request.horaInicio())) {
            throw recusado("A hora final não pode ser anterior à inicial");
        }
        if (request.diasSemana() != null && !request.diasSemana().isBlank()
                && !request.diasSemana().matches("[1-7](,[1-7])*")) {
            throw recusado("Dias da semana inválidos");
        }
    }

    private static ResponseStatusException recusado(String mensagem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensagem);
    }

    /**
     * A familia so' precisa reconhecer a pessoa da lista, nao ter uma copia do
     * documento dela. Mostramos os ultimos digitos.
     */
    private String mascararDocumento(String documento) {
        if (documento == null || documento.isBlank()) {
            return null;
        }
        String so = documento.replaceAll("\\D", "");
        if (so.length() < 4) {
            return "***";
        }
        return "***." + so.substring(so.length() - 2);
    }

    private String texto(Tuple t, String coluna) {
        Object v = t.get(coluna);
        return v == null ? null : v.toString();
    }

    private java.time.LocalTime hora(Tuple t, String coluna) {
        String v = texto(t, coluna);
        return v == null ? null : java.time.LocalTime.parse(v.trim());
    }

    private LocalDate data(Tuple t, String coluna) {
        Object v = t.get(coluna);
        if (v == null) {
            return null;
        }
        if (v instanceof java.sql.Date d) {
            return d.toLocalDate();
        }
        if (v instanceof LocalDate ld) {
            return ld;
        }
        return LocalDate.parse(v.toString());
    }
}
