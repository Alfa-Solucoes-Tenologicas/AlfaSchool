import { useState } from "react";
import { api } from "../../services/api";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { SeletorAluno } from "../../components/SeletorAluno";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { usePermissao } from "../../hooks/usePermissao";
import { useLista, useTextoAtrasado } from "../../hooks/useLista";
import { formatarMoeda } from "../../utils/moeda";
import { formatarData, hojeIso } from "../../utils/tempo";
import { Situacao } from "./Situacao";

const FILTRO_INICIAL = { situacao: "aberto", vencimentoDe: "", vencimentoAte: "" };

const MOTIVO = {
  cancelar: {
    titulo: "Cancelar esta cobrança?",
    texto: "Ela deixa de ser devida e não é emitida de novo para esta competência. Não há como desfazer.",
    confirmar: "Cancelar cobrança",
    feito: "Cobrança cancelada.",
  },
  estornar: {
    titulo: "Estornar este pagamento?",
    texto: "A cobrança volta a ficar em aberto. O valor recebido não é devolvido pelo sistema: a devolução, se houver, é feita por fora.",
    confirmar: "Estornar pagamento",
    feito: "Pagamento estornado. A cobrança voltou a ficar em aberto.",
  },
};

export function CobrancasTab({ onConcluir }) {
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState(FILTRO_INICIAL);
  const q = useTextoAtrasado(texto);
  const lista = useLista("/financeiro/cobrancas", { ...filtro, q });

  const podeGerir = usePermissao().pode("FINANCEIRO_GERIR");
  // { tipo: "receber" | "cancelar" | "estornar" | "avulsa" | "gerar", cobranca? }
  const [acao, setAcao] = useState(null);
  const fechar = () => setAcao(null);
  const concluir = (mensagem) => {
    fechar();
    lista.recarregar();
    onConcluir(mensagem);
  };

  const mudar = (campo) => (e) => setFiltro((f) => ({ ...f, [campo]: e.target.value }));
  const colunas = podeGerir ? 5 : 4;

  return (
    <>
      <div className="filter-bar">
        <div className="saas-busca">
          <Icon name="Search" size={15} />
          <input className="form-input" style={{ maxWidth: "none" }} type="search" aria-label="Buscar pelo nome do aluno"
            placeholder="Buscar aluno" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: "auto" }} aria-label="Situação"
          value={filtro.situacao} onChange={mudar("situacao")}>
          <option value="aberto">Em aberto</option>
          <option value="vencido">Vencidas</option>
          <option value="a_vencer">A vencer</option>
          <option value="pago">Pagas</option>
          <option value="cancelado">Canceladas</option>
          <option value="">Todas</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted">
          Vence de
          <input className="form-input" type="date" style={{ width: "auto", minWidth: 0 }}
            max={filtro.vencimentoAte || undefined} value={filtro.vencimentoDe} onChange={mudar("vencimentoDe")} />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          até
          <input className="form-input" type="date" style={{ width: "auto", minWidth: 0 }}
            min={filtro.vencimentoDe || undefined} value={filtro.vencimentoAte} onChange={mudar("vencimentoAte")} />
        </label>
        <span className="filter-bar-spacer" />
        <SePermitido perm="FINANCEIRO_GERIR">
          <button className="btn btn-secondary" onClick={() => setAcao({ tipo: "gerar" })}>
            <Icon name="CalendarCheck" size={14} /> Gerar do mês
          </button>
          <button className="btn btn-brand" onClick={() => setAcao({ tipo: "avulsa" })}>
            <Icon name="Plus" size={14} /> Nova cobrança
          </button>
        </SePermitido>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Aluno</th>
              <th>Valor</th>
              <th>Vencimento</th>
              <th>Situação</th>
              {podeGerir && <th>Ações</th>}
            </tr>
          </thead>
          <tbody>
            {lista.carregando || lista.erro || lista.itens.length === 0 ? (
              <LinhasEstado
                colSpan={colunas}
                carregando={lista.carregando}
                erro={lista.erro}
                vazio
                icone="DollarSign"
                tituloVazio="Nenhuma cobrança neste filtro"
                textoVazio="Mude a situação ou o período. As mensalidades nascem do contrato do aluno."
                onTentarNovamente={lista.recarregar}
              />
            ) : (
              lista.itens.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.alunoNome || "Aluno não encontrado"}</strong>
                    <div className="text-xs text-muted">{c.descricao || "—"}</div>
                  </td>
                  <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{formatarMoeda(c.valor)}</td>
                  <td className="td-muted">{formatarData(c.vencimento)}</td>
                  <td>
                    <Situacao valor={c.situacao} />
                    {c.dataPagamento && <div className="text-xs text-muted">em {formatarData(c.dataPagamento)}</div>}
                    {c.cancelamentoMotivo && <div className="text-xs text-muted">{c.cancelamentoMotivo}</div>}
                    {c.estornoMotivo && !c.dataPagamento && !c.cancelamentoMotivo && (
                      <div className="text-xs text-muted">Estornada: {c.estornoMotivo}</div>
                    )}
                  </td>
                  {podeGerir && (
                    <td>
                      <div className="td-actions">
                        {c.status === "pendente" && (
                          <>
                            <button className="btn btn-secondary btn-xs" onClick={() => setAcao({ tipo: "receber", cobranca: c })}>
                              Receber
                            </button>
                            <button className="btn btn-ghost btn-xs text-danger" onClick={() => setAcao({ tipo: "cancelar", cobranca: c })}>
                              Cancelar
                            </button>
                          </>
                        )}
                        {c.status === "pago" && (
                          <button className="btn btn-ghost btn-xs" onClick={() => setAcao({ tipo: "estornar", cobranca: c })}>
                            Estornar
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {!lista.carregando && <Pagination {...lista.paginacao} />}
      </div>

      {acao?.tipo === "receber" && <ReceberModal cobranca={acao.cobranca} onFechar={fechar} onConcluir={concluir} />}
      {acao?.tipo === "avulsa" && <AvulsaModal onFechar={fechar} onConcluir={concluir} />}
      {acao?.tipo === "gerar" && <GerarModal onFechar={fechar} onConcluir={concluir} />}
      {MOTIVO[acao?.tipo] && (
        <MotivoModal tipo={acao.tipo} cobranca={acao.cobranca} onFechar={fechar} onConcluir={concluir} />
      )}
    </>
  );
}

function ResumoCobranca({ cobranca }) {
  return (
    <p className="ac-meta mt-2">
      {cobranca.alunoNome} · {cobranca.descricao} · {formatarMoeda(cobranca.valor)} · vence em{" "}
      {formatarData(cobranca.vencimento)}
    </p>
  );
}

function MotivoModal({ tipo, cobranca, onFechar, onConcluir }) {
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);
  const t = MOTIVO[tipo];

  const confirmar = async (motivo) => {
    setProcessando(true);
    setErro("");
    try {
      await api.patch(`/financeiro/cobrancas/${cobranca.id}/${tipo}`, { motivo });
      onConcluir(t.feito);
    } catch (e) {
      setErro(e.message);
      setProcessando(false);
    }
  };

  return (
    <ConfirmarModal aberto titulo={t.titulo} textoConfirmar={t.confirmar} exigeMotivo
      dicaMotivo="Fica registrado na cobrança." erro={erro} processando={processando}
      onCancelar={onFechar} onConfirmar={confirmar}>
      <p>{t.texto}</p>
      <ResumoCobranca cobranca={cobranca} />
    </ConfirmarModal>
  );
}

/** Formulário curto em modal: erro aparece dentro dele, não atrás. */
function FormModal({ titulo, botao, onFechar, enviar, children }) {
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    setErro("");
    setSalvando(true);
    try {
      await enviar();
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={titulo} size="sm"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Aguarde..." : botao}</button>
        </>
      }>
      <div className="form-grid">
        {children}
        <Feedback tipo="erro" mensagem={erro} />
      </div>
    </Modal>
  );
}

function ReceberModal({ cobranca, onFechar, onConcluir }) {
  const [data, setData] = useState(hojeIso());
  const enviar = async () => {
    if (!data) throw new Error("Informe a data do pagamento.");
    await api.patch(`/financeiro/cobrancas/${cobranca.id}/pagar?dataPagamento=${data}`);
    onConcluir(`Pagamento de ${cobranca.alunoNome} registrado.`);
  };
  return (
    <FormModal titulo="Registrar pagamento" botao="Confirmar pagamento" onFechar={onFechar} enviar={enviar}>
      <ResumoCobranca cobranca={cobranca} />
      <div className="form-field">
        <label className="form-label required" htmlFor="fin-data-pagamento">Data do pagamento</label>
        <input id="fin-data-pagamento" className="form-input" type="date" max={hojeIso()} value={data}
          onChange={(e) => setData(e.target.value)} />
      </div>
    </FormModal>
  );
}

function AvulsaModal({ onFechar, onConcluir }) {
  const [aluno, setAluno] = useState(null);
  const [form, setForm] = useState({ descricao: "", valor: "", vencimento: hojeIso() });
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const enviar = async () => {
    if (!aluno) throw new Error("Escolha o aluno.");
    if (!form.descricao.trim()) throw new Error("Descreva a cobrança.");
    if (!(Number(form.valor) > 0)) throw new Error("Informe um valor maior que zero.");
    if (!form.vencimento) throw new Error("Informe o vencimento.");
    await api.post("/financeiro/cobrancas", { ...form, alunoId: aluno.id, valor: Number(form.valor) });
    onConcluir(`Cobrança emitida para ${aluno.nome}.`);
  };

  return (
    <FormModal titulo="Nova cobrança" botao="Emitir cobrança" onFechar={onFechar} enviar={enviar}>
      <p className="form-hint">Para valores fora do contrato: matrícula, material, passeio, hora excedente.</p>
      <div className="form-field">
        <label className="form-label required" htmlFor="fin-avulsa-aluno">Aluno</label>
        <SeletorAluno id="fin-avulsa-aluno" aluno={aluno} onEscolher={setAluno} />
      </div>
      <div className="form-field">
        <label className="form-label required" htmlFor="fin-avulsa-descricao">Descrição</label>
        <input id="fin-avulsa-descricao" className="form-input" maxLength={160} value={form.descricao}
          onChange={mudar("descricao")} placeholder="Ex.: Material didático 2º semestre" />
      </div>
      <div className="form-grid form-grid-2">
        <div className="form-field">
          <label className="form-label required" htmlFor="fin-avulsa-valor">Valor (R$)</label>
          <input id="fin-avulsa-valor" className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01"
            value={form.valor} onChange={mudar("valor")} />
        </div>
        <div className="form-field">
          <label className="form-label required" htmlFor="fin-avulsa-vencimento">Vencimento</label>
          <input id="fin-avulsa-vencimento" className="form-input" type="date" value={form.vencimento}
            onChange={mudar("vencimento")} />
        </div>
      </div>
    </FormModal>
  );
}

function GerarModal({ onFechar, onConcluir }) {
  const [mes, setMes] = useState(hojeIso().slice(0, 7));
  const enviar = async () => {
    const r = await api.post("/financeiro/cobrancas/gerar", { competencia: mes });
    const quando = `${mes.slice(5)}/${mes.slice(0, 4)}`;
    const jaTinham = r.jaExistentes > 0 ? ` Contratos que já tinham a cobrança: ${r.jaExistentes}.` : "";
    onConcluir(
      r.geradas > 0
        ? `Cobranças emitidas para ${quando}: ${r.geradas}.${jaTinham}`
        : `Nada a emitir em ${quando}.${jaTinham}`
    );
  };
  return (
    <FormModal titulo="Gerar cobranças do mês" botao="Gerar cobranças" onFechar={onFechar} enviar={enviar}>
      <p className="form-hint">
        O sistema já emite sozinho as cobranças do mês corrente. Use aqui para adiantar um mês ou emitir um
        mês passado. Quem já tem a cobrança do mês não é cobrado de novo.
      </p>
      <div className="form-field">
        <label className="form-label required" htmlFor="fin-competencia">Mês</label>
        <input id="fin-competencia" className="form-input" type="month" placeholder="AAAA-MM" value={mes}
          onChange={(e) => setMes(e.target.value)} />
      </div>
    </FormModal>
  );
}
