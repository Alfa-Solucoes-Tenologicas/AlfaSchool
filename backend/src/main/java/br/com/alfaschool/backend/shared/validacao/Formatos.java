package br.com.alfaschool.backend.shared.validacao;

/**
 * Expressoes de {@code @Pattern} usadas por mais de um DTO de cadastro.
 *
 * Todas aceitam string vazia: UF, CEP e telefone sao opcionais em quase todo
 * cadastro — a escola matricula a crianca antes de ter o endereco completo.
 * O que nao pode e' "XX" entrar como estado e depois quebrar todo relatorio
 * por regiao.
 *
 * Valor de {@code @Pattern} precisa ser constante de compilacao, por isso sao
 * {@code static final String} com literal, e nao enum nem lista.
 */
public final class Formatos {

    private Formatos() {
    }

    /** As 27 unidades federativas. Aceita minuscula; o service grava em maiuscula. */
    public static final String UF =
            "(?i)^$|^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$";

    public static final String UF_MENSAGEM = "Informe uma UF brasileira válida (ex.: ES)";

    /** Oito digitos, com ou sem hifen. */
    public static final String CEP = "^$|^\\d{5}-?\\d{3}$";

    public static final String CEP_MENSAGEM = "CEP deve ter 8 dígitos (ex.: 29100-000)";

    /**
     * Dez ou onze digitos, aceitando parenteses, espaco, hifen e +55. Nao
     * valida DDD: a lista muda, e telefone errado no cadastro nao impede a
     * crianca de ser entregue — so' atrasa um aviso.
     */
    public static final String TELEFONE = "^$|^\\+?[\\d\\s()\\-]{10,20}$";

    public static final String TELEFONE_MENSAGEM = "Telefone deve ter DDD e número (ex.: (27) 99999-0000)";
}
