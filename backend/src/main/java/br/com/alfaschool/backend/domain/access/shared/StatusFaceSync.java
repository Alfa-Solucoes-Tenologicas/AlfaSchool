package br.com.alfaschool.backend.domain.access.shared;

/** Veredito da foto POR equipamento. Sem isto a tela mente dizendo sincronizado quando o leitor recusou a face. */
// REMOCAO_PENDENTE: mandamos tirar e o agente ainda nao confirmou. O rosto PODE estar no leitor.
public enum StatusFaceSync { PENDENTE, ENVIADA, ACEITA, RECUSADA, REMOVIDA, REMOCAO_PENDENTE }
