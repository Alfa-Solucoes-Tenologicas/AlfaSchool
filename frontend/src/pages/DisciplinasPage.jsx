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
import { canonico, comAtual, formatarNota, numeroOuNulo } from "../components/diario/vocabulario";

const TIPOS = ["Teórica", "Prática", "Mista", "Laboratório", "Estágio"];
const TIPOS_AVALIACAO = ["Prova", "Trabalho", "Misto", "Portfólio", "Seminário"];

function DisciplinaModal({ disciplina, cursos, onFechar, onSalva }) {
  const [form, setForm] = useState({
    nome: disciplina?.nome || "",
    codigo: disciplina?.codigo || "",
    cargaHoraria: disciplina?.cargaHoraria ?? "",
    descricao: disciplina?.descricao || "",
    cursoId: disciplina?.cursoId || "",
    tipo: canonico(TIPOS, disciplina?.tipo),
    notaMaxima: disciplina ? disciplina.notaMaxima ?? "" : 10,
    peso: disciplina ? disciplina.peso ?? "" : 1,
    permiteRecuperacao: disciplina ? disciplina.permiteRecuperacao !== false : true,
    tipoAvaliacao: canonico(TIPOS_AVALIACAO, disciplina?.tipoAvaliacao),
    ativa: disciplina ? disciplina.ativa !== false : true,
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
    const carga = numeroOuNulo(form.cargaHoraria);
    const e = {};
    if (!form.nome.trim()) e.nome = "Informe o nome da disciplina.";
    if (carga !== null && !(Number.isInteger(carga) && carga >= 1)) e.cargaHoraria = "Use um número inteiro maior que zero.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      nome: form.nome.trim(),
      codigo: form.codigo.trim() || null,
      cargaHoraria: carga,
      descricao: form.descricao.trim() || null,
      cursoId: form.cursoId || null,
      tipo: form.tipo || null,
      notaMaxima: numeroOuNulo(form.notaMaxima),
      peso: numeroOuNulo(form.peso),
      permiteRecuperacao: form.permiteRecuperacao,
      tipoAvaliacao: form.tipoAvaliacao || null,
      ativa: form.ativa,
    };
    try {
      if (disciplina) await api.put(`/disciplinas/${disciplina.id}`, corpo);
      else await api.post("/disciplinas", corpo);
      onSalva();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const escolha = (campo, rotulo, lista) => (
    <CampoForm id={`disciplinas-${campo}`} rotulo={rotulo}>
      <select id={`disciplinas-${campo}`} className="form-select" value={form[campo]} onChange={mudar(campo)}>
        <option value="">Não informado</option>
        {comAtual(lista, form[campo]).map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    </CampoForm>
  );

  return (
    <Modal isOpen onClose={onFechar} title={disciplina ? "Editar disciplina" : "Nova disciplina"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || cursos.erro} />
        <CampoForm id="disciplinas-nome" rotulo="Nome da disciplina" obrigatorio erro={erros.nome}>
          <input id="disciplinas-nome" className={`form-input ${erros.nome ? "error" : ""}`} maxLength={120} value={form.nome} onChange={mudar("nome")} placeholder="Ex: Matemática" />
        </CampoForm>
        <div className="form-grid-2">
          <CampoForm id="disciplinas-codigo" rotulo="Código">
            <input id="disciplinas-codigo" className="form-input" maxLength={20} value={form.codigo} onChange={mudar("codigo")} placeholder="MAT-01" />
          </CampoForm>
          <CampoForm id="disciplinas-carga" rotulo="Carga horária (h)" erro={erros.cargaHoraria}>
            <input id="disciplinas-carga" className={`form-input ${erros.cargaHoraria ? "error" : ""}`} type="number" min="1" value={form.cargaHoraria} onChange={mudar("cargaHoraria")} />
          </CampoForm>
        </div>
        <CampoForm id="disciplinas-curso" rotulo="Curso" dica="Se a disciplina serve a vários cursos, deixe sem curso e use a matriz curricular.">
          <select id="disciplinas-curso" className="form-select" value={form.cursoId} onChange={mudar("cursoId")}>
            <option value="">{cursos.carregando ? "Carregando..." : "Nenhum"}</option>
            {(cursos.dados || []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </CampoForm>
        <div className="form-grid-2">
          {escolha("tipo", "Tipo", TIPOS)}
          {escolha("tipoAvaliacao", "Forma de avaliação", TIPOS_AVALIACAO)}
        </div>
        <div className="form-grid-2">
          <CampoForm id="disciplinas-nota" rotulo="Nota máxima">
            <input id="disciplinas-nota" className="form-input" type="number" min="0" max="100" step="0.1" value={form.notaMaxima} onChange={mudar("notaMaxima")} />
          </CampoForm>
          <CampoForm id="disciplinas-peso" rotulo="Peso">
            <input id="disciplinas-peso" className="form-input" type="number" min="0" step="0.1" value={form.peso} onChange={mudar("peso")} />
          </CampoForm>
        </div>
        <p className="form-hint">São a referência da disciplina. No cálculo da média valem a nota máxima e o peso de cada avaliação.</p>
        <CampoForm id="disciplinas-descricao" rotulo="Descrição">
          <textarea id="disciplinas-descricao" className="form-textarea" rows={3} value={form.descricao} onChange={mudar("descricao")} />
        </CampoForm>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <label className="form-checkbox">
            <input type="checkbox" checked={form.permiteRecuperacao} onChange={mudar("permiteRecuperacao")} />
            <span>Permite recuperação</span>
          </label>
          <label className="form-checkbox">
            <input type="checkbox" checked={form.ativa} onChange={mudar("ativa")} />
            <span>Disciplina ativa</span>
          </label>
        </div>
      </div>
    </Modal>
  );
}

export function DisciplinasPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("CURSOS_GERIR");
  const [busca, setBusca] = useState("");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/disciplinas", { q });
  const cursos = useConsulta("/cursos", buscarTudo);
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
          <h1 className="page-title">Disciplinas</h1>
          <p className="page-subtitle">Matérias usadas na matriz, no diário e no boletim</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Nova disciplina
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" type="search" aria-label="Buscar disciplina" placeholder="Buscar por nome ou código"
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
            <tr><th>Nome</th><th>Código</th><th>Curso</th><th>Tipo</th><th>Carga horária</th><th>Nota máx.</th><th>Status</th>{podeGerir && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={podeGerir ? 8 : 7} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="BookMarked" tituloVazio="Nenhuma disciplina encontrada"
              textoVazio={q ? "Nenhuma disciplina com essa busca." : "Cadastre as disciplinas para montar a matriz curricular."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((d) => (
              <tr key={d.id}>
                <td><strong>{d.nome}</strong></td>
                <td className="td-muted">{d.codigo || "—"}</td>
                <td className="td-muted">{cursos.dados?.find((c) => c.id === d.cursoId)?.nome || "—"}</td>
                <td className="td-muted">{canonico(TIPOS, d.tipo) || "—"}</td>
                <td className="td-muted">{d.cargaHoraria ? `${d.cargaHoraria}h` : "—"}</td>
                <td className="td-muted">{formatarNota(d.notaMaxima)}</td>
                <td><span className={`badge ${d.ativa !== false ? "badge-success" : "badge-danger"}`}>{d.ativa !== false ? "Ativa" : "Inativa"}</span></td>
                {podeGerir && (
                  <td><div className="td-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: d })} title="Editar" aria-label={`Editar ${d.nome}`}><Icon name="Edit" size={13} /></button>
                    <button className="btn btn-ghost btn-sm text-danger" onClick={() => setExcluindo(d)} title="Excluir" aria-label={`Excluir ${d.nome}`}><Icon name="Trash" size={13} /></button>
                  </div></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      {formulario && (
        <DisciplinaModal disciplina={formulario.item} cursos={cursos} onFechar={() => setFormulario(null)} onSalva={() => concluir("Disciplina salva.")} />
      )}
      {excluindo && (
        <ExcluirModal caminho={`/disciplinas/${excluindo.id}`} titulo="Excluir esta disciplina?"
          onFechar={() => setExcluindo(null)} onExcluido={() => concluir("Disciplina excluída.")}>
          <p><strong>{excluindo.nome}</strong> sai do cadastro. Se já houver uso no diário ou na matriz, a exclusão é recusada: nesse caso, desative.</p>
        </ExcluirModal>
      )}
    </div>
  );
}
