import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useTextoAtrasado } from "../hooks/useLista";
import { formatarData } from "../utils/tempo";
import { Icon } from "./Icon";

/**
 * Escolha de aluno por busca no servidor.
 *
 * Um <select> com /alunos?size=200 some com o 201º aluno sem avisar — e a
 * API não entrega página maior que isso.
 *
 * `aluno` é o objeto escolhido (ou null); `onEscolher` recebe objeto ou null.
 */
export function SeletorAluno({ id, aluno, onEscolher }) {
  const [texto, setTexto] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [resposta, setResposta] = useState({ busca: null, itens: [], erro: "" });
  const busca = useTextoAtrasado(texto);

  useEffect(() => {
    let atual = true;
    api
      .get(`/alunos?size=6&q=${encodeURIComponent(busca)}`)
      .then((d) => atual && setResposta({ busca, itens: d?.content ?? [], erro: "" }))
      .catch((e) => atual && setResposta({ busca, itens: [], erro: e.message }));
    return () => {
      atual = false;
    };
  }, [busca, tentativa]);

  if (aluno) {
    return (
      <div className="flex items-center justify-between gap-2">
        <strong>{aluno.nome}</strong>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEscolher(null)}>
          Trocar aluno
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        id={id}
        className="form-input"
        type="search"
        autoComplete="off"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Digite o nome ou o CPF"
      />
      <div className="mt-2" style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", maxHeight: 210, overflowY: "auto" }}>
        {resposta.erro ? (
          <p className="form-error" style={{ padding: "8px 12px" }}>
            {resposta.erro}{" "}
            <button type="button" className="btn-link" onClick={() => setTentativa((t) => t + 1)}>
              Tentar novamente
            </button>
          </p>
        ) : resposta.busca !== busca ? (
          <p className="form-hint" style={{ padding: "8px 12px" }}>Buscando...</p>
        ) : resposta.itens.length === 0 ? (
          <p className="form-hint" style={{ padding: "8px 12px" }}>Nenhum aluno encontrado.</p>
        ) : (
          resposta.itens.map((a) => (
            <button
              key={a.id}
              type="button"
              className="btn btn-ghost w-full"
              style={{ justifyContent: "space-between", whiteSpace: "normal", textAlign: "left" }}
              onClick={() => onEscolher(a)}
            >
              <span style={{ color: "var(--color-text)" }}>{a.nome}</span>
              {/* Nascimento separa homônimos na hora de cobrar a família certa. */}
              <span className="text-xs text-muted">
                {a.dataNascimento ? formatarData(a.dataNascimento) : <Icon name="ChevronRight" size={12} />}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
