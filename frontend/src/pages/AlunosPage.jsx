import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { lerFoto } from "../utils/foto";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { usePermissao } from "../hooks/usePermissao";
import { Feedback } from "../components/access/Feedback";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Avatar } from "../components/Avatar";
import { useCepLookup } from "../hooks/useCepLookup";
import { formatarCpf, cpfValido, formatarCep, cepValido, formatarTelefone, telefoneValido, emailValido } from "../utils/documento";

const PAGE_SIZE = 20;

const ESTADOS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

const PARENTESCO_OPTS = [
  "Pai", "Mãe", "Padrasto", "Madrasta", "Avô", "Avó",
  "Tio", "Tia", "Irmão", "Irmã", "Tutor Legal", "Responsável Legal", "Outro"
];

const EMPTY_FORM = {
  nome: "", cpf: "", rg: "", email: "", telefone: "",
  dataNascimento: "", sexo: "", ativo: true,
  endereco: "", cidade: "", estado: "", cep: "",
  nomeResponsavel: "", telefoneResponsavel: "", emailResponsavel: "",
  // foto = nova foto escolhida (base64); fotoUrlAtual = a foto ja gravada
  // (URL assinada, so' pra preview); removerFoto = pediu pra apagar.
  foto: "", fotoUrlAtual: "", removerFoto: false, observacoesMedicas: "",
  responsaveis: [],
};

const EMPTY_LINK = {
  responsavelId: null,
  responsavel: null,
  parentesco: "outro",
  parentescoDescricao: "",
  responsavelFinanceiro: false,
  responsavelAcademico: false,
  autorizadoBuscar: true,
  principal: false,
  observacoes: "",
  _linkId: null,
};

export function AlunosPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("ALUNOS_GERIR");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [params] = useSearchParams();
  const busca = params.get("q") || "";
  const [search, setSearch] = useState(busca);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  // Um erro por campo, no proprio campo. Caixa do sistema esconde o
  // formulario e nao diz onde esta o problema.
  const [erros, setErros] = useState({});
  // Desvincular responsavel apagava o vinculo no clique, sem pergunta.
  const [desvinculando, setDesvinculando] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [activeTab, setActiveTab] = useState("pessoal");

  const { cepLoading, handleCepBlur: cepLookup } = useCepLookup(setForm, (data, prev) => ({
    endereco: [data.logradouro, data.bairro].filter(Boolean).join(", ") || prev.endereco,
    cidade: data.localidade || prev.cidade,
    estado: data.uf || prev.estado,
  }));

  const [searchRespOpen, setSearchRespOpen] = useState(false);
  const [searchRespQuery, setSearchRespQuery] = useState("");
  const [searchRespResults, setSearchRespResults] = useState([]);
  const [searchRespLoading, setSearchRespLoading] = useState(false);
  const [selectedResp, setSelectedResp] = useState(null);
  const [linkForm, setLinkForm] = useState(EMPTY_LINK);
  const [linkConfigOpen, setLinkConfigOpen] = useState(false);
  const [editLinkIndex, setEditLinkIndex] = useState(null);
  const searchRespTimer = useRef(null);

  useEffect(() => () => clearTimeout(searchRespTimer.current), []);

  const load = useCallback(async (p = 0, termo = search) => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: p, size: PAGE_SIZE });
      if (termo.trim()) query.set("q", termo.trim());
      const data = await api.get(`/alunos?${query}`);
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

  const loadLinkedResponsaveis = async (alunoId) => {
    // O professor vê o aluno, mas não a família: a API recusaria.
    if (!pode("RESPONSAVEIS_VER")) return [];
      const data = await api.get(`/alunos/${alunoId}/responsaveis`);
      return (data || []).map((link) => ({
        responsavelId: link.responsavelId,
        responsavel: link.responsavel,
        parentesco: link.parentesco || "outro",
        parentescoDescricao: link.parentescoDescricao || "",
        responsavelFinanceiro: link.responsavelFinanceiro || false,
        responsavelAcademico: link.responsavelAcademico || false,
        autorizadoBuscar: link.autorizadoBuscar !== false,
        principal: link.principal || false,
        observacoes: link.observacoes || "",
        _linkId: link.id,
      }));
  };

  const openNew = () => {
    setErros({});
    setEditItem(null);
    setForm(EMPTY_FORM);
    setActiveTab("pessoal");
    setModalOpen(true);
  };

  const openEdit = async (item) => {
    let responsaveis;
    try {
      responsaveis = await loadLinkedResponsaveis(item.id);
    } catch (err) {
      // Abrir com a lista vazia faria parecer que o aluno não tem ninguém —
      // e a pessoa vincularia os pais de novo.
      setFeedback({ tipo: "erro", mensagem: `Não foi possível abrir o cadastro: ${err.message}` });
      return;
    }
    setErros({});
    setEditItem(item);
    setForm({
      nome: item.nome || "",
      cpf: item.cpf || "",
      rg: item.rg || "",
      email: item.email || "",
      telefone: item.telefone || "",
      dataNascimento: item.dataNascimento?.split("T")[0] || "",
      sexo: item.sexo || "",
      ativo: item.ativo !== false,
      endereco: item.endereco || "",
      cidade: item.cidade || "",
      estado: item.estado || "",
      cep: item.cep || "",
      nomeResponsavel: item.nomeResponsavel || "",
      telefoneResponsavel: item.telefoneResponsavel || "",
      emailResponsavel: item.emailResponsavel || "",
      foto: "",
      fotoUrlAtual: item.fotoUrl || "",
      removerFoto: false,
      observacoesMedicas: item.observacoesMedicas || "",
      responsaveis,
    });
    setActiveTab("pessoal");
    setModalOpen(true);
  };

  const save = async () => {
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do aluno.";
    if (form.cpf && !cpfValido(form.cpf)) e.cpf = "CPF inválido. Confira os números.";
    if (!emailValido(form.email)) e.email = "E-mail inválido.";
    if (!emailValido(form.emailResponsavel)) e.emailResponsavel = "E-mail do responsável inválido.";
    if (!telefoneValido(form.telefone)) e.telefone = "Telefone precisa de DDD e número.";
    if (!telefoneValido(form.telefoneResponsavel)) e.telefoneResponsavel = "Telefone precisa de DDD e número.";
    if (!cepValido(form.cep)) e.cep = "CEP deve ter 8 dígitos.";
    if (Object.keys(e).length > 0) {
      setErros(e);
      // Abre a aba onde esta o primeiro campo com erro: mandar sempre para
      // "pessoal" esconderia um erro de CEP, que vive na aba de endereco.
      const abaDoCampo = { cep: "endereco" };
      setActiveTab(abaDoCampo[Object.keys(e)[0]] || "pessoal");
      return;
    }
    setErros({});
    setSaving(true);
    try {
      let savedAluno;
      const payload = { ...form };
      delete payload.responsaveis;
      // Campos so' de UI, nao vao pro backend.
      delete payload.fotoUrlAtual;
      delete payload.removerFoto;
      // A foto so' viaja quando muda: nova (base64), "" para remover, ou
      // omitida (o backend mantem a atual). Sem isto, toda edicao reenviaria
      // a foto — e agora nem temos mais o base64 no form pra reenviar.
      if (form.foto) {
        payload.foto = form.foto;
      } else if (form.removerFoto) {
        payload.foto = "";
      } else {
        delete payload.foto;
      }
      if (editItem) {
        savedAluno = await api.put(`/alunos/${editItem.id}`, payload);
      } else {
        savedAluno = await api.post("/alunos", payload);
        // A partir daqui ele existe. Se um vínculo falhar, "Salvar" de novo
        // precisa editar este aluno, e não criar um segundo igual.
        setEditItem(savedAluno);
      }

      const alunoId = savedAluno?.id || editItem?.id;
      if (alunoId && form.responsaveis.length > 0) {
        // Um por vez, guardando o id de cada um que entrou: assim a nova
        // tentativa só refaz o que faltou.
        for (const [i, link] of form.responsaveis.entries()) {
          const linkPayload = {
            responsavelId: link.responsavelId,
            parentesco: link.parentesco,
            parentescoDescricao: link.parentescoDescricao || null,
            responsavelFinanceiro: link.responsavelFinanceiro,
            responsavelAcademico: link.responsavelAcademico,
            autorizadoBuscar: link.autorizadoBuscar,
            principal: link.principal,
            observacoes: link.observacoes || null,
          };
          if (link._linkId) {
            await api.put(`/alunos/${alunoId}/responsaveis/${link._linkId}`, linkPayload);
          } else {
            const criado = await api.post(`/alunos/${alunoId}/responsaveis`, linkPayload);
            setForm((prev) => ({
              ...prev,
              responsaveis: prev.responsaveis.map((l, j) => (j === i ? { ...l, _linkId: criado?.id } : l)),
            }));
          }
        }
      }

      setModalOpen(false);
      setFeedback({ tipo: "sucesso", mensagem: "Aluno salvo." });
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
      await api.delete(`/alunos/${deleteId}`);
      setDeleteId(null);
      load(page);
      setFeedback({ tipo: "sucesso", mensagem: "Aluno excluído." });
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
      setForm((prev) => ({ ...prev, foto, removerFoto: false }));
    } catch (err) {
      setFeedback({ tipo: "erro", mensagem: err.message });
    }
  };

  // Responsável search
  const searchResponsaveis = async (q) => {
    if (!q.trim()) { setSearchRespResults([]); return; }
    setSearchRespLoading(true);
    try {
      const data = await api.get(`/responsaveis?q=${encodeURIComponent(q)}&page=0&size=10`);
      setSearchRespResults(data?.content || data || []);
    } catch (err) {
      setSearchRespResults([]);
      setFeedback({ tipo: "erro", mensagem: err.message });
    } finally {
      setSearchRespLoading(false);
    }
  };

  const onSearchRespChange = (e) => {
    const val = e.target.value;
    setSearchRespQuery(val);
    clearTimeout(searchRespTimer.current);
    searchRespTimer.current = setTimeout(() => searchResponsaveis(val), 350);
  };

  const selectResponsavel = (resp) => {
    setSelectedResp(resp);
    setLinkForm({ ...EMPTY_LINK, responsavelId: resp.id, responsavel: resp });
    setSearchRespOpen(false);
    setLinkConfigOpen(true);
  };

  const confirmLink = () => {
    if (!linkForm.responsavelId) return;
    if (editLinkIndex !== null) {
      setForm((prev) => {
        const updated = [...prev.responsaveis];
        updated[editLinkIndex] = { ...linkForm };
        return { ...prev, responsaveis: updated };
      });
      setEditLinkIndex(null);
    } else {
      setForm((prev) => ({
        ...prev,
        responsaveis: [...prev.responsaveis, { ...linkForm }],
      }));
    }
    setLinkConfigOpen(false);
    setSelectedResp(null);
    setLinkForm(EMPTY_LINK);
  };

  const editLink = (idx) => {
    const link = form.responsaveis[idx];
    setLinkForm({ ...link });
    setSelectedResp(link.responsavel);
    setEditLinkIndex(idx);
    setLinkConfigOpen(true);
  };

  /**
   * Desvincular responsavel e' destrutivo: junto com o vinculo vai a
   * autorizacao de retirada, o acesso ao portal e o recebimento de avisos
   * daquela pessoa. Apagava no clique, sem pergunta e sem desfazer.
   */
  const removeLink = async (idx) => {
    const link = form.responsaveis[idx];
    if (link._linkId && editItem) {
      try {
        await api.delete(`/alunos/${editItem.id}/responsaveis/${link._linkId}`);
      } catch (err) {
        setFeedback({ tipo: "erro", mensagem: err.message });
        return;
      }
    }
    setForm((prev) => ({ ...prev, responsaveis: prev.responsaveis.filter((_, i) => i !== idx) }));
  };

  const lf = (k) => (e) => setLinkForm((prev) => ({
    ...prev,
    [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value,
  }));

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
    { key: "endereco", label: "Endereço" },
    ...(pode("RESPONSAVEIS_VER") ? [{ key: "responsavel", label: `Responsáveis${form.responsaveis.length > 0 ? ` (${form.responsaveis.length})` : ""}` }] : []),
    { key: "foto", label: "Foto" },
    { key: "saude", label: "Saúde" },
  ];

  const parentescoBadgeColor = (p) => {
    const lower = (p || "").toLowerCase();
    if (["pai", "mãe"].includes(lower)) return "badge-success";
    if (["avô", "avó"].includes(lower)) return "badge-warning";
    if (["tutor legal", "responsável legal"].includes(lower)) return "badge-danger";
    return "badge-info";
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Alunos</h1>
          <p className="page-subtitle">Cadastro e gerenciamento de alunos</p>
        </div>
        {podeGerir && (
        <button className="btn btn-brand" onClick={openNew}>
          <Icon name="Plus" size={14} />
          Novo Aluno
        </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" placeholder="Buscar por nome, CPF ou e-mail..."
                value={search} onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && load(0)} />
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

      {error && <div className="login-error"><Icon name="AlertCircle" size={14} /> {error}</div>}
      <Feedback tipo={feedback?.tipo} mensagem={feedback?.mensagem} onFechar={() => setFeedback(null)} />

      <ConfirmarModal
        aberto={!!desvinculando}
        titulo="Desvincular este responsável?"
        textoConfirmar="Desvincular"
        onCancelar={() => setDesvinculando(null)}
        onConfirmar={async () => {
          const alvo = desvinculando;
          setDesvinculando(null);
          await removeLink(alvo.idx);
        }}
      >
        <p>
          <strong>{desvinculando?.link?.responsavel?.nome || "Esta pessoa"}</strong> deixa de
          constar como responsável por este aluno. Com o vínculo vão junto a autorização de
          retirada, o acesso ao portal da família e o recebimento de avisos.
        </p>
      </ConfirmarModal>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF</th>
              <th>E-mail</th>
              <th>Telefone</th>
              <th>Nasc.</th>
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 10 }).map((_, i) => (
                <tr key={i}>{Array.from({ length: 7 }).map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : items.length === 0 ? (
              <tr><td colSpan={7}>
                <div className="empty-state">
                  <div className="empty-state-icon"><Icon name="GraduationCap" size={28} /></div>
                  <h3>Nenhum aluno encontrado</h3>
                  <p>Cadastre o primeiro aluno para começar a gerenciar as matrículas.</p>
                </div>
              </td></tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <Avatar foto={item.fotoUrl} nome={item.nome} />
                      <strong>{item.nome}</strong>
                    </div>
                  </td>
                  <td className="td-muted">{formatCpf(item.cpf)}</td>
                  <td className="td-muted">{item.email || "—"}</td>
                  <td className="td-muted">{item.telefone || "—"}</td>
                  <td className="td-muted">
                    {item.dataNascimento
                      ? new Date(item.dataNascimento + "T00:00:00").toLocaleDateString("pt-BR")
                      : "—"}
                  </td>
                  <td>
                    <span className={`badge ${item.ativo !== false ? "badge-success" : "badge-danger"}`}>
                      {item.ativo !== false ? "Ativo" : "Inativo"}
                    </span>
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
        <Pagination page={page} totalPages={totalPages} total={total} pageSize={PAGE_SIZE} onPageChange={(p) => load(p)} />
      </div>

      {/* Main Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)}
        title={!podeGerir ? "Cadastro" : editItem ? "Editar Aluno" : "Novo Aluno"}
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
              <button key={t.key} className={`tab-btn ${activeTab === t.key ? "active" : ""}`} onClick={() => setActiveTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <fieldset className="tab-content so-leitura" disabled={!podeGerir}>
            {activeTab === "pessoal" && (
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label required" htmlFor="aluno-nome">Nome Completo</label>
                  <input
                    id="aluno-nome"
                    className={`form-input ${erros.nome ? "error" : ""}`}
                    value={form.nome}
                    onChange={(e) => { f("nome")(e); if (erros.nome) setErros((p) => ({ ...p, nome: "" })); }}
                    placeholder="Nome completo do aluno"
                    aria-invalid={erros.nome ? "true" : undefined}
                  />
                  {erros.nome && <span className="form-error">{erros.nome}</span>}
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-cpf">CPF</label>
                    <input
                      id="aluno-cpf"
                      className={`form-input ${erros.cpf ? "error" : ""}`}
                      value={form.cpf}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, cpf: formatarCpf(e.target.value) }));
                        if (erros.cpf) setErros((p) => ({ ...p, cpf: "" }));
                      }}
                      placeholder="000.000.000-00"
                      aria-invalid={erros.cpf ? "true" : undefined}
                      maxLength={14}
                    />
                    {erros.cpf && <span className="form-error">{erros.cpf}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-rg">RG</label>
                    <input id="aluno-rg" className="form-input" value={form.rg} onChange={f("rg")} placeholder="0000000-0" maxLength={20} />
                  </div>
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-email">E-mail</label>
                    <input
                      id="aluno-email"
                      className={`form-input ${erros.email ? "error" : ""}`}
                      type="email"
                      value={form.email}
                      onChange={(e) => { f("email")(e); if (erros.email) setErros((p) => ({ ...p, email: "" })); }}
                      placeholder="aluno@escola.com"
                      maxLength={160}
                      aria-invalid={erros.email ? "true" : undefined}
                    />
                    {erros.email && <span className="form-error">{erros.email}</span>}
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-telefone">Telefone</label>
                    <input
                      id="aluno-telefone"
                      className={`form-input ${erros.telefone ? "error" : ""}`}
                      value={form.telefone}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, telefone: formatarTelefone(e.target.value) }));
                        if (erros.telefone) setErros((p) => ({ ...p, telefone: "" }));
                      }}
                      placeholder="(27) 99999-0000"
                      aria-invalid={erros.telefone ? "true" : undefined}
                      maxLength={16}
                    />
                    {erros.telefone && <span className="form-error">{erros.telefone}</span>}
                  </div>
                </div>
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-nascimento">Data de Nascimento</label>
                    {/* max=hoje: o backend recusa data futura, e o seletor nao
                        deve nem oferecer o que vai voltar como erro. */}
                    <input
                      id="aluno-nascimento"
                      className="form-input"
                      type="date"
                      max={new Date().toISOString().slice(0, 10)}
                      value={form.dataNascimento}
                      onChange={f("dataNascimento")}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-sexo">Sexo</label>
                    <select id="aluno-sexo" className="form-select" value={form.sexo} onChange={f("sexo")}>
                      <option value="">Selecione</option>
                      <option value="M">Masculino</option>
                      <option value="F">Feminino</option>
                      <option value="O">Outro</option>
                    </select>
                  </div>
                </div>
                <label className="form-checkbox">
                  <input type="checkbox" checked={form.ativo} onChange={f("ativo")} />
                  <span>Aluno ativo</span>
                </label>
              </div>
            )}

            {activeTab === "endereco" && (
              <div className="form-grid">
                <div className="form-grid-2">
                  <div className="form-field">
                    <label className="form-label" htmlFor="aluno-cep">CEP</label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="aluno-cep"
                        className={`form-input ${erros.cep ? "error" : ""}`}
                        value={form.cep}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, cep: formatarCep(e.target.value) }));
                          if (erros.cep) setErros((p) => ({ ...p, cep: "" }));
                        }}
                        onBlur={(e) => cepLookup(e.target.value)}
                        placeholder="00000-000"
                        maxLength={9}
                        aria-invalid={erros.cep ? "true" : undefined}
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
                    <label className="form-label" htmlFor="aluno-cidade">Cidade</label>
                    <input id="aluno-cidade" className="form-input" value={form.cidade} onChange={f("cidade")} maxLength={120} />
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="aluno-endereco">Endereço</label>
                  <input id="aluno-endereco" className="form-input" value={form.endereco} onChange={f("endereco")} placeholder="Rua, número, bairro" maxLength={255} />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="aluno-estado">Estado</label>
                  <select id="aluno-estado" className="form-select" value={form.estado} onChange={f("estado")}>
                    <option value="">UF</option>
                    {ESTADOS_BR.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </div>
              </div>
            )}

            {activeTab === "responsavel" && (
              <div className="form-grid">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 13, color: "var(--color-text-2)" }}>
                    {form.responsaveis.length === 0
                      ? "Nenhum responsável vinculado"
                      : `${form.responsaveis.length} responsável(is) vinculado(s)`}
                  </span>
                  <button
                    className="btn btn-brand btn-sm"
                    onClick={() => {
                      setSearchRespQuery("");
                      setSearchRespResults([]);
                      setSearchRespOpen(true);
                    }}
                  >
                    <Icon name="Plus" size={13} />
                    Vincular Responsável
                  </button>
                </div>

                {form.responsaveis.length === 0 ? (
                  <div style={{
                    textAlign: "center", padding: "32px 0",
                    color: "var(--color-text-2)", border: "2px dashed var(--color-border)",
                    borderRadius: "var(--radius-md)",
                  }}>
                    <Icon name="Users2" size={32} />
                    <p style={{ marginTop: 8, fontSize: 13 }}>
                      Nenhum responsável vinculado. Clique em "Vincular Responsável" para adicionar.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {form.responsaveis.map((link, idx) => (
                      <div key={idx} style={{
                        display: "flex", alignItems: "center", gap: 12,
                        padding: "10px 14px", borderRadius: "var(--radius-md)",
                        background: "var(--color-bg-3)",
                        border: "1px solid var(--color-border)",
                      }}>
                        {link.responsavel?.foto ? (
                          <img src={link.responsavel.foto} alt="" style={{
                            width: 36, height: 36, borderRadius: "50%", objectFit: "cover", flexShrink: 0,
                          }} />
                        ) : (
                          <div style={{
                            width: 36, height: 36, borderRadius: "50%",
                            background: "var(--color-brand-dim)", color: "var(--color-brand)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontWeight: 700, fontSize: 14, flexShrink: 0,
                          }}>
                            {link.responsavel?.nome?.[0]?.toUpperCase() || "R"}
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13, color: "var(--color-text)" }}>
                            {link.responsavel?.nome || "Responsável"}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                            <span className={`badge ${parentescoBadgeColor(link.parentesco)}`} style={{ fontSize: 10 }}>
                              {link.parentesco}
                            </span>
                            {link.responsavelFinanceiro && (
                              <span className="badge badge-warning" style={{ fontSize: 10 }}>Financeiro</span>
                            )}
                            {link.responsavelAcademico && (
                              <span className="badge badge-info" style={{ fontSize: 10 }}>Acadêmico</span>
                            )}
                            {link.principal && (
                              <span className="badge badge-success" style={{ fontSize: 10 }}>Principal</span>
                            )}
                            {link.autorizadoBuscar && (
                              <span className="badge badge-secondary" style={{ fontSize: 10 }}>
                                <Icon name="CheckCircle" size={9} /> Autorizado buscar
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="td-actions">
                          <button className="btn btn-ghost btn-sm" onClick={() => editLink(idx)} title="Editar" aria-label="Editar">
                            <Icon name="Edit" size={13} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm text-danger"
                            title="Desvincular responsável"
                            aria-label="Desvincular responsável"
                            onClick={() => setDesvinculando({ idx, link })}
                          >
                            <Icon name="Trash" size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "foto" && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, padding: "20px 0" }}>
                {(form.foto || (form.fotoUrlAtual && !form.removerFoto)) ? (
                  <img src={form.foto || form.fotoUrlAtual} alt="Foto do aluno" style={{
                    width: 120, height: 120, borderRadius: "50%", objectFit: "cover",
                    border: "3px solid var(--color-brand)",
                  }} />
                ) : (
                  <div style={{
                    width: 120, height: 120, borderRadius: "50%",
                    background: "var(--color-bg-3)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: "var(--color-text-2)", fontSize: 42,
                    border: "3px dashed var(--color-border)",
                  }}>
                    <Icon name="UserCog" size={42} />
                  </div>
                )}
                <div>
                  <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
                    <Icon name="Upload" size={14} />
                    {(form.foto || (form.fotoUrlAtual && !form.removerFoto)) ? "Alterar foto" : "Adicionar foto"}
                    <input type="file" accept="image/*" onChange={handleFotoChange} style={{ display: "none" }} />
                  </label>
                </div>
                {(form.foto || (form.fotoUrlAtual && !form.removerFoto)) && (
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => setForm((prev) => ({ ...prev, foto: "", fotoUrlAtual: "", removerFoto: true }))}>
                    <Icon name="Trash" size={13} />
                    Remover foto
                  </button>
                )}
                <p className="text-muted text-sm">Formatos aceitos: JPG, PNG, GIF. Tamanho máximo: 2MB.</p>
              </div>
            )}

            {activeTab === "saude" && (
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="alunos-observacoes-medicas">Observações Médicas</label>
                  <textarea id="alunos-observacoes-medicas"
                    className="form-textarea"
                    value={form.observacoesMedicas}
                    onChange={f("observacoesMedicas")}
                    rows={6}
                    placeholder="Alergias, medicamentos em uso, condições especiais, necessidades de saúde..."
                  />
                  <span className="form-hint">Estas informações são confidenciais e visíveis apenas à equipe da escola.</span>
                </div>
              </div>
            )}
          </fieldset>
        </div>
      </Modal>

      {/* Search Responsável Modal */}
      <Modal
        isOpen={searchRespOpen}
        onClose={() => setSearchRespOpen(false)}
        title="Buscar Responsável"
        size="md"
        footer={
          <button className="btn btn-secondary" onClick={() => setSearchRespOpen(false)}>Cancelar</button>
        }
      >
        <div className="form-field" style={{ marginBottom: 16 }}>
          <input
            className="form-input"
            placeholder="Digite o nome ou CPF do responsável..."
            value={searchRespQuery}
            onChange={onSearchRespChange}
            autoFocus
          />
        </div>
        {searchRespLoading && (
          <div style={{ textAlign: "center", color: "var(--color-text-2)", padding: 16 }}>
            Buscando...
          </div>
        )}
        {!searchRespLoading && searchRespQuery && searchRespResults.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--color-text-2)", padding: 16, fontSize: 13 }}>
            Nenhum responsável encontrado. Cadastre na página de Responsáveis primeiro.
          </div>
        )}
        {searchRespResults.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {searchRespResults.map((resp) => (
              <button
                key={resp.id}
                style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "10px 14px", borderRadius: "var(--radius-md)",
                  background: "var(--color-bg-3)",
                  border: "1px solid var(--color-border)",
                  cursor: "pointer", textAlign: "left", width: "100%",
                }}
                onClick={() => selectResponsavel(resp)}
              >
                {resp.foto ? (
                  <img src={resp.foto} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
                ) : (
                  <div style={{
                    width: 36, height: 36, borderRadius: "50%",
                    background: "var(--color-brand-dim)", color: "var(--color-brand)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontWeight: 700, fontSize: 14, flexShrink: 0,
                  }}>
                    {resp.nome?.[0]?.toUpperCase() || "R"}
                  </div>
                )}
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: "var(--color-text)" }}>{resp.nome}</div>
                  <div style={{ fontSize: 11, color: "var(--color-text-2)" }}>
                    {resp.cpf ? resp.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : ""}
                    {resp.email ? ` • ${resp.email}` : ""}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* Link Config Modal */}
      <Modal
        isOpen={linkConfigOpen}
        onClose={() => { setLinkConfigOpen(false); setEditLinkIndex(null); }}
        title={editLinkIndex !== null ? "Editar Vínculo" : "Configurar Vínculo"}
        size="md"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => { setLinkConfigOpen(false); setEditLinkIndex(null); }}>Cancelar</button>
            <button className="btn btn-brand" onClick={confirmLink}>Confirmar</button>
          </>
        }
      >
        {selectedResp && (
          <div style={{
            display: "flex", alignItems: "center", gap: 12,
            padding: "10px 14px", borderRadius: "var(--radius-md)",
            background: "var(--color-bg-3)", border: "1px solid var(--color-border)",
            marginBottom: 20,
          }}>
            {selectedResp.foto ? (
              <img src={selectedResp.foto} alt="" style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover" }} />
            ) : (
              <div style={{
                width: 40, height: 40, borderRadius: "50%",
                background: "var(--color-brand-dim)", color: "var(--color-brand)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 700, fontSize: 16, flexShrink: 0,
              }}>
                {selectedResp.nome?.[0]?.toUpperCase() || "R"}
              </div>
            )}
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{selectedResp.nome}</div>
              {selectedResp.email && (
                <div style={{ fontSize: 12, color: "var(--color-text-2)" }}>{selectedResp.email}</div>
              )}
            </div>
          </div>
        )}
        <div className="form-grid">
          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label" htmlFor="alunos-parentesco">Parentesco</label>
              <select id="alunos-parentesco" className="form-select" value={linkForm.parentesco} onChange={lf("parentesco")}>
                {PARENTESCO_OPTS.map((p) => (
                  <option key={p} value={p.toLowerCase()}>{p}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="alunos-parentesco-descricao">Descrição (opcional)</label>
              <input id="alunos-parentesco-descricao"
                className="form-input"
                value={linkForm.parentescoDescricao}
                onChange={lf("parentescoDescricao")}
                placeholder="Ex: Tio paterno"
              />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label className="form-checkbox">
              <input type="checkbox" checked={linkForm.responsavelFinanceiro} onChange={lf("responsavelFinanceiro")} />
              <span>Responsável Financeiro</span>
            </label>
            <label className="form-checkbox">
              <input type="checkbox" checked={linkForm.responsavelAcademico} onChange={lf("responsavelAcademico")} />
              <span>Responsável Acadêmico</span>
            </label>
            <label className="form-checkbox">
              <input type="checkbox" checked={linkForm.autorizadoBuscar} onChange={lf("autorizadoBuscar")} />
              <span>Autorizado a buscar o aluno</span>
            </label>
            <label className="form-checkbox">
              <input type="checkbox" checked={linkForm.principal} onChange={lf("principal")} />
              <span>Responsável principal</span>
            </label>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="alunos-observacoes">Observações</label>
            <textarea id="alunos-observacoes"
              className="form-input"
              value={linkForm.observacoes}
              onChange={lf("observacoes")}
              rows={3}
              style={{ resize: "vertical" }}
            />
          </div>
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal isOpen={!!deleteId} onClose={() => setDeleteId(null)} title="Confirmar Exclusão" size="sm"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancelar</button>
            <button className="btn btn-danger" onClick={confirmDelete}>Excluir</button>
          </>
        }
      >
        <p style={{ color: "var(--color-text)" }}>
          Tem certeza que deseja excluir este aluno? Esta ação irá remover todos os dados associados.
        </p>
      </Modal>
    </div>
  );
}
