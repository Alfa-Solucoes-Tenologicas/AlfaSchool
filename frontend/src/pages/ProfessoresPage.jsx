import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { useLista, useTextoAtrasado } from "../hooks/useLista";
import { usePermissao } from "../hooks/usePermissao";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/access/Feedback";
import { LinhasEstado } from "../components/access/EstadoLista";
import { ExcluirModal } from "../components/diario/ExcluirModal";
import { hojeIso } from "../utils/tempo";
import { formatarCpf, cpfValido, formatarTelefone, telefoneValido, emailValido } from "../utils/documento";

const STATUS = {
  ativo: { label: "Ativo", badge: "badge-success" },
  inativo: { label: "Inativo", badge: "badge-danger" },
  licenca: { label: "Licença", badge: "badge-warning" },
};
// Aceita a grafia antiga "licença" sem perder o status ao editar.
const chaveStatus = (s) => (s || "ativo").toLowerCase().replace("ç", "c");

function ProfessorModal({ professor, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    nome: professor?.nome || "",
    cpf: professor?.cpf || "",
    email: professor?.email || "",
    telefone: professor?.telefone || "",
    especialidade: professor?.especialidade || "",
    dataNascimento: professor?.dataNascimento || "",
    dataContratacao: professor?.dataContratacao || "",
    status: chaveStatus(professor?.status),
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [saving, setSaving] = useState(false);
  const f = (k) => (e) => setForm((prev) => ({ ...prev, [k]: e.target.value }));

  const save = async () => {
    // Erro no proprio campo: a caixa de alerta do sistema nao diz qual campo
    // esta errado, e esta tela tem CPF, e-mail e telefone.
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do professor.";
    if (form.cpf && !cpfValido(form.cpf)) e.cpf = "CPF inválido. Confira os números.";
    if (!emailValido(form.email)) e.email = "E-mail inválido.";
    if (!telefoneValido(form.telefone)) e.telefone = "Telefone precisa de DDD e número.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSaving(true);
    setErro("");
    const corpo = {
      nome: form.nome.trim(),
      cpf: form.cpf || null,
      email: form.email.trim() || null,
      telefone: form.telefone || null,
      especialidade: form.especialidade.trim() || null,
      dataNascimento: form.dataNascimento || null,
      dataContratacao: form.dataContratacao || null,
      status: form.status,
      // A tela não mostra a unidade; sem reenviar, editar desligava o professor dela.
      unitId: professor?.unitId ?? null,
    };
    try {
      if (professor) await api.put(`/professores/${professor.id}`, corpo);
      else await api.post("/professores", corpo);
      onSalvo();
    } catch (falha) {
      setErro(falha.message);
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={professor ? "Editar professor" : "Novo professor"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={saving}>Cancelar</button>
          <button className="btn btn-brand" onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button>
        </>
      }>
        <div className="form-grid">
          <Feedback tipo="erro" mensagem={erro} />
          <div className="form-field">
            <label className="form-label required" htmlFor="prof-nome">Nome Completo</label>
            <input
              id="prof-nome"
              className={`form-input ${erros.nome ? "error" : ""}`}
              value={form.nome}
              onChange={(e) => { f("nome")(e); if (erros.nome) setErros((p) => ({ ...p, nome: "" })); }}
              placeholder="Nome do professor"
              maxLength={120}
              aria-invalid={erros.nome ? "true" : undefined}
            />
            {erros.nome && <span className="form-error">{erros.nome}</span>}
          </div>
          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label" htmlFor="prof-cpf">CPF</label>
              <input
                id="prof-cpf"
                className={`form-input ${erros.cpf ? "error" : ""}`}
                value={form.cpf}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, cpf: formatarCpf(e.target.value) }));
                  if (erros.cpf) setErros((p) => ({ ...p, cpf: "" }));
                }}
                placeholder="000.000.000-00"
                maxLength={14}
                aria-invalid={erros.cpf ? "true" : undefined}
              />
              {erros.cpf && <span className="form-error">{erros.cpf}</span>}
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="prof-telefone">Telefone</label>
              <input
                id="prof-telefone"
                className={`form-input ${erros.telefone ? "error" : ""}`}
                value={form.telefone}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, telefone: formatarTelefone(e.target.value) }));
                  if (erros.telefone) setErros((p) => ({ ...p, telefone: "" }));
                }}
                placeholder="(27) 99999-0000"
                maxLength={16}
                aria-invalid={erros.telefone ? "true" : undefined}
              />
              {erros.telefone && <span className="form-error">{erros.telefone}</span>}
            </div>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="prof-email">E-mail</label>
            <input
              id="prof-email"
              className={`form-input ${erros.email ? "error" : ""}`}
              type="email"
              value={form.email}
              onChange={(e) => { f("email")(e); if (erros.email) setErros((p) => ({ ...p, email: "" })); }}
              placeholder="professor@escola.com"
              maxLength={160}
              aria-invalid={erros.email ? "true" : undefined}
            />
            {erros.email && <span className="form-error">{erros.email}</span>}
          </div>
          <div className="form-grid-2">
            <div className="form-field"><label className="form-label" htmlFor="prof-especialidade">Especialidade</label>
              <input id="prof-especialidade" className="form-input" value={form.especialidade} onChange={f("especialidade")} placeholder="Ex: Matemática" maxLength={120} /></div>
            <div className="form-field"><label className="form-label" htmlFor="prof-status">Status</label>
              <select id="prof-status" className="form-select" value={form.status} onChange={f("status")}>
                {Object.entries(STATUS).map(([v, st]) => <option key={v} value={v}>{st.label}</option>)}
              </select></div>
          </div>
          <div className="form-grid-2">
            <div className="form-field"><label className="form-label" htmlFor="prof-nascimento">Data de Nascimento</label>
              <input id="prof-nascimento" className="form-input" type="date" max={hojeIso()} value={form.dataNascimento} onChange={f("dataNascimento")} /></div>
            {/* Contratacao futura e recusada pelo backend: professor com admissao
                 a frente apareceria na lista de quem pode lancar nota hoje. */}
            <div className="form-field"><label className="form-label" htmlFor="prof-contratacao">Data de Contratação</label>
              <input id="prof-contratacao" className="form-input" type="date" max={hojeIso()} value={form.dataContratacao} onChange={f("dataContratacao")} /></div>
          </div>
        </div>
    </Modal>
  );
}

/** A busca do topo navega para /professores?q=nome; a `key` recomeça a lista a cada busca nova. */
export function ProfessoresPage() {
  const [params] = useSearchParams();
  const q = params.get("q") || "";
  return <ListaProfessores key={q} buscaInicial={q} />;
}

function ListaProfessores({ buscaInicial }) {
  const { pode } = usePermissao();
  const podeGerir = pode("PROFESSORES_GERIR");
  const [busca, setBusca] = useState(buscaInicial);
  const q = useTextoAtrasado(busca);
  const lista = useLista("/professores", { q });
  const [formulario, setFormulario] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [aviso, setAviso] = useState(null);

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
          <h1 className="page-title">Professores</h1>
          <p className="page-subtitle">Corpo docente da escola</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Novo professor
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" type="search" aria-label="Buscar professor" placeholder="Nome, CPF ou e-mail"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {busca && <button className="btn btn-secondary" onClick={() => setBusca("")}>Limpar</button>}
          </div>
        </div>
      </div>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Telefone</th><th>Especialidade</th><th>Status</th>{podeGerir && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={podeGerir ? 7 : 6} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="Users" tituloVazio="Nenhum professor encontrado"
              textoVazio={q ? "Nenhum professor com essa busca." : "Cadastre o primeiro professor."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((p) => {
              const s = STATUS[chaveStatus(p.status)] || { label: p.status, badge: "badge-secondary" };
              return (
                <tr key={p.id}>
                  <td><strong>{p.nome}</strong></td>
                  <td className="td-muted">{p.cpf || "—"}</td>
                  <td className="td-muted">{p.email || "—"}</td>
                  <td className="td-muted">{p.telefone || "—"}</td>
                  <td className="td-muted">{p.especialidade || "—"}</td>
                  <td><span className={`badge ${s.badge}`}>{s.label}</span></td>
                  {podeGerir && (
                    <td><div className="td-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: p })} title="Editar" aria-label={`Editar ${p.nome}`}><Icon name="Edit" size={13} /></button>
                      <button className="btn btn-ghost btn-sm text-danger" onClick={() => setExcluindo(p)} title="Excluir" aria-label={`Excluir ${p.nome}`}><Icon name="Trash" size={13} /></button>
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
        <ProfessorModal professor={formulario.item} onFechar={() => setFormulario(null)} onSalvo={() => concluir("Professor salvo.")} />
      )}
      {excluindo && (
        <ExcluirModal caminho={`/professores/${excluindo.id}`} titulo="Excluir este professor?"
          onFechar={() => setExcluindo(null)} onExcluido={() => concluir("Professor excluído.")}>
          <p><strong>{excluindo.nome}</strong> sai do cadastro. Se ele ainda estiver vinculado a uma turma, a exclusão é recusada: nesse caso, remova o vínculo ou mude o status para inativo.</p>
        </ExcluirModal>
      )}
    </div>
  );
}
