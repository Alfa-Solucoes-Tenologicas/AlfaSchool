package br.com.alfaschool.backend.application.role;

import br.com.alfaschool.backend.application.role.dto.CreateRoleRequest;
import br.com.alfaschool.backend.application.role.dto.RoleResponse;
import br.com.alfaschool.backend.domain.role.Role;
import br.com.alfaschool.backend.infrastructure.persistence.repository.RoleRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.security.permissao.NomesDePerfilReservados;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Service
public class RoleApplicationService {

    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final br.com.alfaschool.backend.application.shared.AuditService auditService;

    public RoleApplicationService(RoleRepository roleRepository, UserRepository userRepository, br.com.alfaschool.backend.application.shared.AuditService auditService) {
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
        this.auditService = auditService;
    }

    @Transactional
    public RoleResponse create(CreateRoleRequest request) {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }

        // Nome reservado nao e' conflito de cadastro, e' tentativa de
        // assumir um perfil que o sistema reconhece. Ver NomesDePerfilReservados.
        if (NomesDePerfilReservados.reservado(request.name())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "'" + request.name().trim() + "' é um nome de perfil reservado do sistema. "
                  + "Escolha outro nome. Para ajustar o que um perfil do sistema pode fazer, "
                  + "use a tela de Perfis e Permissões.");
        }

        roleRepository.findByTenantIdAndNameIgnoreCase(tenantId, request.name().trim())
                .ifPresent(role -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um perfil com este nome.");
                });

        Role role = new Role();
        role.setTenantId(tenantId);
        role.setName(request.name().trim().toUpperCase());
        // O nome tecnico vai em maiusculas; a tela mostra como a pessoa escreveu.
        role.setRotulo(request.name().trim());
        role.setDescription(request.description());
        Role saved = roleRepository.save(role);
        auditService.registrarAcao("PERFIL_CRIADO", "ROLE", saved.getId());

        return new RoleResponse(saved.getId(), saved.getTenantId(), saved.getName(), saved.getDescription());
    }

    /**
     * Exclui um perfil criado pela escola. Perfil padrao nao sai: o sistema
     * conta com ele. Perfil em uso tambem nao — quem o tem perderia todas as
     * telas de uma vez, sem ninguem ter pedido isso.
     */
    @Transactional
    public void delete(UUID id) {
        UUID tenantId = TenantContext.getTenantId();
        Role role = roleRepository.findById(id)
                .filter(r -> r.getTenantId().equals(tenantId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Perfil não encontrado"));
        if (role.isSistema() || NomesDePerfilReservados.reservado(role.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Perfil padrão do sistema não pode ser excluído.");
        }
        var comEstePerfil = userRepository.findByTenantIdAndRoles_Id(tenantId, id);
        long emUso = comEstePerfil.stream().filter(u -> !Boolean.TRUE.equals(u.getDeleted())).count();
        if (emUso > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Há " + emUso + " usuário(s) com este perfil. Troque o perfil deles antes de excluir.");
        }
        // Usuario ja excluido ainda aponta para o perfil e travaria o banco.
        comEstePerfil.forEach(u -> u.getRoles().remove(role));
        roleRepository.delete(role);
        auditService.registrarAcao("PERFIL_EXCLUIDO", "ROLE", id);
    }
}
