import { useState, useEffect, useCallback } from "react";
import { api } from "../services/api";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/access/Feedback";
import { formatarCpf, cpfValido, formatarTelefone, telefoneValido, emailValido } from "../utils/documento";

const PAGE_SIZE = 20;
const STATUS_OPTS = ["ativo", "inativo", "licença"];
const EMPTY_FORM = {
  nome: "", cpf: "", email: "", telefone: "", especialidade: "",
  dataNascimento: "", dataContratacao: "", status: "ativo",
};

export function ProfessoresPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [erros, setErros] = useState({});
  const [deleteId, setDeleteId] = useState(null);

  const load = useCallback(async (p = 0) => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: p, size: PAGE_SIZE });
      if (search) params.set("q", search);
      const data = await api.get(`/professores?${params}`);
      setItems(data?.content || data || []);
      setTotal(data?.totalElements ?? (data?.content ?? data ?? []).length);
      setPage(p);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [search]);

  useEffect(() => { load(0); }, []);

  const openNew = () => { setEditItem(null); setForm(EMPTY_FORM); setModalOpen(true); };
  const openEdit = (item) => {
    setEditItem(item);
    setForm({
      nome: item.nome || "", cpf: item.cpf || "", email: item.email || "",
      telefone: item.telefone || "", especialidade: item.especialidade || "",
      dataNascimento: item.dataNascimento || "", dataContratacao: item.dataContratacao || "",
      status: item.status || "ativo",
    });
    setModalOpen(true);
  };

  const save = async () => {
    // Erro no proprio campo: a caixa de alerta do sistema nao diz qual campo
    // esta errado, e esta tela tem CPF, e-mail e dois telefones.
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do professor.";
    if (form.cpf && !cpfValido(form.cpf)) e.cpf = "CPF inválido. Confira os números.";
    if (!emailValido(form.email)) e.email = "E-mail inválido.";
    if (!telefoneValido(form.telefone)) e.telefone = "Telefone precisa de DDD e número.";
    if (Object.keys(e).length > 0) { setErros(e); return; }
    setErros({});
    setSaving(true);
    try {
      if (editItem) await api.put(`/professores/${editItem.id}`, form);
      else await api.post("/professores", form);
      setModalOpen(false); load(page);
    } catch (err) { setFeedback({ tipo: "erro", mensagem: err.message }); }
    finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    try { await api.delete(`/professores/${deleteId}`); setDeleteId(null); load(page); }
    catch (err) { setFeedback({ tipo: "erro", mensagem: err.message }); }
  };

  const f = (k) => (e) => setForm(prev => ({ ...prev, [k]: e.target.value }));
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const statusBadge = (s) => {
    const map = { ativo: "badge-success", inativo: "badge-danger", "licença": "badge-warning" };
    return <span className={`badge ${map[s] || "badge-secondary"}`}>{s}</span>;
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Professores</h1>
          <p className="page-subtitle">Gerencie o corpo docente da escola</p>
        </div>
        <button className="btn btn-brand" onClick={openNew}><Icon name="Plus" size={14} /> Novo Professor</button>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" placeholder="Buscar por nome, CPF ou e-mail..."
                value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && load(0)} />
            </div>
            <button className="btn btn-brand" onClick={() => load(0)}><Icon name="Filter" size={14} /> Filtrar</button>
            <button className="btn btn-secondary" onClick={() => { setSearch(""); load(0); }}>Limpar</button>
          </div>
        </div>
      </div>

      {error && <div className="login-error"><Icon name="AlertCircle" size={14} /> {error}</div>}

      <Feedback tipo={feedback?.tipo} mensagem={feedback?.mensagem} onFechar={() => setFeedback(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Telefone</th><th>Especialidade</th><th>Status</th><th>Ações</th></tr>
          </thead>
          <tbody>
            {loading ? Array.from({ length: 8 }).map((_, i) => (
              <tr key={i}>{Array.from({ length: 7 }).map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
            )) : items.length === 0 ? (
              <tr><td colSpan={7}><div className="empty-state">
                <div className="empty-state-icon"><Icon name="Users" size={28} /></div>
                <h3>Nenhum professor encontrado</h3>
                <p>Cadastre o primeiro professor para começar.</p>
              </div></td></tr>
            ) : items.map(item => (
              <tr key={item.id}>
                <td><strong>{item.nome}</strong></td>
                <td className="td-muted">{item.cpf || "—"}</td>
                <td className="td-muted">{item.email || "—"}</td>
                <td className="td-muted">{item.telefone || "—"}</td>
                <td className="td-muted">{item.especialidade || "—"}</td>
                <td>{statusBadge(item.status)}</td>
                <td><div className="td-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => openEdit(item)} title="Editar" aria-label="Editar"><Icon name="Edit" size={13} /></button>
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDeleteId(item.id)} title="Excluir" aria-label="Excluir"><Icon name="Trash" size={13} /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={p => load(p)} />
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)}
        title={editItem ? "Editar Professor" : "Novo Professor"}
        footer={<><button className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
          <button className="btn btn-brand" onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button></>}>
        <div className="form-grid">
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
                {STATUS_OPTS.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
              </select></div>
          </div>
          <div className="form-grid-2">
            <div className="form-field"><label className="form-label" htmlFor="prof-nascimento">Data de Nascimento</label>
              <input id="prof-nascimento" className="form-input" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dataNascimento} onChange={f("dataNascimento")} /></div>
            {/* Contratacao futura e recusada pelo backend: professor com admissao
                 a frente apareceria na lista de quem pode lancar nota hoje. */}
            <div className="form-field"><label className="form-label" htmlFor="prof-contratacao">Data de Contratação</label>
              <input id="prof-contratacao" className="form-input" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dataContratacao} onChange={f("dataContratacao")} /></div>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!deleteId} onClose={() => setDeleteId(null)} title="Confirmar Exclusão" size="sm"
        footer={<><button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancelar</button>
          <button className="btn btn-danger" onClick={confirmDelete}>Excluir</button></>}>
        <p style={{ color: "var(--color-text)" }}>Tem certeza que deseja excluir este professor?</p>
      </Modal>
    </div>
  );
}
