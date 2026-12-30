import { useState } from "react";
import { api } from "../../services/api";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { BlocoEstado } from "../../components/access/EstadoLista";
import { Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { useLista } from "../../hooks/useLista";
import { formatarMoeda } from "../../utils/moeda";
import { PERIODICIDADES, regraPeriodicidade, rotuloPeriodicidade } from "./periodicidade";
import { Situacao } from "./Situacao";

export function PlanosTab({ onConcluir }) {
  const lista = useLista("/financeiro/planos");
  const [editando, setEditando] = useState(null); // {} = novo
  const [excluindo, setExcluindo] = useState(null);

  const concluir = (mensagem) => {
    setEditando(null);
    setExcluindo(null);
    lista.recarregar();
    onConcluir(mensagem);
  };

  return (
    <>
      <SePermitido perm="FINANCEIRO_GERIR">
        <div className="filter-bar">
          <span className="filter-bar-spacer" />
          <button className="btn btn-brand" onClick={() => setEditando({})}>
            <Icon name="Plus" size={14} /> Novo plano
          </button>
        </div>
      </SePermitido>

      {lista.carregando || lista.erro || lista.itens.length === 0 ? (
        <div className="card">
          <BlocoEstado
            carregando={lista.carregando}
            erro={lista.erro}
            vazio
            icone="Tag"
            tituloVazio="Nenhum plano cadastrado"
            textoVazio="O plano define o valor e de quanto em quanto tempo a escola cobra."
            onTentarNovamente={lista.recarregar}
          />
        </div>
      ) : (
        <div className="perfis-grid">
          {lista.itens.map((p) => (
            <div key={p.id} className="card perfil-card">
              <div className="perfil-card-topo justify-between">
                <div className="perfil-card-titulo">
                  <h2>{p.nome}</h2>
                </div>
                <Situacao valor={p.ativo ? "ativo" : "inativo"} />
              </div>
              <div className="saas-kpi-valor">{formatarMoeda(p.valor)}</div>
              <p className="perfil-card-contagem">{rotuloPeriodicidade(p.periodicidade)}</p>
              <p className="perfil-card-desc">{p.descricao || ""}</p>
              <SePermitido perm="FINANCEIRO_GERIR">
                <div className="perfil-card-rodape gap-2">
                  <button className="btn btn-ghost btn-sm text-danger" onClick={() => setExcluindo(p)}>
                    <Icon name="Trash2" size={13} /> Excluir
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setEditando(p)}>
                    <Icon name="Edit" size={13} /> Editar
                  </button>
                </div>
              </SePermitido>
            </div>
          ))}
        </div>
      )}
      {!lista.carregando && <Pagination {...lista.paginacao} />}

      {editando && <PlanoModal plano={editando} onFechar={() => setEditando(null)} onConcluir={concluir} />}
      {excluindo && <ExcluirModal plano={excluindo} onFechar={() => setExcluindo(null)} onConcluir={concluir} />}
    </>
  );
}

function ExcluirModal({ plano, onFechar, onConcluir }) {
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);

  const confirmar = async () => {
    setProcessando(true);
    setErro("");
    try {
      await api.delete(`/financeiro/planos/${plano.id}`);
      onConcluir(`Plano ${plano.nome} excluído.`);
    } catch (e) {
      setErro(e.message);
      setProcessando(false);
    }
  };

  return (
    <ConfirmarModal aberto titulo="Excluir este plano?" textoConfirmar="Excluir plano" erro={erro}
      processando={processando} onCancelar={onFechar} onConfirmar={confirmar}>
      <p>
        {plano.nome} deixa de aparecer na lista. As cobranças e os contratos encerrados que o usaram continuam
        no histórico.
      </p>
    </ConfirmarModal>
  );
}

function PlanoModal({ plano, onFechar, onConcluir }) {
  const novo = !plano.id;
  const [form, setForm] = useState({
    nome: plano.nome ?? "",
    valor: plano.valor ?? "",
    periodicidade: plano.periodicidade ?? "mensal",
    descricao: plano.descricao ?? "",
    ativo: plano.ativo ?? true,
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const salvar = async () => {
    if (!form.nome.trim() || !(Number(form.valor) > 0)) {
      setErro("Informe o nome e um valor maior que zero.");
      return;
    }
    setErro("");
    setSalvando(true);
    try {
      const corpo = { ...form, valor: Number(form.valor) };
      if (novo) await api.post("/financeiro/planos", corpo);
      else await api.put(`/financeiro/planos/${plano.id}`, corpo);
      onConcluir(novo ? "Plano criado." : "Plano atualizado.");
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  };

  return (
    <Modal isOpen onClose={onFechar} title={novo ? "Novo plano" : "Editar plano"}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar} disabled={salvando}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </>
      }>
      <div className="form-grid">
        <div className="form-field">
          <label className="form-label required" htmlFor="fin-plano-nome">Nome</label>
          <input id="fin-plano-nome" className="form-input" maxLength={120} value={form.nome} onChange={mudar("nome")}
            placeholder="Ex.: Mensalidade integral" />
        </div>
        <div className="form-grid form-grid-2">
          <div className="form-field">
            <label className="form-label required" htmlFor="fin-plano-valor">Valor de cada cobrança (R$)</label>
            <input id="fin-plano-valor" className="form-input" type="number" inputMode="decimal" min="0.01" step="0.01"
              value={form.valor} onChange={mudar("valor")} />
            {!novo && <span className="form-hint">Vale para as próximas cobranças. As já emitidas não mudam.</span>}
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="fin-plano-periodicidade">Periodicidade</label>
            <select id="fin-plano-periodicidade" className="form-select" value={form.periodicidade}
              onChange={mudar("periodicidade")}>
              {Object.entries(PERIODICIDADES).map(([valor, [rotulo]]) => (
                <option key={valor} value={valor}>{rotulo}</option>
              ))}
            </select>
            <span className="form-hint">{regraPeriodicidade(form.periodicidade)}</span>
          </div>
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="fin-plano-descricao">Descrição</label>
          <textarea id="fin-plano-descricao" className="form-textarea" rows={2} maxLength={2000} value={form.descricao}
            onChange={mudar("descricao")} />
        </div>
        <label className="form-checkbox">
          <input type="checkbox" checked={form.ativo}
            onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))} />
          <span>Plano ativo (aceita contratos novos)</span>
        </label>
        <Feedback tipo="erro" mensagem={erro} />
      </div>
    </Modal>
  );
}
