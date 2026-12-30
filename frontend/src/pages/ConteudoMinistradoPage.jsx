import { useState } from "react";
import { api } from "../services/api";
import { useConsulta } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { formatarData, hojeIso } from "../utils/tempo";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { BlocoEstado } from "../components/access/EstadoLista";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Feedback } from "../components/access/Feedback";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";

function ConteudoFormModal({ conteudo, turmaId, disciplinaId, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    data: conteudo?.data || hojeIso(),
    descricao: conteudo?.descricao || "",
    objetivos: conteudo?.objetivos || "",
    recursos: conteudo?.recursos || "",
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (campo) => (e) => {
    setForm((f) => ({ ...f, [campo]: e.target.value }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const salvar = async () => {
    const e = {};
    if (!form.data) e.data = "Informe a data da aula.";
    if (!form.descricao.trim()) e.descricao = "Descreva o conteúdo da aula.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      turmaId,
      disciplinaId,
      // Preserva o professor já gravado: sem mandar, editar apagava o vínculo.
      professorId: conteudo?.professorId ?? null,
      data: form.data,
      descricao: form.descricao.trim(),
      objetivos: form.objetivos.trim() || null,
      recursos: form.recursos.trim() || null,
    };
    try {
      if (conteudo) await api.put(`/conteudos-ministrados/${conteudo.id}`, corpo);
      else await api.post("/conteudos-ministrados", corpo);
      onSalvo();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={conteudo ? "Editar conteúdo" : "Registrar conteúdo"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />
        <div className="form-field">
          <label className="form-label required" htmlFor="conteudo-data">Data da aula</label>
          <input id="conteudo-data" className={`form-input ${erros.data ? "error" : ""}`} type="date" value={form.data} onChange={mudar("data")} />
          {erros.data && <span className="form-error">{erros.data}</span>}
        </div>
        <div className="form-field">
          <label className="form-label required" htmlFor="conteudo-descricao">Conteúdo ministrado</label>
          <textarea id="conteudo-descricao" className={`form-textarea ${erros.descricao ? "error" : ""}`} rows={4}
            value={form.descricao} onChange={mudar("descricao")} placeholder="O que foi trabalhado na aula" />
          {erros.descricao && <span className="form-error">{erros.descricao}</span>}
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="conteudo-objetivos">Objetivos</label>
          <textarea id="conteudo-objetivos" className="form-textarea" rows={2} value={form.objetivos} onChange={mudar("objetivos")} />
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="conteudo-recursos">Recursos usados</label>
          <input id="conteudo-recursos" className="form-input" maxLength={500} value={form.recursos} onChange={mudar("recursos")} placeholder="Ex: livro, projetor, laboratório" />
        </div>
      </div>
    </Modal>
  );
}

export function ConteudoMinistradoPage() {
  const { pode } = usePermissao();
  const podeLancar = pode("DIARIO_LANCAR");
  const [turmaId, setTurmaId] = useState("");
  const [disciplinaId, setDisciplinaId] = useState("");
  const [formulario, setFormulario] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [erroExcluir, setErroExcluir] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const pronto = !!(turmaId && disciplinaId);
  const consulta = useConsulta(
    pronto ? `/conteudos-ministrados/all?turmaId=${turmaId}&disciplinaId=${disciplinaId}` : null);
  const conteudos = consulta.dados || [];

  const excluir = async () => {
    setProcessando(true);
    setErroExcluir("");
    try {
      await api.delete(`/conteudos-ministrados/${excluindo.id}`);
      setExcluindo(null);
      setAviso({ tipo: "sucesso", mensagem: "Registro excluído." });
      consulta.recarregar();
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
          <h1 className="page-title">Conteúdo ministrado</h1>
          <p className="page-subtitle">O que foi dado em cada aula, por turma e disciplina</p>
        </div>
        {podeLancar && (
          <button className="btn btn-brand" disabled={!pronto} onClick={() => setFormulario({ conteudo: null })}
            title={pronto ? undefined : "Escolha a turma e a disciplina primeiro"}>
            <Icon name="Plus" size={14} /> Registrar aula
          </button>
        )}
      </div>

      <SeletorTurmaDisciplina prefixo="conteudo" turmaId={turmaId} onTurma={setTurmaId}
        disciplinaId={disciplinaId} onDisciplina={setDisciplinaId} />

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="card">
        <div className="card-body">
          <BlocoEstado carregando={consulta.carregando} erro={consulta.erro} vazio={conteudos.length === 0} icone="BookOpen"
            tituloVazio={pronto ? "Nenhuma aula registrada" : "Escolha a turma e a disciplina"}
            textoVazio={pronto ? "Registre a primeira aula desta turma e disciplina." : "As aulas registradas aparecem aqui."}
            onTentarNovamente={consulta.recarregar} />
          {!consulta.carregando && conteudos.map((c) => (
            <div key={c.id} style={{ display: "flex", gap: 12, padding: "14px 0", borderBottom: "1px solid var(--color-border)" }}>
              <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <span className="badge badge-brand">{formatarData(c.data)}</span>
                <p className="mt-2" style={{ color: "var(--color-text)", whiteSpace: "pre-wrap" }}>{c.descricao}</p>
                {c.objetivos && <p className="ac-meta mt-1"><strong>Objetivos:</strong> {c.objetivos}</p>}
                {c.recursos && <p className="ac-meta mt-1"><strong>Recursos:</strong> {c.recursos}</p>}
              </div>
              {podeLancar && (
                <div className="td-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ conteudo: c })}
                    title="Editar" aria-label={`Editar aula de ${formatarData(c.data)}`}><Icon name="Edit" size={13} /></button>
                  <button className="btn btn-ghost btn-sm text-danger"
                    onClick={() => { setErroExcluir(""); setExcluindo(c); }}
                    title="Excluir" aria-label={`Excluir aula de ${formatarData(c.data)}`}><Icon name="Trash" size={13} /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {formulario && (
        <ConteudoFormModal conteudo={formulario.conteudo} turmaId={turmaId} disciplinaId={disciplinaId}
          onFechar={() => setFormulario(null)}
          onSalvo={() => {
            setFormulario(null);
            setAviso({ tipo: "sucesso", mensagem: "Conteúdo da aula salvo." });
            consulta.recarregar();
          }} />
      )}

      <ConfirmarModal aberto={!!excluindo} titulo="Excluir este registro?" textoConfirmar="Excluir"
        processando={processando} erro={erroExcluir} onCancelar={() => setExcluindo(null)} onConfirmar={excluir}>
        <p>O conteúdo da aula de {excluindo && formatarData(excluindo.data)} sai do diário da turma.</p>
      </ConfirmarModal>
    </div>
  );
}
