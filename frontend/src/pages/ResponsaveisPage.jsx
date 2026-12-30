import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { lerFoto } from "../utils/foto";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { usePermissao } from "../hooks/usePermissao";
import { Feedback } from "../components/access/Feedback";
import { Avatar } from "../components/Avatar";
import { useCepLookup } from "../hooks/useCepLookup";
import { formatarCpf, cpfValido, formatarCep, cepValido, formatarTelefone, telefoneValido, emailValido } from "../utils/documento";

const PAGE_SIZE = 20;

const ESTADOS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

const ESTADOS_CIVIS = ["Solteiro", "Casado", "Divorciado", "Viúvo", "União Estável", "Outro"];

const EMPTY_FORM = {
  nome: "", cpf: "", rg: "",
  dataNascimento: "", sexo: "", estadoCivil: "",
  profissao: "", empresa: "",
  email: "", emailAlternativo: "",
  telefone: "", telefone2: "", whatsapp: "",
  logradouro: "", numeroEndereco: "", complemento: "",
  bairro: "", cidade: "", estado: "", cep: "",
  foto: "", observacoes: "",
  tipo: "financeiro", principal: false,
};

export function ResponsaveisPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("RESPONSAVEIS_GERIR");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [params] = useSearchParams();
  const busca = params.get("q") || "";
  const [search, setSearch] = useState(busca);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [activeTab, setActiveTab] = useState("pessoal");
  const [erros, setErros] = useState({});
  const { cepLoading, handleCepBlur: cepLookup } = useCepLookup(setForm);

  const load = useCallback(async (p = 0, termo = search) => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: p, size: PAGE_SIZE });
      if (termo.trim()) query.set("q", termo.trim());
      const data = await api.get(`/responsaveis?${query}`);
      setItems(data?.content || data || []);
      setTotal(data?.totalElements ?? (data?.content ?? data ?? []).length);
      setPage(p);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  // Chega da busca do topo com ?q=; muda sem desmontar a tela.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setSearch(busca); load(0, busca); }, [busca]);

  const openNew = () => {
    setErros({});
    setEditItem(null);
    setForm(EMPTY_FORM);
    setActiveTab("pessoal");
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setErros({});
    setEditItem(item);
    setForm({
      nome: item.nome || "",
      cpf: item.cpf || "",
      rg: item.rg || "",
      dataNascimento: item.dataNascimento?.split("T")[0] || item.dataNascimento || "",
      sexo: item.sexo || "",
      estadoCivil: item.estadoCivil || "",
      profissao: item.profissao || "",
      empresa: item.empresa || "",
      email: item.email || "",
      emailAlternativo: item.emailAlternativo || "",
      telefone: item.telefone || "",
      telefone2: item.telefone2 || "",
      whatsapp: item.whatsapp || "",
      logradouro: item.logradouro || "",
      numeroEndereco: item.numeroEndereco || "",
      complemento: item.complemento || "",
      bairro: item.bairro || "",
      cidade: item.cidade || "",
      estado: item.estado || "",
      cep: item.cep || "",
      foto: item.foto || "",
      observacoes: item.observacoes || "",
      tipo: item.tipo || "financeiro",
      principal: item.principal || false,
    });
    setActiveTab("pessoal");
    setModalOpen(true);
  };

  const save = async () => {
    // Esta tela tem 3 telefones, 2 e-mails, CPF e CEP espalhados em abas. Uma
    // caixa de alerta dizendo "informe o nome" nao ajuda a achar o campo.
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do responsável.";
    if (form.cpf && !cpfValido(form.cpf)) e.cpf = "CPF inválido. Confira os números.";
    if (!emailValido(form.email)) e.email = "E-mail inválido.";
    if (!emailValido(form.emailAlternativo)) e.emailAlternativo = "E-mail alternativo inválido.";
    if (!telefoneValido(form.telefone)) e.telefone = "Telefone precisa de DDD e número.";
    if (!telefoneValido(form.telefone2)) e.telefone2 = "Telefone precisa de DDD e número.";
    if (!telefoneValido(form.whatsapp)) e.whatsapp = "WhatsApp precisa de DDD e número.";
    if (!cepValido(form.cep)) e.cep = "CEP deve ter 8 dígitos.";
    if (Object.keys(e).length > 0) {
      setErros(e);
      const abaDoCampo = {
        email: "contato", emailAlternativo: "contato", telefone: "contato",
        telefone2: "contato", whatsapp: "contato", cep: "endereco",
      };
      setActiveTab(abaDoCampo[Object.keys(e)[0]] || "pessoal");
      return;
    }
    setErros({});
    setSaving(true);
    try {
      const payload = { ...form };
      if (!payload.dataNascimento) payload.dataNascimento = null;
      if (editItem) {
        await api.put(`/responsaveis/${editItem.id}`, payload);
      } else {
        await api.post("/responsaveis", payload);
      }
      setModalOpen(false);
      setFeedback({ tipo: "sucesso", mensagem: "Responsável salvo." });
      load(page);
    } catch (err) {
      setFeedback({ tipo: "erro", mensagem: err.message });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/responsaveis/${deleteId}`);
      setDeleteId(null);
      load(page);
    } catch (err) {
      setFeedback({ tipo: "erro", mensagem: err.message });
    }
  };

  const handleFotoChange = async (e) => {
    const arquivo = e.target.files[0];
    // Sem limpar, escolher o mesmo arquivo de novo não dispara o evento.
    e.target.value = "";
    if (!arquivo) return;
    try {
      const foto = await lerFoto(arquivo);
      setForm((prev) => ({ ...prev, foto }));
    } catch (err) {
      setFeedback({ tipo: "erro", mensagem: err.message });
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const f = (k) => (e) => setForm((prev) => ({
    ...prev,
    [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value,
  }));

  const formatCpf = (cpf) => {
    if (!cpf) return "—";
    return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  };

  const TABS = [
    { key: "pessoal", label: "Dados Pessoais" },
    { key: "contato", label: "Contato" },
    { key: "endereco", label: "Endereço" },
    { key: "foto", label: "Foto" },
    { key: "observacoes", label: "Observações" },
  ];

  return (
    <div className="page">
      <Feedback tipo={feedback?.tipo} mensagem={feedback?.mensagem} onFechar={() => setFeedback(null)} />
      <div className="page-header">
        <div>
          <h1 className="page-title">Responsáveis</h1>
          <p className="page-subtitle">Cadastro e gerenciamento de responsáveis</p>
        </div>
        {podeGerir && (
        <button className="btn btn-brand" onClick={openNew}>
          <Icon name="Plus" size={14} />
          Novo Responsável
        </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input
                className="form-input"
                placeholder="Buscar por nome, CPF ou e-mail..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && load(0)}
              />
            </div>
            <button className="btn btn-brand" onClick={() => load(0)}>
              <Icon name="Search" size={14} />
              Buscar
            </button>
            <button className="btn btn-secondary" onClick={() => { setSearch(""); load(0, ""); }}>
              Limpar
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="login-error">
          <Icon name="AlertCircle" size={14} /> {error}
        </div>
      )}

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF</th>
              <th>Telefone</th>
              <th>E-mail</th>
              <th>Cidade</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 10 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 6 }).map((_, j) => (
                    <td key={j}><div className="skeleton skeleton-text" /></td>
                  ))}
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state">
                    <div className="empty-state-icon"><Icon name="Users2" size={28} /></div>
                    <h3>Nenhum responsável encontrado</h3>
                    <p>Cadastre o primeiro responsável para começar.</p>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <Avatar foto={item.foto} nome={item.nome} />
                      <div>
                        <strong>{item.nome}</strong>
                        {item.profissao && (
                          <div style={{ fontSize: 11, color: "var(--color-text-2)" }}>{item.profissao}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="td-muted">{formatCpf(item.cpf)}</td>
                  <td className="td-muted">{item.telefone || item.whatsapp || "—"}</td>
                  <td className="td-muted">{item.email || "—"}</td>
                  <td className="td-muted">
                    {item.cidade ? `${item.cidade}${item.estado ? `/${item.estado}` : ""}` : "—"}
                  </td>
                  <td>
                    <div className="td-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => openEdit(item)} title={podeGerir ? "Editar" : "Ver cadastro"} aria-label={podeGerir ? "Editar" : "Ver cadastro"}>
                        <Icon name={podeGerir ? "Edit" : "Eye"} size={13} />
                      </button>
                      {podeGerir && (
                      <button className="btn btn-ghost btn-sm text-danger" onClick={() => setDeleteId(item.id)} title="Excluir" aria-label="Excluir">
                        <Icon name="Trash" size={13} />
                      </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={PAGE_SIZE}
          onPageChange={(p) => load(p)}
        />
      </div>

      {/* Create/Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={!podeGerir ? "Cadastro" : editItem ? "Editar Responsável" : "Novo Responsável"}
        size="lg"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              {podeGerir ? "Cancelar" : "Fechar"}
            </button>
            {podeGerir && (
              <button className="btn btn-brand" onClick={save} disabled={saving}>
                {saving ? "Salvando..." : "Salvar"}
              </button>
            )}
          </>
        }
      >
        <div className="tabs">
          <div className="tabs-header">
            {TABS.map((t) => (
              <button
                key={t.key}
                className={`tab-btn ${activeTab === t.key ? "active" : ""}`}
                onClick={() => setActiveTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <fieldset className="tab-content so-leitura" disabled={!podeGerir}>
            {/* Dados Pessoais */}
            {activeTab === "pessoal" && (
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label required" htmlFor="resp-nome">Nome Completo</label>
                  <input
                    id="resp-nome"
                    className={`form-input ${erros.nome ? "error" : ""}`}
                    value={form.nome}
                    onChange={(e) => { f("nome")(e); if (erros.nome) setErros((p) => ({ ...p, nome: "" })); }}
                    placeholder="Nome completo do responsável"
                    maxLength={120}
                    aria-invalid={erros.nome ? "true" : undefined}
                  />
                  {erros.nome && <span className="form-error">{erros.nome}</span>}
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-cpf">CPF</label>
                    <input
                      id="resp-cpf"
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
                    <label className="form-label" htmlFor="responsaveis-rg">RG</label>
                    <input id="responsaveis-rg" className="form-input" value={form.rg} onChange={f("rg")} placeholder="0000000-0" />
                  </div>
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-data-nascimento">Data de Nascimento</label>
                    <input id="responsaveis-data-nascimento" className="form-input" type="date" value={form.dataNascimento} onChange={f("dataNascimento")} />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-sexo">Sexo</label>
                    <select id="responsaveis-sexo" className="form-select" value={form.sexo} onChange={f("sexo")}>
                      <option value="">Selecione</option>
                      <option value="M">Masculino</option>
                      <option value="F">Feminino</option>
                      <option value="O">Outro</option>
                    </select>
                  </div>
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-estado-civil">Estado Civil</label>
                    <select id="responsaveis-estado-civil" className="form-select" value={form.estadoCivil} onChange={f("estadoCivil")}>
                      <option value="">Selecione</option>
                      {ESTADOS_CIVIS.map((e) => <option key={e} value={e}>{e}</option>)}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-profissao">Profissão</label>
                    <input id="responsaveis-profissao" className="form-input" value={form.profissao} onChange={f("profissao")} placeholder="Ex: Engenheiro, Professor..." />
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="responsaveis-empresa">Empresa / Organização</label>
                  <input id="responsaveis-empresa" className="form-input" value={form.empresa} onChange={f("empresa")} placeholder="Nome da empresa ou organização" />
                </div>
              </div>
            )}

            {/* Contato */}
            {activeTab === "contato" && (
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="resp-email">E-mail Principal</label>
                    <input
                      id="resp-email"
                      className={`form-input ${erros.email ? "error" : ""}`}
                      type="email"
                      value={form.email}
                      onChange={(e) => { f("email")(e); if (erros.email) setErros((p) => ({ ...p, email: "" })); }}
                      placeholder="email@exemplo.com"
                      maxLength={160}
                      aria-invalid={erros.email ? "true" : undefined}
                    />
                    {erros.email && <span className="form-error">{erros.email}</span>}
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="resp-email-alt">E-mail Alternativo</label>
                    <input
                      id="resp-email-alt"
                      className={`form-input ${erros.emailAlternativo ? "error" : ""}`}
                      type="email"
                      value={form.emailAlternativo}
                      onChange={(e) => { f("emailAlternativo")(e); if (erros.emailAlternativo) setErros((p) => ({ ...p, emailAlternativo: "" })); }}
                      placeholder="outro@exemplo.com"
                      maxLength={160}
                      aria-invalid={erros.emailAlternativo ? "true" : undefined}
                    />
                    {erros.emailAlternativo && <span className="form-error">{erros.emailAlternativo}</span>}
                </div>
                <div className="form-grid-3">
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-telefone">Telefone Principal</label>
                    <input
                      id="resp-telefone"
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
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-telefone2">Telefone 2</label>
                    <input
                      id="resp-telefone2"
                      className={`form-input ${erros.telefone2 ? "error" : ""}`}
                      value={form.telefone2}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, telefone2: formatarTelefone(e.target.value) }));
                        if (erros.telefone2) setErros((p) => ({ ...p, telefone2: "" }));
                      }}
                      placeholder="(27) 3333-0000"
                      maxLength={16}
                      aria-invalid={erros.telefone2 ? "true" : undefined}
                    />
                    {erros.telefone2 && <span className="form-error">{erros.telefone2}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-whatsapp">WhatsApp</label>
                    <input
                      id="resp-whatsapp"
                      className={`form-input ${erros.whatsapp ? "error" : ""}`}
                      value={form.whatsapp}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, whatsapp: formatarTelefone(e.target.value) }));
                        if (erros.whatsapp) setErros((p) => ({ ...p, whatsapp: "" }));
                      }}
                      placeholder="(27) 99999-0000"
                      maxLength={16}
                      aria-invalid={erros.whatsapp ? "true" : undefined}
                    />
                    {erros.whatsapp && <span className="form-error">{erros.whatsapp}</span>}
                  </div>
                </div>
              </div>
            )}

            {/* Endereço */}
            {activeTab === "endereco" && (
              <div className="form-grid">
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-cep">CEP</label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="resp-cep"
                        className={`form-input ${erros.cep ? "error" : ""}`}
                        value={form.cep}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, cep: formatarCep(e.target.value) }));
                          if (erros.cep) setErros((p) => ({ ...p, cep: "" }));
                        }}
                        onBlur={(e) => cepLookup(e.target.value)}
                        placeholder="00000-000"
                        maxLength={9}
                      />
                      {cepLoading && (
                        <span style={{
                          position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                          fontSize: 11, color: "var(--color-text-2)",
                        }}>
                          Buscando...
                        </span>
                      )}
                    </div>
                    {erros.cep && <span className="form-error">{erros.cep}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="resp-numero">Número</label>
                    <input className="form-input" value={form.numeroEndereco} onChange={f("numeroEndereco")} placeholder="Nº" />
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="responsaveis-logradouro">Logradouro</label>
                  <input id="responsaveis-logradouro" className="form-input" value={form.logradouro} onChange={f("logradouro")} placeholder="Rua, Avenida, Travessa..." />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="responsaveis-complemento">Complemento</label>
                  <input id="responsaveis-complemento" className="form-input" value={form.complemento} onChange={f("complemento")} placeholder="Apto, Bloco, Sala..." />
                </div>
                <div className="form-grid-3">
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-bairro">Bairro</label>
                    <input id="responsaveis-bairro" className="form-input" value={form.bairro} onChange={f("bairro")} />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-cidade">Cidade</label>
                    <input id="responsaveis-cidade" className="form-input" value={form.cidade} onChange={f("cidade")} />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="responsaveis-estado">Estado</label>
                    <select id="responsaveis-estado" className="form-select" value={form.estado} onChange={f("estado")}>
                      <option value="">UF</option>
                      {ESTADOS_BR.map((e) => <option key={e} value={e}>{e}</option>)}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Foto */}
            {activeTab === "foto" && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, padding: "20px 0" }}>
                {form.foto ? (
                  <img
                    src={form.foto}
                    alt="Foto do responsável"
                    style={{
                      width: 120, height: 120, borderRadius: "50%", objectFit: "cover",
                      border: "3px solid var(--color-brand)",
                    }}
                  />
                ) : (
                  <div style={{
                    width: 120, height: 120, borderRadius: "50%",
                    background: "var(--color-bg-3)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: "var(--color-text-2)",
                    border: "3px dashed var(--color-border)",
                  }}>
                    <Icon name="UserCog" size={42} />
                  </div>
                )}
                <div>
                  <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
                    <Icon name="Upload" size={14} />
                    {form.foto ? "Alterar foto" : "Adicionar foto"}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFotoChange}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>
                {form.foto && (
                  <button
                    className="btn btn-ghost btn-sm text-danger"
                    onClick={() => setForm((prev) => ({ ...prev, foto: "" }))}
                  >
                    <Icon name="Trash" size={13} />
                    Remover foto
                  </button>
                )}
                <p className="text-muted text-sm">Formatos aceitos: JPG, PNG, GIF. Tamanho máximo: 2MB.</p>
              </div>
            )}

            {/* Observações */}
            {activeTab === "observacoes" && (
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="responsaveis-observacoes">Observações</label>
                  <textarea id="responsaveis-observacoes"
                    className="form-input"
                    value={form.observacoes}
                    onChange={f("observacoes")}
                    placeholder="Anotações sobre o responsável..."
                    rows={8}
                    style={{ resize: "vertical", minHeight: 160 }}
                  />
                </div>
              </div>
            )}
          </fieldset>
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Confirmar Exclusão"
        size="sm"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancelar</button>
            <button className="btn btn-danger" onClick={confirmDelete}>Excluir</button>
          </>
        }
      >
        <p style={{ color: "var(--color-text)" }}>
          Tem certeza que deseja excluir este responsável? Esta ação não pode ser desfeita.
        </p>
      </Modal>
    </div>
  );
}
