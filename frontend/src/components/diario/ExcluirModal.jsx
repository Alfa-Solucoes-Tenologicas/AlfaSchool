import { useState } from "react";
import { api } from "../../services/api";
import { ConfirmarModal } from "../access/ConfirmarModal";

/**
 * Confirma e exclui um cadastro. A recusa do servidor ("há turmas neste
 * curso...") aparece dentro da própria janela, que continua aberta.
 *
 * Monte só enquanto houver o que excluir.
 */
export function ExcluirModal({ caminho, titulo, children, onFechar, onExcluido }) {
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  const excluir = async () => {
    setProcessando(true);
    setErro("");
    try {
      await api.delete(caminho);
      onExcluido();
    } catch (e) {
      setErro(e.message);
      setProcessando(false);
    }
  };

  return (
    <ConfirmarModal aberto titulo={titulo} textoConfirmar="Excluir" erro={erro} processando={processando}
      onCancelar={onFechar} onConfirmar={excluir}>
      {children}
    </ConfirmarModal>
  );
}
