package br.com.alfaschool.backend.application.shared;

import br.com.alfaschool.backend.application.access.retirada.ContextoAcesso;
import br.com.alfaschool.backend.security.jwt.AuthenticatedUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Map;
import java.util.UUID;

/**
 * Registra na trilha toda gravacao que deu certo e que nenhum servico
 * registrou por conta propria.
 *
 * <p>So' login, usuarios e perfis chamavam o AuditService. A tela de
 * Auditoria respondia "quem trocou a senha", mas nao "quem excluiu este
 * aluno" ou "quem cancelou esta cobranca" — a pergunta que faz a escola abrir
 * a tela. Em vez de depender de cada servico novo lembrar, a regra fica aqui.
 *
 * <p>Guarda quem, quando, o que e em qual registro; nunca o corpo da
 * requisicao, que tem dado de crianca, senha e foto.
 */
@Configuration
public class AuditoriaInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private static final Logger LOG = LoggerFactory.getLogger(AuditoriaInterceptor.class);
    private static final String BASE = "/api/v1/";
    private static final Map<String, String> VERBOS = Map.of(
            "POST", "CRIOU", "PUT", "ALTEROU", "PATCH", "ALTEROU", "DELETE", "EXCLUIU");

    private final AuditService auditService;

    public AuditoriaInterceptor(AuditService auditService) {
        this.auditService = auditService;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // Equipamento e agente falam o dia inteiro: a trilha deles e' a de
        // passagens, e aqui afogariam as acoes de pessoas.
        registry.addInterceptor(this)
                .addPathPatterns(BASE + "**")
                .excludePathPatterns(BASE + "auth/**", BASE + "access/agent/**",
                        BASE + "access/webhook/**", BASE + "access/simulador/**");
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        String verbo = VERBOS.get(request.getMethod());
        if (verbo == null || ex != null || response.getStatus() >= 400
                || request.getAttribute(AuditService.JA_AUDITADO) != null) {
            return;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthenticatedUser autor)) {
            return;
        }
        Alvo alvo = alvoDe(request.getRequestURI());
        // POST em cima de um registro existente nao cria: /cobrancas/{id}/cancelar.
        String acao = alvo.operacao() != null ? alvo.operacao() : verbo;
        try {
            auditService.register(autor.tenantId(), autor.userId(), acao, alvo.entidade(), alvo.id(),
                    ContextoAcesso.ipDaRequisicao(request));
        } catch (RuntimeException falha) {
            // A gravacao da pessoa ja foi confirmada: a trilha falhar nao pode
            // virar erro na tela dela, mas tambem nao pode passar calada.
            LOG.error("Falha ao gravar auditoria de {} {}", request.getMethod(), request.getRequestURI(), falha);
        }
    }

    record Alvo(String entidade, UUID id, String operacao) {
    }

    /**
     * Le a rota: "/financeiro/cobrancas/{id}/cancelar" vira
     * (FINANCEIRO_COBRANCAS, id, CANCELAR).
     */
    static Alvo alvoDe(String uri) {
        String caminho = uri.startsWith(BASE) ? uri.substring(BASE.length()) : uri;
        StringBuilder entidade = new StringBuilder();
        String operacao = null;
        UUID id = null;
        for (String parte : caminho.split("/")) {
            if (parte.isBlank()) {
                continue;
            }
            UUID uuid = uuidOuNulo(parte);
            if (uuid != null) {
                id = uuid;
                operacao = null;
            } else if (id != null) {
                operacao = limitar(normalizar(parte));
            } else {
                entidade.append(entidade.isEmpty() ? "" : "_").append(normalizar(parte));
            }
        }
        return new Alvo(limitar(entidade.isEmpty() ? "SISTEMA" : entidade.toString()), id, operacao);
    }

    private static String normalizar(String parte) {
        return parte.toUpperCase().replaceAll("[^A-Z0-9]+", "_");
    }

    /** Coluna de 120: rota inventada por quem chama nao pode derrubar a trilha. */
    private static String limitar(String valor) {
        return valor.length() > 100 ? valor.substring(0, 100) : valor;
    }

    private static UUID uuidOuNulo(String valor) {
        try {
            return valor.length() == 36 ? UUID.fromString(valor) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
