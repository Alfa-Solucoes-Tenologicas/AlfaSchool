import { useState } from "react";
import { api } from "../services/api";
import { useLista, useTextoAtrasado } from "../hooks/useLista";
import { usePermissao } from "../hooks/usePermissao";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/access/Feedback";
import { LinhasEstado } from "../components/access/EstadoLista";
import { CampoForm } from "../components/diario/CampoForm";
import { ExcluirModal } from "../components/diario/ExcluirModal";
import { canonico, comAtual, numeroOuNulo } from "../components/diario/vocabulario";

const MODALIDADES = ["Presencial", "EAD", "Híbrido"];
const MODALIDADE_BADGE = { Presencial: "badge-success", EAD: "badge-info", Híbrido: "badge-warning" };
// O nível escolhe a regra de aprovação no servidor; sem "Infantil" aqui, a
// regra de conceitos da educação infantil nunca era usada.
const NIVEIS = ["Infantil", "Fundamental", "Médio", "Técnico", "Superior", "Pós-graduação", "Extensão"];
const TIPOS = ["Regular", "Técnico", "Livre", "Profissionalizante", "Preparatório", "Extensão"];

function CursoModal({ curso, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    nome: curso?.nome || "",
    codigo: curso?.codigo || "",
    modalidade: curso ? canonico(MODALIDADES, curso.modalidade) : "Presencial",
    nivel: curso ? canonico(NIVEIS, curso.nivel) : "",
    tipo: canonico(TIPOS, curso?.tipo),
    cargaHoraria: curso?.cargaHoraria ?? "",
    duracaoMeses: curso?.duracaoMeses ?? "",
    descricao: curso?.descricao || "",
    idadeMinima: curso?.idadeMinima ?? "",
    idadeMaxima: curso?.idadeMaxima ?? "",
    precoBase: curso?.precoBase ?? "",
    notaMinimaAprovacao: curso?.notaMinimaAprovacao ?? "",
    frequenciaMinimaAprovacao: curso?.frequenciaMinimaAprovacao ?? "",
    ativo: curso ? curso.ativo !== false : true,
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
    const n = {
      cargaHoraria: numeroOuNulo(form.cargaHoraria),
      duracaoMeses: numeroOuNulo(form.duracaoMeses),
      idadeMinima: numeroOuNulo(form.idadeMinima),
      idadeMaxima: numeroOuNulo(form.idadeMaxima),
      precoBase: numeroOuNulo(form.precoBase),
      notaMinimaAprovacao: numeroOuNulo(form.notaMinimaAprovacao),
      frequenciaMinimaAprovacao: numeroOuNulo(form.frequenciaMinimaAprovacao),
    };
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do curso.";
    if (!form.nivel) e.nivel = "Escolha o nível: ele define a regra de aprovação.";
    if (n.cargaHoraria !== null && !(Number.isInteger(n.cargaHoraria) && n.cargaHoraria >= 1)) e.cargaHoraria = "Use um número inteiro maior que zero.";
    if (n.duracaoMeses !== null && !(Number.isInteger(n.duracaoMeses) && n.duracaoMeses >= 1)) e.duracaoMeses = "Use um número inteiro maior que zero.";
    if (n.idadeMinima !== null && n.idadeMaxima !== null && n.idadeMinima > n.idadeMaxima) e.idadeMaxima = "Não pode ser menor que a idade mínima.";
    setErros(e);
    if (Object.keys(e).length > 0) return;

    setSalvando(true);
    setErro("");
    const corpo = {
      ...n,
      nome: form.nome.trim(),
      codigo: form.codigo.trim() || null,
      modalidade: form.modalidade || null,
      nivel: form.nivel,
      tipo: form.tipo || null,
      descricao: form.descricao.trim() || null,
      ativo: form.ativo,
      // A tela não mostra a unidade; sem reenviar, editar desligava o curso dela.
      unitId: curso?.unitId ?? null,
    };
    try {
      if (curso) await api.put(`/cursos/${curso.id}`, corpo);
      else await api.post("/cursos", corpo);
      onSalvo();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const numero = (campo, rotulo, extras = {}) => (
    <CampoForm id={`cursos-${campo}`} rotulo={rotulo} erro={erros[campo]}>
      <input id={`cursos-${campo}`} className={`form-input ${erros[campo] ? "error" : ""}`} type="number" min="0"
        value={form[campo]} onChange={mudar(campo)} {...extras} />
    </CampoForm>
  );
  const escolha = (campo, rotulo, lista, vazio, obrigatorio) => (
    <CampoForm id={`cursos-${campo}`} rotulo={rotulo} erro={erros[campo]} obrigatorio={obrigatorio}>
      <select id={`cursos-${campo}`} className={`form-select ${erros[campo] ? "error" : ""}`} value={form[campo]} onChange={mudar(campo)}>
        {vazio && <option value="">{vazio}</option>}
        {comAtual(lista, form[campo]).map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    </CampoForm>
  );

  return (
    <Modal isOpen onClose={onFechar} title={curso ? "Editar curso" : "Novo curso"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />
        <CampoForm id="cursos-nome" rotulo="Nome do curso" obrigatorio erro={erros.nome}>
          <input id="cursos-nome" className={`form-input ${erros.nome ? "error" : ""}`} maxLength={160} value={form.nome} onChange={mudar("nome")} placeholder="Ex: Ensino Médio Regular" />
        </CampoForm>
        <div className="form-grid-2">
          <CampoForm id="cursos-codigo" rotulo="Código">
            <input id="cursos-codigo" className="form-input" maxLength={20} value={form.codigo} onChange={mudar("codigo")} placeholder="Ex: EMR-01" />
          </CampoForm>
          {escolha("tipo", "Tipo", TIPOS, "Não informado")}
        </div>
        <div className="form-grid-2">
          {escolha("nivel", "Nível", NIVEIS, "Selecione", true)}
          {escolha("modalidade", "Modalidade", MODALIDADES)}
        </div>
        <div className="form-grid-2">
          {numero("cargaHoraria", "Carga horária (h)", { min: 1 })}
          {numero("duracaoMeses", "Duração (meses)", { min: 1 })}
        </div>
        <div className="form-grid-2">
          {numero("idadeMinima", "Idade mínima")}
          {numero("idadeMaxima", "Idade máxima")}
        </div>
        {numero("precoBase", "Valor base (R$)", { step: "0.01" })}
        <div className="form-grid-2">
          {numero("notaMinimaAprovacao", "Nota mínima divulgada", { max: 10, step: "0.1" })}
          {numero("frequenciaMinimaAprovacao", "Frequência mínima divulgada (%)", { max: 100, step: "0.1" })}
        </div>
        <p className="form-hint">
          Estes dois valores são só informativos. Quem aprova ou reprova é a tela Regras de aprovação, pelo nível do curso.
        </p>
        <CampoForm id="cursos-descricao" rotulo="Descrição">
          <textarea id="cursos-descricao" className="form-textarea" rows={3} value={form.descricao} onChange={mudar("descricao")} />
        </CampoForm>
        <label className="form-checkbox">
          <input type="checkbox" checked={form.ativo} onChange={mudar("ativo")} />
          <span>Curso ativo</span>
        </label>
      </div>
    </Modal>
  );
}

export function CursosPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("CURSOS_GERIR");
  const [busca, setBusca] = useState("");
  const [modalidade, setModalidade] = useState("");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/cursos", { q, modalidade });
  const [formulario, setFormulario] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [aviso, setAviso] = useState(null);
  const colunas = podeGerir ? 7 : 6;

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
          <h1 className="page-title">Cursos</h1>
          <p className="page-subtitle">Cursos oferecidos pela escola</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Novo curso
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" type="search" aria-label="Buscar curso" placeholder="Buscar por nome ou código"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Modalidade" value={modalidade} onChange={(e) => setModalidade(e.target.value)}>
                <option value="">Todas as modalidades</option>
                {MODALIDADES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            {(busca || modalidade) && (
              <button className="btn btn-secondary" onClick={() => { setBusca(""); setModalidade(""); }}>Limpar</button>
            )}
          </div>
        </div>
      </div>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Nome</th><th>Código</th><th>Modalidade</th><th>Nível</th><th>Carga horária</th><th>Status</th>{podeGerir && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={colunas} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="BookOpen" tituloVazio="Nenhum curso encontrado"
              textoVazio={q || modalidade ? "Nenhum curso com esses filtros." : "Cadastre o primeiro curso para criar turmas."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((c) => {
              const m = canonico(MODALIDADES, c.modalidade);
              return (
                <tr key={c.id}>
                  <td><strong>{c.nome}</strong></td>
                  <td className="td-muted">{c.codigo || "—"}</td>
                  <td>{m ? <span className={`badge ${MODALIDADE_BADGE[m] || "badge-secondary"}`}>{m}</span> : "—"}</td>
                  <td className="td-muted">{canonico(NIVEIS, c.nivel) || "—"}</td>
                  <td className="td-muted">{c.cargaHoraria ? `${c.cargaHoraria}h` : "—"}</td>
                  <td><span className={`badge ${c.ativo !== false ? "badge-success" : "badge-danger"}`}>{c.ativo !== false ? "Ativo" : "Inativo"}</span></td>
                  {podeGerir && (
                    <td><div className="td-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: c })} title="Editar" aria-label={`Editar ${c.nome}`}><Icon name="Edit" size={13} /></button>
                      <button className="btn btn-ghost btn-sm text-danger" onClick={() => setExcluindo(c)} title="Excluir" aria-label={`Excluir ${c.nome}`}><Icon name="Trash" size={13} /></button>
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
        <CursoModal curso={formulario.item} onFechar={() => setFormulario(null)} onSalvo={() => concluir("Curso salvo.")} />
      )}
      {excluindo && (
        <ExcluirModal caminho={`/cursos/${excluindo.id}`} titulo="Excluir este curso?"
          onFechar={() => setExcluindo(null)} onExcluido={() => concluir("Curso excluído.")}>
          <p><strong>{excluindo.nome}</strong> sai do cadastro. Se ainda houver turma ou matriz ligada a ele, a exclusão é recusada.</p>
        </ExcluirModal>
      )}
    </div>
  );
}
