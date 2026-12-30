import { useState } from "react";
import { api } from "../services/api";
import { useLista, useTextoAtrasado } from "../hooks/useLista";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { formatarData, hojeIso } from "../utils/tempo";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { SeletorAluno } from "../components/SeletorAluno";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Aviso, Feedback } from "../components/access/Feedback";
import { LinhasEstado } from "../components/access/EstadoLista";
import { CampoForm } from "../components/diario/CampoForm";
import { numeroOuNulo, rotuloTurno } from "../components/diario/vocabulario";

const STATUS = {
  ativa: { label: "Ativa", badge: "badge-success" },
  trancada: { label: "Trancada", badge: "badge-warning" },
  cancelada: { label: "Cancelada", badge: "badge-danger" },
  concluida: { label: "Concluída", badge: "badge-info" },
};

const TIPOS = { regular: "Regular", transferencia: "Transferência", rematricula: "Rematrícula", especial: "Especial" };

const ACOES = {
  reativar: { titulo: "Reativar esta matrícula?", botao: "Reativar", feito: "Matrícula reativada.", variante: "btn-brand",
    texto: "O aluno volta para a chamada e para as notas da turma, se ainda houver vaga." },
  trancar: { titulo: "Trancar esta matrícula?", botao: "Trancar", feito: "Matrícula trancada.", variante: "btn-brand",
    texto: "O aluno sai da chamada e das notas até a matrícula ser reativada. O que já foi lançado fica guardado." },
  concluir: { titulo: "Concluir esta matrícula?", botao: "Concluir", feito: "Matrícula concluída.", variante: "btn-brand",
    texto: "O vínculo com a turma é encerrado como aprovado. Confira o boletim antes de concluir." },
  cancelar: { titulo: "Cancelar esta matrícula?", botao: "Cancelar matrícula", feito: "Matrícula cancelada.", variante: "btn-danger",
    texto: "O aluno deixa de constar na turma e sai da chamada e das notas. A matrícula pode ser reativada depois." },
};

/** Nova matrícula, edição e transferência de turma no mesmo formulário. */
function MatriculaModal({ matricula, turmas, cursos, onFechar, onSalva }) {
  const [aluno, setAluno] = useState(null);
  const [form, setForm] = useState({
    turmaId: matricula?.turmaId || "",
    dataMatricula: matricula?.dataMatricula || hojeIso(),
    tipo: matricula ? matricula.tipo || "" : "regular",
    desconto: matricula?.desconto ?? "",
    obs: matricula?.obs || "",
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const transferindo = !!matricula && form.turmaId !== matricula.turmaId;

  const mudar = (campo) => (e) => {
    setForm((f) => ({ ...f, [campo]: e.target.value }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const salvar = async () => {
    const desconto = numeroOuNulo(form.desconto);
    const e = {};
    if (!matricula && !aluno) e.aluno = "Escolha o aluno.";
    if (!form.turmaId) e.turmaId = "Selecione a turma.";
    if (!form.dataMatricula) e.dataMatricula = "Informe a data.";
    if (desconto !== null && !(desconto >= 0 && desconto <= 100)) e.desconto = "Informe de 0 a 100.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      alunoId: matricula?.alunoId ?? aluno.id,
      turmaId: form.turmaId,
      dataMatricula: form.dataMatricula,
      tipo: form.tipo || null,
      desconto,
      obs: form.obs.trim() || null,
      // Campos que esta tela não mostra voltam como vieram: editar não os apaga.
      ...(matricula && {
        dataConclusao: matricula.dataConclusao,
        statusAcademico: matricula.statusAcademico,
        unitId: matricula.unitId,
      }),
    };
    try {
      if (matricula) await api.put(`/matriculas/${matricula.id}`, corpo);
      else await api.post("/matriculas", corpo);
      onSalva(!matricula ? "Matrícula registrada." : transferindo ? "Aluno transferido de turma." : "Matrícula atualizada.");
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const nomeCurso = (id) => cursos.dados?.find((c) => c.id === id)?.nome;
  const opcoes = (turmas.dados || []).filter((t) => t.id === form.turmaId || t.id === matricula?.turmaId || (t.ativa !== false && t.status !== "encerrada"));

  return (
    <Modal isOpen onClose={onFechar} title={matricula ? "Editar matrícula" : "Nova matrícula"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : !matricula ? "Matricular" : transferindo ? "Transferir" : "Salvar"}
          </button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || turmas.erro} />
        {matricula ? (
          <p style={{ color: "var(--color-text)" }}>
            <strong>{matricula.alunoNome}</strong> <span className="ac-meta">· matrícula {matricula.numeroMatricula || "—"}</span>
          </p>
        ) : (
          <CampoForm id="matricula-aluno" rotulo="Aluno" obrigatorio erro={erros.aluno}>
            <SeletorAluno id="matricula-aluno" aluno={aluno}
              onEscolher={(a) => { setAluno(a); setErros((x) => ({ ...x, aluno: "" })); }} />
          </CampoForm>
        )}
        <CampoForm id="matricula-turma" rotulo="Turma" obrigatorio erro={erros.turmaId}
          dica={!turmas.carregando && opcoes.length === 0 ? "Nenhuma turma aberta. Cadastre uma em Turmas." : undefined}>
          <select id="matricula-turma" className={`form-select ${erros.turmaId ? "error" : ""}`} value={form.turmaId} onChange={mudar("turmaId")}>
            <option value="">{turmas.carregando ? "Carregando..." : "Selecione a turma"}</option>
            {opcoes.map((t) => (
              <option key={t.id} value={t.id}>
                {[`${t.nome} (${t.anoLetivo})`, nomeCurso(t.cursoId), rotuloTurno(t.turno)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </CampoForm>
        {transferindo && (
          <Aviso tipo="info" titulo="Transferência de turma">
            O aluno sai de {matricula.turmaNome || "sua turma atual"} e entra na turma escolhida, se houver vaga.
            As notas e a frequência dele acompanham a matrícula.
          </Aviso>
        )}
        <div className="form-grid-2">
          <CampoForm id="matricula-data" rotulo="Data da matrícula" obrigatorio erro={erros.dataMatricula}>
            <input id="matricula-data" className={`form-input ${erros.dataMatricula ? "error" : ""}`} type="date" value={form.dataMatricula} onChange={mudar("dataMatricula")} />
          </CampoForm>
          <CampoForm id="matricula-tipo" rotulo="Tipo">
            <select id="matricula-tipo" className="form-select" value={form.tipo} onChange={mudar("tipo")}>
              {!form.tipo && <option value="">Não informado</option>}
              {Object.entries(TIPOS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </CampoForm>
        </div>
        <CampoForm id="matricula-desconto" rotulo="Desconto (%)" erro={erros.desconto}>
          <input id="matricula-desconto" className={`form-input ${erros.desconto ? "error" : ""}`} type="number" min="0" max="100" step="0.01"
            value={form.desconto} onChange={mudar("desconto")} placeholder="Sem desconto" />
        </CampoForm>
        <CampoForm id="matricula-obs" rotulo="Observações">
          <textarea id="matricula-obs" className="form-textarea" rows={3} value={form.obs} onChange={mudar("obs")} />
        </CampoForm>
      </div>
    </Modal>
  );
}

export function MatriculasPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("MATRICULAS_GERIR");
  // O financeiro consulta matriculas, mas nao le turmas: sem isto a tela pedia
  // as duas listas, levava 403 calado e mostrava um filtro sempre vazio.
  const podeVerTurmas = pode("TURMAS_VER");
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [turmaId, setTurmaId] = useState("");
  const [anoLetivo, setAnoLetivo] = useState("");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/matriculas", { q, status, turmaId, anoLetivo });
  const turmas = useConsulta(podeVerTurmas ? "/turmas" : null, buscarTudo);
  const cursos = useConsulta(podeVerTurmas ? "/cursos" : null, buscarTudo);
  const [formulario, setFormulario] = useState(null);
  const [acao, setAcao] = useState(null); // {item, nome}
  const [erroAcao, setErroAcao] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const anos = [...new Set([new Date().getFullYear(), ...(turmas.dados || []).map((t) => t.anoLetivo)])].sort((a, b) => b - a);
  const filtrado = busca || status || turmaId || anoLetivo;

  const aplicar = async () => {
    setProcessando(true);
    setErroAcao("");
    try {
      await api.post(`/matriculas/${acao.item.id}/${acao.nome}`);
      setAviso({ tipo: "sucesso", mensagem: ACOES[acao.nome].feito });
      setAcao(null);
      lista.recarregar();
    } catch (e) {
      setErroAcao(e.message);
    } finally {
      setProcessando(false);
    }
  };

  const botaoAcao = (item, nome, icone, perigo) => (
    <button className={`btn btn-ghost btn-sm ${perigo ? "text-danger" : ""}`} title={ACOES[nome].botao}
      aria-label={`${ACOES[nome].botao}: ${item.alunoNome || item.numeroMatricula}`}
      onClick={() => { setErroAcao(""); setAcao({ item, nome }); }}>
      <Icon name={icone} size={13} />
    </button>
  );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Matrículas</h1>
          <p className="page-subtitle">Quem está em cada turma, e em que situação</p>
        </div>
        {podeGerir && (
          <button className="btn btn-brand" onClick={() => setFormulario({ item: null })}>
            <Icon name="Plus" size={14} /> Nova matrícula
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input className="form-input" type="search" aria-label="Buscar matrícula" placeholder="Aluno ou nº da matrícula"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos os status</option>
                {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
              </select>
            </div>
            {podeVerTurmas && (
            <div className="form-field">
              <select className="form-select" aria-label="Turma" value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>
                <option value="">Todas as turmas</option>
                {(turmas.dados || []).map((t) => <option key={t.id} value={t.id}>{t.nome} ({t.anoLetivo})</option>)}
              </select>
            </div>
            )}
            <div className="form-field">
              <select className="form-select" aria-label="Ano letivo" value={anoLetivo} onChange={(e) => setAnoLetivo(e.target.value)}>
                <option value="">Todos os anos</option>
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            {filtrado && (
              <button className="btn btn-secondary" onClick={() => { setBusca(""); setStatus(""); setTurmaId(""); setAnoLetivo(""); }}>Limpar</button>
            )}
          </div>
        </div>
      </div>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Nº</th><th>Aluno</th><th>Turma</th><th>Tipo</th><th>Data</th><th>Status</th>{podeGerir && <th>Ações</th>}</tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={podeGerir ? 7 : 6} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="ClipboardList" tituloVazio="Nenhuma matrícula encontrada"
              textoVazio={filtrado ? "Nenhuma matrícula com esses filtros." : "Matricule o primeiro aluno em uma turma."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((m) => {
              const s = STATUS[(m.status || "").toLowerCase()] || { label: m.status || "—", badge: "badge-secondary" };
              return (
                <tr key={m.id}>
                  <td className="td-muted ac-mono">{m.numeroMatricula || "—"}</td>
                  <td><strong>{m.alunoNome || "—"}</strong></td>
                  <td>
                    {m.turmaNome || "—"}{m.anoLetivo ? ` (${m.anoLetivo})` : ""}
                    {m.cursoNome && <div className="ac-meta">{m.cursoNome}</div>}
                  </td>
                  <td className="td-muted">{TIPOS[m.tipo] || m.tipo || "—"}</td>
                  <td className="td-muted">{m.dataMatricula ? formatarData(m.dataMatricula) : "—"}</td>
                  <td><span className={`badge ${s.badge}`}>{s.label}</span></td>
                  {podeGerir && (
                    <td><div className="td-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ item: m })}
                        title="Editar ou transferir de turma" aria-label={`Editar ou transferir ${m.alunoNome || m.numeroMatricula}`}>
                        <Icon name="Edit" size={13} />
                      </button>
                      {m.status === "ativa" ? (
                        <>
                          {botaoAcao(m, "trancar", "Lock")}
                          {botaoAcao(m, "concluir", "CheckCircle")}
                          {botaoAcao(m, "cancelar", "X", true)}
                        </>
                      ) : botaoAcao(m, "reativar", "Unlock")}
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
        <MatriculaModal matricula={formulario.item} turmas={turmas} cursos={cursos} onFechar={() => setFormulario(null)}
          onSalva={(mensagem) => {
            setFormulario(null);
            setAviso({ tipo: "sucesso", mensagem });
            lista.recarregar();
          }} />
      )}

      <ConfirmarModal aberto={!!acao} titulo={acao ? ACOES[acao.nome].titulo : ""} textoConfirmar={acao ? ACOES[acao.nome].botao : ""}
        variante={acao ? ACOES[acao.nome].variante : "btn-brand"} processando={processando} erro={erroAcao}
        onCancelar={() => setAcao(null)} onConfirmar={aplicar}>
        <p>{acao && ACOES[acao.nome].texto}</p>
        {acao && (
          <p className="ac-meta mt-2">{[acao.item.alunoNome, acao.item.turmaNome].filter(Boolean).join(" · ")}</p>
        )}
      </ConfirmarModal>
    </div>
  );
}
