import { encerrarSessao, lerToken, renovarSessao } from "./sessao";

const API_BASE = "/api/v1";

function enviar(url, options, token) {
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }).catch(() => {
    // O fetch rejeita com "Failed to fetch", em inglês e sem dizer nada.
    const erro = new Error("Sem conexão com o servidor. Verifique a internet e tente de novo.");
    erro.status = 0;
    throw erro;
  });
}

async function request(endpoint, options = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;
  const token = lerToken();

  let res = await enviar(url, options, token);
  if (res.status === 401) {
    const novo = await renovarSessao(token);
    if (novo) res = await enviar(url, options, novo);
  }
  if (res.status === 401) {
    encerrarSessao();
    throw new Error("Sessão expirada. Faça login novamente.");
  }

  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      data?.message ||
      data?.error ||
      (res.status >= 500
        ? "O servidor não conseguiu responder agora. Tente de novo em instantes."
        : `Erro ${res.status}: ${res.statusText}`);
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  // Unwrap ApiResponse wrapper: { data: ..., message: ..., status: ... }
  if (data && typeof data === "object" && "data" in data) {
    return data.data;
  }

  return data;
}

export const api = {
  get: (url) => request(url),
  post: (url, body) =>
    request(url, { method: "POST", body: JSON.stringify(body) }),
  put: (url, body) =>
    request(url, { method: "PUT", body: JSON.stringify(body) }),
  patch: (url, body) =>
    request(url, { method: "PATCH", body: JSON.stringify(body) }),
  delete: (url) => request(url, { method: "DELETE" }),
};
