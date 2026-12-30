import { useState, useCallback, useMemo } from "react";
import { accessApi, comoLista, qs } from "../../services/accessCadastrosApi";
import { Modal } from "../../components/Modal";
import { Icon } from "../../components/Icon";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Feedback, Aviso } from "../../components/access/Feedback";
import { exportarCsv } from "../../utils/exportCsv";
import {
  formatarData,
  formatarHora,
  formatarDuracao,
  hojeIso,
  isoComDiferencaDeDias,
  calcularCarga,
} from "../../utils/tempo";
import { FiltroAluno } from "../../components/access/FiltroAluno";
import { usePermissao } from "../../hooks/usePermissao";
import "../../styles/accessCadastros.css";

const AJUSTE_VAZIO = { parId: "", entrada: "", saida: "", motivo: "" };
const SITUACAO = { ABERTA: "Em aberto", FECHADA: "Apurado", AJUSTADA: "Ajustado à mão" };
const horaOuVazio = (v) => (v ? formatarHora(v) : "");

/**
 * "2026-09-19" + "07:30" -> instante ISO.
 *
 * A conversao usa o fuso do navegador de proposito: quem ajusta esta na
 * escola e digita o horario local do relogio da portaria.
 */
function instanteDoDia(data, hora) {
  if (!data || !hora) return null;
  return new Date(`${data}T${hora}:00`).toISOString();
}

function ehInconsistente(dia) {
  return dia.status === "INCONSISTENTE" || dia.inconsistente === true;
}

/** Minutos realizados: usa o que o servidor mandou ou calcula pela marcação. */
function realizado(dia) {
  if (typeof dia.minutosPermanencia === "number") return dia.minutosPermanencia;
  return calcularCarga(dia.primeiraEntradaEm, dia.ultimaSaidaEm);
}

function contratado(dia) {
  return typeof dia.minutosPrevistos === "number" ? dia.minutosPrevistos : null;
}

function excedente(dia) {
  if (typeof dia.minutosExcedente === "number") return dia.minutosExcedente;
  const r = realizado(dia);
  const c = contratado(dia);
  if (r === null || c === null) return null;
  return Math.max(0, r - c);
}

export function PermanenciaPage() {
  const { pode } = usePermissao();
  const [aluno, setAluno] = useState(null);
  const alunoId = aluno?.id || "";
  const [inicio, setInicio] = useState(isoComDiferencaDeDias(-30));
  const [fim, setFim] = useState(hojeIso());

  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [consultou, setConsultou] = useState(false);
  const [erroFiltro, setErroFiltro] = useState("");

  const [diaSelecionado, setDiaSelecionado] = useState(null);
  const [ajuste, setAjuste] = useState(null); // { dia }
  const [formAjuste, setFormAjuste] = useState(AJUSTE_VAZIO);
  const [errosAjuste, setErrosAjuste] = useState({});
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);
  const [erroAjuste, setErroAjuste] = useState("");
  const [feedback, setFeedback] = useState(null);


  const consultar = useCallback(async () => {
    if (!alunoId) {
      setErroFiltro("Selecione o aluno para ver o extrato.");
      return;
    }
    if (fim < inicio) {
      setErroFiltro("A data final não pode ser anterior à inicial.");
      return;
    }
    setErroFiltro("");
    setCarregando(true);
    setErro("");
    setConsultou(true);
    const r = await accessApi.get(`/access/permanencia/aluno/${alunoId}?${qs({ inicio, fim, page: 0, size: 200 })}`);
    if (r.ok) {
      const dias = comoLista(r.data?.dias ?? r.data);
      setDados({ ...(r.data || {}), dias });
      const ultimoOk = [...dias].reverse().find((d) => !ehInconsistente(d));
      setDiaSelecionado(ultimoOk || dias[dias.length - 1] || null);
    } else {
      setDados(null);
      setErro(r.erro);
    }
    setCarregando(false);
  }, [alunoId, inicio, fim]);

  const dias = useMemo(() => dados?.dias || [], [dados]);

  const totais = useMemo(() => {
    const validos = dias.filter((d) => !ehInconsistente(d));
    return {
      diasApurados: validos.length,
      diasInconsistentes: dias.length - validos.length,
      realizado: validos.reduce((s, d) => s + (realizado(d) || 0), 0),
      contratado: validos.reduce((s, d) => s + (contratado(d) || 0), 0),
      excedente: validos.reduce((s, d) => s + (excedente(d) || 0), 0),
    };
  }, [dias]);

  const podeAjustar = (dia) => pode("ACESSO_PERMANENCIA_AJUSTAR") && !dia.congelada;

  // O dia pode ter mais de um par (saiu para a consulta e voltou). O ajuste
  // vale para UM par: preencher com a primeira entrada e a última saída do dia
  // esticava o primeiro par por cima dos outros e somava tempo a mais.
  const camposDoPar = (par) => ({
    parId: par?.id || "",
    entrada: horaOuVazio(par?.entradaEm),
    saida: horaOuVazio(par?.saidaEm),
  });

  const abrirAjuste = (dia) => {
    const pares = dia.pares || [];
    const alvo = pares.find((p) => !p.saidaEm || !p.entradaEm) || pares[0];
    setAjuste({ dia });
    setFormAjuste({
      ...(alvo
        ? camposDoPar(alvo)
        : { parId: "", entrada: horaOuVazio(dia.primeiraEntradaEm), saida: horaOuVazio(dia.ultimaSaidaEm) }),
      motivo: "",
    });
    setErrosAjuste({});
    setErroAjuste("");
  };

  const salvarAjuste = async () => {
    const e = {};
    if (!formAjuste.entrada) e.entrada = "Informe o horário de entrada.";
    if (!formAjuste.saida) e.saida = "Informe o horário de saída.";
    else if (formAjuste.entrada && formAjuste.saida <= formAjuste.entrada) e.saida = "A saída deve ser depois da entrada.";
    if (formAjuste.motivo.trim().length < 5)
      e.motivo = "Descreva o motivo do ajuste — ele fica registrado na auditoria.";
    setErrosAjuste(e);
    if (Object.keys(e).length > 0) return;

    setSalvandoAjuste(true);
    setErroAjuste("");
    const dia = ajuste.dia;
    // A API ajusta um PAR entrada/saida, nao o dia inteiro: sem o parId
    // ela criaria um par novo em vez de corrigir o existente. E os
    // horarios viajam como instante — "HH:MM" solto grava nulo.
    const corpo = {
      alunoId,
      data: dia.data,
      parId: formAjuste.parId || null,
      entradaEm: instanteDoDia(dia.data, formAjuste.entrada),
      saidaEm: instanteDoDia(dia.data, formAjuste.saida),
      remover: false,
      motivo: formAjuste.motivo.trim(),
    };
    const r = await accessApi.post(`/access/permanencia/ajustes`, corpo);
    setSalvandoAjuste(false);
    if (!r.ok) {
      setErroAjuste(r.erro);
      return;
    }
    setAjuste(null);
    setFeedback({ tipo: "sucesso", mensagem: `Dia ${formatarData(dia.data)} ajustado e reapurado.` });
    consultar();
  };

  const exportar = () => {
    const nome = aluno?.nome || "aluno";
    exportarCsv(
      `permanencia-${nome.replace(/\s+/g, "-").toLowerCase()}`,
      [
        { key: "data", label: "Data", format: formatarData },
        { key: "entrada", label: "Entrada", format: formatarHora },
        { key: "saida", label: "Saída", format: formatarHora },
        { key: "realizado", label: "Tempo realizado (min)" },
        { key: "contratado", label: "Jornada contratada (min)" },
        { key: "excedente", label: "Excedente (min)" },
        { key: "status", label: "Situação" },
      ],
      dias.map((d) => ({
        data: d.data,
        entrada: d.primeiraEntradaEm,
        saida: d.ultimaSaidaEm,
        realizado: realizado(d) ?? "",
        contratado: contratado(d) ?? "",
        excedente: excedente(d) ?? "",
        status: ehInconsistente(d) ? "Inconsistente" : SITUACAO[d.status] || "Apurado",
      }))
    );
  };

  const cartaoApuracao = (dia) => {
    const r = realizado(dia);
    const c = contratado(dia);
    const ex = excedente(dia);
    const incons = ehInconsistente(dia);
    return (
      <div className="ac-apuracao">
        <div className="ac-apuracao-head">
          <div>
            <strong>{formatarData(dia.data)}</strong>
            <div className="ac-meta">
              {aluno?.nome}
            </div>
          </div>
          <div className="ac-linha-acoes">
            {incons && <span className="badge badge-danger">Inconsistente</span>}
            {podeAjustar(dia) && (
              <button className="btn btn-secondary btn-sm" onClick={() => abrirAjuste(dia)}>
                <Icon name="Edit3" size={13} /> Ajuste manual
              </button>
            )}
          </div>
        </div>

        <div className="ac-apuracao-grid">
          <div className="ac-apuracao-item">
            <div className="ac-apuracao-rot">Entrada registrada</div>
            <div className="ac-apuracao-val">{formatarHora(dia.primeiraEntradaEm)}</div>
          </div>
          <div className="ac-apuracao-item">
            <div className="ac-apuracao-rot">Saída registrada</div>
            <div className="ac-apuracao-val">{formatarHora(dia.ultimaSaidaEm)}</div>
          </div>
          <div className="ac-apuracao-item">
            <div className="ac-apuracao-rot">Jornada contratada</div>
            <div className="ac-apuracao-val">{formatarDuracao(c)}</div>
          </div>
          <div className="ac-apuracao-item">
            <div className="ac-apuracao-rot">Tempo realizado</div>
            <div className="ac-apuracao-val">{formatarDuracao(r)}</div>
          </div>
        </div>

        {incons ? (
          <div className="ac-faixa-excedente ac-faixa-inconsistente">
            <span>
              <Icon name="AlertCircle" size={14} /> Dia inconsistente — {dia.observacao || "marcação faltando ou fora de ordem"}
            </span>
            <span>fora dos totais</span>
          </div>
        ) : ex > 0 ? (
          <div className="ac-faixa-excedente">
            <span>Excedente sobre a jornada</span>
            <span>{formatarDuracao(ex)}</span>
          </div>
        ) : (
          <div className="ac-faixa-excedente ac-faixa-ok">
            <span>Dentro da jornada contratada</span>
            <span>sem excedente</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Permanência</h1>
          <p className="page-subtitle">Extrato por aluno: tempo realizado contra a jornada contratada</p>
        </div>
        {dias.length > 0 && (
          <button className="btn btn-secondary" onClick={exportar}>
            <Icon name="Download" size={14} /> Exportar CSV
          </button>
        )}
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <FiltroAluno
              aluno={aluno}
              textoVazio="Escolher aluno"
              onEscolher={(a) => {
                setAluno(a);
                setErroFiltro("");
                setDados(null);
                setConsultou(false);
              }}
            />
            <div className="form-field">
              <label className="form-label" htmlFor="permanencia-inicio">De</label>
              <input id="permanencia-inicio" className="form-input" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="permanencia-fim">Até</label>
              <input id="permanencia-fim" className="form-input" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">&nbsp;</label>
              <button className="btn btn-brand" onClick={consultar}>
                <Icon name="Search" size={14} /> Consultar
              </button>
            </div>
          </div>
          {erroFiltro && <span className="form-error">{erroFiltro}</span>}
        </div>
      </div>

      {erro && <Feedback tipo="erro" mensagem={erro} />}
      {!carregando && dias.length >= 200 && (
        <Aviso tipo="alerta">O extrato mostra até 200 dias por consulta. Reduza o período para ver os demais.</Aviso>
      )}

      {!consultou && !carregando && (
        <Aviso tipo="info">
          Escolha o aluno e o período para ver o extrato. O excedente é calculado dia a dia, segundo a
          regra da jornada vigente naquele dia.
        </Aviso>
      )}

      {carregando && (
        <div className="card">
          <div className="card-body">
            <div className="skeleton skeleton-row" />
            <div className="skeleton skeleton-row mt-2" />
            <div className="skeleton skeleton-row mt-2" />
          </div>
        </div>
      )}

      {!carregando && consultou && !erro && (
        <>
          {diaSelecionado && <div className="mb-4">{cartaoApuracao(diaSelecionado)}</div>}

          <div className="kpi-grid mb-4">
            <div className="kpi-card">
              <div className="kpi-label">Dias apurados</div>
              <div className="kpi-value">{totais.diasApurados}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Tempo realizado</div>
              <div className="kpi-value">{formatarDuracao(totais.realizado)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Jornada contratada</div>
              <div className="kpi-value">{formatarDuracao(totais.contratado)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Excedente acumulado</div>
              <div className="kpi-value text-warning">{formatarDuracao(totais.excedente)}</div>
            </div>
          </div>

          {totais.diasInconsistentes > 0 && (
            <Aviso tipo="erro" titulo={`${totais.diasInconsistentes} dia(s) inconsistente(s) fora dos totais`}>
              Esses dias ficaram sem par de marcação ou com marcações fora de ordem. Eles{" "}
              <strong>não entram</strong> em nenhum total acima e continuam listados abaixo até alguém
              corrigir — use o ajuste manual informando o motivo.
            </Aviso>
          )}

          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Entrada</th>
                  <th>Saída</th>
                  <th>Tempo realizado</th>
                  <th>Jornada contratada</th>
                  <th>Excedente</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                <LinhasEstado
                  colSpan={8}
                  carregando={false}
                  erro=""
                  vazio={dias.length === 0}
                  icone="Calendar"
                  tituloVazio="Nenhum dia no período"
                  textoVazio="Não há marcação registrada para este aluno no intervalo escolhido."
                />
                {dias.map((dia) => {
                  const incons = ehInconsistente(dia);
                  const ex = excedente(dia);
                  return (
                    <tr
                      key={dia.id || dia.data}
                      className={incons ? "ac-linha-inconsistente" : ""}
                      style={{ cursor: "pointer" }}
                      onClick={() => setDiaSelecionado(dia)}
                    >
                      <td>
                        <strong>{formatarData(dia.data)}</strong>
                      </td>
                      <td className="ac-mono">{formatarHora(dia.primeiraEntradaEm)}</td>
                      <td className="ac-mono">{formatarHora(dia.ultimaSaidaEm)}</td>
                      <td className={incons ? "ac-fora-totais" : ""}>{formatarDuracao(realizado(dia))}</td>
                      <td className="td-muted">{formatarDuracao(contratado(dia))}</td>
                      <td className={incons ? "ac-fora-totais" : ex > 0 ? "text-warning font-bold" : "td-muted"}>
                        {ex > 0 ? formatarDuracao(ex) : "—"}
                      </td>
                      <td>
                        {incons ? (
                          <span className="badge badge-danger" title={dia.observacao || ""}>
                            Inconsistente
                          </span>
                        ) : (
                          <span className={`badge ${dia.status === "ABERTA" ? "badge-info" : "badge-success"}`}>{SITUACAO[dia.status] || "Apurado"}</span>
                        )}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {podeAjustar(dia) ? (
                          <button
                            className={`btn btn-sm ${incons ? "btn-warning" : "btn-ghost"}`}
                            onClick={() => abrirAjuste(dia)}
                          >
                            <Icon name="Edit3" size={13} /> {incons ? "Corrigir" : "Ajustar"}
                          </button>
                        ) : (
                          dia.congelada && <span className="ac-meta">Mês fechado</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        isOpen={!!ajuste}
        onClose={() => setAjuste(null)}
        title={ajuste ? `Ajuste manual — ${formatarData(ajuste.dia.data)}` : ""}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setAjuste(null)}>
              Cancelar
            </button>
            <button className="btn btn-brand" onClick={salvarAjuste} disabled={salvandoAjuste}>
              {salvandoAjuste ? "Salvando..." : "Salvar ajuste"}
            </button>
          </>
        }
      >
        <Aviso tipo="alerta">
          O ajuste substitui a marcação do equipamento e reapura o dia. Ele fica registrado com o seu
          usuário, o horário anterior e o motivo.
        </Aviso>
        <Feedback tipo="erro" mensagem={erroAjuste} />
        {ajuste && (
          <div className="form-grid">
            {ajuste.dia.observacao && (
              <p className="ac-meta">
                Motivo apontado pelo sistema: <strong>{ajuste.dia.observacao}</strong>
              </p>
            )}
            {(ajuste.dia.pares || []).length > 0 && (
              <div className="form-field">
                <label className="form-label" htmlFor="permanencia-par">Marcação a corrigir</label>
                <select
                  id="permanencia-par"
                  className="form-select"
                  value={formAjuste.parId}
                  onChange={(e) =>
                    setFormAjuste((p) => ({
                      ...p,
                      ...camposDoPar(ajuste.dia.pares.find((x) => x.id === e.target.value)),
                    }))
                  }
                >
                  {ajuste.dia.pares.map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatarHora(p.entradaEm)} às {p.saidaEm ? formatarHora(p.saidaEm) : "sem saída"}
                    </option>
                  ))}
                  <option value="">Acrescentar outra entrada e saída</option>
                </select>
              </div>
            )}
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label required" htmlFor="permanencia-entrada">Entrada</label>
                <input id="permanencia-entrada"
                  className={`form-input ${errosAjuste.entrada ? "error" : ""}`}
                  type="time"
                  value={formAjuste.entrada}
                  onChange={(e) => {
                    setFormAjuste((p) => ({ ...p, entrada: e.target.value }));
                    if (errosAjuste.entrada) setErrosAjuste((p) => ({ ...p, entrada: "" }));
                  }}
                />
                {errosAjuste.entrada && <span className="form-error">{errosAjuste.entrada}</span>}
              </div>
              <div className="form-field">
                <label className="form-label required" htmlFor="permanencia-sa-da">Saída</label>
                <input id="permanencia-sa-da"
                  className={`form-input ${errosAjuste.saida ? "error" : ""}`}
                  type="time"
                  value={formAjuste.saida}
                  onChange={(e) => {
                    setFormAjuste((p) => ({ ...p, saida: e.target.value }));
                    if (errosAjuste.saida) setErrosAjuste((p) => ({ ...p, saida: "" }));
                  }}
                />
                {errosAjuste.saida && <span className="form-error">{errosAjuste.saida}</span>}
              </div>
            </div>
            <div className="form-field">
              <label className="form-label">Tempo resultante</label>
              <div className="ac-apuracao-val">
                {formatarDuracao(calcularCarga(formAjuste.entrada, formAjuste.saida))}
              </div>
            </div>
            <div className="form-field">
              <label className="form-label required" htmlFor="permanencia-motivo-do-ajuste">Motivo do ajuste</label>
              <textarea id="permanencia-motivo-do-ajuste"
                className={`form-textarea ${errosAjuste.motivo ? "error" : ""}`}
                rows={3}
                value={formAjuste.motivo}
                onChange={(e) => {
                  setFormAjuste((p) => ({ ...p, motivo: e.target.value }));
                  if (errosAjuste.motivo) setErrosAjuste((p) => ({ ...p, motivo: "" }));
                }}
                placeholder="Ex.: catraca sem energia na saída; horário confirmado pela professora."
              />
              {errosAjuste.motivo && <span className="form-error">{errosAjuste.motivo}</span>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
