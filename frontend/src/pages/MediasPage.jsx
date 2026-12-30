import { useState } from "react";
import { api } from "../services/api";
import { useConsulta } from "../hooks/useConsulta";
import { Icon } from "../components/Icon";
import { SePermitido } from "../components/SePermitido";
import { BlocoEstado, LinhasEstado } from "../components/access/EstadoLista";
import { Feedback } from "../components/access/Feedback";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";
import { formatarNota, formatarPercentual, rotuloPeriodo, situacaoAluno } from "../components/diario/vocabulario";

async function buscarMedias(chave) {
  const [turmaId, disciplinaId] = chave.split("/");
  const [alunos, medias] = await Promise.all([
    api.get(`/diario/turmas/${turmaId}/alunos`),
    api.get(`/medias/turma?turmaId=${turmaId}&disciplinaId=${disciplinaId}`),
  ]);
  return { alunos: alunos || [], medias: medias || [] };
}

export function MediasPage() {
  const [turmaId, setTurmaId] = useState("");
  const [disciplinaId, setDisciplinaId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [recalculando, setRecalculando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const chave = turmaId && disciplinaId ? `${turmaId}/${disciplinaId}` : null;
  const consulta = useConsulta(chave, buscarMedias);
  const alunos = consulta.dados?.alunos ?? [];
  const medias = consulta.dados?.medias ?? [];
  const periodos = [...new Set(medias.map((m) => m.periodo).filter(Boolean))].sort();
  // Trocar de turma pode levar a um período que ela não tem: volta ao ano todo.
  const periodoAtual = periodos.includes(periodo) ? periodo : "";
  const porMatricula = Object.fromEntries(
    medias.filter((m) => (m.periodo || "") === periodoAtual).map((m) => [m.matriculaId, m]));

  const recalcular = async () => {
    setRecalculando(true);
    setAviso(null);
    try {
      await api.post(`/medias/recalcular-turma?turmaId=${turmaId}&disciplinaId=${disciplinaId}`);
      setAviso({ tipo: "sucesso", mensagem: "Médias da turma recalculadas." });
      consulta.recarregar();
    } catch (e) {
      setAviso({ tipo: "erro", mensagem: e.message });
    } finally {
      setRecalculando(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Médias e resultado</h1>
          <p className="page-subtitle">Média, frequência e situação de todos os alunos numa disciplina</p>
        </div>
        <SePermitido perm="NOTAS_LANCAR">
          <button className="btn btn-brand" onClick={recalcular}
            disabled={!chave || recalculando || consulta.carregando || alunos.length === 0}>
            <Icon name="RefreshCw" size={14} /> {recalculando ? "Recalculando..." : "Recalcular"}
          </button>
        </SePermitido>
      </div>

      <SeletorTurmaDisciplina prefixo="medias" turmaId={turmaId} onTurma={setTurmaId}
        disciplinaId={disciplinaId} onDisciplina={setDisciplinaId}>
        <div className="form-field">
          <label className="form-label" htmlFor="medias-periodo">Período</label>
          <select id="medias-periodo" className="form-select" value={periodoAtual} disabled={periodos.length === 0}
            onChange={(e) => setPeriodo(e.target.value)}>
            <option value="">Ano todo</option>
            {periodos.map((p) => <option key={p} value={p}>{rotuloPeriodo(p)}</option>)}
          </select>
        </div>
      </SeletorTurmaDisciplina>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      {!chave ? (
        <div className="card"><div className="card-body">
          <BlocoEstado vazio icone="BarChart2" tituloVazio="Escolha a turma e a disciplina"
            textoVazio="As médias dos alunos aparecem aqui." />
        </div></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr><th>Aluno</th><th>Matrícula</th><th>Média</th><th>Frequência</th><th>Aulas</th><th>Faltas</th><th>Situação</th></tr>
            </thead>
            <tbody>
              <LinhasEstado colSpan={7} carregando={consulta.carregando} erro={consulta.erro} vazio={alunos.length === 0}
                icone="Users" tituloVazio="Nenhum aluno com matrícula ativa nesta turma"
                textoVazio="A secretaria inclui alunos na turma pela tela Matrículas."
                onTentarNovamente={consulta.recarregar} />
              {!consulta.carregando && !consulta.erro && alunos.map((a) => {
                const m = porMatricula[a.matriculaId];
                const s = situacaoAluno(m?.situacao);
                return (
                  <tr key={a.matriculaId}>
                    <td><strong>{a.nome}</strong></td>
                    <td className="td-muted">{a.numeroMatricula || "—"}</td>
                    <td><strong>{m?.conceito || formatarNota(m?.media)}</strong></td>
                    <td>{m?.totalAulas > 0 ? formatarPercentual(m.percentualFrequencia) : "—"}</td>
                    <td className="td-muted">{m?.totalAulas ?? "—"}</td>
                    <td className="td-muted">{m?.totalFaltas ?? "—"}</td>
                    <td><span className={`badge ${s.badge}`}>{s.label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
