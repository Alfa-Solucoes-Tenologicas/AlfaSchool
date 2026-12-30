import { useState } from "react";
import { ConfirmarModal } from "../access/ConfirmarModal";

/**
 * Segura a troca de turma, data ou janela enquanto houver lançamento não
 * salvo: um clique fora do modal jogava fora a digitação da turma inteira.
 *
 * `marcar(true|false)` avisa se há rascunho; `tentar(fn)` executa `fn` na hora
 * ou depois da confirmação; `janela` é a confirmação, para colocar na página.
 */
export function useDescarte() {
  const [sujo, setSujo] = useState(false);
  const [pendente, setPendente] = useState(null);

  const tentar = (fn) => (sujo ? setPendente({ fn }) : fn());
  const janela = (
    <ConfirmarModal aberto={!!pendente} titulo="Descartar o que não foi salvo?" textoConfirmar="Descartar"
      onCancelar={() => setPendente(null)}
      onConfirmar={() => { setSujo(false); setPendente(null); pendente.fn(); }}>
      <p>Há lançamentos digitados que ainda não foram salvos. Se continuar, eles se perdem.</p>
    </ConfirmarModal>
  );
  return { marcar: setSujo, tentar, janela };
}
