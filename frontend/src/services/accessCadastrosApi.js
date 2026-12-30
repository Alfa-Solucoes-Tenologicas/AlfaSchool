import { api } from "./api";

/**
 * Camada fina sobre o cliente HTTP para o módulo de Controle de Acesso.
 *
 * As funções não lançam: devolvem { ok, data, erro, status }. O `erro` é
 * sempre o texto que o servidor mandou. Antes, qualquer 404 ou 503 virava
 * "recurso ainda não publicado", e "Aluno não encontrado" ou "Não foi possível
 * conferir a restrição judicial" nunca chegavam a quem estava operando.
 */
async function envelope(promise) {
  try {
    return { ok: true, data: await promise, erro: "", status: 200 };
  } catch (err) {
    return { ok: false, data: null, erro: err.message || "Falha inesperada.", status: err.status ?? 0 };
  }
}

export const accessApi = {
  get: (url) => envelope(api.get(url)),
  post: (url, body) => envelope(api.post(url, body)),
  put: (url, body) => envelope(api.put(url, body)),
  patch: (url, body) => envelope(api.patch(url, body)),
  delete: (url) => envelope(api.delete(url)),
};

/** Monta a querystring ignorando valores vazios. */
export function qs(obj = {}) {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    p.set(k, String(v));
  });
  return p.toString();
}

/** Normaliza Page<T> do Spring ou uma lista crua. */
export function comoLista(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.content)) return data.content;
  return [];
}

export function comoTotal(data) {
  if (typeof data?.totalElements === "number") return data.totalElements;
  return comoLista(data).length;
}

/**
 * Carrega uma lista auxiliar (selects) INTEIRA. A API não entrega mais de 200
 * linhas por página: pedir `size=500` devolvia 200 e o resto sumia do select
 * sem aviso. `aoFalhar` recebe a mensagem de erro — select vazio sem explicação
 * parece cadastro vazio.
 */
export async function carregarAuxiliar(caminho, aoFalhar) {
  const sep = caminho.includes("?") ? "&" : "?";
  const itens = [];
  for (let page = 0; page < 25; page++) {
    const r = await accessApi.get(`${caminho}${sep}page=${page}&size=200`);
    if (!r.ok) {
      aoFalhar?.(r.erro);
      return itens;
    }
    const lote = comoLista(r.data);
    itens.push(...lote);
    if (lote.length === 0 || itens.length >= comoTotal(r.data)) break;
  }
  return itens;
}

const ESTRUTURA_VAZIA = { unidades: [], turmas: [], salas: [], portarias: [] };

/**
 * Nomes de unidade, turma, sala e portaria para montar filtro. Serve a quem
 * usa o módulo sem poder abrir o cadastro da estrutura (portaria, secretaria,
 * financeiro): os cadastros respondem 403 para esses perfis.
 */
export async function carregarEstrutura(aoFalhar) {
  const r = await accessApi.get("/access/opcoes/estrutura");
  if (!r.ok) aoFalhar?.(r.erro);
  return { ...ESTRUTURA_VAZIA, ...(r.data || {}) };
}
