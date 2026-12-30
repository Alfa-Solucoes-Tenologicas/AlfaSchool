import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { Icon } from "../components/Icon";
import { Feedback } from "../components/access/Feedback";
import { formatarMoeda } from "../utils/moeda";
import { CobrancasTab } from "./financeiro/CobrancasTab";
import { ContratosTab } from "./financeiro/ContratosTab";
import { PlanosTab } from "./financeiro/PlanosTab";
import "../styles/accessCadastros.css";

const ABAS = [
  ["cobrancas", "Cobranças", CobrancasTab],
  ["contratos", "Contratos", ContratosTab],
  ["planos", "Planos", PlanosTab],
];

const plural = (n) => `${n} ${n === 1 ? "cobrança" : "cobranças"}`;

export function FinanceiroPage() {
  const [aba, setAba] = useState("cobrancas");
  const [resumo, setResumo] = useState(null);
  const [erroResumo, setErroResumo] = useState("");
  const [versao, setVersao] = useState(0);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let atual = true;
    api
      .get("/financeiro/resumo")
      .then((d) => {
        if (!atual) return;
        setResumo(d);
        setErroResumo("");
      })
      .catch((e) => atual && setErroResumo(e.message));
    return () => {
      atual = false;
    };
  }, [versao]);

  /** Toda ação que muda dinheiro atualiza os totais do topo. */
  const aoConcluir = useCallback((mensagem) => {
    setFeedback({ tipo: "sucesso", mensagem });
    setVersao((v) => v + 1);
  }, []);

  const Conteudo = ABAS.find(([chave]) => chave === aba)[2];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Financeiro</h1>
          <p className="page-subtitle">Planos, contratos e cobranças dos alunos</p>
        </div>
      </div>

      {erroResumo ? (
        <div className="flex items-center gap-2">
          <Feedback tipo="erro" mensagem={`Não foi possível carregar os totais: ${erroResumo}`} />
          <button className="btn btn-secondary btn-sm" onClick={() => setVersao((v) => v + 1)}>
            <Icon name="RefreshCw" size={13} /> Tentar novamente
          </button>
        </div>
      ) : (
        <div className="saas-kpi-grid">
          <Total rotulo="Vencido" tom="danger" icone="AlertTriangle" carregando={!resumo}
            valor={resumo?.vencido} nota={plural(resumo?.quantidadeVencida)} />
          <Total rotulo="A vencer" tom="warning" icone="Clock" carregando={!resumo}
            valor={resumo?.aVencer} nota={plural(resumo?.quantidadeAVencer)} />
          <Total rotulo="Recebido no mês" tom="success" icone="CheckCircle" carregando={!resumo}
            valor={resumo?.recebidoNoMes} nota={plural(resumo?.quantidadeRecebidaNoMes)} />
        </div>
      )}

      <Feedback tipo={feedback?.tipo} mensagem={feedback?.mensagem} onFechar={() => setFeedback(null)} />

      <div className="tabs-header" role="tablist" aria-label="Seções do financeiro">
        {ABAS.map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={aba === chave}
            className={`tab-btn ${aba === chave ? "active" : ""}`}
            onClick={() => {
              setAba(chave);
              setFeedback(null);
            }}
          >
            {rotulo}
          </button>
        ))}
      </div>

      <Conteudo onConcluir={aoConcluir} />
    </div>
  );
}

function Total({ rotulo, valor, nota, icone, tom, carregando }) {
  return (
    <div className="saas-kpi">
      <div className={`saas-kpi-icone ${tom}`}>
        <Icon name={icone} size={20} />
      </div>
      <div>
        {carregando ? (
          <div className="skeleton skeleton-text" style={{ width: 110 }} />
        ) : (
          <div className="saas-kpi-valor">{formatarMoeda(valor)}</div>
        )}
        <div className="saas-kpi-label">
          {rotulo}
          {!carregando && ` · ${nota}`}
        </div>
      </div>
    </div>
  );
}
