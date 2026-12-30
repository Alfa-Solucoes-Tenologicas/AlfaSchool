import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";

const obter = (caminho) => api.get(caminho);

/**
 * Uma leitura da API com carregando, erro e "tentar novamente" de verdade.
 *
 * `caminho` nulo quer dizer "ainda falta escolher algo": não busca nada.
 * Resposta que chega depois de a pessoa trocar o filtro é descartada — senão
 * a lista de uma turma aparecia embaixo do nome de outra.
 *
 * `buscar` precisa ser uma função estável (declarada fora do componente).
 */
export function useConsulta(caminho, buscar = obter) {
  const [versao, setVersao] = useState(0);
  const [resposta, setResposta] = useState({ caminho: null, versao: 0, dados: null, erro: "" });

  useEffect(() => {
    if (!caminho) return undefined;
    let atual = true;
    buscar(caminho)
      .then((dados) => atual && setResposta({ caminho, versao, dados, erro: "" }))
      .catch((e) => atual && setResposta({ caminho, versao, dados: null, erro: e.message }));
    return () => {
      atual = false;
    };
  }, [caminho, buscar, versao]);

  const respondida = !!caminho && resposta.caminho === caminho;
  return {
    dados: respondida ? resposta.dados : null,
    erro: respondida ? resposta.erro : "",
    // Recarregar depois de salvar mantém o conteúdo na tela; só a troca de
    // filtro e o "tentar novamente" mostram o esqueleto.
    carregando: !!caminho && (!respondida || (!!resposta.erro && resposta.versao !== versao)),
    versao: respondida ? resposta.versao : 0,
    recarregar: useCallback(() => setVersao((v) => v + 1), []),
  };
}

/** Lê todas as páginas de uma lista: num <select>, item cortado é item que não existe. */
export async function buscarTudo(caminho) {
  const itens = [];
  for (let pagina = 0; ; pagina += 1) {
    const d = await api.get(`${caminho}${caminho.includes("?") ? "&" : "?"}page=${pagina}&size=200`);
    if (Array.isArray(d)) return d;
    itens.push(...(d?.content ?? []));
    if (pagina + 1 >= (d?.totalPages ?? 1)) return itens;
  }
}
