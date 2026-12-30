package br.com.alfaschool.backend.application.access.portal;

import br.com.alfaschool.backend.application.access.portal.dto.PortalVinculoDtos;
import br.com.alfaschool.backend.application.shared.AuditService;
import br.com.alfaschool.backend.domain.role.Role;
import br.com.alfaschool.backend.domain.user.UserAccount;
import br.com.alfaschool.backend.infrastructure.persistence.repository.RoleRepository;
import br.com.alfaschool.backend.security.permissao.PerfilEscolar;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.security.SecureRandom;
import java.time.Instant;
import br.com.alfaschool.backend.domain.responsavel.Responsavel;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ResponsavelRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UserRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Regras do vinculo acesso <-> responsavel. Ver PortalVinculoController. */
@Service
public class PortalVinculoService {

    private static final Logger log = LoggerFactory.getLogger(PortalVinculoService.class);

    private final ResponsavelRepository responsavelRepository;
    private final UserRepository userRepository;

    @PersistenceContext
    private EntityManager entityManager;

    private static final String PORTAL = "PORTAL_ACESSAR";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public PortalVinculoService(ResponsavelRepository responsavelRepository, UserRepository userRepository,
                                RoleRepository roleRepository, PasswordEncoder passwordEncoder,
                                AuditService auditService) {
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.responsavelRepository = responsavelRepository;
        this.userRepository = userRepository;
    }

    private UUID tenantObrigatorio() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant não identificado na requisição");
        }
        return tenantId;
    }

    /**
     * Quem ainda nao tem acesso vinculado, com o alerta de e-mail repetido —
     * que e' justamente quem esta impedido de entrar no portal.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> pendentes() {
        UUID tenantId = tenantObrigatorio();
        @SuppressWarnings("unchecked")
        List<Object[]> linhas = entityManager.createNativeQuery("""
                        SELECT CAST(r.id AS CHAR(36)), r.nome, r.email,
                               (SELECT COUNT(*) FROM responsaveis o
                                 WHERE o.tenant_id = r.tenant_id
                                   AND o.deleted = FALSE
                                   AND o.email IS NOT NULL
                                   AND LOWER(o.email) = LOWER(r.email)) AS repetidos
                        FROM responsaveis r
                        WHERE r.tenant_id = :tenantId
                          AND r.deleted = FALSE
                          AND r.user_id IS NULL
                        ORDER BY r.nome
                        """)
                .setParameter("tenantId", tenantId.toString())
                .getResultList();

        return linhas.stream().map(l -> {
            long repetidos = l[3] == null ? 0L : ((Number) l[3]).longValue();
            return Map.<String, Object>of(
                    "responsavelId", l[0],
                    "nome", l[1] == null ? "" : l[1],
                    "email", l[2] == null ? "" : l[2],
                    // Sem e-mail ou com e-mail repetido, a pessoa NAO consegue
                    // entrar no portal ate alguem vincular o acesso aqui.
                    "bloqueadoNoPortal", l[2] == null || repetidos > 1);
        }).toList();
    }

    /**
     * Todos os responsaveis e o acesso de cada um. {@code situacao}: COM_ACESSO,
     * SEM_ACESSO ou nulo para todos.
     */
    @Transactional(readOnly = true)
    public Page<PortalVinculoDtos.AcessoResponsavel> listar(String q, String situacao, Pageable pageable) {
        UUID tenantId = tenantObrigatorio();
        StringBuilder where = new StringBuilder("""
                 FROM responsaveis r
                 LEFT JOIN users u ON u.id = r.user_id AND u.tenant_id = r.tenant_id AND u.deleted = FALSE
                WHERE r.tenant_id = :tenantId AND r.deleted = FALSE
                """);
        if ("COM_ACESSO".equals(situacao)) {
            where.append(" AND u.id IS NOT NULL ");
        } else if ("SEM_ACESSO".equals(situacao)) {
            where.append(" AND u.id IS NULL ");
        }
        boolean comBusca = q != null && !q.isBlank();
        if (comBusca) {
            where.append(" AND (r.nome LIKE :q OR r.email LIKE :q) ");
        }
        var contagem = entityManager.createNativeQuery("SELECT COUNT(*) " + where)
                .setParameter("tenantId", tenantId.toString());
        var consulta = entityManager.createNativeQuery("""
                SELECT CAST(r.id AS CHAR(36)), r.nome, r.email,
                       (SELECT GROUP_CONCAT(DISTINCT al.nome ORDER BY al.nome SEPARATOR ', ')
                          FROM alunos al
                         WHERE al.tenant_id = r.tenant_id AND al.deleted = FALSE
                           AND (al.id = r.aluno_id OR al.id IN (
                                SELECT ar.aluno_id FROM aluno_responsaveis ar
                                 WHERE ar.responsavel_id = r.id AND ar.tenant_id = r.tenant_id
                                   AND ar.deleted = FALSE))),
                       CAST(u.id AS CHAR(36)), u.name, u.email, u.active, u.last_login,
                       (SELECT COUNT(*) FROM user_roles ur
                          JOIN role_permissions rp ON rp.role_id = ur.role_id
                          JOIN permissions p ON p.id = rp.permission_id
                         WHERE ur.user_id = u.id AND p.name = 'PORTAL_ACESSAR'),
                       (SELECT COUNT(*) FROM responsaveis o
                         WHERE o.tenant_id = r.tenant_id AND o.deleted = FALSE
                           AND LOWER(o.email) = LOWER(r.email))
                """ + where + " ORDER BY r.nome, r.id")
                .setParameter("tenantId", tenantId.toString())
                .setFirstResult((int) pageable.getOffset())
                .setMaxResults(pageable.getPageSize());
        if (comBusca) {
            contagem.setParameter("q", "%" + q.trim() + "%");
            consulta.setParameter("q", "%" + q.trim() + "%");
        }
        long total = ((Number) contagem.getSingleResult()).longValue();
        @SuppressWarnings("unchecked")
        List<Object[]> linhas = consulta.getResultList();
        List<PortalVinculoDtos.AcessoResponsavel> itens = linhas.stream()
                .map(l -> new PortalVinculoDtos.AcessoResponsavel(
                        uuid(l[0]), texto(l[1]), texto(l[2]), texto(l[3]), uuid(l[4]), texto(l[5]), texto(l[6]),
                        verdadeiro(l[7]), numero(l[9]) > 0, instante(l[8]), numero(l[10]) > 1))
                .toList();
        return new PageImpl<>(itens, pageable, total);
    }

    /**
     * Da' o acesso de ponta a ponta: cria o usuario com o perfil Responsavel,
     * liga ao cadastro e devolve a senha provisoria UMA vez.
     *
     * Aqui nao se usa GuardaConcessao de proposito: nenhum perfil da escola
     * tem PORTAL_ACESSAR (nem o diretor), entao "so' concede quem tem"
     * impediria qualquer familia de entrar. Nao abre brecha porque o perfil
     * concedido e' fixo e precisa ter SO' essa permissao — ver perfilDoPortal.
     */
    @Transactional
    public PortalVinculoDtos.AcessoCriadoResponse criarAcesso(PortalVinculoDtos.CriarAcessoRequest request) {
        UUID tenantId = tenantObrigatorio();
        Responsavel responsavel = carregar(request.responsavelId(), tenantId);
        if (responsavel.getUserId() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este responsável já tem acesso ao portal");
        }
        String email = request.email() != null && !request.email().isBlank()
                ? request.email() : responsavel.getEmail();
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "O responsável não tem e-mail no cadastro. Informe o e-mail de acesso");
        }
        email = email.trim().toLowerCase(java.util.Locale.ROOT);
        if (userRepository.existsByTenantIdAndEmailIgnoreCase(tenantId, email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Já existe um usuário com este e-mail. Vincule o usuário existente em vez de criar outro");
        }
        Role perfil = perfilDoPortal(tenantId);
        String senha = senhaProvisoria();
        UserAccount conta = new UserAccount();
        conta.setTenantId(tenantId);
        String nome = responsavel.getNome().trim();
        conta.setName(nome.length() > 120 ? nome.substring(0, 120) : nome);
        conta.setEmail(email);
        conta.setPassword(passwordEncoder.encode(senha));
        conta.setActive(true);
        conta.setLocked(false);
        conta.setFailedAttempts(0);
        conta.setMustChangePassword(true);
        conta.getRoles().add(perfil);
        UserAccount salva = userRepository.save(conta);
        responsavel.setUserId(salva.getId());
        responsavelRepository.save(responsavel);
        auditService.registrarAcao("PORTAL_ACESSO_CRIADO", "RESPONSAVEL", responsavel.getId());
        return new PortalVinculoDtos.AcessoCriadoResponse(responsavel.getId(), salva.getId(), email, senha);
    }

    /** So' serve um perfil que abra o portal e NADA mais. */
    private Role perfilDoPortal(UUID tenantId) {
        Role perfil = roleRepository.findByTenantIdAndNameIgnoreCase(tenantId, PerfilEscolar.RESPONSAVEL.name())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                        "O perfil Responsável não existe nesta escola. Recrie-o em Perfis e permissões"));
        boolean soPortal = perfil.getPermissions().size() == 1
                && perfil.getPermissions().stream().allMatch(p -> PORTAL.equals(p.getName()));
        if (!soPortal) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "O perfil Responsável foi alterado e não dá só o acesso ao portal. Corrija-o em Perfis e permissões");
        }
        return perfil;
    }

    private static boolean abrePortal(UserAccount conta) {
        return conta.getRoles().stream().flatMap(r -> r.getPermissions().stream())
                .anyMatch(p -> PORTAL.equals(p.getName()));
    }

    /** Sem 0/O e 1/l/I: a senha vai ser ditada ou copiada de um papel. */
    private static String senhaProvisoria() {
        String letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
        StringBuilder sb = new StringBuilder(12);
        for (int i = 0; i < 12; i++) {
            sb.append(letras.charAt(RANDOM.nextInt(letras.length())));
        }
        return sb.toString();
    }

    private Responsavel carregar(UUID responsavelId, UUID tenantId) {
        return responsavelRepository.findById(responsavelId)
                .filter(r -> tenantId.equals(r.getTenantId()) && !Boolean.TRUE.equals(r.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));
    }

    private static String texto(Object v) {
        return v == null ? null : v.toString();
    }

    private static UUID uuid(Object v) {
        return v == null ? null : UUID.fromString(v.toString().trim());
    }

    private static long numero(Object v) {
        return v instanceof Number n ? n.longValue() : 0L;
    }

    private static boolean verdadeiro(Object v) {
        return v instanceof Boolean b ? b : numero(v) != 0L;
    }

    private static Instant instante(Object v) {
        if (v instanceof java.sql.Timestamp ts) {
            return ts.toInstant();
        }
        if (v instanceof Instant i) {
            return i;
        }
        return v instanceof java.time.LocalDateTime ldt
                ? java.sql.Timestamp.valueOf(ldt).toInstant() : null;
    }

    @Transactional
    public void vincular(UUID responsavelId, UUID userId) {
        UUID tenantId = tenantObrigatorio();

        Responsavel responsavel = responsavelRepository.findById(responsavelId)
                .filter(r -> tenantId.equals(r.getTenantId()) && !Boolean.TRUE.equals(r.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));

        // O usuario precisa ser do MESMO tenant. Sem esta checagem, vincular
        // um usuario de outra escola daria a ele a rotina diaria destas criancas.
        UserAccount conta = userRepository.findByIdAndTenantId(userId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Usuário não encontrado neste tenant"));

        responsavelRepository.findFirstByTenantIdAndUserIdAndDeletedFalse(tenantId, userId)
                .filter(r -> !r.getId().equals(responsavelId))
                .ifPresent(r -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "Este usuário já está vinculado a outro responsável");
                });

        if (responsavel.getUserId() != null && !responsavel.getUserId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este responsável já tem outro usuário vinculado. Retire o acesso atual antes");
        }
        // Vincular quem nao tem a permissao do portal deixava a familia
        // "vinculada" e recebendo 403 em todas as telas.
        if (!abrePortal(conta)) {
            conta.getRoles().add(perfilDoPortal(tenantId));
            userRepository.save(conta);
        }
        responsavel.setUserId(userId);
        responsavelRepository.save(responsavel);
        log.info("Acesso do usuario {} vinculado ao responsavel {} no tenant {}", userId, responsavelId, tenantId);
    }

    @Transactional
    public void desvincular(UUID responsavelId) {
        UUID tenantId = tenantObrigatorio();
        Responsavel responsavel = responsavelRepository.findById(responsavelId)
                .filter(r -> tenantId.equals(r.getTenantId()) && !Boolean.TRUE.equals(r.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));
        UUID userId = responsavel.getUserId();
        responsavel.setUserId(null);
        // So' apagar o vinculo nao tirava o acesso: sem ele, o portal procura
        // o responsavel pelo e-mail da conta e encontra o mesmo cadastro.
        // Sai o perfil do portal; conta que ficou sem perfil e' desativada.
        if (userId != null) {
            userRepository.findByIdAndTenantId(userId, tenantId).ifPresent(conta -> {
                conta.getRoles().removeIf(r -> PerfilEscolar.RESPONSAVEL.name().equalsIgnoreCase(r.getName()));
                if (conta.getRoles().isEmpty()) {
                    conta.setActive(false);
                }
                userRepository.save(conta);
            });
        }
        auditService.registrarAcao("PORTAL_ACESSO_RETIRADO", "RESPONSAVEL", responsavelId);
        responsavelRepository.save(responsavel);
        log.info("Acesso desvinculado do responsavel {} no tenant {}", responsavelId, tenantId);
    }
}
