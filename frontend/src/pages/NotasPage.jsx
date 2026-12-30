import { useState } from "react";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { Icon } from "../components/Icon";
import { SePermitido } from "../components/SePermitido";
import { BlocoEstado } from "../components/access/EstadoLista";
import { Feedback } from "../components/access/Feedback";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";
import { AvaliacaoFormModal } from "../components/diario/AvaliacaoFormModal";
import { LancamentoNotas } from "../components/diario/LancamentoNotas";
import { useDescarte } from "../components/diario/useDescarte";
import { rotuloPeriodo } from "../components/diario/vocabulario";

export function NotasPage() {
  const [turmaId, setTurmaId] = useState("");
  const [disciplinaId, setDisciplinaId] = useState("");
  const [avaliacaoId, setAvaliacaoId] = useState("");
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const descarte = useDescarte();

  const pronto = turmaId && disciplinaId;
  const avaliacoes = useConsulta(pronto ? `/avaliacoes?turmaId=${turmaId}&disciplinaId=${disciplinaId}` : null, buscarTudo);
  const lista = avaliacoes.dados ?? [];
  const avaliacao = lista.find((a) => a.id === avaliacaoId);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Notas</h1>
          <p className="page-subtitle">Lance as notas de uma avaliação para a turma inteira</p>
        </div>
        <SePermitido perm="DIARIO_LANCAR">
          <button className="btn btn-brand" onClick={() => descarte.tentar(() => { setAvaliacaoId(""); setCriando(true); })}>
            <Icon name="Plus" size={14} /> Nova avaliação
          </button>
        </SePermitido>
      </div>

      <SeletorTurmaDisciplina prefixo="notas" turmaId={turmaId} disciplinaId={disciplinaId}
        onTurma={(v) => descarte.tentar(() => { setTurmaId(v); setAvaliacaoId(""); })}
        onDisciplina={(v) => descarte.tentar(() => { setDisciplinaId(v); setAvaliacaoId(""); })}>
        <div className="form-field" style={{ flex: 1 }}>
          <label className="form-label" htmlFor="notas-avaliacao">Avaliação</label>
          <select id="notas-avaliacao" className="form-select" value={avaliacaoId}
            disabled={!pronto || avaliacoes.carregando || lista.length === 0}
            onChange={(e) => { const v = e.target.value; descarte.tentar(() => setAvaliacaoId(v)); }}>
            <option value="">{avaliacoes.carregando ? "Carregando..." : "Selecione a avaliação"}</option>
            {lista.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}{a.periodo ? ` — ${rotuloPeriodo(a.periodo)}` : ""}
              </option>
            ))}
          </select>
        </div>
      </SeletorTurmaDisciplina>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="card">
        {avaliacao && (
          <div className="card-header"><span className="card-title">{avaliacao.nome}</span></div>
        )}
        <div className="card-body">
          {avaliacao ? (
            <LancamentoNotas key={avaliacao.id} avaliacao={avaliacao} onAlterado={descarte.marcar} />
          ) : (
            <BlocoEstado carregando={avaliacoes.carregando} erro={avaliacoes.erro} vazio icone="ClipboardCheck"
              tituloVazio={!pronto ? "Escolha a turma e a disciplina"
                : lista.length === 0 ? "Nenhuma avaliação cadastrada" : "Escolha a avaliação"}
              textoVazio={!pronto ? "Depois escolha a avaliação para lançar as notas."
                : lista.length === 0 ? "Crie a primeira avaliação desta turma e disciplina para lançar notas."
                  : "A lista de alunos aparece aqui."}
              onTentarNovamente={avaliacoes.recarregar} />
          )}
        </div>
      </div>

      {criando && (
        <AvaliacaoFormModal turmaId={turmaId} disciplinaId={disciplinaId} onFechar={() => setCriando(false)}
          onSalva={(nova) => {
            setCriando(false);
            setTurmaId(nova.turmaId);
            setDisciplinaId(nova.disciplinaId);
            setAvaliacaoId(nova.id);
            avaliacoes.recarregar();
            setAviso({ tipo: "sucesso", mensagem: "Avaliação criada." });
          }} />
      )}
      {descarte.janela}
    </div>
  );
}
