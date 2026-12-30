import { useConsulta, buscarTudo } from "../../hooks/useConsulta";
import { Icon } from "../Icon";

/**
 * Turma + disciplina, o começo de toda tela do diário.
 *
 * Falha ao carregar aparece aqui com "tentar novamente": antes o select ficava
 * vazio, como se a escola não tivesse turma nenhuma.
 */
export function SeletorTurmaDisciplina({
  prefixo, turmaId, onTurma, disciplinaId, onDisciplina, opcional = false, children,
}) {
  const turmas = useConsulta("/turmas", buscarTudo);
  const disciplinas = useConsulta("/disciplinas/ativas");
  const erro = turmas.erro || disciplinas.erro;

  return (
    <div className="card ac-no-print">
      <div className="card-body">
        <div className="filter-bar" style={{ alignItems: "flex-end" }}>
          <div className="form-field" style={{ flex: 1 }}>
            <label className="form-label" htmlFor={`${prefixo}-turma`}>Turma</label>
            <select id={`${prefixo}-turma`} className="form-select" value={turmaId}
              disabled={turmas.carregando} onChange={(e) => onTurma(e.target.value)}>
              <option value="">
                {turmas.carregando ? "Carregando..." : opcional ? "Todas as turmas" : "Selecione a turma"}
              </option>
              {(turmas.dados || []).map((t) => (
                <option key={t.id} value={t.id}>{t.nome} ({t.anoLetivo})</option>
              ))}
            </select>
          </div>
          {onDisciplina && (
            <div className="form-field" style={{ flex: 1 }}>
              <label className="form-label" htmlFor={`${prefixo}-disciplina`}>Disciplina</label>
              <select id={`${prefixo}-disciplina`} className="form-select" value={disciplinaId}
                disabled={disciplinas.carregando} onChange={(e) => onDisciplina(e.target.value)}>
                <option value="">
                  {disciplinas.carregando ? "Carregando..." : opcional ? "Todas as disciplinas" : "Selecione a disciplina"}
                </option>
                {(disciplinas.dados || []).map((d) => (
                  <option key={d.id} value={d.id}>{d.nome}</option>
                ))}
              </select>
            </div>
          )}
          {children}
        </div>
        {erro && (
          <p className="form-error mt-2" role="alert">
            Não foi possível carregar turmas e disciplinas: {erro}{" "}
            <button type="button" className="btn-link"
              onClick={() => { turmas.recarregar(); disciplinas.recarregar(); }}>
              Tentar novamente
            </button>
          </p>
        )}
        {!erro && !turmas.carregando && turmas.dados?.length === 0 && (
          <p className="form-hint mt-2"><Icon name="Info" size={13} /> Nenhuma turma cadastrada ainda.</p>
        )}
      </div>
    </div>
  );
}
