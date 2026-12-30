import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";

const TAMANHO = 20;

/**
 * Lista paginada da API com filtros.
 *
 * Trocar um filtro volta para a primeira página, e a resposta de um filtro
 * antigo que chega atrasada é descartada — sem isso, digitar rápido na busca
 * podia deixar na tela o resultado da letra anterior.
 *
 * `filtros` é um objeto simples; valores vazios não vão para a URL.
 */
export function useLista(caminho, filtros = {}) {
  const qs = new URLSearchParams(
    Object.entries(filtros).filter(([, v]) => v !== "" && v !== null && v !== undefined)
  ).toString();

  const [posicao, setPosicao] = useState({ qs, pagina: 0 });
  const [versao, setVersao] = useState(0);
  const [resultado, setResultado] = useState({ url: "", versao: 0, itens: [], total: 0, erro: "" });

  const pagina = posicao.qs === qs ? posicao.pagina : 0;
  const url = `${caminho}?${qs}${qs ? "&" : ""}page=${pagina}&size=${TAMANHO}`;

  useEffect(() => {
    let atual = true;
    api
      .get(url)
      .then((d) => {
        if (!atual) return;
        const itens = d?.content ?? [];
        const total = d?.totalElements ?? itens.length;
        // A ação sobre a última linha esvaziou a página: volta uma.
        if (itens.length === 0 && total > 0 && pagina > 0) setPosicao({ qs, pagina: pagina - 1 });
        else setResultado({ url, versao, itens, total, erro: "" });
      })
      .catch((e) => {
        if (atual) setResultado({ url, versao, itens: [], total: 0, erro: e.message });
      });
    return () => {
      atual = false;
    };
  }, [url, versao, qs, pagina]);

  // Recarregar depois de uma ação mantém as linhas na tela; só filtro, página
  // nova e "tentar novamente" mostram o esqueleto.
  const carregando = resultado.url !== url || (!!resultado.erro && resultado.versao !== versao);

  return {
    itens: resultado.itens,
    total: resultado.total,
    erro: resultado.erro,
    carregando,
    recarregar: useCallback(() => setVersao((v) => v + 1), []),
    paginacao: {
      page: pagina,
      total: resultado.total,
      totalPages: Math.ceil(resultado.total / TAMANHO),
      pageSize: TAMANHO,
      onPageChange: (p) => setPosicao({ qs, pagina: p }),
    },
  };
}

/** Só devolve o texto digitado depois que a pessoa para de digitar. */
export function useTextoAtrasado(texto, ms = 300) {
  const [atrasado, setAtrasado] = useState(texto);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(texto), ms);
    return () => clearTimeout(t);
  }, [texto, ms]);
  return atrasado.trim();
}
