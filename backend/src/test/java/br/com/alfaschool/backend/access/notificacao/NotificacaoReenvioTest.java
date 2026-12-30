package br.com.alfaschool.backend.access.notificacao;

import br.com.alfaschool.backend.application.access.notificacao.EnvioFilaWriter;
import br.com.alfaschool.backend.application.access.notificacao.NotificacaoHistoricoService;
import br.com.alfaschool.backend.application.access.notificacao.NotificacaoPreferenciaService;
import br.com.alfaschool.backend.application.access.notificacao.NotificacaoWorker;
import br.com.alfaschool.backend.application.access.notificacao.dto.EnvioResponse;
import br.com.alfaschool.backend.application.access.shared.NomesJdbc;
import br.com.alfaschool.backend.domain.access.notificacao.AccNotificacaoEnvio;
import br.com.alfaschool.backend.domain.access.shared.CanalNotificacao;
import br.com.alfaschool.backend.domain.access.shared.StatusEnvio;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccNotificacaoConfigRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccNotificacaoEnvioRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Reenviar pela tela nao pode duplicar aviso entregue nem ressuscitar aviso velho. */
class NotificacaoReenvioTest {

    private static final UUID TENANT = UUID.randomUUID();

    private AccNotificacaoEnvioRepository envios;
    private EnvioFilaWriter fila;
    private NotificacaoWorker worker;
    private NotificacaoHistoricoService service;

    @BeforeEach
    void preparar() {
        envios = mock(AccNotificacaoEnvioRepository.class);
        fila = mock(EnvioFilaWriter.class);
        worker = mock(NotificacaoWorker.class);
        service = new NotificacaoHistoricoService(envios, fila, worker,
                mock(AccNotificacaoConfigRepository.class), List.of(), mock(NomesJdbc.class));
        TenantContext.setTenantId(TENANT);
        when(fila.reabrir(any())).thenReturn(Optional.empty());
    }

    @AfterEach
    void limpar() {
        TenantContext.clear();
    }

    private AccNotificacaoEnvio envio(StatusEnvio status, Instant criado, String idDoProvedor) {
        AccNotificacaoEnvio e = TestFixtures.envio(TENANT, CanalNotificacao.WHATSAPP, status, 1, criado);
        e.setProviderMessageId(idDoProvedor);
        when(envios.findByIdAndTenantId(e.getId(), TENANT)).thenReturn(Optional.of(e));
        return e;
    }

    @Test
    @DisplayName("aviso entregue de verdade nao e' reenviado")
    void entregueNaoReenvia() {
        AccNotificacaoEnvio e = envio(StatusEnvio.ENVIADO, Instant.now(), "wamid.123");
        assertThatThrownBy(() -> service.reenviar(e.getId())).isInstanceOf(ResponseStatusException.class);
        verify(worker, never()).processar(any());
    }

    @Test
    @DisplayName("aviso simulado aparece como simulado e pode ser reenviado")
    void simuladoReenvia() {
        AccNotificacaoEnvio e = envio(StatusEnvio.ENVIADO, Instant.now(), "fake-wa-1");
        assertThat(EnvioResponse.from(e).simulado()).isTrue();
        service.reenviar(e.getId());
        verify(worker).processar(e.getId());
    }

    @Test
    @DisplayName("aviso de ontem perdeu a validade")
    void foraDaJanelaERecusado() {
        AccNotificacaoEnvio e = envio(StatusEnvio.FALHOU, Instant.now().minus(Duration.ofHours(25)), null);
        assertThatThrownBy(() -> service.reenviar(e.getId())).hasMessageContaining("24 horas");
        verify(fila, never()).reabrir(any());
    }
}
