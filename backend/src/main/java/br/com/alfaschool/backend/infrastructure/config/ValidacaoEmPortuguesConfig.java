package br.com.alfaschool.backend.infrastructure.config;

import jakarta.validation.MessageInterpolator;
import org.hibernate.validator.messageinterpolation.ResourceBundleMessageInterpolator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

import java.util.Locale;

/**
 * Faz o Bean Validation falar portugues.
 *
 * Toda a API responde em portugues, mas 117 anotacoes espalhadas por 38 DTOs
 * nao declaram {@code message}. Nesses casos o Hibernate Validator usa o texto
 * padrao, interpolado no locale da JVM — e dentro do container a JVM esta em
 * ingles. O resultado chegava ao usuario assim:
 *
 * <pre>
 *   POST /access/restricoes  ->  400 "must not be null"
 *   POST /access/restricoes  ->  400 "must not be blank"
 * </pre>
 *
 * Escrever as 117 mensagens a mao resolveria so' as de hoje: a proxima
 * anotacao sem {@code message} voltaria a responder em ingles. Fixar o locale
 * aqui resolve todas de uma vez, inclusive as que ainda nao existem — o
 * proprio Hibernate Validator ja' empacota
 * {@code ValidationMessages_pt_BR.properties}.
 *
 * {@code message} explicito continua valendo e continua sendo preferido: o
 * texto padrao diz que o campo e' obrigatorio, mas nao diz qual campo nem
 * por que.
 */
@Configuration
public class ValidacaoEmPortuguesConfig {

    private static final Locale PT_BR = Locale.of("pt", "BR");

    @Bean
    public LocalValidatorFactoryBean defaultValidator() {
        LocalValidatorFactoryBean validador = new LocalValidatorFactoryBean();
        validador.setMessageInterpolator(new InterpoladorFixoPtBr());
        return validador;
    }

    /**
     * Responde sempre em pt-BR: a escola e' brasileira e o resto da API nao
     * negocia idioma com o cliente.
     *
     * <b>Sobrescreva a versao de TRES argumentos.</b> O
     * {@code LocalValidatorFactoryBean} embrulha o interpolador configurado num
     * {@code LocaleContextMessageInterpolator}, que sempre chama
     * {@code interpolate(mensagem, contexto, LocaleContextHolder.getLocale())}.
     * Sobrescrever a versao de dois argumentos compila, instala e nunca e'
     * chamada — a API continuava respondendo "must not be null" com o bean no
     * ar, sem nenhum sinal de erro.
     *
     * O locale recebido e' descartado de proposito: o idioma da resposta nao
     * depende do cabecalho Accept-Language do navegador de quem abriu a tela.
     */
    private static final class InterpoladorFixoPtBr extends ResourceBundleMessageInterpolator {

        @Override
        public String interpolate(String mensagem, MessageInterpolator.Context contexto, Locale ignorado) {
            return super.interpolate(mensagem, contexto, PT_BR);
        }
    }
}
