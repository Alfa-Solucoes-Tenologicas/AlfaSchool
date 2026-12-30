import { useState } from "react";
import { api } from "../../services/api";
import { useConsulta } from "../../hooks/useConsulta";
import { usePermissao } from "../../hooks/usePermissao";
import { BlocoEstado } from "../access/EstadoLista";
import { Feedback } from "../access/Feedback";
import { Icon } from "../Icon";
import { formatarNota, lerNumero } from "./vocabulario";

async function buscarFolha(chave) {
  const [turmaId, avaliacaoId] = chave.split("/");
  const [alunos, notas] = await Promise.all([
    api.get(`/diario/turmas/${turmaId}/alunos`),
    api.get(`/notas/avaliacao/${avaliacaoId}`),
  ]);
  return { alunos: alunos || [], notas: Object.fromEntries((notas || []).map((n) => [n.alunoId, n])) };
}

const texto = (n) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

/**
 * Folha de notas de uma avaliação. É a mesma em Notas e em Avaliações: as duas
 * telas lançavam de jeitos diferentes, e cada uma errava num ponto.
 *
 * Só vai para o servidor o aluno que tem algo digitado ou que já tinha nota.
 * Campo vazio de quem nunca teve nota não é zero nem é nota: não é enviado.
 *
 * Use com `key={avaliacao.id}`, para o rascunho de uma não vazar para a outra.
 */
export function LancamentoNotas({ avaliacao, onSalvo, onAlterado }) {
  const { pode } = usePermissao();
  const podeLancar = pode("NOTAS_LANCAR");
  const folha = useConsulta(`${avaliacao.turmaId}/${avaliacao.id}`, buscarFolha);
  const [rascunho, setRascunho] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const alunos = folha.dados?.alunos ?? [];
  const notas = folha.dados?.notas ?? {};
  const maxima = Number(avaliacao.notaMaxima ?? 10);
  const temRecuperacao = avaliacao.permiteRecuperacao !== false;

  if (folha.carregando || folha.erro || alunos.length === 0) {
    return (
      <BlocoEstado carregando={folha.carregando} erro={folha.erro} vazio={alunos.length === 0} icone="Users"
        tituloVazio="Nenhum aluno com matrícula ativa nesta turma"
        textoVazio="A secretaria inclui alunos na turma pela tela Matrículas."
        onTentarNovamente={folha.recarregar} />
    );
  }

  const valor = (alunoId, campo) => rascunho[alunoId]?.[campo]
    ?? (campo === "obs" ? notas[alunoId]?.obs ?? "" : texto(notas[alunoId]?.[campo]));

  const mudar = (alunoId, campo, v) => {
    setAviso(null);
    onAlterado?.(true);
    setRascunho((r) => ({ ...r, [alunoId]: { ...r[alunoId], [campo]: v } }));
  };

  const erroDe = (v) => {
    const n = lerNumero(v);
    if (n === null) return "";
    if (Number.isNaN(n)) return "Use só números, como 7,5";
    if (n > maxima) return `Máximo ${formatarNota(maxima)}`;
    if (!/^\d+([.,]\d{1,2})?$/.test(v.trim())) return "Até 2 casas decimais";
    return "";
  };

  const comErro = alunos.filter((a) =>
    erroDe(valor(a.alunoId, "nota")) || (temRecuperacao && erroDe(valor(a.alunoId, "notaRecuperacao"))));
  const preenchidas = alunos.filter((a) => valor(a.alunoId, "nota").trim() !== "").length;
  const alterado = Object.keys(rascunho).length > 0;

  const salvar = async () => {
    if (comErro.length > 0) {
      setAviso({ tipo: "alerta", mensagem: `Corrija antes de salvar: ${comErro.map((a) => a.nome).join(", ")}.` });
      return;
    }
    const itens = alunos
      .map((a) => ({
        alunoId: a.alunoId,
        nota: lerNumero(valor(a.alunoId, "nota")),
        notaRecuperacao: temRecuperacao ? lerNumero(valor(a.alunoId, "notaRecuperacao")) : null,
        obs: valor(a.alunoId, "obs").trim() || null,
      }))
      .filter((i) => notas[i.alunoId] || i.nota !== null || i.notaRecuperacao !== null || i.obs);
    if (itens.length === 0) {
      setAviso({ tipo: "alerta", mensagem: "Digite a nota de pelo menos um aluno." });
      return;
    }
    setSalvando(true);
    setAviso(null);
    try {
      await api.post("/notas/lote", { avaliacaoId: avaliacao.id, notas: itens });
      setRascunho({});
      onAlterado?.(false);
      setAviso({ tipo: "sucesso", mensagem: "Notas salvas. As médias da turma já foram recalculadas." });
      folha.recarregar();
      onSalvo?.();
    } catch (e) {
      setAviso({ tipo: "erro", mensagem: e.message });
    } finally {
      setSalvando(false);
    }
  };

  const campoNota = (aluno, campo, rotulo) => {
    const v = valor(aluno.alunoId, campo);
    const erro = erroDe(v);
    const id = `${campo}-${aluno.alunoId}`;
    return (
      <div className="form-field" style={{ width: 96 }}>
        <label className="form-label" htmlFor={id}>{rotulo}</label>
        <input id={id} className={`form-input ${erro ? "error" : ""}`} inputMode="decimal" autoComplete="off"
          maxLength={6} value={v} disabled={!podeLancar || salvando} aria-invalid={erro ? "true" : undefined}
          onChange={(e) => mudar(aluno.alunoId, campo, e.target.value)} />
        {erro && <span className="form-error">{erro}</span>}
      </div>
    );
  };

  return (
    <div>
      <p className="ac-meta">
        {preenchidas} de {alunos.length} alunos com nota · vale de 0 a {formatarNota(maxima)}
        {avaliacao.notaMinima != null && ` · mínima ${formatarNota(avaliacao.notaMinima)}`}
      </p>

      <div className="mt-3">
        {alunos.map((aluno, i) => (
          <div key={aluno.alunoId} style={{
            display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start",
            padding: "12px 0", borderBottom: "1px solid var(--color-border)",
          }}>
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <strong style={{ color: "var(--color-text)" }}>{i + 1}. {aluno.nome}</strong>
              <div className="ac-meta">Matrícula {aluno.numeroMatricula || "—"}</div>
              {notas[aluno.alunoId]?.notaFinal != null && (
                <div className="ac-meta">Nota final gravada: {formatarNota(notas[aluno.alunoId].notaFinal)}</div>
              )}
            </div>
            {campoNota(aluno, "nota", "Nota")}
            {temRecuperacao && campoNota(aluno, "notaRecuperacao", "Recup.")}
            <div className="form-field" style={{ flex: "1 1 160px" }}>
              <label className="form-label" htmlFor={`obs-${aluno.alunoId}`}>Observação</label>
              <input id={`obs-${aluno.alunoId}`} className="form-input" maxLength={255}
                value={valor(aluno.alunoId, "obs")} disabled={!podeLancar || salvando}
                onChange={(e) => mudar(aluno.alunoId, "obs", e.target.value)} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />
        {podeLancar ? (
          <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn btn-brand" onClick={salvar} disabled={salvando || !alterado}>
              <Icon name="Save" size={14} /> {salvando ? "Salvando..." : "Salvar notas"}
            </button>
            {alterado && !salvando && <span className="ac-meta">Há alterações não salvas.</span>}
          </div>
        ) : (
          <p className="form-hint">Seu perfil consulta as notas, mas não lança.</p>
        )}
      </div>
    </div>
  );
}
