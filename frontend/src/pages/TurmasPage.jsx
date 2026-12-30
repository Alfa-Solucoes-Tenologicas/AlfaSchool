import { useState } from "react";
import { api } from "../services/api";
import { useLista, useTextoAtrasado } from "../hooks/useLista";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/access/Feedback";
import { LinhasEstado } from "../components/access/EstadoLista";
import { CampoForm } from "../components/diario/CampoForm";
import { ExcluirModal } from "../components/diario/ExcluirModal";
import { TURNO_LABELS, numeroOuNulo, rotuloTurno } from "../components/diario/vocabulario";

const TURNO_BADGE = { Manhã: "badge-info", Tarde: "badge-warning", Noite: "badge-secondary", Integral: "badge-brand" };
const STATUS = {
  planejada: { label: "Planejada", badge: "badge-info" },
  em_andamento: { label: "Em andamento", badge: "badge-success" },
  encerrada: { label: "Encerrada", badge: "badge-secondary" },
  suspensa: { label: "Suspensa", badge: "badge-warning" },
};

function TurmaModal({ turma, cursos, onFechar, onSalva }) {
  const [form, setForm] = useState({
    nome: turma?.nome || "",
    codigo: turma?.codigo || "",
    cursoId: turma?.cursoId || "",
    anoLetivo: turma?.anoLetivo ?? new Date().getFullYear(),
    // Base antiga pode ter "Manhã"; o servidor só aceita o valor canônico.
    turno: Object.keys(TURNO_LABELS).find((t) => TURNO_LABELS[t] === rotuloTurno(turma?.turno)) || "manha",
    professorResponsavel: turma?.professorResponsavel || "",
    capacidadeMaxima: turma?.capacidadeMaxima ?? "",
    dataInicio: turma?.dataInicio || "",
    dataFim: turma?.dataFim || "",
    status: turma?.status || "planejada",
    ativa: turma ? turma.ativa !== false : true,
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (campo) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [campo]: v }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const salvar = async () => {
    const ano = numeroOuNulo(form.anoLetivo);
    const capacidade = numeroOuNulo(form.capacidadeMaxima);
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome da turma.";
    if (!form.cursoId) e.cursoId = "Selecione o curso da turma.";
    if (!(Number.isInteger(ano) && ano >= 2000 && ano <= 2100)) e.anoLetivo = "Informe um ano de 2000 a 2100.";
    if (capacidade !== null && !(Number.isInteger(capacidade) && capacidade >= 1 && capacidade <= 1000)) e.capacidadeMaxima = "Informe de 1 a 1000 alunos.";
    if (form.dataInicio && form.dataFim && form.dataFim < form.dataInicio) e.dataFim = "Não pode ser antes do início.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      nome: form.nome.trim(),
      codigo: form.codigo.trim() || null,
      cursoId: form.cursoId,
      anoLetivo: ano,
      turno: form.turno,
      professorResponsavel: form.professorResponsavel.trim() || null,
      capacidadeMaxima: capacidade,
      dataInicio: form.dataInicio || null,
      dataFim: form.dataFim || null,
      status: form.status,
      ativa: form.ativa,
      // A tela não mostra a unidade; sem reenviar, editar desligava a turma dela.
      unitId: turma?.unitId ?? null,
    };
    try {
      if (turma) await api.put(`/turmas/${turma.id}`, corpo);
      else await api.post("/turmas", corpo);
      onSalva();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const classe = (campo, base = "form-input") => `${base} ${erros[campo] ? "error" : ""}`;

  return (
    <Modal isOpen onClose={onFechar} title={turma ? "Editar turma" : "Nova turma"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || cursos.erro} />
        <div className="form-grid-2">
          <CampoForm id="turmas-nome" rotulo="Nome da turma" obrigatorio erro={erros.nome}>
            <input id="turmas-nome" className={classe("nome")} maxLength={80} value={form.nome} onChange={mudar("nome")} placeholder="Ex: 1º Ano A" />
          </CampoForm>
          <CampoForm id="turmas-codigo" rotulo="Código">
            <input id="turmas-codigo" className="form-input" maxLength={20} value={form.codigo} onChange={mudar("codigo")} />
          </CampoForm>
        </div>
        <CampoForm id="turmas-curso" rotulo="Curso" obrigatorio erro={erros.cursoId}>
          <select id="turmas-curso" className={classe("cursoId", "form-select")} value={form.cursoId} onChange={mudar("cursoId")}>
            <option value="">{cursos.carregando ? "Carregando..." : "Selecione o curso"}</option>
            {(cursos.dados || []).filter((c) => c.ativo !== false || c.id === form.cursoId).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        </CampoForm>
        <div className="form-grid-2">
          <CampoForm id="turmas-ano" rotulo="Ano letivo" obrigatorio erro={erros.anoLetivo}>
            <input id="turmas-ano" className={classe("anoLetivo")} type="number" min="2000" max="2100" value={form.anoLetivo} onChange={mudar("anoLetivo")} />
          </CampoForm>
          <CampoForm id="turmas-turno" rotulo="Turno">
            <select id="turmas-turno" className="form-select" value={form.turno} onChange={mudar("turno")}>
              {Object.entries(TURNO_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </CampoForm>
        </div>
        <div className="form-grid-2">
          <CampoForm id="turmas-inicio" rotulo="Data de início">
            <input id="turmas-inicio" className="form-input" type="date" value={form.dataInicio} onChange={mudar("dataInicio")} />
          </CampoForm>
          <CampoForm id="turmas-fim" rotulo="Data de fim" erro={erros.dataFim}>
            <input id="turmas-fim" className={classe("dataFim")} type="date" value={form.dataFim} onChange={mudar("dataFim")} />
          </CampoForm>
        </div>
        <p className="form-hint">A chamada só aceita datas entre o início e o fim da turma.</p>
        <div className="form-grid-2">
          <CampoForm id="turmas-professor" rotulo="Professor responsável">
            <input id="turmas-professor" className="form-input" maxLength={120} value={form.professorResponsavel} onChange={mudar("professorResponsavel")} />
          </CampoForm>
          <CampoForm id="turmas-capacidade" rotulo="Capacidade (alunos)" erro={erros.capacidadeMaxima}>
            <input id="turmas-capacidade" className={classe("capacidadeMaxima")} type="number" min="1" max="1000" value={form.capacidadeMaxima} onChange={mudar("capacidadeMaxima")} />
          </CampoForm>
        </div>
        <CampoForm id="turmas-status" rotulo="Status">
          <select id="turmas-status" className="form-select" value={form.status} onChange={mudar("status")}>
            {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
          </select>
        </CampoForm>
        <label className="form-checkbox">
          <input type="checkbox" checked={form.ativa} onChange={mudar("ativa")} />
          <span>Turma ativa</span>
        </label>
      </div>
    </Modal>
  );
}

export function TurmasPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("TURMAS_GERIR");
  const [busca, setBusca] = useState("");
  const [cursoId, setCursoId] = useState("");
  const [anoLetivo, setAnoLetivo] = useState("");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/turmas", { q, cursoId, anoLetivo });
  const cursos = useConsulta("/cursos", buscarTudo);
  const [formulario, setFormulario] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [aviso, setAviso] = useState(null);
  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => anoAtual + 1 - i);

  const concluir = (mensagem) => {
    setFormulario(null);
    setExcluindo(null);
    setAviso({ tipo: "sucesso", mensagem });
    lista.recarregar();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Turmas</h1>
          <p className="page-subtitle">Turmas de cada curso e ano letivo</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Nova turma
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" type="search" aria-label="Buscar turma" placeholder="Nome, código ou professor"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Curso" value={cursoId} onChange={(e) => setCursoId(e.target.value)}>
                <option value="">Todos os cursos</option>
                {(cursos.dados || []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Ano letivo" value={anoLetivo} onChange={(e) => setAnoLetivo(e.target.value)}>
                <option value="">Todos os anos</option>
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            {(busca || cursoId || anoLetivo) && (
              <button className="btn btn-secondary" onClick={() => { setBusca(""); setCursoId(""); setAnoLetivo(""); }}>Limpar</button>
            )}
          </div>
        </div>
      </div>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Turma</th><th>Curso</th><th>Ano letivo</th><th>Turno</th><th>Prof. responsável</th><th>Capacidade</th><th>Status</th>{podeGerir && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={podeGerir ? 8 : 7} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="Users" tituloVazio="Nenhuma turma encontrada"
              textoVazio={q || cursoId || anoLetivo ? "Nenhuma turma com esses filtros." : "Crie a primeira turma ligada a um curso."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((t) => {
              const s = STATUS[t.status] || { label: t.status || "Ativa", badge: "badge-success" };
              const turno = rotuloTurno(t.turno);
              return (
                <tr key={t.id}>
                  <td><strong>{t.nome}</strong>{t.codigo && <div className="ac-meta">{t.codigo}</div>}</td>
                  <td className="td-muted">{cursos.dados?.find((c) => c.id === t.cursoId)?.nome || "—"}</td>
                  <td className="td-muted">{t.anoLetivo || "—"}</td>
                  <td><span className={`badge ${TURNO_BADGE[turno] || "badge-secondary"}`}>{turno}</span></td>
                  <td className="td-muted">{t.professorResponsavel || "—"}</td>
                  <td className="td-muted">{t.capacidadeMaxima ?? "—"}</td>
                  <td><span className={`badge ${t.ativa !== false ? s.badge : "badge-danger"}`}>{t.ativa !== false ? s.label : "Inativa"}</span></td>
                  {podeGerir && (
                    <td><div className="td-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: t })} title="Editar" aria-label={`Editar ${t.nome}`}><Icon name="Edit" size={13} /></button>
                      <button className="btn btn-ghost btn-sm text-danger" onClick={() => setExcluindo(t)} title="Excluir" aria-label={`Excluir ${t.nome}`}><Icon name="Trash" size={13} /></button>
                    </div></td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      {formulario && (
        <TurmaModal turma={formulario.item} cursos={cursos} onFechar={() => setFormulario(null)} onSalva={() => concluir("Turma salva.")} />
      )}
      {excluindo && (
        <ExcluirModal caminho={`/turmas/${excluindo.id}`} titulo="Excluir esta turma?"
          onFechar={() => setExcluindo(null)} onExcluido={() => concluir("Turma excluída.")}>
          <p><strong>{excluindo.nome}</strong> sai do cadastro. Se houver matrícula ou lançamento nela, a exclusão é recusada: nesse caso, encerre a turma.</p>
        </ExcluirModal>
      )}
    </div>
  );
}
