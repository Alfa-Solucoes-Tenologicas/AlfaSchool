package br.com.alfaschool.backend.application.auth;

import java.util.List;
import java.util.Map;

/** E-mail e senha validos em mais de uma escola: a pessoa precisa escolher. */
public class EscolaAmbiguaException extends RuntimeException {

    private final transient List<Map<String, String>> escolas;

    public EscolaAmbiguaException(List<Map<String, String>> escolas) {
        super("Você tem acesso a mais de uma escola. Escolha em qual deseja entrar.");
        this.escolas = escolas;
    }

    public List<Map<String, String>> getEscolas() {
        return escolas;
    }
}
