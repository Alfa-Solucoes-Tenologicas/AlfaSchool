/** Listas fechadas e rótulos das telas pedagógicas, num lugar só. */

export const TIPOS_AVALIACAO = [
  { value: "prova-escrita", label: "Prova escrita" },
  { value: "prova-oral", label: "Prova oral" },
  { value: "trabalho-escrito", label: "Trabalho escrito" },
  { value: "seminario", label: "Seminário" },
  { value: "projeto", label: "Projeto" },
  { value: "atividade", label: "Atividade" },
  { value: "simulado", label: "Simulado" },
  { value: "recuperacao", label: "Recuperação" },
  { value: "auto-avaliacao", label: "Autoavaliação" },
  { value: "outro", label: "Outro" },
];

export const PERIODOS = [
  { value: "1bim", label: "1º bimestre" },
  { value: "2bim", label: "2º bimestre" },
  { value: "3bim", label: "3º bimestre" },
  { value: "4bim", label: "4º bimestre" },
  { value: "1sem", label: "1º semestre" },
  { value: "2sem", label: "2º semestre" },
  { value: "anual", label: "Anual" },
];

export const STATUS_AVALIACAO = [
  { value: "rascunho", label: "Rascunho", badge: "badge-secondary" },
  { value: "publicada", label: "Publicada", badge: "badge-info" },
  { value: "aplicada", label: "Aplicada", badge: "badge-warning" },
  { value: "corrigida", label: "Corrigida", badge: "badge-success" },
];

const SITUACOES = {
  CURSANDO: { label: "Cursando", badge: "badge-info" },
  APROVADO: { label: "Aprovado", badge: "badge-success" },
  RECUPERACAO: { label: "Em recuperação", badge: "badge-warning" },
  REPROVADO: { label: "Reprovado", badge: "badge-danger" },
  REPROVADO_NOTA: { label: "Reprovado por nota", badge: "badge-danger" },
  REPROVADO_FREQUENCIA: { label: "Reprovado por frequência", badge: "badge-danger" },
  TRANCADO: { label: "Trancado", badge: "badge-secondary" },
  TRANSFERIDO: { label: "Transferido", badge: "badge-secondary" },
};

export const TURNO_LABELS = { manha: "Manhã", tarde: "Tarde", noite: "Noite", integral: "Integral" };

/** Aceita a grafia antiga ("Manhã") e a canônica ("manha"). */
export function rotuloTurno(turno) {
  const chave = (turno || "").toLowerCase().replace("ã", "a");
  return TURNO_LABELS[chave] || turno || "—";
}

/**
 * O período é texto livre no banco: bases antigas têm "1BIMESTRE" ao lado de
 * "1bim". O rótulo reconhece as duas; o valor gravado nunca é trocado aqui.
 */
export function rotuloPeriodo(periodo) {
  if (!periodo) return "Ano todo";
  const p = periodo.trim().toLowerCase();
  const achado = PERIODOS.find((x) => x.value === p);
  if (achado) return achado.label;
  const numerado = /^([1-4])\s*[ºo°]?[\s_-]*(bim|sem|tri)/.exec(p);
  if (!numerado) return periodo;
  const nomes = { bim: "bimestre", sem: "semestre", tri: "trimestre" };
  return `${numerado[1]}º ${nomes[numerado[2]]}`;
}

export function rotuloTipo(tipo) {
  if (!tipo) return "—";
  const t = tipo.toLowerCase();
  const achado = TIPOS_AVALIACAO.find((x) => x.value === t);
  return achado ? achado.label : tipo.charAt(0).toUpperCase() + tipo.slice(1).toLowerCase();
}

export function statusAvaliacao(status) {
  return STATUS_AVALIACAO.find((s) => s.value === (status || "").toLowerCase())
    || { label: status || "—", badge: "badge-secondary" };
}

export function situacaoAluno(situacao) {
  return SITUACOES[situacao] || { label: situacao || "Sem lançamentos", badge: "badge-secondary" };
}

/** Opções do select mais o valor gravado, se ele for de uma grafia antiga: editar não pode apagá-lo. */
export function comValorAtual(opcoes, valor, rotulo = (v) => v) {
  if (!valor || opcoes.some((o) => o.value === valor)) return opcoes;
  return [...opcoes, { value: valor, label: rotulo(valor) }];
}

/** Os períodos padrão e os que já existem gravados na turma, mesmo em grafia antiga. */
export function opcoesPeriodo(existentes = []) {
  return [...new Set(existentes)].reduce((lista, p) => comValorAtual(lista, p, rotuloPeriodo), PERIODOS);
}

/** 7.5 -> "7,5" ; null -> "—" */
export function formatarNota(n) {
  if (n === null || n === undefined || n === "") return "—";
  return Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function formatarPercentual(n) {
  return n === null || n === undefined ? "—" : `${formatarNota(n)}%`;
}

/**
 * Lê o número como a pessoa digita ("7,5" ou "7.5").
 * Devolve null para vazio e NaN para o que não é número.
 */
export function lerNumero(texto) {
  const t = String(texto ?? "").trim().replace(",", ".");
  if (t === "") return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/**
 * Casa o valor gravado com a lista da tela ignorando caixa e acento
 * ("presencial" -> "Presencial"). O que não casa volta como está: editar um
 * cadastro não pode trocar em silêncio o que a escola tinha gravado.
 */
export function canonico(lista, valor) {
  const limpar = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!valor) return "";
  return lista.find((v) => limpar(v) === limpar(valor)) || valor;
}

/** Lista de textos + o valor atual, se ele não estiver nela. */
export function comAtual(lista, valor) {
  return valor && !lista.includes(valor) ? [...lista, valor] : lista;
}

/** Texto de input numérico -> número ou null (nunca "" nem NaN para o servidor). */
export function numeroOuNulo(texto) {
  return texto === "" || texto === null || texto === undefined ? null : Number(texto);
}
