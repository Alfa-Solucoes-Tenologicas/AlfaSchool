import { useState } from "react";
import { api } from "../services/api";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { LinhasEstado } from "../components/access/EstadoLista";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Feedback } from "../components/access/Feedback";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";

function VinculoModal({ turmaId, professorId, onFechar, onSalvo }) {
  const professores = useConsulta("/professores", buscarTudo);
  const turmas = useConsulta("/turmas", buscarTudo);
  const disciplinas = useConsulta("/disciplinas/ativas");
  const [form, setForm] = useState({ professorId, turmaId, disciplinaId: "" });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const e = {};
    if (!form.professorId) e.professorId = "Selecione o professor.";
    if (!form.turmaId) e.turmaId = "Selecione a turma.";
    if (!form.disciplinaId) e.disciplinaId = "Selecione a disciplina.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    try {
      await api.post("/vinculos", form);
      onSalvo();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const campo = (nome, rotulo, consulta, opcoes, texto) => (
    <div className="form-field">
      <label className="form-label required" htmlFor={`vinculo-${nome}`}>{rotulo}</label>
      <select id={`vinculo-${nome}`} className={`form-select ${erros[nome] ? "error" : ""}`} value={form[nome]}
        onChange={(e) => { setForm((f) => ({ ...f, [nome]: e.target.value })); setErros((x) => ({ ...x, [nome]: "" })); }}>
        <option value="">{consulta.carregando ? "Carregando..." : "Selecione"}</option>
        {opcoes.map((o) => <option key={o.id} value={o.id}>{texto(o)}</option>)}
      </select>
      {erros[nome] && <span className="form-error">{erros[nome]}</span>}
    </div>
  );

  return (
    <Modal isOpen onClose={onFechar} title="Vincular professor"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Vincular"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || professores.erro || turmas.erro || disciplinas.erro} />
        {campo("professorId", "Professor", professores,
          (professores.dados || []).filter((p) => p.status !== "inativo" || p.id === form.professorId), (p) => p.nome)}
        {campo("turmaId", "Turma", turmas, turmas.dados || [], (t) => `${t.nome} (${t.anoLetivo})`)}
        {campo("disciplinaId", "Disciplina", disciplinas, disciplinas.dados || [], (d) => d.nome)}
      </div>
    </Modal>
  );
}

export function VinculosProfessoresPage() {
  const { pode, podeTudo } = usePermissao();
  const podeGerir = pode("TURMAS_GERIR");
  const podeVerProfessores = pode("PROFESSORES_VER");
  const [turmaId, setTurmaId] = useState("");
  const [professorId, setProfessorId] = useState("");
  // Quem não vê o cadastro de professores ainda consulta os vínculos; só perde o filtro.
  const professores = useConsulta(podeVerProfessores ? "/professores" : null, buscarTudo);
  const filtro = new URLSearchParams(
    Object.entries({ turmaId, professorId }).filter(([, v]) => v)).toString();
  const vinculos = useConsulta(`/vinculos${filtro ? `?${filtro}` : ""}`);
  const itens = vinculos.dados || [];
  const [criando, setCriando] = useState(false);
  const [excluindo, setExcluindo] = useState(null);
  const [erroExcluir, setErroExcluir] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const excluir = async () => {
    setProcessando(true);
    setErroExcluir("");
    try {
      await api.delete(`/vinculos/${excluindo.id}`);
      setExcluindo(null);
      setAviso({ tipo: "sucesso", mensagem: "Vínculo removido." });
      vinculos.recarregar();
    } catch (e) {
      setErroExcluir(e.message);
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Professores nas turmas</h1>
          <p className="page-subtitle">Quem dá cada disciplina em cada turma</p>
        </div>
        {podeTudo("TURMAS_GERIR", "PROFESSORES_VER") && (
          <button className="btn btn-brand" onClick={() => setCriando(true)}>
            <Icon name="Plus" size={14} /> Vincular professor
          </button>
        )}
      </div>

      <SeletorTurmaDisciplina prefixo="vinculos" opcional turmaId={turmaId} onTurma={setTurmaId}>
        {podeVerProfessores && (
          <div className="form-field" style={{ flex: 1 }}>
            <label className="form-label" htmlFor="vinculos-professor">Professor</label>
            <select id="vinculos-professor" className="form-select" value={professorId} disabled={professores.carregando}
              onChange={(e) => setProfessorId(e.target.value)}>
              <option value="">{professores.carregando ? "Carregando..." : "Todos os professores"}</option>
              {(professores.dados || []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            {professores.erro && (
              <span className="form-error">
                {professores.erro} <button type="button" className="btn-link" onClick={professores.recarregar}>Tentar novamente</button>
              </span>
            )}
          </div>
        )}
        {(turmaId || professorId) && (
          <button className="btn btn-secondary" onClick={() => { setTurmaId(""); setProfessorId(""); }}>Limpar</button>
        )}
      </SeletorTurmaDisciplina>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead><tr><th>Turma</th><th>Disciplina</th><th>Professor</th>{podeGerir && <th>Ações</th>}</tr></thead>
          <tbody>
            <LinhasEstado colSpan={podeGerir ? 4 : 3} carregando={vinculos.carregando} erro={vinculos.erro} vazio={itens.length === 0}
              icone="UserCheck" tituloVazio="Nenhum vínculo encontrado"
              textoVazio={filtro ? "Nenhum professor vinculado com esses filtros." : "Vincule cada professor às turmas e disciplinas que ele dá."}
              onTentarNovamente={vinculos.recarregar} />
            {itens.map((v) => (
              <tr key={v.id}>
                <td>{v.turmaNome || "—"}</td>
                <td>{v.disciplinaNome || "—"}</td>
                <td><strong>{v.professorNome || "—"}</strong></td>
                {podeGerir && (
                  <td><div className="td-actions">
                    <button className="btn btn-ghost btn-sm text-danger" onClick={() => { setErroExcluir(""); setExcluindo(v); }}
                      title="Remover" aria-label={`Remover vínculo de ${v.professorNome}`}><Icon name="Trash" size={13} /></button>
                  </div></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {criando && (
        <VinculoModal turmaId={turmaId} professorId={professorId} onFechar={() => setCriando(false)}
          onSalvo={() => {
            setCriando(false);
            setAviso({ tipo: "sucesso", mensagem: "Professor vinculado." });
            vinculos.recarregar();
          }} />
      )}

      <ConfirmarModal aberto={!!excluindo} titulo="Remover este vínculo?" textoConfirmar="Remover"
        processando={processando} erro={erroExcluir} onCancelar={() => setExcluindo(null)} onConfirmar={excluir}>
        <p><strong>{excluindo?.professorNome}</strong> deixa de constar em {excluindo?.disciplinaNome} na turma {excluindo?.turmaNome}. Nenhum lançamento é apagado.</p>
      </ConfirmarModal>
    </div>
  );
}
