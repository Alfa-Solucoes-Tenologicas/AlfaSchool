package br.com.alfaschool.backend.application.financeiro;

import br.com.alfaschool.backend.application.financeiro.dto.GeracaoResponse;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ContratoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.YearMonth;
import java.util.UUID;

/**
 * Emite as cobrancas do mes corrente de todos os contratos ativos.
 *
 * Roda FORA de requisicao, sem TenantContext: o tenant vem dos contratos e
 * segue explicito. Cada escola e' uma transacao propria (gerarCompetencia),
 * entao o erro de uma nao desfaz nem impede as outras.
 *
 * So' o mes corrente: competencia passada que nunca foi cobrada pode ter sido
 * acertada por fora, e emiti-la sozinha encheria a escola de atraso. Para
 * essas existe o botao "Gerar cobrancas da competencia".
 */
@Component
public class FinanceiroScheduler {

    private static final Logger log = LoggerFactory.getLogger(FinanceiroScheduler.class);

    private final ContratoRepository contratoRepository;
    private final FinanceiroService financeiroService;

    public FinanceiroScheduler(ContratoRepository contratoRepository, FinanceiroService financeiroService) {
        this.contratoRepository = contratoRepository;
        this.financeiroService = financeiroService;
    }

    /**
     * Por intervalo, e nao num horario da madrugada: ha instalacao em maquina
     * que fica desligada a' noite, e um cron de meia-noite nunca rodaria
     * nela. Repetir no mesmo dia nao custa nada — a geracao e' idempotente.
     */
    @Scheduled(fixedDelayString = "PT6H", initialDelayString = "PT3M")
    public void gerarMesCorrente() {
        YearMonth mes = YearMonth.now(FinanceiroService.FUSO_ESCOLA);
        for (UUID tenantId : contratoRepository.tenantsComContratoAtivo()) {
            try {
                GeracaoResponse r = financeiroService.gerarCompetencia(tenantId, mes);
                if (r.geradas() > 0) {
                    log.info("Tenant {}: {} cobrancas geradas para {}", tenantId, r.geradas(), mes);
                }
            } catch (RuntimeException e) {
                log.error("Falha ao gerar cobrancas do tenant {} em {}", tenantId, mes, e);
            }
        }
    }
}
