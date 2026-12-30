package br.com.alfaschool.backend.access.painel;

import br.com.alfaschool.backend.application.access.painel.PainelService;
import br.com.alfaschool.backend.application.access.painel.PainelTokenService;
import br.com.alfaschool.backend.application.access.painel.dto.PainelFonteRequest;
import br.com.alfaschool.backend.application.access.painel.dto.PainelRequest;
import br.com.alfaschool.backend.application.access.shared.NomesJdbc;
import br.com.alfaschool.backend.domain.access.estrutura.AccSala;
import br.com.alfaschool.backend.domain.access.painel.AccPainelFonte;
import br.com.alfaschool.backend.domain.access.shared.EscopoPainel;
import br.com.alfaschool.backend.domain.access.shared.TipoPainel;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPainelDispositivoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPainelFonteRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPainelRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPortariaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccSalaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PainelServiceTest {

    private static final UUID TENANT = UUID.randomUUID();
    private static final UUID UNIDADE = UUID.randomUUID();
    private static final UUID SALA = UUID.randomUUID();

    @Mock private AccPainelRepository painelRepository;
    @Mock private AccPainelFonteRepository fonteRepository;
    @Mock private AccPainelDispositivoRepository dispositivoRepository;
    @Mock private PainelTokenService tokenService;
    @Mock private TurmaRepository turmaRepository;
    @Mock private AccSalaRepository salaRepository;
    @Mock private AccPortariaRepository portariaRepository;
    @Mock private NomesJdbc nomes;
    @InjectMocks private PainelService service;

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(TENANT);
        when(painelRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(fonteRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(nomes.unidades(any(), any())).thenReturn(Map.of(UNIDADE, "Matriz"));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void salaDoTenant(UUID tenant) {
        AccSala sala = new AccSala();
        sala.setTenantId(tenant);
        when(salaRepository.findById(SALA)).thenReturn(Optional.of(sala));
    }

    private static PainelRequest pedido(List<PainelFonteRequest> fontes) {
        return new PainelRequest(UNIDADE, "Sala 1", "sala-1", TipoPainel.SALA, true, 20, true, fontes);
    }

    @Test
    @DisplayName("painel e fontes entram juntos: TV nao nasce vazia")
    void criaComFontes() {
        salaDoTenant(TENANT);

        service.criar(pedido(List.of(new PainelFonteRequest(EscopoPainel.SALA, SALA))));

        ArgumentCaptor<AccPainelFonte> fonte = ArgumentCaptor.forClass(AccPainelFonte.class);
        verify(fonteRepository).save(fonte.capture());
        assertThat(fonte.getValue().getReferenciaId()).isEqualTo(SALA);
        assertThat(fonte.getValue().getTenantId()).isEqualTo(TENANT);
    }

    @Test
    @DisplayName("sala de outra escola nao vira fonte do painel")
    void recusaSalaDeOutroTenant() {
        salaDoTenant(UUID.randomUUID());

        assertThatThrownBy(() -> service.criar(pedido(
                List.of(new PainelFonteRequest(EscopoPainel.SALA, SALA)))))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Sala não encontrada");
        verify(fonteRepository, never()).save(any());
    }

    @Test
    @DisplayName("fontes ausentes no pedido preservam as atuais")
    void semFontesNaoMexe() {
        service.criar(pedido(null));

        verify(fonteRepository, never()).deleteAll(any());
        verify(fonteRepository, never()).save(any());
    }
}
