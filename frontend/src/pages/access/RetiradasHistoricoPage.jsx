import { useEffect, useState } from "react";
import { accessApi, carregarEstrutura } from "../../services/accessCadastrosApi";
import { useLista, useTextoAtrasado } from "../../hooks/useLista";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { BlocoEstado, LinhasEstado } from "../../components/access/EstadoLista";
import { Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { FotoPessoa } from "../../components/access/FotoPessoa";
import { StatusRetiradaBadge } from "../../components/access/StatusRetiradaBadge";
import { formatarData, formatarDataHora, formatarHora, hojeIso, isoComDiferencaDeDias } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const STATUS = [
  ["SOLICITADA", "Aguardando"],
  ["PREPARANDO", "Preparando"],
  ["PRONTO", "Pronto"],
  ["ENTREGUE", "Entregue"],
  ["CANCELADA", "Cancelada"],
  ["NEGADA", "Negada"],
];

const ORIGEM = {
  CATRACA: "Leitor da portaria",
  PAINEL: "Painel",
  ADMIN: "Tela da coordenação",
  SISTEMA: "Rotina automática",
};

const origemDaRetirada = (r) => (r.retiradaManual ? "Manual" : "Leitor da portaria");
const saidaEmAberto = (r) => r.status === "ENTREGUE" && !r.saidaEm;

export function RetiradasHistoricoPage() {
  const [busca, setBusca] = useState("");
  const [unitId, setUnitId] = useState("");
  const [status, setStatus] = useState("");
  const [inicio, setInicio] = useState(isoComDiferencaDeDias(-7));
  const [fim, setFim] = useState(hojeIso());
  const [unidades, setUnidades] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [detalheId, setDetalheId] = useState(null);

  const q = useTextoAtrasado(busca);
  const periodoInvertido = !!inicio && !!fim && fim < inicio;
  const lista = useLista("/access/retiradas/historico/paginado", {
    q,
    unitId,
    status,
    inicio,
    fim: periodoInvertido ? inicio : fim,
  });

  useEffect(() => {
    carregarEstrutura((mensagem) => setFeedback({ tipo: "erro", mensagem })).then((e) => setUnidades(e.unidades));
  }, []);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Histórico de Retiradas</h1>
          <p className="page-subtitle">Quem buscou cada aluno, quando chegou, quando recebeu e quando saiu</p>
        </div>
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: "1 1 220px" }}>
              <label className="form-label" htmlFor="hist-busca">Aluno ou quem levou</label>
              <input
                id="hist-busca"
                className="form-input"
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Digite o nome"
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="hist-inicio">De</label>
              <input id="hist-inicio" className="form-input" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="hist-fim">Até</label>
              <input id="hist-fim" className="form-input" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="hist-status">Situação</label>
              <select id="hist-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todas</option>
                {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            {unidades.length > 1 && (
              <div className="form-field">
                <label className="form-label" htmlFor="hist-unidade">Unidade</label>
                <select id="hist-unidade" className="form-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">Todas</option>
                  {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </select>
              </div>
            )}
          </div>
          {periodoInvertido && (
            <span className="form-error">A data final é anterior à inicial. Mostrando só {formatarData(inicio)}.</span>
          )}
        </div>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Aluno</th>
              <th>Quem levou</th>
              <th>Chegada</th>
              <th>Entrega</th>
              <th>Saída efetiva</th>
              <th>Origem</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={8}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="History"
              tituloVazio="Nenhuma retirada no período"
              textoVazio="Amplie o período ou limpe os filtros."
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.aluno?.nome || "—"}</strong>
                  <div className="ac-meta">{r.turmaNome || "Sem turma"}</div>
                </td>
                <td>
                  {r.pessoaAutorizada?.nome || "Não informado"}
                  {r.pessoaAutorizada?.parentesco && <div className="ac-meta">{r.pessoaAutorizada.parentesco}</div>}
                </td>
                <td className="ac-mono">
                  {formatarHora(r.solicitadoEm)}
                  <div className="ac-meta">{formatarData(r.solicitadoEm)}</div>
                </td>
                <td className="ac-mono">{r.entregueEm ? formatarHora(r.entregueEm) : "—"}</td>
                <td className="ac-mono">
                  {r.saidaEm ? formatarHora(r.saidaEm) : "—"}
                  {saidaEmAberto(r) && <div className="ac-meta">sem registro</div>}
                </td>
                <td className="td-muted">{origemDaRetirada(r)}</td>
                <td><StatusRetiradaBadge status={r.status} /></td>
                <td>
                  <button className="btn btn-ghost btn-sm" onClick={() => setDetalheId(r.id)}>
                    <Icon name="Eye" size={13} /> Detalhes
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      {detalheId && (
        <DetalheRetirada
          id={detalheId}
          onFechar={() => setDetalheId(null)}
          onSaidaRegistrada={() => {
            setFeedback({ tipo: "sucesso", mensagem: "Saída registrada." });
            lista.recarregar();
          }}
        />
      )}
    </div>
  );
}

function DetalheRetirada({ id, onFechar, onSaidaRegistrada }) {
  const [versao, setVersao] = useState(0);
  const [resposta, setResposta] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [erroSaida, setErroSaida] = useState("");

  useEffect(() => {
    let atual = true;
    accessApi.get(`/access/retiradas/${id}`).then((r) => atual && setResposta(r));
    return () => {
      atual = false;
    };
  }, [id, versao]);

  const r = resposta?.data?.retirada;
  const passos = resposta?.data?.historico || [];

  const registrarSaida = async () => {
    setProcessando(true);
    setErroSaida("");
    const res = await accessApi.post(`/access/retiradas/${id}/registrar-saida`, {});
    setProcessando(false);
    if (!res.ok) {
      setErroSaida(res.erro);
      return;
    }
    setConfirmando(false);
    setVersao((v) => v + 1);
    onSaidaRegistrada();
  };

  return (
    <>
      <Modal
        isOpen
        onClose={onFechar}
        title="Detalhes da retirada"
        size="lg"
        footer={
          <>
            {r && saidaEmAberto(r) && (
              <SePermitido perm="ACESSO_RETIRADA_OPERAR">
                <button className="btn btn-brand" onClick={() => setConfirmando(true)}>
                  <Icon name="LogOut" size={14} /> Registrar saída agora
                </button>
              </SePermitido>
            )}
            <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
          </>
        }
      >
        {!r ? (
          <BlocoEstado
            carregando={!resposta}
            erro={resposta?.erro}
            onTentarNovamente={() => {
              setResposta(null);
              setVersao((v) => v + 1);
            }}
          />
        ) : (
          <>
            <div className="flex items-center gap-3 mb-4" style={{ flexWrap: "wrap" }}>
              <FotoPessoa foto={r.aluno?.fotoUrl} nome={r.aluno?.nome} size={48} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{r.aluno?.nome}</strong>
                <div className="ac-meta">
                  {[r.turmaNome, r.salaNome, r.portariaNome].filter(Boolean).join(" · ") || "Sem turma"}
                </div>
              </div>
              <StatusRetiradaBadge status={r.status} />
            </div>

            <div className="ac-kv mb-4">
              <Dado rotulo="Chegada de quem busca" valor={formatarDataHora(r.solicitadoEm)} />
              <Dado rotulo="Entrega do aluno" valor={r.entregueEm ? formatarDataHora(r.entregueEm) : "Não entregue"} />
              <Dado rotulo="Saída efetiva" valor={r.saidaEm ? formatarDataHora(r.saidaEm) : "Sem registro"} />
              <Dado
                rotulo="Quem levou"
                valor={[r.pessoaAutorizada?.nome || "Não informado", r.pessoaAutorizada?.parentesco].filter(Boolean).join(" · ")}
              />
              <Dado rotulo="Origem" valor={origemDaRetirada(r)} />
              {r.motivo && <Dado rotulo="Motivo" valor={r.motivo} />}
              {r.observacao && <Dado rotulo="Observação" valor={r.observacao} />}
            </div>

            <div className="ac-subcard-titulo"><Icon name="History" size={14} /> O que aconteceu</div>
            {passos.length === 0 ? (
              <p className="ac-meta">Nenhuma transição registrada.</p>
            ) : (
              <ul className="ac-hist-lista">
                {passos.map((p) => (
                  <li key={p.id} className="ac-hist-item">
                    <span className="ac-hist-quando">{formatarDataHora(p.createdAt)}</span>
                    <span>
                      <StatusRetiradaBadge status={p.statusNovo} />{" "}
                      <span className="ac-meta">
                        {p.userNome || ORIGEM[p.origem] || p.origem}
                        {p.userNome && p.origem ? ` · ${ORIGEM[p.origem] || p.origem}` : ""}
                      </span>
                      {p.motivo && <div>{p.motivo}</div>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Modal>

      <ConfirmarModal
        aberto={confirmando}
        titulo="Registrar saída"
        textoConfirmar="Registrar saída"
        variante="btn-brand"
        processando={processando}
        erro={erroSaida}
        onConfirmar={registrarSaida}
        onCancelar={() => setConfirmando(false)}
      >
        Confirma que <strong>{r?.aluno?.nome}</strong> já saiu da escola? O horário gravado é o de agora.
      </ConfirmarModal>
    </>
  );
}

function Dado({ rotulo, valor }) {
  return (
    <div className="ac-kv-item">
      <span className="ac-kv-rot">{rotulo}</span>
      <span className="ac-kv-val">{valor}</span>
    </div>
  );
}
