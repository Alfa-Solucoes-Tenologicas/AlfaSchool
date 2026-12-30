import { useEffect, useState } from "react";
import { accessApi, carregarEstrutura } from "../../services/accessCadastrosApi";
import { useLista } from "../../hooks/useLista";
import { usePermissao } from "../../hooks/usePermissao";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Aviso, Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { exportarCsv } from "../../utils/exportCsv";
import { formatarDataHora, formatarDuracao, hojeIso } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const PERM = "ACESSO_FECHAMENTO_GERIR";
const mesAtual = () => hojeIso().slice(0, 7);

function mesAnterior() {
  const [ano, mes] = mesAtual().split("-").map(Number);
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`;
}

function periodoDoMes(competencia) {
  const [ano, mes] = competencia.split("-").map(Number);
  const ultimo = new Date(ano, mes, 0).getDate();
  return { inicio: `${competencia}-01`, fim: `${competencia}-${String(ultimo).padStart(2, "0")}` };
}

const mesBr = (competencia) => (competencia ? competencia.split("-").reverse().join("/") : "—");

const SITUACAO = {
  FECHADO: { label: "Fechado", classe: "badge-success" },
  REABERTO: { label: "Reaberto", classe: "badge-warning" },
  ABERTO: { label: "Aberto", classe: "badge-secondary" },
};

export function FechamentosPage() {
  const [aba, setAba] = useState("meses");
  const [estrutura, setEstrutura] = useState({ unidades: [], turmas: [] });
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    carregarEstrutura((mensagem) => setFeedback({ tipo: "erro", mensagem })).then(setEstrutura);
  }, []);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Fechamento de Permanência</h1>
          <p className="page-subtitle">Congela o mês para a cobrança e mostra quem passou do horário contratado</p>
        </div>
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="tabs-header mb-4" role="tablist" aria-label="Fechamento de permanência">
        {[["meses", "Meses"], ["excedentes", "Excedentes do mês"]].map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={aba === chave}
            className={`tab-btn ${aba === chave ? "active" : ""}`}
            onClick={() => setAba(chave)}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === "meses" ? (
        <Meses unidades={estrutura.unidades} avisar={setFeedback} />
      ) : (
        <Excedentes unidades={estrutura.unidades} turmas={estrutura.turmas} avisar={setFeedback} />
      )}
    </div>
  );
}

function Meses({ unidades, avisar }) {
  const { pode } = usePermissao();
  const lista = useLista("/access/permanencia/fechamentos");
  const [form, setForm] = useState(null);
  const [erroForm, setErroForm] = useState("");
  const [reabrir, setReabrir] = useState(null);
  const [erroReabrir, setErroReabrir] = useState("");
  const [processando, setProcessando] = useState(false);
  const [pendencias, setPendencias] = useState(null);

  const competencia = form?.competencia;
  const unitId = form?.unitId;
  useEffect(() => {
    if (!competencia) return undefined;
    let atual = true;
    const { inicio, fim } = periodoDoMes(competencia);
    const p = new URLSearchParams({ inicio, fim });
    if (unitId) p.set("unitId", unitId);
    accessApi.get(`/access/permanencia/resumo?${p}`).then((r) => {
      if (atual) setPendencias({ chave: `${competencia}|${unitId}`, dias: r.ok ? r.data?.diasInconsistentes ?? 0 : null });
    });
    return () => {
      atual = false;
    };
  }, [competencia, unitId]);
  const inconsistentes = pendencias?.chave === `${competencia}|${unitId}` ? pendencias.dias : null;

  const fechar = async () => {
    if (!form.competencia) {
      setErroForm("Escolha o mês.");
      return;
    }
    setProcessando(true);
    setErroForm("");
    const r = await accessApi.post("/access/permanencia/fechamentos", {
      unitId: form.unitId || null,
      competencia: form.competencia,
    });
    setProcessando(false);
    if (!r.ok) {
      setErroForm(r.erro);
      return;
    }
    setForm(null);
    avisar({
      tipo: "sucesso",
      mensagem: `Mês ${mesBr(r.data?.competencia)} fechado: ${r.data?.presencasAfetadas ?? 0} dia(s) de aluno congelado(s).`,
    });
    lista.recarregar();
  };

  const confirmarReabertura = async (motivo) => {
    setProcessando(true);
    setErroReabrir("");
    const r = await accessApi.post(`/access/permanencia/fechamentos/${reabrir.id}/reabrir`, { motivo });
    setProcessando(false);
    if (!r.ok) {
      setErroReabrir(r.erro);
      return;
    }
    setReabrir(null);
    avisar({ tipo: "sucesso", mensagem: `Mês ${mesBr(r.data?.competencia)} reaberto para correção.` });
    lista.recarregar();
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4" style={{ flexWrap: "wrap" }}>
        <p className="ac-meta" style={{ flex: "1 1 260px" }}>
          Mês fechado não recebe ajuste nem recálculo. Para corrigir um dia, reabra informando o motivo.
        </p>
        <SePermitido perm={PERM}>
          <button
            className="btn btn-brand"
            onClick={() => {
              setErroForm("");
              setForm({ unitId: unidades.length === 1 ? unidades[0].id : "", competencia: mesAnterior() });
            }}
          >
            <Icon name="Lock" size={14} /> Fechar um mês
          </button>
        </SePermitido>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mês</th>
              <th>Unidade</th>
              <th>Situação</th>
              <th>Fechado por</th>
              <th>Reabertura</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={6}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="CalendarCheck"
              tituloVazio="Nenhum mês fechado"
              textoVazio="Feche o mês depois de corrigir os dias inconsistentes."
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((f) => {
              const s = SITUACAO[f.status] || { label: f.status, classe: "badge-secondary" };
              return (
                <tr key={f.id}>
                  <td><strong>{mesBr(f.competencia)}</strong></td>
                  <td className="td-muted">{f.unitId ? f.unitNome || "—" : "Todas as unidades"}</td>
                  <td><span className={`badge ${s.classe}`}>{s.label}</span></td>
                  <td className="td-muted">
                    {f.fechadoPorNome || "—"}
                    {f.fechadoEm && <div className="ac-meta">{formatarDataHora(f.fechadoEm)}</div>}
                  </td>
                  <td className="td-muted">
                    {f.reabertoEm ? (
                      <>
                        {f.reabertoPorNome || "—"}
                        <div className="ac-meta">{formatarDataHora(f.reabertoEm)}</div>
                        {f.motivoReabertura && <div className="ac-meta">{f.motivoReabertura}</div>}
                      </>
                    ) : "—"}
                  </td>
                  <td>
                    {f.status === "FECHADO" && pode(PERM) && (
                      <button
                        className="btn btn-ghost btn-sm text-warning"
                        onClick={() => {
                          setErroReabrir("");
                          setReabrir(f);
                        }}
                      >
                        <Icon name="Unlock" size={13} /> Reabrir
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      <Modal
        isOpen={!!form}
        onClose={() => setForm(null)}
        title="Fechar mês"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setForm(null)}>Cancelar</button>
            <button className="btn btn-brand" onClick={fechar} disabled={processando}>
              {processando ? "Fechando..." : "Fechar mês"}
            </button>
          </>
        }
      >
        {form && (
          <div className="form-grid">
            <Feedback tipo="erro" mensagem={erroForm} />
            {inconsistentes > 0 && (
              <Aviso tipo="alerta" titulo={`${inconsistentes} dia(s) inconsistente(s) neste mês`}>
                Esses dias não entram em nenhum total. Se fechar agora, eles ficam de fora da cobrança.
                Corrija antes em Permanência.
              </Aviso>
            )}
            <div className="form-field">
              <label className="form-label required" htmlFor="fech-mes">Mês</label>
              <input
                id="fech-mes"
                className="form-input"
                type="month"
                max={mesAtual()}
                placeholder="AAAA-MM"
                value={form.competencia}
                onChange={(e) => setForm((p) => ({ ...p, competencia: e.target.value }))}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="fech-unidade">Unidade</label>
              <select
                id="fech-unidade"
                className="form-select"
                value={form.unitId}
                onChange={(e) => setForm((p) => ({ ...p, unitId: e.target.value }))}
              >
                <option value="">Todas as unidades</option>
                {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </select>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmarModal
        aberto={!!reabrir}
        titulo={`Reabrir ${mesBr(reabrir?.competencia)}`}
        textoConfirmar="Reabrir mês"
        exigeMotivo
        rotuloMotivo="Motivo da reabertura"
        processando={processando}
        erro={erroReabrir}
        onConfirmar={confirmarReabertura}
        onCancelar={() => setReabrir(null)}
      >
        Os dias do mês voltam a aceitar ajuste e recálculo, e os excedentes podem mudar. Se a cobrança
        deste mês já foi gerada, confira os valores depois.
      </ConfirmarModal>
    </>
  );
}

function Excedentes({ unidades, turmas, avisar }) {
  const [competencia, setCompetencia] = useState(mesAnterior());
  const [unitId, setUnitId] = useState("");
  const [turmaId, setTurmaId] = useState("");
  const [resumo, setResumo] = useState(null);
  const [exportando, setExportando] = useState(false);
  const mes = competencia || mesAnterior();
  const { inicio, fim } = periodoDoMes(mes);
  const lista = useLista("/access/permanencia/excedentes", { inicio, fim, unitId, turmaId });

  useEffect(() => {
    let atual = true;
    const p = new URLSearchParams({ inicio, fim });
    if (unitId) p.set("unitId", unitId);
    if (turmaId) p.set("turmaId", turmaId);
    accessApi.get(`/access/permanencia/resumo?${p}`).then((r) => atual && setResumo(r));
    return () => {
      atual = false;
    };
  }, [inicio, fim, unitId, turmaId]);

  const exportar = async () => {
    setExportando(true);
    const linhas = [];
    let erro = "";
    for (let page = 0; ; page++) {
      const p = new URLSearchParams({ inicio, fim, page, size: 200 });
      if (unitId) p.set("unitId", unitId);
      if (turmaId) p.set("turmaId", turmaId);
      const r = await accessApi.get(`/access/permanencia/excedentes?${p}`);
      if (!r.ok) {
        erro = r.erro;
        break;
      }
      const lote = r.data?.content || [];
      linhas.push(...lote);
      if (lote.length === 0 || linhas.length >= (r.data?.totalElements ?? 0)) break;
    }
    setExportando(false);
    if (erro) {
      avisar({ tipo: "erro", mensagem: erro });
      return;
    }
    exportarCsv(`excedentes-${mes}`, [
      { key: "alunoNome", label: "Aluno" },
      { key: "turmaNome", label: "Turma" },
      { key: "dias", label: "Dias" },
      { key: "minutosPermanencia", label: "Permanência (min)" },
      { key: "minutosPrevistos", label: "Contratado (min)" },
      { key: "minutosExcedente", label: "Excedente (min)" },
    ], linhas);
  };

  const t = resumo?.data?.turma;
  return (
    <>
      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field">
              <label className="form-label" htmlFor="exc-mes">Mês</label>
              <input id="exc-mes" className="form-input" type="month" max={mesAtual()} value={mes} onChange={(e) => setCompetencia(e.target.value)} />
            </div>
            {unidades.length > 1 && (
              <div className="form-field">
                <label className="form-label" htmlFor="exc-unidade">Unidade</label>
                <select id="exc-unidade" className="form-select" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">Todas</option>
                  {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </select>
              </div>
            )}
            <div className="form-field">
              <label className="form-label" htmlFor="exc-turma">Turma</label>
              <select id="exc-turma" className="form-select" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
                <option value="">Todas</option>
                {turmas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </div>
            <button className="btn btn-secondary" onClick={exportar} disabled={exportando || lista.total === 0}>
              <Icon name="Download" size={14} /> {exportando ? "Exportando..." : "Exportar CSV"}
            </button>
          </div>
        </div>
      </div>

      {resumo && !resumo.ok && <Feedback tipo="erro" mensagem={resumo.erro} />}
      {t && (
        <div className="kpi-grid mb-4">
          <Kpi rotulo="Alunos com registro" valor={t.alunos} />
          <Kpi rotulo="Permanência" valor={formatarDuracao(t.minutosPermanencia)} />
          <Kpi rotulo="Contratado" valor={formatarDuracao(t.minutosPrevistos)} />
          <Kpi rotulo="Excedente" valor={formatarDuracao(t.minutosExcedente)} />
        </div>
      )}
      {resumo?.data?.diasInconsistentes > 0 && (
        <Aviso tipo="alerta" titulo={`${resumo.data.diasInconsistentes} dia(s) inconsistente(s)`}>
          Ficam fora destes totais até alguém corrigir em Permanência.
        </Aviso>
      )}

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Aluno</th>
              <th>Turma</th>
              <th>Dias</th>
              <th>Permanência</th>
              <th>Contratado</th>
              <th>Excedente</th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={6}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="Timer"
              tituloVazio="Ninguém passou do horário"
              textoVazio={`Nenhum aluno com excedente em ${mesBr(mes)}.`}
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((a) => (
              <tr key={a.alunoId}>
                <td><strong>{a.alunoNome || "—"}</strong></td>
                <td className="td-muted">{a.turmaNome || "Sem turma"}</td>
                <td className="td-muted">{a.dias}</td>
                <td className="td-muted">{formatarDuracao(a.minutosPermanencia)}</td>
                <td className="td-muted">{formatarDuracao(a.minutosPrevistos)}</td>
                <td className="text-warning font-bold">{formatarDuracao(a.minutosExcedente)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>
    </>
  );
}

function Kpi({ rotulo, valor }) {
  return (
    <div className="kpi-card">
      <div className="kpi-label">{rotulo}</div>
      <div className="kpi-value">{valor}</div>
    </div>
  );
}
