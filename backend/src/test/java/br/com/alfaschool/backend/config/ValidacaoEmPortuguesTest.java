package br.com.alfaschool.backend.config;

import br.com.alfaschool.backend.infrastructure.config.ValidacaoEmPortuguesConfig;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Anotacao sem {@code message} tem de responder em portugues: a API inteira
 * fala portugues, e "must not be null" ja chegou ao usuario na tela de
 * restricoes judiciais.
 */
class ValidacaoEmPortuguesTest {

    record Exemplo(@NotNull UUID alunoId, @NotBlank String descricao, @Size(max = 3) String sigla) {}

    private static LocalValidatorFactoryBean validador() {
        LocalValidatorFactoryBean v = new ValidacaoEmPortuguesConfig().defaultValidator();
        v.afterPropertiesSet();
        return v;
    }

    @Test
    @DisplayName("as mensagens padrao do Bean Validation saem em portugues")
    void mensagensEmPortugues() {
        var erros = validador().validate(new Exemplo(null, "  ", "abcd"));
        var mensagens = erros.stream().map(e -> e.getMessage()).toList();

        assertThat(mensagens).hasSize(3);
        assertThat(mensagens).noneMatch(m -> m.startsWith("must ") || m.startsWith("size must"));
        assertThat(mensagens).anyMatch(m -> m.contains("nulo"));
        assertThat(mensagens).anyMatch(m -> m.contains("branco"));
        assertThat(mensagens).anyMatch(m -> m.contains("tamanho"));
    }
}
