package br.com.alfaschool.backend.application.access.notificacao.dto;

import br.com.alfaschool.backend.domain.access.notificacao.AccNotificacaoEnvio;
import br.com.alfaschool.backend.domain.access.shared.CanalNotificacao;
import br.com.alfaschool.backend.domain.access.shared.EventoNotificacao;
import br.com.alfaschool.backend.domain.access.shared.StatusEnvio;
import br.com.alfaschool.backend.domain.access.shared.TitularTipo;

import br.com.alfaschool.backend.application.access.notificacao.NotificacaoWorker;

import java.time.Instant;
import java.util.UUID;

/**
 * Linha do historico. Nada do provedor aparece aqui alem do
 * {@code providerMessageId}: nenhum token, nenhum endpoint autenticado.
 */
public record EnvioResponse(
        UUID id,
        UUID tenantId,
        CanalNotificacao canal,
        EventoNotificacao evento,
        TitularTipo titularTipo,
        UUID titularId,
        UUID alunoId,
        String destino,
        String assunto,
        String corpo,
        StatusEnvio status,
        Integer tentativas,
        String erro,
        boolean erroPermanente,
        String providerMessageId,
        String chaveIdempotencia,
        Instant agendadoPara,
        Instant enviadoEm,
        Instant entregueEm,
        Instant lidaEm,
        boolean lida,
        Instant createdAt,
        /** ENVIADO aqui quer dizer "gravado no log": a familia NAO recebeu. */
        boolean simulado,
        boolean reenviavel,
        String alunoNome
) {
    /** Prefixos dos ids que FakeWhatsAppProvider e LogEmailTransport devolvem. */
    public static boolean simulado(AccNotificacaoEnvio e) {
        String id = e.getProviderMessageId();
        return id != null && (id.startsWith("fake-wa-") || id.startsWith("log-email-"));
    }

    /**
     * Passada a janela util o proprio worker expira a mensagem de novo:
     * oferecer o botao seria prometer um envio que nao vai acontecer.
     */
    public static boolean reenviavel(AccNotificacaoEnvio e) {
        boolean naoChegou = e.getStatus() == StatusEnvio.FALHOU || e.getStatus() == StatusEnvio.PENDENTE
                || (e.getStatus() == StatusEnvio.ENVIADO && simulado(e));
        return naoChegou && dentroDaJanela(e);
    }

    public static boolean dentroDaJanela(AccNotificacaoEnvio e) {
        return e.getCreatedAt() == null
                || Instant.now().isBefore(e.getCreatedAt().plus(NotificacaoWorker.JANELA_UTIL));
    }

    public EnvioResponse comAluno(String nome) {
        return new EnvioResponse(id, tenantId, canal, evento, titularTipo, titularId, alunoId, destino, assunto,
                corpo, status, tentativas, erro, erroPermanente, providerMessageId, chaveIdempotencia,
                agendadoPara, enviadoEm, entregueEm, lidaEm, lida, createdAt, simulado, reenviavel, nome);
    }

    public static EnvioResponse from(AccNotificacaoEnvio e) {
        return new EnvioResponse(
                e.getId(), e.getTenantId(), e.getCanal(), e.getEvento(), e.getTitularTipo(), e.getTitularId(),
                e.getAlunoId(), e.getDestino(), e.getAssunto(), e.getCorpo(), e.getStatus(), e.getTentativas(),
                e.getErro(), e.erroPermanente(), e.getProviderMessageId(), e.getChaveIdempotencia(),
                e.getAgendadoPara(), e.getEnviadoEm(), e.getEntregueEm(), e.getLidaEm(), e.getLidaEm() != null, e.getCreatedAt(),
                simulado(e), reenviavel(e), null);
    }
}
