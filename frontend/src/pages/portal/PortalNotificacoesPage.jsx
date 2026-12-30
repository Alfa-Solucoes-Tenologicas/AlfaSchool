import { useState } from "react";
import { api } from "../../services/api";
import { useLista } from "../../hooks/useLista";
import { Pagination } from "../../components/Pagination";
import { EVENTOS } from "../../utils/notificacao";
import { Icon } from "../../components/Icon";
import { BlocoEstado } from "../../components/access/EstadoLista";
import { Feedback } from "../../components/access/Feedback";
import { formatarDataHora } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const ICONE_POR_EVENTO = {
  ENTRADA_CONFIRMADA: "ArrowRight",
  SAIDA_CONFIRMADA: "ArrowLeft",
  RETIRADA_SOLICITADA: "UserCheck",
  TENTATIVA_NAO_AUTORIZADA: "AlertCircle",
  HORARIO_EXCEDIDO: "Clock",
  JORNADA_PROXIMA_FIM: "Clock",
  AUTORIZACAO_APROVADA: "Key",
};

export function PortalNotificacoesPage() {
  const [somenteNaoLidas, setSomenteNaoLidas] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const { itens, erro, carregando, recarregar, paginacao } = useLista("/access/portal/notificacoes", {
    naoLidas: somenteNaoLidas ? "true" : "",
  });

  const marcarLida = async (item) => {
    try {
      await api.post(`/access/portal/notificacoes/${item.id}/lida`, {});
      recarregar();
    } catch (err) {
      setFeedback({ tipo: "erro", mensagem: err.message });
    }
  };

  return (
    <div>
      <h1 className="ac-portal-titulo">Avisos</h1>
      <p className="ac-portal-sub">Mensagens enviadas pela escola e alertas automáticos.</p>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card mb-4">
        <div className="card-body">
          <label className="form-checkbox">
            <input
              type="checkbox"
              checked={somenteNaoLidas}
              onChange={(e) => setSomenteNaoLidas(e.target.checked)}
            />
            <span>Mostrar apenas os não lidos</span>
          </label>
        </div>
      </div>

      {(carregando || erro || itens.length === 0) && (
        <BlocoEstado
          carregando={carregando}
          erro={erro}
          vazio={itens.length === 0}
          icone="Bell"
          tituloVazio={somenteNaoLidas ? "Nenhum aviso não lido" : "Nenhum aviso recebido"}
          textoVazio="Avisos de entrada, saída e recados da escola aparecem aqui."
          onTentarNovamente={recarregar}
        />
      )}

      {!carregando &&
        !erro &&
        itens.map((item) => (
          <article
            className="ac-filho-card"
            key={item.id}
            style={item.lida ? { opacity: 0.72 } : undefined}
          >
            <header className="ac-filho-head">
              <Icon name={ICONE_POR_EVENTO[item.evento] || "Bell"} size={18} />
              <div>
                <div className="ac-filho-nome">{item.assunto || EVENTOS[item.evento] || "Aviso da escola"}</div>
                <div className="ac-filho-turma">
                  {formatarDataHora(item.enviadoEm || item.createdAt)}
                </div>
              </div>
              <span className="ac-filho-selo">
                {item.lida ? (
                  <span className="badge badge-secondary">Lido</span>
                ) : (
                  <button className="btn btn-ghost btn-sm" onClick={() => marcarLida(item)}>
                    <Icon name="Check" size={13} /> Marcar como lido
                  </button>
                )}
              </span>
            </header>
            <div className="ac-filho-body">
              <p style={{ fontSize: 13.5, whiteSpace: "pre-wrap" }}>{item.corpo}</p>
            </div>
          </article>
        ))}

      {!carregando && !erro && <Pagination {...paginacao} />}
    </div>
  );
}
