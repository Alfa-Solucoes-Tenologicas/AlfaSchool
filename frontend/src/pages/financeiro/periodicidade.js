/** Valor gravado -> rótulo e o que ela faz. A regra vive no FinanceiroService. */
export const PERIODICIDADES = {
  mensal: ["Mensal", "Uma cobrança por mês, no mesmo dia do início, até o contrato ser encerrado."],
  trimestral: ["Trimestral", "Uma cobrança a cada 3 meses, até o contrato ser encerrado."],
  semestral: ["Semestral", "Uma cobrança a cada 6 meses, até o contrato ser encerrado."],
  anual: ["Anual em 12 mensalidades", "As 12 mensalidades são emitidas de uma vez, na criação do contrato."],
  unico: ["Única", "Uma só cobrança, na data de início."],
};

export const rotuloPeriodicidade = (p) => PERIODICIDADES[p]?.[0] || p || "—";
export const regraPeriodicidade = (p) => PERIODICIDADES[p]?.[1] || "";
