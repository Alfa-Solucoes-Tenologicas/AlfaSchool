import { useEffect, useState } from "react";
import { api } from "../../services/api";
import { useTextoAtrasado } from "../../hooks/useLista";

/**
 * Escolha por busca no servidor, para cadastros que não cabem num <select>.
 * Mesmo comportamento do SeletorAluno, para qualquer lista paginada com `q`.
 *
 * `nome` e `detalhe` dizem como mostrar cada item.
 */
export function SeletorBusca({
  id,
  caminho,
  escolhido,
  onEscolher,
  nome = (x) => x.nome,
  detalhe = () => "",
  placeholder = "Digite para buscar",
  vazio = "Nada encontrado.",
}) {
  const [texto, setTexto] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [resposta, setResposta] = useState({ url: "", itens: [], erro: "" });
  const busca = useTextoAtrasado(texto);
  const url = `${caminho}${caminho.includes("?") ? "&" : "?"}page=0&size=6&q=${encodeURIComponent(busca)}`;

  useEffect(() => {
    let atual = true;
    api
      .get(url)
      .then((d) => atual && setResposta({ url, itens: d?.content ?? [], erro: "" }))
      .catch((e) => atual && setResposta({ url, itens: [], erro: e.message }));
    return () => {
      atual = false;
    };
  }, [url, tentativa]);

  if (escolhido) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span>
          <strong>{nome(escolhido)}</strong>
          {detalhe(escolhido) && <span className="ac-meta"> · {detalhe(escolhido)}</span>}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEscolher(null)}>
          Trocar
        </button>
      </div>
    );
  }

  const aviso = { padding: "8px 12px" };
  return (
    <div>
      <input
        id={id}
        className="form-input"
        type="search"
        autoComplete="off"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={placeholder}
      />
      <div
        className="mt-2"
        style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", maxHeight: 210, overflowY: "auto" }}
      >
        {resposta.erro ? (
          <p className="form-error" style={aviso}>
            {resposta.erro}{" "}
            <button type="button" className="btn-link" onClick={() => setTentativa((t) => t + 1)}>
              Tentar novamente
            </button>
          </p>
        ) : resposta.url !== url ? (
          <p className="form-hint" style={aviso}>Buscando...</p>
        ) : resposta.itens.length === 0 ? (
          <p className="form-hint" style={aviso}>{vazio}</p>
        ) : (
          resposta.itens.map((x) => (
            <button
              key={x.id}
              type="button"
              className="btn btn-ghost w-full"
              style={{ justifyContent: "space-between", whiteSpace: "normal", textAlign: "left" }}
              onClick={() => onEscolher(x)}
            >
              <span style={{ color: "var(--color-text)" }}>{nome(x)}</span>
              <span className="text-xs text-muted">{detalhe(x)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
