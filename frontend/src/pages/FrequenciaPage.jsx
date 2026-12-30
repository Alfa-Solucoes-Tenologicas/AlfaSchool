import { useState } from "react";
import { api } from "../services/api";
import { useConsulta } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { hojeIso } from "../utils/tempo";
import { Icon } from "../components/Icon";
import { BlocoEstado } from "../components/access/EstadoLista";
import { Feedback } from "../components/access/Feedback";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";
import { useDescarte } from "../components/diario/useDescarte";

const STATUS = [
  { value: "PRESENTE", label: "Presente", cor: "success" },
  { value: "AUSENTE", label: "Faltou", cor: "danger" },
  { value: "ATRASADO", label: "Atrasado", cor: "warning" },
  { value: "JUSTIFICADO", label: "Justificado", cor: "info" },
];

async function buscarChamada(chave) {
  const [turmaId, disciplinaId, data, aula] = chave.split("/");
  const [alunos, registros] = await Promise.all([
    api.get(`/diario/turmas/${turmaId}/alunos`),
    api.get(`/frequencias/diario?turmaId=${turmaId}&disciplinaId=${disciplinaId}&data=${data}`),
  ]);
  const daAula = (registros || []).filter((r) => (r.numeroAula ?? 1) === Number(aula));
  return { alunos: alunos || [], registros: Object.fromEntries(daAula.map((r) => [r.alunoId, r])) };
}

/** Chamada de uma aula. `chave` = turma/disciplina/data/aula, também usada como key do React. */
function Chamada({ chave, onAlterado }) {
  const { pode } = usePermissao();
  const podeLancar = pode("DIARIO_LANCAR");
  const chamada = useConsulta(chave, buscarChamada);
  const [rascunho, setRascunho] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const alunos = chamada.dados?.alunos ?? [];
  const registros = chamada.dados?.registros ?? {};

  if (chamada.carregando || chamada.erro || alunos.length === 0) {
    return (
      <BlocoEstado carregando={chamada.carregando} erro={chamada.erro} vazio={alunos.length === 0} icone="Users"
        tituloVazio="Nenhum aluno com matrícula ativa nesta turma"
        textoVazio="A secretaria inclui alunos na turma pela tela Matrículas."
        onTentarNovamente={chamada.recarregar} />
    );
  }

  const statusDe = (id) => rascunho[id]?.status ?? registros[id]?.status
    ?? (registros[id] ? (registros[id].presente ? "PRESENTE" : "AUSENTE") : "PRESENTE");
  const obsDe = (id) => rascunho[id]?.obs ?? registros[id]?.obs ?? "";
  const mudar = (id, campo, v) => {
    setAviso(null);
    onAlterado(true);
    setRascunho((r) => ({ ...r, [id]: { ...r[id], [campo]: v } }));
  };

  const todosPresentes = () => {
    setAviso(null);
    onAlterado(true);
    setRascunho((r) => Object.fromEntries(alunos.map((a) => [a.alunoId, { ...r[a.alunoId], status: "PRESENTE" }])));
  };

  const registrados = alunos.filter((a) => registros[a.alunoId]).length;
  const alterado = Object.keys(rascunho).length > 0;

  const salvar = async () => {
    const [turmaId, disciplinaId, data, aula] = chave.split("/");
    setSalvando(true);
    setAviso(null);
    try {
      await api.post("/frequencias/lote", {
        turmaId, disciplinaId, data, numeroAula: Number(aula),
        frequencias: alunos.map((a) => ({
          alunoId: a.alunoId, status: statusDe(a.alunoId), obs: obsDe(a.alunoId).trim() || null,
        })),
      });
      setRascunho({});
      onAlterado(false);
      setAviso({ tipo: "sucesso", mensagem: `Chamada salva para ${alunos.length} aluno(s).` });
      chamada.recarregar();
    } catch (e) {
      setAviso({ tipo: "erro", mensagem: `A chamada não foi salva. ${e.message}` });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2" style={{ flexWrap: "wrap" }}>
        {STATUS.map((s) => (
          <span key={s.value} className={`badge badge-${s.cor}`}>
            {s.label}: {alunos.filter((a) => statusDe(a.alunoId) === s.value).length}
          </span>
        ))}
        <span className="ac-meta">
          {registrados === 0 ? "Chamada ainda não registrada."
            : registrados < alunos.length ? `${alunos.length - registrados} aluno(s) sem registro nesta aula.`
              : "Chamada já registrada; você pode corrigir."}
        </span>
        {podeLancar && (
          <button type="button" className="btn btn-secondary btn-sm" disabled={salvando}
            onClick={todosPresentes}>
            <Icon name="CheckSquare" size={13} /> Todos presentes
          </button>
        )}
      </div>

      <div className="mt-3">
        {alunos.map((a, i) => {
          const atual = statusDe(a.alunoId);
          return (
            <div key={a.alunoId} style={{
              display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center",
              padding: "12px 0", borderBottom: "1px solid var(--color-border)",
            }}>
              <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                <strong style={{ color: "var(--color-text)" }}>{i + 1}. {a.nome}</strong>
                <div className="ac-meta">Matrícula {a.numeroMatricula || "—"}</div>
              </div>
              <div role="group" aria-label={`Situação de ${a.nome}`} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {STATUS.map((s) => {
                  const ligado = atual === s.value;
                  return (
                    <button key={s.value} type="button" className="btn btn-secondary btn-sm" aria-pressed={ligado}
                      disabled={!podeLancar || salvando} onClick={() => mudar(a.alunoId, "status", s.value)}
                      style={ligado ? {
                        background: `var(--color-${s.cor}-dim)`, borderColor: `var(--color-${s.cor})`, color: `var(--color-${s.cor})`,
                      } : undefined}>
                      {s.label}
                    </button>
                  );
                })}
              </div>
              {(atual !== "PRESENTE" || obsDe(a.alunoId)) && (
                <input className="form-input" style={{ flex: "1 1 200px" }} maxLength={255}
                  aria-label={`Observação de ${a.nome}`} placeholder="Observação (opcional)"
                  value={obsDe(a.alunoId)} disabled={!podeLancar || salvando}
                  onChange={(e) => mudar(a.alunoId, "obs", e.target.value)} />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3">
        <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />
        {podeLancar ? (
          <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn btn-brand" onClick={salvar}
              disabled={salvando || (!alterado && registrados === alunos.length)}>
              <Icon name="Save" size={14} /> {salvando ? "Salvando..." : "Salvar chamada"}
            </button>
            {alterado && !salvando && <span className="ac-meta">Há alterações não salvas.</span>}
          </div>
        ) : (
          <p className="form-hint">Seu perfil consulta a frequência, mas não faz a chamada.</p>
        )}
      </div>
    </>
  );
}

export function FrequenciaPage() {
  const [turmaId, setTurmaId] = useState("");
  const [disciplinaId, setDisciplinaId] = useState("");
  const [data, setData] = useState(hojeIso);
  const [aula, setAula] = useState("1");

  const descarte = useDescarte();
  const trocar = (definir) => (v) => descarte.tentar(() => definir(v));

  const chave = turmaId && disciplinaId && data ? `${turmaId}/${disciplinaId}/${data}/${aula}` : null;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Frequência</h1>
          <p className="page-subtitle">Faça a chamada da turma por disciplina e aula</p>
        </div>
      </div>

      <SeletorTurmaDisciplina prefixo="frequencia" turmaId={turmaId} onTurma={trocar(setTurmaId)}
        disciplinaId={disciplinaId} onDisciplina={trocar(setDisciplinaId)}>
        <div className="form-field">
          <label className="form-label" htmlFor="frequencia-data">Data</label>
          <input id="frequencia-data" className="form-input" type="date" value={data} onChange={(e) => trocar(setData)(e.target.value)} />
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="frequencia-aula">Aula do dia</label>
          <select id="frequencia-aula" className="form-select" value={aula} onChange={(e) => trocar(setAula)(e.target.value)}>
            {Array.from({ length: 20 }, (_, i) => <option key={i} value={i + 1}>{i + 1}ª aula</option>)}
          </select>
        </div>
      </SeletorTurmaDisciplina>

      <div className="card">
        <div className="card-body">
          {chave ? <Chamada key={chave} chave={chave} onAlterado={descarte.marcar} /> : (
            <BlocoEstado vazio icone="CalendarCheck" tituloVazio="Escolha a turma, a disciplina e a data"
              textoVazio="A lista de alunos aparece aqui para a chamada." />
          )}
        </div>
      </div>
      {descarte.janela}
    </div>
  );
}
