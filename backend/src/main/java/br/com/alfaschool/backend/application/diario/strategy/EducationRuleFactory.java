package br.com.alfaschool.backend.application.diario.strategy;

import br.com.alfaschool.backend.domain.diario.TipoEnsino;
import org.springframework.stereotype.Component;

/**
 * Factory para obter a estratégia correta baseada no tipo de ensino.
 */
@Component
public class EducationRuleFactory {

    private final RegularEducationRule regularEducationRule;
    private final InfantilRule infantilRule;
    private final TecnicoRule tecnicoRule;

    public EducationRuleFactory(
            RegularEducationRule regularEducationRule,
            InfantilRule infantilRule,
            TecnicoRule tecnicoRule) {
        this.regularEducationRule = regularEducationRule;
        this.infantilRule = infantilRule;
        this.tecnicoRule = tecnicoRule;
    }

    /**
     * Retorna a estratégia apropriada para o tipo de ensino.
     *
     * @param tipoEnsino O tipo de ensino
     * @return A estratégia correspondente
     */
    public EducationRuleStrategy getStrategy(TipoEnsino tipoEnsino) {
        if (tipoEnsino == null) {
            return regularEducationRule;
        }

        return switch (tipoEnsino) {
            case INFANTIL -> infantilRule;
            case FUNDAMENTAL, MEDIO -> regularEducationRule;
            case TECNICO -> tecnicoRule;
        };
    }

    /**
     * Traduz o nível do curso (texto livre no cadastro) para o tipo de ensino.
     *
     * Havia DUAS traducoes, uma aqui e outra no MediaService, e elas
     * discordavam: "Profissionalizante" calculava como tecnico e era aprovado
     * pela regra do fundamental.
     */
    public TipoEnsino tipoPorNivel(String nivel) {
        if (nivel == null || nivel.isBlank()) {
            return TipoEnsino.FUNDAMENTAL;
        }
        String n = nivel.toLowerCase().trim();
        if (n.contains("infantil")) return TipoEnsino.INFANTIL;
        if (n.contains("técnico") || n.contains("tecnico") || n.contains("profissional")) return TipoEnsino.TECNICO;
        if (n.contains("médio") || n.contains("medio")) return TipoEnsino.MEDIO;
        return TipoEnsino.FUNDAMENTAL;
    }

    /** Retorna a estratégia baseada no nível do curso (string). */
    public EducationRuleStrategy getStrategyByNivel(String nivel) {
        return getStrategy(tipoPorNivel(nivel));
    }
}
