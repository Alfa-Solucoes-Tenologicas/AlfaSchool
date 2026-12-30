package br.com.alfaschool.backend.access.controlid;

import br.com.alfaschool.backend.application.dispositivo.DispositivoService;
import br.com.alfaschool.backend.application.dispositivo.dto.DispositivoRequest;
import br.com.alfaschool.backend.domain.access.estrutura.AccPortaria;
import br.com.alfaschool.backend.domain.access.shared.FuncaoDispositivo;
import br.com.alfaschool.backend.domain.access.shared.ModoSync;
import br.com.alfaschool.backend.domain.access.shared.SentidoAcesso;
import br.com.alfaschool.backend.domain.dispositivo.Dispositivo;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPortariaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DispositivoRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DispositivoServiceTest {

    private static final UUID TENANT = UUID.randomUUID();
    private static final UUID LEITOR = UUID.randomUUID();
    private static final UUID PORTARIA = UUID.randomUUID();
    private static final UUID UNIDADE = UUID.randomUUID();

    private final DispositivoRepository dispositivos = mock(DispositivoRepository.class);
    private final AccPortariaRepository portarias = mock(AccPortariaRepository.class);
    private final DispositivoService service = new DispositivoService(dispositivos, portarias);
    private final Dispositivo leitor = new Dispositivo();

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(TENANT);
        leitor.setTenantId(TENANT);
        leitor.setApiToken("token-atual");
        leitor.setFabricante("Control iD");
        when(dispositivos.findById(LEITOR)).thenReturn(Optional.of(leitor));
        when(dispositivos.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    private void portariaDoTenant(UUID tenant) {
        AccPortaria portaria = new AccPortaria();
        portaria.setTenantId(tenant);
        portaria.setUnitId(UNIDADE);
        when(portarias.findById(PORTARIA)).thenReturn(Optional.of(portaria));
    }

    private static DispositivoRequest edicao() {
        return new DispositivoRequest("Catraca 1", null, null, "iDBlock", "10.0.0.5", 80, "S1",
                null, null, PORTARIA, FuncaoDispositivo.MISTO, SentidoAcesso.INDEFINIDO, ModoSync.AGENTE, true);
    }

    @Test
    @DisplayName("editar o leitor nao apaga token nem fabricante e herda a unidade da portaria")
    void edicaoPreservaOQueNaoVeio() {
        portariaDoTenant(TENANT);

        service.update(LEITOR, edicao());

        assertThat(leitor.getApiToken()).isEqualTo("token-atual");
        assertThat(leitor.getFabricante()).isEqualTo("Control iD");
        assertThat(leitor.getUnitId()).isEqualTo(UNIDADE);
    }

    @Test
    @DisplayName("portaria de outra escola e recusada")
    void portariaDeOutroTenant() {
        portariaDoTenant(UUID.randomUUID());

        assertThatThrownBy(() -> service.update(LEITOR, edicao()))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Portaria não encontrada");
    }
}
