/**
 * Onde a sessão mora no navegador e como ela se renova.
 *
 * O login sempre devolveu um refresh token de 7 dias que ninguém usava: ao
 * vencer o token de acesso, a pessoa perdia o que estava digitando e caía no
 * login. Fica fora do React porque quem descobre o 401 é a camada HTTP.
 */
const API_BASE = "/api/v1";
const K_TOKEN = "alfaschool_token";
const K_REFRESH = "alfaschool_refresh_token";
const K_USER = "alfaschool_user";

export const EVENTO_SESSAO = "alfaschool:sessao";

export const lerToken = () => localStorage.getItem(K_TOKEN);

export function lerUsuario() {
  try {
    return JSON.parse(localStorage.getItem(K_USER) || "null");
  } catch {
    return null;
  }
}

export function gravarSessao({ accessToken, refreshToken, usuario }) {
  if (accessToken) localStorage.setItem(K_TOKEN, accessToken);
  if (refreshToken) localStorage.setItem(K_REFRESH, refreshToken);
  if (usuario) localStorage.setItem(K_USER, JSON.stringify(usuario));
  window.dispatchEvent(new Event(EVENTO_SESSAO));
}

export function limparSessao() {
  [K_TOKEN, K_REFRESH, K_USER].forEach((k) => localStorage.removeItem(k));
}

export function encerrarSessao() {
  limparSessao();
  window.location.href = "/login";
}

async function postar(caminho, corpo, token) {
  const res = await fetch(`${API_BASE}${caminho}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(corpo),
  });
  // Servidor fora do ar não é sessão inválida: derrubar o login por causa de
  // um 502 faria todo mundo digitar a senha de novo a cada reinício.
  if (res.status >= 500) throw new Error("O servidor não conseguiu responder agora. Tente de novo.");
  if (!res.ok) return null;
  return (await res.json())?.data ?? null;
}

let renovando = null;

/** Devolve um token novo, ou null se a sessão acabou de verdade. */
export function renovarSessao(tokenRecusado) {
  // Outra aba já renovou: basta usar o dela.
  const atual = lerToken();
  if (atual && atual !== tokenRecusado) return Promise.resolve(atual);
  // Várias telas pedindo ao mesmo tempo compartilham uma renovação só.
  renovando ??= renovar().finally(() => { renovando = null; });
  return renovando;
}

async function renovar() {
  const refresh = localStorage.getItem(K_REFRESH);
  const usuario = lerUsuario();
  if (!refresh || !usuario) return null;

  const nova = await postar("/auth/refresh", { refreshToken: refresh });
  if (!nova) return null;

  let accessToken = nova.accessToken;
  let dados = { ...usuario, roles: nova.roles, permissoes: nova.permissoes, modulos: nova.modulos };

  // Superadmin dentro de uma rede: a renovação devolve o token do tenant
  // mestre. Sem reentrar na rede ele passaria a ver outra base sem perceber.
  if (usuario.tenantNome) {
    const rede = await postar("/auth/selecionar-rede", { tenantId: usuario.tenantId }, accessToken);
    if (!rede) return null;
    accessToken = rede.accessToken;
    dados = { ...dados, roles: rede.roles || dados.roles, permissoes: rede.permissoes, modulos: rede.modulos };
  }

  gravarSessao({ accessToken, refreshToken: nova.refreshToken, usuario: dados });
  return accessToken;
}
