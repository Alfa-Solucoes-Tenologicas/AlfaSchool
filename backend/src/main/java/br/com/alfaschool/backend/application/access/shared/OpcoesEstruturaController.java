package br.com.alfaschool.backend.application.access.shared;

import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * Id e nome da estrutura da escola, para montar filtro de tela.
 *
 * Portaria, secretaria e financeiro usam telas que filtram por unidade,
 * turma, sala e portaria, mas nao tem permissao para o CADASTRO dessas
 * coisas: os filtros respondiam 403 e apareciam vazios. Em vez de dar o
 * cadastro, aqui sai so' o rotulo — nada de capacidade, endereco,
 * equipamento ou aluno. Dado de crianca nao entra neste endpoint.
 */
@RestController
@RequestMapping("/api/v1/access/opcoes")
public class OpcoesEstruturaController {

    public record Opcao(UUID id, String nome) {
    }

    public record Estrutura(List<Opcao> unidades, List<Opcao> turmas, List<Opcao> salas, List<Opcao> portarias) {
    }

    private final JdbcTemplate jdbc;

    public OpcoesEstruturaController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/estrutura")
    @PreAuthorize("isAuthenticated() and @moduloGuard.has('ACCESS') "
            + "and hasAnyAuthority('PERM_ACESSO_PAINEL_VER','PERM_ACESSO_PERMANENCIA_VER',"
            + "'PERM_ACESSO_RELATORIOS_VER','PERM_ACESSO_OCORRENCIAS_VER','PERM_ACESSO_ESTRUTURA_GERIR',"
            + "'PERM_ACESSO_EQUIPAMENTOS_GERIR','PERM_ACESSO_FECHAMENTO_GERIR')")
    public ResponseEntity<ApiResponse<Estrutura>> estrutura() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant não identificado na requisição");
        }
        return ResponseEntity.ok(ApiResponse.of(200, "Opções de estrutura", new Estrutura(
                opcoes("units", "name", tenantId),
                opcoes("turmas", "nome", tenantId),
                opcoes("acc_salas", "nome", tenantId),
                opcoes("acc_portarias", "nome", tenantId))));
    }

    /** Tabela e coluna sao literais desta classe; nada vem da requisicao. */
    private List<Opcao> opcoes(String tabela, String coluna, UUID tenantId) {
        return jdbc.query("SELECT id, " + coluna + " AS nome FROM " + tabela
                        + " WHERE tenant_id = ? AND deleted = FALSE ORDER BY " + coluna,
                (rs, i) -> new Opcao(UUID.fromString(rs.getString("id")), rs.getString("nome")),
                tenantId.toString());
    }
}
