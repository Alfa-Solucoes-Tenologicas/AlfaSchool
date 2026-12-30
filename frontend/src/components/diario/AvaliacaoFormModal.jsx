import { useState } from "react";
import { api } from "../../services/api";
import { useConsulta, buscarTudo } from "../../hooks/useConsulta";
import { Modal } from "../Modal";
import { Feedback } from "../access/Feedback";
import { PERIODOS, STATUS_AVALIACAO, TIPOS_AVALIACAO, comValorAtual, lerNumero, rotuloPeriodo, rotuloTipo } from "./vocabulario";

const texto = (n) => (n === null || n === undefined ? "" : String(n).replace(".", ","));

function formInicial(a, turmaId, disciplinaId) {
  return {
    nome: a?.nome || "",
    turmaId: a?.turmaId || turmaId || "",
    disciplinaId: a?.disciplinaId || disciplinaId || "",
    tipo: a ? a.tipo || "" : "prova-escrita",
    status: a?.status || "rascunho",
    peso: a ? texto(a.peso) : "1",
    notaMaxima: a ? texto(a.notaMaxima) : "10",
    notaMinima: a ? texto(a.notaMinima) : "",
    periodo: a?.periodo || "",
    dataAvaliacao: a?.dataAvaliacao || "",
    dataEntrega: a?.dataEntrega || "",
    descricao: a?.descricao || "",
    criterios: a?.criterios || "",
    permiteRecuperacao: a ? a.permiteRecuperacao !== false : true,
  };
}

/**
 * Criar/editar avaliação — o mesmo formulário em Avaliações e em Notas.
 * Monte só enquanto aberto: cada abertura começa limpa.
 */
export function AvaliacaoFormModal({ avaliacao, turmaId, disciplinaId, onFechar, onSalva }) {
  const turmas = useConsulta("/turmas", buscarTudo);
  const disciplinas = useConsulta("/disciplinas/ativas");
  const [form, setForm] = useState(() => formInicial(avaliacao, turmaId, disciplinaId));
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  // O servidor recusa mudar turma/disciplina depois de lançar nota; aqui a
  // pessoa fica sabendo antes de tentar.
  const travada = (avaliacao?.notasLancadas ?? 0) > 0;

  const mudar = (campo) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [campo]: v }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const salvar = async () => {
    const e = {};
    const peso = lerNumero(form.peso);
    const maxima = lerNumero(form.notaMaxima);
    const minima = lerNumero(form.notaMinima);
    if (!form.nome.trim()) e.nome = "Informe o nome da avaliação.";
    if (!form.turmaId) e.turmaId = "Selecione a turma.";
    if (!form.disciplinaId) e.disciplinaId = "Selecione a disciplina.";
    if (!(peso > 0)) e.peso = "Informe um peso maior que zero.";
    if (!(maxima > 0)) e.notaMaxima = "Informe uma nota maior que zero.";
    if (Number.isNaN(minima)) e.notaMinima = "Número inválido.";
    else if (minima !== null && maxima > 0 && minima > maxima) e.notaMinima = "Não pode passar da nota máxima.";
    setErros(e);
    if (Object.keys(e).length > 0) return;

    setSalvando(true);
    setErro("");
    const corpo = {
      ...form,
      nome: form.nome.trim(),
      peso,
      notaMaxima: maxima,
      notaMinima: minima,
      tipo: form.tipo || null,
      periodo: form.periodo || null,
      dataAvaliacao: form.dataAvaliacao || null,
      dataEntrega: form.dataEntrega || null,
      descricao: form.descricao.trim() || null,
      criterios: form.criterios.trim() || null,
    };
    try {
      const salva = avaliacao
        ? await api.put(`/avaliacoes/${avaliacao.id}`, corpo)
        : await api.post("/avaliacoes", corpo);
      onSalva(salva);
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  const mensagem = (campo) => erros[campo] && <span className="form-error">{erros[campo]}</span>;
  const classe = (campo, base = "form-input") => `${base} ${erros[campo] ? "error" : ""}`;
  // Disciplina desativada depois da criação continua aparecendo na edição.
  const listaDisciplinas = disciplinas.dados || [];
  const disciplinaForaDaLista = form.disciplinaId && !disciplinas.carregando
    && !listaDisciplinas.some((d) => d.id === form.disciplinaId);

  return (
    <Modal isOpen onClose={onFechar} size="lg" title={avaliacao ? "Editar avaliação" : "Nova avaliação"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro || turmas.erro || disciplinas.erro} />
        <div className="form-field">
          <label className="form-label required" htmlFor="av-nome">Nome</label>
          <input id="av-nome" className={classe("nome")} maxLength={120} value={form.nome} onChange={mudar("nome")} placeholder="Ex: Prova 1 — Frações" />
          {mensagem("nome")}
        </div>
        <div className="form-grid-2">
          <div className="form-field">
            <label className="form-label required" htmlFor="av-turma">Turma</label>
            <select id="av-turma" className={classe("turmaId", "form-select")} value={form.turmaId} onChange={mudar("turmaId")} disabled={travada}>
              <option value="">{turmas.carregando ? "Carregando..." : "Selecione"}</option>
              {(turmas.dados || []).map((t) => <option key={t.id} value={t.id}>{t.nome} ({t.anoLetivo})</option>)}
            </select>
            {mensagem("turmaId")}
          </div>
          <div className="form-field">
            <label className="form-label required" htmlFor="av-disciplina">Disciplina</label>
            <select id="av-disciplina" className={classe("disciplinaId", "form-select")} value={form.disciplinaId} onChange={mudar("disciplinaId")} disabled={travada}>
              <option value="">{disciplinas.carregando ? "Carregando..." : "Selecione"}</option>
              {disciplinaForaDaLista && <option value={form.disciplinaId}>Disciplina atual (inativa)</option>}
              {listaDisciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </select>
            {mensagem("disciplinaId")}
          </div>
        </div>
        {travada && (
          <p className="form-hint">
            Já há {avaliacao.notasLancadas} nota(s) lançada(s): turma e disciplina não mudam mais.
          </p>
        )}
        <div className="form-grid-3">
          <div className="form-field">
            <label className="form-label" htmlFor="av-tipo">Tipo</label>
            <select id="av-tipo" className="form-select" value={form.tipo} onChange={mudar("tipo")}>
              <option value="">Não informado</option>
              {comValorAtual(TIPOS_AVALIACAO, form.tipo, rotuloTipo).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="av-periodo">Período</label>
            <select id="av-periodo" className="form-select" value={form.periodo} onChange={mudar("periodo")}>
              <option value="">Sem período</option>
              {comValorAtual(PERIODOS, form.periodo, rotuloPeriodo).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <span className="form-hint">Sem período, conta só na média do ano.</span>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="av-status">Status</label>
            <select id="av-status" className="form-select" value={form.status} onChange={mudar("status")}>
              {comValorAtual(STATUS_AVALIACAO, form.status).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>
        <div className="form-grid-3">
          <div className="form-field">
            <label className="form-label required" htmlFor="av-peso">Peso</label>
            <input id="av-peso" className={classe("peso")} inputMode="decimal" value={form.peso} onChange={mudar("peso")} />
            {mensagem("peso")}
          </div>
          <div className="form-field">
            <label className="form-label required" htmlFor="av-maxima">Nota máxima</label>
            <input id="av-maxima" className={classe("notaMaxima")} inputMode="decimal" value={form.notaMaxima} onChange={mudar("notaMaxima")} />
            {mensagem("notaMaxima")}
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="av-minima">Nota mínima</label>
            <input id="av-minima" className={classe("notaMinima")} inputMode="decimal" value={form.notaMinima} onChange={mudar("notaMinima")} placeholder="Metade da máxima" />
            {mensagem("notaMinima")}
          </div>
        </div>
        <div className="form-grid-2">
          <div className="form-field">
            <label className="form-label" htmlFor="av-data">Data da avaliação</label>
            <input id="av-data" className="form-input" type="date" value={form.dataAvaliacao} onChange={mudar("dataAvaliacao")} />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="av-entrega">Data de entrega</label>
            <input id="av-entrega" className="form-input" type="date" value={form.dataEntrega} onChange={mudar("dataEntrega")} />
          </div>
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="av-descricao">Descrição</label>
          <textarea id="av-descricao" className="form-textarea" rows={2} value={form.descricao} onChange={mudar("descricao")} />
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="av-criterios">Critérios de correção</label>
          <textarea id="av-criterios" className="form-textarea" rows={2} value={form.criterios} onChange={mudar("criterios")} />
        </div>
        <label className="form-checkbox">
          <input type="checkbox" checked={form.permiteRecuperacao} onChange={mudar("permiteRecuperacao")} />
          <span>Permite nota de recuperação</span>
        </label>
      </div>
    </Modal>
  );
}
