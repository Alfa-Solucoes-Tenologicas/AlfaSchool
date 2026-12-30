package br.com.alfaschool.backend.access.portal;

import br.com.alfaschool.backend.application.access.portal.PortalVinculoService;
import br.com.alfaschool.backend.application.access.portal.dto.PortalVinculoDtos;
import br.com.alfaschool.backend.application.shared.AuditService;
import br.com.alfaschool.backend.domain.role.Permission;
import br.com.alfaschool.backend.domain.responsavel.Responsavel;
import br.com.alfaschool.backend.domain.role.Role;
import br.com.alfaschool.backend.domain.user.UserAccount;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ResponsavelRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.RoleRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UserRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Dar e tirar o acesso da familia ao portal. */
class PortalVinculoServiceTest {

    private static final UUID TENANT = UUID.randomUUID();

    private final ResponsavelRepository responsaveis = mock(ResponsavelRepository.class);
    private final UserRepository usuarios = mock(UserRepository.class);
    private final RoleRepository perfis = mock(RoleRepository.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private PortalVinculoService service;
    private Responsavel mae;

    @BeforeEach
    void preparar() {
        service = new PortalVinculoService(responsaveis, usuarios, perfis, encoder, mock(AuditService.class));
        TenantContext.setTenantId(TENANT);
        mae = new Responsavel();
        ReflectionTestUtils.setField(mae, "id", UUID.randomUUID());
        mae.setTenantId(TENANT);
        mae.setNome("Mae de Teste");
        mae.setEmail("Mae@Exemplo.com");
        when(responsaveis.findById(mae.getId())).thenReturn(Optional.of(mae));
        when(responsaveis.findFirstByTenantIdAndUserIdAndDeletedFalse(any(), any())).thenReturn(Optional.empty());
        when(encoder.encode(anyString())).thenAnswer(i -> "hash:" + i.getArgument(0));
        when(usuarios.save(any())).thenAnswer(i -> {
            UserAccount u = i.getArgument(0);
            if (u.getId() == null) {
                ReflectionTestUtils.setField(u, "id", UUID.randomUUID());
            }
            return u;
        });
        perfilComPermissoes("PORTAL_ACESSAR");
    }

    @AfterEach
    void limpar() {
        TenantContext.clear();
    }

    private Role perfilComPermissoes(String... nomes) {
        Role r = new Role();
        r.setTenantId(TENANT);
        r.setName("RESPONSAVEL");
        HashSet<Permission> ps = new HashSet<>();
        for (String n : nomes) {
            Permission p = new Permission();
            ReflectionTestUtils.setField(p, "id", UUID.randomUUID());
            p.setName(n);
            ps.add(p);
        }
        r.getPermissions().addAll(ps);
        when(perfis.findByTenantIdAndNameIgnoreCase(TENANT, "RESPONSAVEL")).thenReturn(Optional.of(r));
        return r;
    }

    private PortalVinculoDtos.CriarAcessoRequest pedido() {
        return new PortalVinculoDtos.CriarAcessoRequest(mae.getId(), null);
    }

    @Test
    @DisplayName("cria o usuario com troca de senha obrigatoria e vincula ao responsavel")
    void criaAcessoDePontaAPonta() {
        var criado = service.criarAcesso(pedido());

        assertThat(criado.email()).isEqualTo("mae@exemplo.com");
        assertThat(criado.senhaProvisoria()).hasSize(12);
        assertThat(mae.getUserId()).isEqualTo(criado.userId());
        verify(usuarios).save(org.mockito.ArgumentMatchers.argThat(u ->
                Boolean.TRUE.equals(ReflectionTestUtils.getField(u, "mustChangePassword"))
                        && u.getRoles().size() == 1
                        && u.getPassword().equals("hash:" + criado.senhaProvisoria())));
    }

    @Test
    @DisplayName("perfil Responsavel que ganhou outra permissao nao e' concedido por aqui")
    void perfilAlteradoNaoViraEscalada() {
        perfilComPermissoes("PORTAL_ACESSAR", "USUARIOS_GERIR");

        assertThatThrownBy(() -> service.criarAcesso(pedido())).isInstanceOf(ResponseStatusException.class);
        verify(usuarios, never()).save(any());
    }

    @Test
    @DisplayName("responsavel de outra escola responde como inexistente")
    void outraEscola() {
        mae.setTenantId(UUID.randomUUID());
        assertThatThrownBy(() -> service.criarAcesso(pedido())).hasMessageContaining("404");
    }

    @Test
    @DisplayName("retirar o acesso tira o perfil do portal e desativa a conta que ficou vazia")
    void desvincularTiraOAcessoDeVerdade() {
        UserAccount conta = new UserAccount();
        ReflectionTestUtils.setField(conta, "id", UUID.randomUUID());
        conta.setTenantId(TENANT);
        conta.setActive(true);
        conta.getRoles().add(perfilComPermissoes("PORTAL_ACESSAR"));
        mae.setUserId(conta.getId());
        when(usuarios.findByIdAndTenantId(conta.getId(), TENANT)).thenReturn(Optional.of(conta));

        service.desvincular(mae.getId());

        assertThat(mae.getUserId()).isNull();
        assertThat(conta.getRoles()).isEmpty();
        assertThat(ReflectionTestUtils.getField(conta, "active")).isEqualTo(false);
    }
}
