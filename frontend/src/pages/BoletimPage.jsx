import { useState } from "react";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { formatarData, hojeIso } from "../utils/tempo";
import { Icon } from "../components/Icon";
import { BlocoEstado } from "../components/access/EstadoLista";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";
import {
  formatarNota, formatarPercentual, opcoesPeriodo, rotuloPeriodo, rotuloTipo, rotuloTurno, situacaoAluno,
} from "../components/diario/vocabulario";

// No papel o tema escuro viraria letra clara em fundo branco: o navegador não
// imprime o fundo. Aqui as cores voltam para tinta escura só na impressão.
const CSS_IMPRESSAO = `@media print {
  .boletim-folha { color: #000; --color-text: #000; --color-text-2: #333; --color-border: #bbb;
    --color-bg: #fff; --color-bg-2: #fff; --color-bg-3: #fff; }
  .boletim-folha tr, .boletim-folha .kpi-card { break-inside: avoid; }
}`;

function Situacao({ situacao }) {
  const s = situacaoAluno(situacao);
  return <span className={`badge ${s.badge}`}>{s.label}</span>;
}

function Folha({ boletim }) {
  const [detalhe, setDetalhe] = useState(false);
  const comAvaliacoes = (boletim.disciplinas || []).filter((d) => d.avaliacoes?.length > 0);
  const dados = [
    ["Aluno", boletim.alunoNome],
    ["Matrícula", boletim.numeroMatricula],
    ["Turma", boletim.turmaNome],
    ["Curso", boletim.cursoNome],
    ["Turno", rotuloTurno(boletim.turno)],
    ["Ano letivo", boletim.anoLetivo],
    ["Período", rotuloPeriodo(boletim.periodo)],
  ];

  return (
    <div className="card boletim-folha">
      <style>{CSS_IMPRESSAO}</style>
      <div className="card-header ac-no-print">
        <span className="card-title">Boletim de {boletim.alunoNome}</span>
        <button className="btn btn-secondary btn-sm" onClick={() => window.print()}>
          <Icon name="Printer" size={14} /> Imprimir
        </button>
      </div>
      <div className="card-body">
        <div className="ac-print-cabecalho">
          <h1 style={{ fontSize: 20 }}>Boletim escolar</h1>
          <p>Emitido em {formatarData(hojeIso())}</p>
        </div>

        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "6px 24px",
          paddingBottom: 14, marginBottom: 16, borderBottom: "1px solid var(--color-border)",
        }}>
          {dados.map(([rotulo, valor]) => (
            <div key={rotulo} style={{ fontSize: 13.5 }}>
              <span style={{ color: "var(--color-text-2)", fontWeight: 600 }}>{rotulo}: </span>{valor || "—"}
            </div>
          ))}
        </div>

        <div className="kpi-grid" style={{ marginBottom: 20 }}>
          <div className="kpi-card">
            <span className="kpi-label">Média geral</span>
            <div className="kpi-value">{formatarNota(boletim.mediaGeral)}</div>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Frequência geral</span>
            <div className="kpi-value">{formatarPercentual(boletim.frequenciaGeral)}</div>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Disciplinas</span>
            <div className="kpi-value">{boletim.totalDisciplinas ?? 0}</div>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Situação</span>
            <div className="mt-2"><Situacao situacao={boletim.situacaoGeral} /></div>
          </div>
        </div>

        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr><th>Disciplina</th><th>Média</th><th>Frequência</th><th>Faltas</th><th>Justificadas</th><th>Situação</th></tr>
            </thead>
            <tbody>
              {(boletim.disciplinas || []).length === 0 && (
                <tr><td colSpan={6} className="td-muted">
                  O curso desta turma ainda não tem disciplinas. Monte a matriz curricular para o boletim aparecer.
                </td></tr>
              )}
              {(boletim.disciplinas || []).map((d) => (
                <tr key={d.disciplinaId}>
                  <td><strong>{d.disciplinaNome}</strong>{d.codigo && <div className="ac-meta">{d.codigo}</div>}</td>
                  <td><strong>{d.conceito || formatarNota(d.media)}</strong></td>
                  <td>{d.totalAulas > 0 ? formatarPercentual(d.percentualFrequencia) : "—"}</td>
                  <td className="td-muted">{d.totalAulas > 0 ? d.faltas ?? 0 : "—"}</td>
                  <td className="td-muted">{d.totalAulas > 0 ? d.faltasJustificadas ?? 0 : "—"}</td>
                  <td><Situacao situacao={d.situacao} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {comAvaliacoes.length > 0 && (
          <div className="mt-4">
            <button type="button" className="btn btn-secondary btn-sm ac-no-print" aria-expanded={detalhe}
              onClick={() => setDetalhe((v) => !v)}>
              <Icon name={detalhe ? "ChevronDown" : "ChevronRight"} size={14} />
              {detalhe ? "Ocultar avaliações" : "Mostrar avaliações"}
            </button>
            {detalhe && comAvaliacoes.map((d) => (
              <div key={d.disciplinaId} className="mt-4">
                <strong>{d.disciplinaNome}</strong>
                <div className="table-wrapper mt-2">
                  <table className="data-table">
                    <thead><tr><th>Avaliação</th><th>Tipo</th><th>Peso</th><th>Vale</th><th>Nota</th><th>Recup.</th><th>Final</th></tr></thead>
                    <tbody>
                      {d.avaliacoes.map((a) => (
                        <tr key={a.avaliacaoId}>
                          <td>{a.nome}</td>
                          <td className="td-muted">{rotuloTipo(a.tipo)}</td>
                          <td className="td-muted">{formatarNota(a.peso)}</td>
                          <td className="td-muted">{formatarNota(a.notaMaxima)}</td>
                          <td>{formatarNota(a.nota)}</td>
                          <td>{formatarNota(a.notaRecuperacao)}</td>
                          <td><strong>{formatarNota(a.notaFinal)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BoletimPage() {
  const [turmaId, setTurmaId] = useState("");
  const [matriculaId, setMatriculaId] = useState("");
  const [periodo, setPeriodo] = useState("");

  const alunos = useConsulta(turmaId ? `/diario/turmas/${turmaId}/alunos` : null);
  const avaliacoes = useConsulta(turmaId ? `/avaliacoes?turmaId=${turmaId}` : null, buscarTudo);
  const boletim = useConsulta(
    matriculaId ? `/boletim/${matriculaId}${periodo ? `?periodo=${encodeURIComponent(periodo)}` : ""}` : null);
  const lista = alunos.dados || [];

  return (
    <div className="page">
      <div className="page-header ac-no-print">
        <div>
          <h1 className="page-title">Boletim</h1>
          <p className="page-subtitle">Médias, frequência e situação de cada aluno</p>
        </div>
      </div>

      <SeletorTurmaDisciplina prefixo="boletim" turmaId={turmaId}
        onTurma={(v) => { setTurmaId(v); setMatriculaId(""); setPeriodo(""); }}>
        <div className="form-field" style={{ flex: 1 }}>
          <label className="form-label" htmlFor="boletim-aluno">Aluno</label>
          <select id="boletim-aluno" className="form-select" value={matriculaId}
            disabled={!turmaId || alunos.carregando || lista.length === 0} onChange={(e) => setMatriculaId(e.target.value)}>
            <option value="">{alunos.carregando ? "Carregando..." : "Selecione o aluno"}</option>
            {lista.map((a) => <option key={a.matriculaId} value={a.matriculaId}>{a.nome}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="boletim-periodo">Período</label>
          <select id="boletim-periodo" className="form-select" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="">Ano todo</option>
            {opcoesPeriodo((avaliacoes.dados || []).map((a) => a.periodo)).map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
      </SeletorTurmaDisciplina>

      {boletim.dados ? <Folha key={matriculaId} boletim={boletim.dados} /> : (
        <div className="card">
          <div className="card-body">
            <BlocoEstado carregando={boletim.carregando || alunos.carregando} erro={boletim.erro || alunos.erro} vazio
              icone="FileSpreadsheet"
              tituloVazio={turmaId && lista.length === 0 ? "Nenhum aluno com matrícula ativa nesta turma"
                : turmaId ? "Escolha o aluno" : "Escolha a turma e o aluno"}
              textoVazio="O boletim aparece aqui, pronto para imprimir."
              onTentarNovamente={alunos.erro ? alunos.recarregar : boletim.recarregar} />
          </div>
        </div>
      )}
    </div>
  );
}
