import { useEffect, useRef } from "react";

/**
 * Sempre a versão mais nova de um valor ou função, para usar num setTimeout.
 *
 * O "Limpar" das listas zerava os filtros e chamava o `carregar` capturado
 * antes de zerar: os campos ficavam vazios e a lista continuava filtrada.
 */
export function useRefAtual(valor) {
  const ref = useRef(valor);
  useEffect(() => {
    ref.current = valor;
  });
  return ref;
}
