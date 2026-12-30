import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";

const ICONES = {
  info: "Info",
  sucesso: "CheckCircle",
  erro: "XCircle",
  alerta: "AlertCircle",
};

const SUMIR_SUCESSO_MS = 6000;

/**
 * Caixa de aviso fixa na tela (explicação de regra, alerta de bloqueio...).
 * Substitui o alert() nativo em tudo que é informativo.
 */
export function Aviso({ tipo = "info", titulo, children, icone }) {
  return (
    <div className={`ac-aviso ac-aviso-${tipo}`}>
      <Icon name={icone || ICONES[tipo] || "Info"} size={16} className="ac-aviso-icone" />
      <div>
        {titulo && <strong className="ac-aviso-titulo">{titulo}</strong>}
        <div className="ac-aviso-texto">{children}</div>
      </div>
    </div>
  );
}

/**
 * Mensagem de resultado de uma ação (salvou, falhou, endpoint indisponível).
 * `mensagem` vazia não renderiza nada.
 *
 * Com `onFechar` ela flutua acima de tudo. Antes ficava no topo da página, e
 * o erro de salvar um formulário aparecia atrás do fundo escurecido do modal:
 * a pessoa clicava em Salvar e, para ela, nada acontecia. Sem `onFechar` ela
 * continua no lugar onde foi escrita (dentro de um modal, por exemplo).
 *
 * Sucesso some sozinho; erro fica até ser lido.
 */
export function Feedback({ tipo = "info", mensagem, onFechar }) {
  const fecharRef = useRef(onFechar);
  useEffect(() => { fecharRef.current = onFechar; });

  useEffect(() => {
    if (!mensagem || tipo !== "sucesso") return undefined;
    const t = setTimeout(() => fecharRef.current?.(), SUMIR_SUCESSO_MS);
    return () => clearTimeout(t);
  }, [mensagem, tipo]);

  if (!mensagem) return null;

  const caixa = (
    <div
      className={`ac-aviso ac-aviso-${tipo} ac-aviso-dismiss ${onFechar ? "ac-aviso-flutuante" : ""}`}
      role={tipo === "erro" ? "alert" : "status"}
    >
      <Icon name={ICONES[tipo] || "Info"} size={16} className="ac-aviso-icone" />
      <div className="ac-aviso-texto">{mensagem}</div>
      {onFechar && (
        <button type="button" className="btn btn-ghost btn-xs ac-aviso-x" onClick={onFechar} aria-label="Fechar aviso">
          <Icon name="X" size={13} />
        </button>
      )}
    </div>
  );
  return onFechar ? createPortal(caixa, document.body) : caixa;
}
