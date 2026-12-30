import { useState } from "react";
import { api } from "../services/api";
import { useConsulta } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { BlocoEstado } from "../components/access/EstadoLista";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Aviso, Feedback } from "../components/access/Feedback";
import { formatarNota, formatarPercentual, lerNumero } from "../components/diario/vocabulario";

// "nivel" repete a tradução do servidor: é o nível do CURSO que escolhe a regra.
const TIPOS = {
  INFANTIL: { nome: "Educação infantil", nivel: "Cursos com nível Infantil", conceitos: 3, faixas: ["média 8 ou mais", "de 6 a 7,99", "abaixo de 6"] },
  FUNDAMENTAL: { nome: "Ensino fundamental", nivel: "Cursos de nível Fundamental e os demais níveis" },
  MEDIO: { nome: "Ensino médio", nivel: "Cursos com nível Médio" },
  TECNICO: { nome: "Ensino técnico", nivel: "Cursos com nível Técnico ou Profissionalizante", conceitos: 5, faixas: ["média 9 ou mais", "de 7 a 8,99", "de 5 a 6,99", "de 3 a 4,99", "abaixo de 3"] },
};

const texto = (n) => (n === null || n === undefined ? "" : String(Number(n)).replace(".", ","));

function RegraModal({ regra, onFechar, onSalva }) {
  const tipo = TIPOS[regra.tipoEnsino];
  const infantil = regra.tipoEnsino === "INFANTIL";
  const tecnico = regra.tipoEnsino === "TECNICO";
  const [form, setForm] = useState(() => {
    const atuais = (regra.conceitosPossiveis || "").split(",").map((c) => c.trim());
    return {
      nota: texto(regra.notaMinimaAprovacao),
      frequencia: texto(regra.frequenciaMinimaAprovacao),
      permiteRecuperacao: !!regra.permiteRecuperacao,
      exigeProjetoFinal: !!regra.exigeProjetoFinal,
      usaConceito: infantil || !!regra.usaConceito,
      conceitos: Array.from({ length: tipo.conceitos || 0 }, (_, i) => atuais[i] || ""),
    };
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (campo, v) => {
    setForm((f) => ({ ...f, [campo]: v }));
    setErros((x) => ({ ...x, [campo]: "" }));
  };

  const salvar = async () => {
    const e = {};
    const nota = lerNumero(form.nota);
    const frequencia = lerNumero(form.frequencia);
    const conceitos = form.conceitos.map((c) => c.trim());
    if (!infantil && !(nota >= 0 && nota <= 10 && form.nota.trim())) e.nota = "Informe uma nota de 0 a 10.";
    if (!(frequencia >= 0 && frequencia <= 100 && form.frequencia.trim())) e.frequencia = "Informe de 0 a 100.";
    if (form.usaConceito && tipo.conceitos) {
      if (conceitos.some((c) => !c)) e.conceitos = `Preencha os ${tipo.conceitos} conceitos.`;
      else if (conceitos.some((c) => c.includes(","))) e.conceitos = "Conceito não pode ter vírgula.";
      else if (conceitos.join(",").length > 50) e.conceitos = "Conceitos muito longos: use nomes mais curtos.";
    }
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    try {
      await api.put("/regras-aprovacao", {
        tipoEnsino: regra.tipoEnsino,
        frequenciaMinimaAprovacao: frequencia,
        ...(!infantil && { notaMinimaAprovacao: nota, permiteRecuperacao: form.permiteRecuperacao }),
        ...(tecnico && { exigeProjetoFinal: form.exigeProjetoFinal, usaConceito: form.usaConceito }),
        ...(form.usaConceito && tipo.conceitos && { conceitosPossiveis: conceitos.join(",") }),
      });
      onSalva();
    } catch (falha) {
      setErro(falha.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={`Regra — ${tipo.nome}`}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }>
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />
        <div className="form-grid-2">
          {!infantil && (
            <div className="form-field">
              <label className="form-label required" htmlFor="regra-nota">Média mínima</label>
              <input id="regra-nota" className={`form-input ${erros.nota ? "error" : ""}`} inputMode="decimal"
                value={form.nota} onChange={(e) => mudar("nota", e.target.value)} />
              {erros.nota && <span className="form-error">{erros.nota}</span>}
            </div>
          )}
          <div className="form-field">
            <label className="form-label required" htmlFor="regra-frequencia">Frequência mínima (%)</label>
            <input id="regra-frequencia" className={`form-input ${erros.frequencia ? "error" : ""}`} inputMode="decimal"
              value={form.frequencia} onChange={(e) => mudar("frequencia", e.target.value)} />
            {erros.frequencia && <span className="form-error">{erros.frequencia}</span>}
          </div>
        </div>
        {!infantil && (
          <label className="form-checkbox">
            <input type="checkbox" checked={form.permiteRecuperacao} onChange={(e) => mudar("permiteRecuperacao", e.target.checked)} />
            <span>Quem fica até 2 pontos abaixo da média vai para recuperação, em vez de reprovar</span>
          </label>
        )}
        {tecnico && (
          <>
            <label className="form-checkbox">
              <input type="checkbox" checked={form.exigeProjetoFinal} onChange={(e) => mudar("exigeProjetoFinal", e.target.checked)} />
              <span>Exige projeto final: o aluno segue como cursando mesmo com média e frequência</span>
            </label>
            <label className="form-checkbox">
              <input type="checkbox" checked={form.usaConceito} onChange={(e) => mudar("usaConceito", e.target.checked)} />
              <span>Mostrar conceito no lugar da média</span>
            </label>
          </>
        )}
        {form.usaConceito && tipo.conceitos && (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="form-label required">Conceitos, do melhor para o pior</legend>
            {form.conceitos.map((c, i) => (
              <div key={tipo.faixas[i]} className="form-field mt-2">
                <label className="form-hint" htmlFor={`regra-conceito-${i}`}>{tipo.faixas[i]}</label>
                <input id={`regra-conceito-${i}`} className={`form-input ${erros.conceitos ? "error" : ""}`} maxLength={20} value={c}
                  onChange={(e) => mudar("conceitos", form.conceitos.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
            ))}
            {erros.conceitos && <span className="form-error">{erros.conceitos}</span>}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

export function RegrasAprovacaoPage() {
  const { pode } = usePermissao();
  const podeGerir = pode("CURSOS_GERIR");
  const regras = useConsulta("/regras-aprovacao");
  const [editando, setEditando] = useState(null);
  const [restaurando, setRestaurando] = useState(null);
  const [erroRestaurar, setErroRestaurar] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const restaurar = async () => {
    setProcessando(true);
    setErroRestaurar("");
    try {
      await api.delete(`/regras-aprovacao/${restaurando.tipoEnsino}`);
      setRestaurando(null);
      setAviso({ tipo: "sucesso", mensagem: "Regra padrão restaurada." });
      regras.recarregar();
    } catch (e) {
      setErroRestaurar(e.message);
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Regras de aprovação</h1>
          <p className="page-subtitle">Média e frequência que decidem quem passa de ano</p>
        </div>
      </div>

      <Aviso tipo="info" titulo="Quando a mudança passa a valer">
        O boletim já usa a regra nova ao ser aberto. Na tela Médias e Resultado, use Recalcular para atualizar as situações.
        Matrículas encerradas ficam como estavam.
      </Aviso>
      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      {(regras.carregando || regras.erro) && (
        <div className="card"><div className="card-body">
          <BlocoEstado carregando={regras.carregando} erro={regras.erro} onTentarNovamente={regras.recarregar} />
        </div></div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 16 }}>
        {(regras.dados || []).map((r) => {
          const tipo = TIPOS[r.tipoEnsino];
          const infantil = r.tipoEnsino === "INFANTIL";
          const linhas = [
            !infantil && ["Média mínima", formatarNota(r.notaMinimaAprovacao)],
            ["Frequência mínima", formatarPercentual(r.frequenciaMinimaAprovacao)],
            !infantil && ["Recuperação", r.permiteRecuperacao ? "Sim" : "Não"],
            r.tipoEnsino === "TECNICO" && ["Projeto final", r.exigeProjetoFinal ? "Exigido" : "Não exigido"],
            r.usaConceito && r.conceitosPossiveis && ["Conceitos", r.conceitosPossiveis.split(",").join(" · ")],
          ].filter(Boolean);
          return (
            <div key={r.tipoEnsino} className="card">
              <div className="card-header">
                <span className="card-title">{tipo.nome}</span>
                <span className={`badge ${r.id ? "badge-brand" : "badge-secondary"}`}>{r.id ? "Da escola" : "Padrão"}</span>
              </div>
              <div className="card-body">
                <p className="ac-meta">{tipo.nivel}</p>
                <dl className="mt-3" style={{ display: "grid", gap: 8, margin: 0 }}>
                  {linhas.map(([rotulo, valor]) => (
                    <div key={rotulo} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13.5 }}>
                      <dt style={{ color: "var(--color-text-2)" }}>{rotulo}</dt>
                      <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{valor}</dd>
                    </div>
                  ))}
                </dl>
                {podeGerir && (
                  <div className="flex gap-2 mt-4" style={{ flexWrap: "wrap" }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditando(r)}><Icon name="Edit" size={13} /> Editar</button>
                    {r.id && (
                      <button className="btn btn-ghost btn-sm" onClick={() => { setErroRestaurar(""); setRestaurando(r); }}>
                        Restaurar padrão
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {editando && (
        <RegraModal regra={editando} onFechar={() => setEditando(null)}
          onSalva={() => {
            setEditando(null);
            setAviso({ tipo: "sucesso", mensagem: "Regra de aprovação salva." });
            regras.recarregar();
          }} />
      )}

      <ConfirmarModal aberto={!!restaurando} titulo="Restaurar a regra padrão?" textoConfirmar="Restaurar" variante="btn-brand"
        processando={processando} erro={erroRestaurar} onCancelar={() => setRestaurando(null)} onConfirmar={restaurar}>
        <p>A regra que a escola definiu para {restaurando && TIPOS[restaurando.tipoEnsino].nome.toLowerCase()} deixa de valer.</p>
      </ConfirmarModal>
    </div>
  );
}
