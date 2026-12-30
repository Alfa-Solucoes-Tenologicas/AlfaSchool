import { useEffect, useState } from "react";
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
import { regraPeriodicidade, rotuloPeriodicidade } from "./periodicidade";
import { Situacao } from "./Situacao";

export function ContratosTab({ onConcluir }) {
  const [texto, setTexto] = useState("");
  const [status, setStatus] = useState("ativo");
  const q = useTextoAtrasado(texto);
  const lista = useLista("/financeiro/contratos", { status, q });

  const podeGerir = usePermissao().pode("FINANCEIRO_GERIR");
  const [novo, setNovo] = useState(false);
  const [encerrando, setEncerrando] = useState(null);

  const concluir = (mensagem) => {
    setNovo(false);
    setEncerrando(null);
    lista.recarregar();
    onConcluir(mensagem);
  };

  return (
    <>
      <div className="filter-bar">
        <div className="saas-busca">
          <Icon name="Search" size={15} />
          <input className="form-input" style={{ maxWidth: "none" }} type="search" aria-label="Buscar pelo nome do aluno"
            placeholder="Buscar aluno" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
        <select className="form-select" style={{ width: "auto" }} aria-label="Situação" value={status}
          onChange={(e) => setStatus(e.target.value)}>
          <option value="ativo">Ativos</option>
          <option value="encerrado">Encerrados</option>
          <option value="">Todos</option>
        </select>
        <span className="filter-bar-spacer" />
        <SePermitido perm="FINANCEIRO_GERIR">
          <button className="btn btn-brand" onClick={() => setNovo(true)}>
            <Icon name="Plus" size={14} /> Novo contrato
          </button>
        </SePermitido>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Aluno</th>
              <th>Plano</th>
              <th>Vigência</th>
              <th>Situação</th>
              {podeGerir && <th>Ações</th>}
            </tr>
          </thead>
          <tbody>
            {lista.carregando || lista.erro || lista.itens.length === 0 ? (
              <LinhasEstado
                colSpan={podeGerir ? 5 : 4}
                carregando={lista.carregando}
                erro={lista.erro}
                vazio
                icone="FileText"
                tituloVazio="Nenhum contrato neste filtro"
                textoVazio="O contrato liga o aluno a um plano e é o que gera as mensalidades."
                onTentarNovamente={lista.recarregar}
              />
            ) : (
              lista.itens.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.alunoNome || "Aluno não encontrado"}</strong>
                    {c.responsavelNome && <div className="text-xs text-muted">Resp.: {c.responsavelNome}</div>}
                  </td>
                  <td>
                    {c.planoNome || "Plano não encontrado"}
                    <div className="text-xs text-muted">
                      {formatarMoeda(c.planoValor)} · {rotuloPeriodicidade(c.planoPeriodicidade)}
                    </div>
                  </td>
                  <td className="td-muted">
                    {formatarData(c.dataInicio)}
                    {c.dataFim ? ` a ${formatarData(c.dataFim)}` : " em diante"}
                  </td>
                  <td>
                    <Situacao valor={c.status} />
                  </td>
                  {podeGerir && (
                    <td>
                      <div className="td-actions">
                        {c.status === "ativo" && (
                          <button className="btn btn-ghost btn-xs text-danger" onClick={() => setEncerrando(c)}>
                            Encerrar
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

      {novo && <ContratoModal onFechar={() => setNovo(false)} onConcluir={concluir} />}
      {encerrando && (
        <EncerrarModal contrato={encerrando} onFechar={() => setEncerrando(null)} onConcluir={concluir} />
      )}
    </>
  );
}

function EncerrarModal({ contrato, onFechar, onConcluir }) {
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  const confirmar = async () => {
    setProcessando(true);
    setErro("");
    try {
      await api.patch(`/financeiro/contratos/${contrato.id}/encerrar`);
      onConcluir(`Contrato de ${contrato.alunoNome} encerrado. As cobranças a vencer foram canceladas.`);
    } catch (e) {
      setErro(e.message);
      setProcessando(false);
    }
  };

  return (
    <ConfirmarModal aberto titulo="Encerrar este contrato?" textoConfirmar="Encerrar contrato"
      erro={erro} processando={processando} onCancelar={onFechar} onConfirmar={confirmar}>
      <p>
        As cobranças que ainda vão vencer são canceladas e nenhuma nova é gerada. As vencidas continuam em
        aberto. Não há como desfazer: para voltar a cobrar, crie um contrato novo.
      </p>
      <p className="ac-meta mt-2">
        {contrato.alunoNome} · {contrato.planoNome} · desde {formatarData(contrato.dataInicio)}
      </p>
    </ConfirmarModal>
  );
}

function ContratoModal({ onFechar, onConcluir }) {
  const podeVerResponsaveis = usePermissao().pode("RESPONSAVEIS_VER");
  const [aluno, setAluno] = useState(null);
  const [form, setForm] = useState({ planoId: "", responsavelId: "", dataInicio: hojeIso(), dataFim: "", obs: "" });
  const [planos, setPlanos] = useState(null);
  const [responsaveis, setResponsaveis] = useState([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api
      .get("/financeiro/planos/ativos")
      .then((d) => setPlanos(d ?? []))
      .catch((e) => setErro(`Não foi possível carregar os planos: ${e.message}`));
  }, []);

  useEffect(() => {
    if (!aluno || !podeVerResponsaveis) return;
    let atual = true;
    api
      .get(`/alunos/${aluno.id}/responsaveis`)
      .then((d) => {
        if (!atual) return;
        const vinculos = d ?? [];
        setResponsaveis(vinculos);
        // Quem já está marcado como responsável financeiro é a escolha natural.
        const pagador = vinculos.find((v) => v.responsavelFinanceiro);
        setForm((f) => ({ ...f, responsavelId: pagador?.responsavelId ?? "" }));
      })
      .catch((e) => atual && setErro(`Não foi possível carregar os responsáveis: ${e.message}`));
    return () => {
      atual = false;
    };
  }, [aluno, podeVerResponsaveis]);

  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const escolherAluno = (a) => {
    setAluno(a);
    setResponsaveis([]);
    setForm((f) => ({ ...f, responsavelId: "" }));
  };
  const plano = planos?.find((p) => p.id === form.planoId);

  const salvar = async () => {
    if (!aluno || !form.planoId || !form.dataInicio) {
      setErro("Informe o aluno, o plano e a data de início.");
      return;
    }
    if (form.dataFim && form.dataFim < form.dataInicio) {
      setErro("A data de término não pode ser anterior à data de início.");
      return;
    }
    setErro("");
    setSalvando(true);
    try {
      await api.post("/financeiro/contratos", {
        ...form,
        alunoId: aluno.id,
        responsavelId: form.responsavelId || null,
        dataFim: form.dataFim || null,
      });
      onConcluir(`Contrato de ${aluno.nome} criado e cobranças emitidas.`);
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title="Novo contrato"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Criar contrato"}
          </button>
        </>
      }>
      <div className="form-grid">
        <div className="form-field">
          <label className="form-label required" htmlFor="fin-contrato-aluno">Aluno</label>
          <SeletorAluno id="fin-contrato-aluno" aluno={aluno} onEscolher={escolherAluno} />
        </div>
        {aluno && podeVerResponsaveis && (
          <div className="form-field">
            <label className="form-label" htmlFor="fin-contrato-responsavel">Responsável pelo pagamento</label>
            <select id="fin-contrato-responsavel" className="form-select" value={form.responsavelId}
              onChange={mudar("responsavelId")}>
              <option value="">Não informar</option>
              {responsaveis.map((v) => (
                <option key={v.id} value={v.responsavelId}>
                  {v.responsavel?.nome}
                  {v.responsavelFinanceiro ? " (financeiro)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="form-field">
          <label className="form-label required" htmlFor="fin-contrato-plano">Plano</label>
          <select id="fin-contrato-plano" className="form-select" value={form.planoId} onChange={mudar("planoId")}
            disabled={!planos}>
            <option value="">{planos ? "Selecione um plano" : "Carregando planos..."}</option>
            {planos?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} — {formatarMoeda(p.valor)}
              </option>
            ))}
          </select>
          {planos?.length === 0 && (
            <span className="form-hint">Nenhum plano ativo. Cadastre um na aba Planos primeiro.</span>
          )}
          {plano && (
            <span className="form-hint">
              {formatarMoeda(plano.valor)} por cobrança. {regraPeriodicidade(plano.periodicidade)}
            </span>
          )}
        </div>
        <div className="form-grid form-grid-2">
          <div className="form-field">
            <label className="form-label required" htmlFor="fin-contrato-inicio">Início</label>
            <input id="fin-contrato-inicio" className="form-input" type="date" value={form.dataInicio}
              onChange={mudar("dataInicio")} />
            <span className="form-hint">É também o dia do vencimento.</span>
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="fin-contrato-fim">Término</label>
            <input id="fin-contrato-fim" className="form-input" type="date" min={form.dataInicio || undefined}
              value={form.dataFim} onChange={mudar("dataFim")} />
            <span className="form-hint">Em branco: sem data para acabar.</span>
          </div>
        </div>
        {form.dataInicio && form.dataInicio.slice(0, 7) < hojeIso().slice(0, 7) && (
          <Feedback tipo="alerta"
            mensagem="O início é de um mês passado: as cobranças desde então serão emitidas, já vencidas." />
        )}
        <div className="form-field">
          <label className="form-label" htmlFor="fin-contrato-obs">Observações</label>
          <textarea id="fin-contrato-obs" className="form-textarea" rows={2} maxLength={2000} value={form.obs}
            onChange={mudar("obs")} />
        </div>
        <Feedback tipo="erro" mensagem={erro} />
      </div>
    </Modal>
  );
}
