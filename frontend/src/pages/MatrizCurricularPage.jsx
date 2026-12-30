import { useState } from "react";
import { api } from "../services/api";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { BlocoEstado, LinhasEstado } from "../components/access/EstadoLista";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Feedback } from "../components/access/Feedback";

function ItemModal({ item, cursoId, itens, onFechar, onSalvo }) {
  const disciplinas = useConsulta("/disciplinas/ativas");
  const [form, setForm] = useState({
    disciplinaId: item?.disciplinaId || "",
    periodo: item?.periodo || "",
    cargaHoraria: item?.cargaHoraria ?? "",
    obrigatoria: item ? item.obrigatoria : true,
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const lista = disciplinas.dados || [];

  const mudar = (campo) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [campo]: v }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const escolherDisciplina = (e) => {
    const id = e.target.value;
    const carga = lista.find((d) => d.id === id)?.cargaHoraria;
    // Aproveita a carga da disciplina só se a pessoa ainda não digitou outra.
    setForm((f) => ({ ...f, disciplinaId: id, cargaHoraria: f.cargaHoraria === "" && carga ? carga : f.cargaHoraria }));
    setErros((x) => ({ ...x, disciplinaId: "" }));
  };

  const salvar = async () => {
    const e = {};
    const carga = form.cargaHoraria === "" ? null : Number(form.cargaHoraria);
    if (!form.disciplinaId) e.disciplinaId = "Selecione a disciplina.";
    if (!form.periodo.trim()) e.periodo = "Informe o período.";
    if (carga !== null && (!Number.isInteger(carga) || carga < 1)) e.cargaHoraria = "Use um número inteiro maior que zero.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      cursoId, disciplinaId: form.disciplinaId, periodo: form.periodo.trim(), cargaHoraria: carga, obrigatoria: form.obrigatoria,
    };
    try {
      if (item) await api.put(`/matriz-curricular/${item.id}`, corpo);
      else await api.post("/matriz-curricular", corpo);
      onSalvo();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={item ? "Editar disciplina da matriz" : "Incluir disciplina na matriz"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || disciplinas.erro} />
        <div className="form-field">
          <label className="form-label required" htmlFor="matriz-disciplina">Disciplina</label>
          <select id="matriz-disciplina" className={`form-select ${erros.disciplinaId ? "error" : ""}`}
            value={form.disciplinaId} onChange={escolherDisciplina}>
            <option value="">{disciplinas.carregando ? "Carregando..." : "Selecione"}</option>
            {item && !disciplinas.carregando && !lista.some((d) => d.id === item.disciplinaId) && (
              <option value={item.disciplinaId}>{item.disciplinaNome} (inativa)</option>
            )}
            {lista.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
          </select>
          {erros.disciplinaId && <span className="form-error">{erros.disciplinaId}</span>}
        </div>
        <div className="form-grid-2">
          <div className="form-field">
            <label className="form-label required" htmlFor="matriz-periodo">Período</label>
            <input id="matriz-periodo" className={`form-input ${erros.periodo ? "error" : ""}`} list="matriz-periodos" maxLength={60}
              value={form.periodo} onChange={mudar("periodo")} placeholder="Ex: 1º ano, 2º semestre, Anual" />
            <datalist id="matriz-periodos">
              {[...new Set(itens.map((i) => i.periodo))].map((p) => <option key={p} value={p} />)}
            </datalist>
            {erros.periodo && <span className="form-error">{erros.periodo}</span>}
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="matriz-carga">Carga horária (h)</label>
            <input id="matriz-carga" className={`form-input ${erros.cargaHoraria ? "error" : ""}`} type="number" min="1" step="1"
              value={form.cargaHoraria} onChange={mudar("cargaHoraria")} />
            {erros.cargaHoraria && <span className="form-error">{erros.cargaHoraria}</span>}
          </div>
        </div>
        <label className="form-checkbox">
          <input type="checkbox" checked={form.obrigatoria} onChange={mudar("obrigatoria")} />
          <span>Disciplina obrigatória</span>
        </label>
      </div>
    </Modal>
  );
}

export function MatrizCurricularPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("CURSOS_GERIR");
  const cursos = useConsulta("/cursos", buscarTudo);
  const [cursoId, setCursoId] = useState("");
  const matriz = useConsulta(cursoId ? `/matriz-curricular?cursoId=${cursoId}` : null);
  const [formulario, setFormulario] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [erroExcluir, setErroExcluir] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const itens = [...(matriz.dados || [])].sort((a, b) =>
    a.periodo.localeCompare(b.periodo, "pt-BR", { numeric: true })
    || (a.disciplinaNome || "").localeCompare(b.disciplinaNome || "", "pt-BR"));
  const cargaTotal = itens.reduce((soma, i) => soma + (i.cargaHoraria || 0), 0);
  const cargaCurso = cursos.dados?.find((c) => c.id === cursoId)?.cargaHoraria;

  const excluir = async () => {
    setProcessando(true);
    setErroExcluir("");
    try {
      await api.delete(`/matriz-curricular/${excluindo.id}`);
      setExcluindo(null);
      setAviso({ tipo: "sucesso", mensagem: "Disciplina retirada da matriz." });
      matriz.recarregar();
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
          <h1 className="page-title">Matriz curricular</h1>
          <p className="page-subtitle">Quais disciplinas cada curso tem, em que período e com que carga</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" disabled={!cursoId || matriz.carregando} onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Incluir disciplina
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="form-field" style={{ maxWidth: 420 }}>
            <label className="form-label" htmlFor="matriz-curso">Curso</label>
            <select id="matriz-curso" className="form-select" value={cursoId} disabled={cursos.carregando}
              onChange={(e) => setCursoId(e.target.value)}>
              <option value="">{cursos.carregando ? "Carregando..." : "Selecione o curso"}</option>
              {(cursos.dados || []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            {cursos.erro && (
              <span className="form-error" role="alert">
                {cursos.erro} <button type="button" className="btn-link" onClick={cursos.recarregar}>Tentar novamente</button>
              </span>
            )}
            {cursos.dados?.length === 0 && <span className="form-hint">Nenhum curso cadastrado ainda.</span>}
          </div>
        </div>
      </div>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      {!cursoId ? (
        <div className="card"><div className="card-body">
          <BlocoEstado vazio icone="BookMarked" tituloVazio="Escolha um curso" textoVazio="A matriz dele aparece aqui." />
        </div></div>
      ) : (
        <>
          {itens.length > 0 && (
            <p className="ac-meta">
              {itens.length} disciplina(s) · {cargaTotal}h na matriz{cargaCurso ? ` · ${cargaCurso}h no cadastro do curso` : ""}
            </p>
          )}
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr><th>Período</th><th>Disciplina</th><th>Carga horária</th><th>Tipo</th>{podeGerir && <th>Ações</th>}</tr>
              </thead>
              <tbody>
                <LinhasEstado colSpan={podeGerir ? 5 : 4} carregando={matriz.carregando} erro={matriz.erro} vazio={itens.length === 0}
                  icone="BookMarked" tituloVazio="Este curso ainda não tem matriz"
                  textoVazio="Inclua as disciplinas para elas aparecerem no boletim mesmo antes da primeira nota."
                  onTentarNovamente={matriz.recarregar} />
                {itens.map((i) => (
                  <tr key={i.id}>
                    <td>{i.periodo}</td>
                    <td><strong>{i.disciplinaNome || "—"}</strong></td>
                    <td className="td-muted">{i.cargaHoraria ? `${i.cargaHoraria}h` : "—"}</td>
                    <td><span className={`badge ${i.obrigatoria ? "badge-brand" : "badge-secondary"}`}>{i.obrigatoria ? "Obrigatória" : "Optativa"}</span></td>
                    {podeGerir && (
                      <td><div className="td-actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: i })}
                          title="Editar" aria-label={`Editar ${i.disciplinaNome}`}><Icon name="Edit" size={13} /></button>
                        <button className="btn btn-ghost btn-sm text-danger" onClick={() => { setErroExcluir(""); setExcluindo(i); }}
                          title="Retirar" aria-label={`Retirar ${i.disciplinaNome}`}><Icon name="Trash" size={13} /></button>
                      </div></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {formulario && (
        <ItemModal item={formulario.item} cursoId={cursoId} itens={itens} onFechar={() => setFormulario(null)}
          onSalvo={() => {
            setFormulario(null);
            setAviso({ tipo: "sucesso", mensagem: "Matriz curricular atualizada." });
            matriz.recarregar();
          }} />
      )}

      <ConfirmarModal aberto={!!excluindo} titulo="Retirar da matriz?" textoConfirmar="Retirar"
        processando={processando} erro={erroExcluir} onCancelar={() => setExcluindo(null)} onConfirmar={excluir}>
        <p><strong>{excluindo?.disciplinaNome}</strong> deixa de fazer parte deste período do curso. Notas e frequência já lançadas continuam guardadas.</p>
      </ConfirmarModal>
    </div>
  );
}
