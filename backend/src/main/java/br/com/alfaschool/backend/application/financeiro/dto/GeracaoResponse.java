package br.com.alfaschool.backend.application.financeiro.dto;

/**
 * @param geradas      cobrancas emitidas agora
 * @param jaExistentes contratos que ja tinham a cobranca desta competencia
 */
public record GeracaoResponse(String competencia, int geradas, int jaExistentes) {}
