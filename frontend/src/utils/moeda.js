const REAL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 1200.5 -> "R$ 1.200,50" ; null -> "—" */
export function formatarMoeda(valor) {
  return valor === null || valor === undefined ? "—" : REAL.format(Number(valor));
}
