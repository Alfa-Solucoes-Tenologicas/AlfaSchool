package br.com.alfaschool.backend.access.notificacao;

import br.com.alfaschool.backend.application.access.notificacao.NotificacaoRenderer;
import br.com.alfaschool.backend.application.access.notificacao.NotificacaoTemplateService;
import br.com.alfaschool.backend.application.access.notificacao.dto.TemplatePreviewRequest;
import br.com.alfaschool.backend.domain.access.shared.CanalNotificacao;
import br.com.alfaschool.backend.domain.access.shared.EventoNotificacao;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccNotificacaoTemplateRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;

/** A previa so' pode preencher o que o aviso real tambem preenche. */
class NotificacaoPreviaTest {

    private final NotificacaoTemplateService service = new NotificacaoTemplateService(
            mock(AccNotificacaoTemplateRepository.class), new NotificacaoRenderer());

    @BeforeEach
    void escola() {
        TenantContext.setTenantId(UUID.randomUUID());
    }

    @AfterEach
    void limpar() {
        TenantContext.clear();
    }

    private String previa(String corpo) {
        return service.preview(new TemplatePreviewRequest(EventoNotificacao.ENTRADA_CONFIRMADA,
                CanalNotificacao.EMAIL, "Aviso", corpo, null)).corpo();
    }

    @Test
    @DisplayName("Toda variavel oferecida na tela aparece preenchida na previa")
    void variaveisOferecidasSaoPreenchidas() {
        for (String v : new String[]{"aluno", "hora", "data", "responsavel", "pessoa", "motivo",
                "ordemChegada", "tipo", "gravidade", "descricao"}) {
            assertFalse(previa("{{" + v + "}}").isBlank(), v);
        }
    }

    @Test
    @DisplayName("Unidade nao e' preenchida pelos avisos: a previa mostra o buraco")
    void unidadeFicaVazia() {
        assertEquals("[]", previa("[{{unidade}}]"));
    }
}
