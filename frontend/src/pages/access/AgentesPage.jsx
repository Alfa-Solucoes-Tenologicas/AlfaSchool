import { useCallback, useEffect, useState } from "react";
import { accessApi, carregarEstrutura, comoLista } from "../../services/accessCadastrosApi";
import { Modal } from "../../components/Modal";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Aviso, Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { TokenUnico } from "../../components/access/TokenUnico";
import { formatarDataHora } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const PERM = "ACESSO_EQUIPAMENTOS_GERIR";
const VAZIO = { username: "", unitId: "", descricao: "" };

export function AgentesPage() {
  const [estado, setEstado] = useState({ carregando: true, erro: "", itens: [] });
  const [unidades, setUnidades] = useState([]);
  const [form, setForm] = useState(null);
  const [erros, setErros] = useState({});
  const [erroForm, setErroForm] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [criada, setCriada] = useState(null);
  const [revogar, setRevogar] = useState(null);
  const [revogando, setRevogando] = useState(false);
  const [erroRevogar, setErroRevogar] = useState("");
  const [feedback, setFeedback] = useState(null);

  const carregar = useCallback(() => {
    return accessApi.get("/access/agent-credenciais").then((r) => setEstado({ carregando: false, erro: r.erro, itens: comoLista(r.data) }));
  }, []);

  useEffect(() => {
    carregar();
    carregarEstrutura((mensagem) => setFeedback({ tipo: "erro", mensagem })).then((e) => setUnidades(e.unidades));
  }, [carregar]);

  const nomeUnidade = (id) => (id ? unidades.find((u) => u.id === id)?.nome || "—" : "Todas as unidades");

  const abrir = () => {
    setForm(VAZIO);
    setErros({});
    setErroForm("");
  };

  const criar = async () => {
    const username = form.username.trim();
    if (!username) {
      setErros({ username: "Informe um usuário para o agente." });
      return;
    }
    setSalvando(true);
    setErroForm("");
    const r = await accessApi.post("/access/agent-credenciais", {
      username,
      unitId: form.unitId || null,
      descricao: form.descricao.trim() || null,
    });
    setSalvando(false);
    if (!r.ok) {
      setErroForm(r.erro);
      return;
    }
    setForm(null);
    setCriada(r.data);
    carregar();
  };

  const confirmarRevogacao = async () => {
    setRevogando(true);
    setErroRevogar("");
    const r = await accessApi.delete(`/access/agent-credenciais/${revogar.id}`);
    setRevogando(false);
    if (!r.ok) {
      setErroRevogar(r.erro);
      return;
    }
    setRevogar(null);
    setFeedback({ tipo: "sucesso", mensagem: "Credencial revogada. O agente não consegue mais entrar com ela." });
    carregar();
  };

  const campo = (k) => (e) => {
    setForm((p) => ({ ...p, [k]: e.target.value }));
    if (erros[k]) setErros((p) => ({ ...p, [k]: "" }));
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Agentes Locais</h1>
          <p className="page-subtitle">Credenciais do programa que liga os leitores da escola ao sistema</p>
        </div>
        <SePermitido perm={PERM}>
          <button className="btn btn-brand" onClick={abrir}>
            <Icon name="Plus" size={14} /> Nova credencial
          </button>
        </SePermitido>
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <Aviso tipo="info">
        O agente roda num computador dentro da escola e fala com os leitores pela rede local. Use uma
        credencial por computador: se um for trocado ou perdido, revogue só a dele.
      </Aviso>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Usuário</th>
              <th>Descrição</th>
              <th>Unidade</th>
              <th>Último acesso</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={6}
              carregando={estado.carregando}
              erro={estado.erro}
              vazio={estado.itens.length === 0}
              icone="Network"
              tituloVazio="Nenhuma credencial de agente"
              textoVazio="Crie a primeira para instalar o agente no computador da escola."
              onTentarNovamente={() => {
                setEstado((p) => ({ ...p, carregando: true }));
                carregar();
              }}
            />
            {!estado.carregando && !estado.erro && estado.itens.map((c) => (
              <tr key={c.id}>
                <td className="ac-mono"><strong>{c.username}</strong></td>
                <td className="td-muted">{c.descricao || "—"}</td>
                <td className="td-muted">{nomeUnidade(c.unitId)}</td>
                <td className="td-muted">{c.ultimoLogin ? formatarDataHora(c.ultimoLogin) : "Nunca entrou"}</td>
                <td>
                  <span className={`badge ${c.ativo ? "badge-success" : "badge-secondary"}`}>
                    {c.ativo ? "Ativa" : "Revogada"}
                  </span>
                </td>
                <td>
                  {c.ativo && (
                    <SePermitido perm={PERM}>
                      <button
                        className="btn btn-ghost btn-sm text-danger"
                        onClick={() => {
                          setErroRevogar("");
                          setRevogar(c);
                        }}
                      >
                        <Icon name="XCircle" size={13} /> Revogar
                      </button>
                    </SePermitido>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={!!form}
        onClose={() => setForm(null)}
        title="Nova credencial de agente"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setForm(null)}>Cancelar</button>
            <button className="btn btn-brand" onClick={criar} disabled={salvando}>
              {salvando ? "Criando..." : "Criar credencial"}
            </button>
          </>
        }
      >
        {form && (
          <div className="form-grid">
            <Feedback tipo="erro" mensagem={erroForm} />
            <div className="form-field">
              <label className="form-label required" htmlFor="agente-usuario">Usuário</label>
              <input
                id="agente-usuario"
                className={`form-input ${erros.username ? "error" : ""}`}
                maxLength={60}
                autoComplete="off"
                value={form.username}
                onChange={campo("username")}
                placeholder="Ex.: agente-portaria-1"
              />
              {erros.username ? (
                <span className="form-error">{erros.username}</span>
              ) : (
                <span className="form-hint">O usuário de uma credencial revogada não pode ser usado de novo.</span>
              )}
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="agente-unidade">Unidade</label>
              <select id="agente-unidade" className="form-select" value={form.unitId} onChange={campo("unitId")}>
                <option value="">Todas as unidades</option>
                {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="agente-descricao">Descrição</label>
              <input
                id="agente-descricao"
                className="form-input"
                maxLength={255}
                value={form.descricao}
                onChange={campo("descricao")}
                placeholder="Ex.: computador da recepção"
              />
            </div>
          </div>
        )}
      </Modal>

      <TokenUnico
        aberto={!!criada}
        token={criada?.password || ""}
        titulo="Senha do agente"
        descricao={
          criada
            ? `Na configuração do agente, informe a escola (client id) ${criada.tenantId}, o usuário ${criada.username} e esta senha.`
            : ""
        }
        onFechar={() => setCriada(null)}
      />

      <ConfirmarModal
        aberto={!!revogar}
        titulo="Revogar credencial"
        textoConfirmar="Revogar"
        processando={revogando}
        erro={erroRevogar}
        onConfirmar={confirmarRevogacao}
        onCancelar={() => setRevogar(null)}
      >
        O agente <strong>{revogar?.username}</strong> não consegue mais entrar; a sessão que já
        estiver aberta vale até expirar. Enquanto não houver outra credencial
        configurada no computador da escola, os leitores ligados a ele deixam de sincronizar. Não dá para
        reativar: será preciso criar outra.
      </ConfirmarModal>
    </div>
  );
}
