package br.com.alfaschool.backend.application.financeiro;

import br.com.alfaschool.backend.application.financeiro.dto.GeracaoResponse;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ContratoRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FinanceiroSchedulerTest {

    @Mock private ContratoRepository contratoRepository;
    @Mock private FinanceiroService financeiroService;
    @InjectMocks private FinanceiroScheduler scheduler;

    @Test
    @DisplayName("a falha de uma escola nao impede a geracao das outras")
    void isolaFalha() {
        UUID ruim = UUID.randomUUID();
        UUID boa = UUID.randomUUID();
        when(contratoRepository.tenantsComContratoAtivo()).thenReturn(List.of(ruim, boa));
        when(financeiroService.gerarCompetencia(eq(ruim), any())).thenThrow(new IllegalStateException("dado ruim"));
        when(financeiroService.gerarCompetencia(eq(boa), any())).thenReturn(new GeracaoResponse("2026-09", 1, 0));

        scheduler.gerarMesCorrente();

        verify(financeiroService).gerarCompetencia(eq(boa), any(YearMonth.class));
    }
}
