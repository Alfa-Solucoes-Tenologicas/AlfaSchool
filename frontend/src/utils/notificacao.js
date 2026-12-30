/** Nomes em português dos eventos, canais e situações das notificações. */

export const EVENTOS = {
  ENTRADA_CONFIRMADA: "Entrada confirmada",
  SAIDA_CONFIRMADA: "Saída confirmada",
  RETIRADA_SOLICITADA: "Retirada solicitada",
  JORNADA_PROXIMA_FIM: "Jornada perto do fim",
  HORARIO_EXCEDIDO: "Horário excedido",
  TENTATIVA_NAO_AUTORIZADA: "Tentativa não autorizada",
  EQUIPAMENTO_OFFLINE: "Equipamento fora do ar",
  AUTORIZACAO_APROVADA: "Autorização aprovada",
};

export const CANAIS = { EMAIL: "E-mail", WHATSAPP: "WhatsApp" };

/**
 * Situação do envio como a pessoa entende. "Enviado" em canal simulado nunca
 * chegou à família, então ganha nome próprio.
 */
export function situacaoDoEnvio(envio) {
  if (envio.simulado) return { label: "Simulado, não chegou", classe: "badge-warning" };
  if (envio.lida) return { label: "Lido", classe: "badge-success" };
  if (envio.entregueEm) return { label: "Entregue", classe: "badge-success" };
  switch (envio.status) {
    case "ENVIADO": return { label: "Enviado ao provedor", classe: "badge-info" };
    case "PENDENTE": return { label: "Na fila", classe: "badge-secondary" };
    case "ENVIANDO": return { label: "Enviando", classe: "badge-info" };
    case "FALHOU": return { label: "Falhou", classe: "badge-danger" };
    case "EXPIRADO": return { label: "Expirou na fila", classe: "badge-secondary" };
    case "CANCELADO": return { label: "Cancelado", classe: "badge-secondary" };
    default: return { label: envio.status || "—", classe: "badge-secondary" };
  }
}
