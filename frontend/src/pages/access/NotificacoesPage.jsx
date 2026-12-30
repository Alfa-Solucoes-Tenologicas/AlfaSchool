import { useCallback, useEffect, useState } from "react";
import { accessApi, comoLista } from "../../services/accessCadastrosApi";
import { useLista, useTextoAtrasado } from "../../hooks/useLista";
import { usePermissao } from "../../hooks/usePermissao";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { BlocoEstado, LinhasEstado } from "../../components/access/EstadoLista";
import { Aviso, Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { SeletorBusca } from "../../components/access/SeletorBusca";
import { SwitchCampo } from "../../components/access/SwitchCampo";
import { CANAIS, EVENTOS, situacaoDoEnvio } from "../../utils/notificacao";
import { formatarData, formatarDataHora, formatarHora, hojeIso, isoComDiferencaDeDias } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const PERM = "NOTIFICACOES_CONFIGURAR";
const ABAS = [["historico", "Histórico"], ["canais", "Canais"], ["modelos", "Modelos"], ["preferencias", "Preferências"]];
const STATUS = [
  ["PENDENTE", "Na fila"], ["ENVIADO", "Enviado"], ["FALHOU", "Falhou"], ["EXPIRADO", "Expirou na fila"], ["CANCELADO", "Cancelado"],
];

/**
 * O servidor devolve o envio ainda na fila: quem fala com o provedor é outra
 * tarefa. Consulta por alguns segundos para mostrar o que aconteceu de fato.
 */
async function resultadoDoEnvio(envio) {
  let atual = envio;
  for (let i = 0; i < 8 && ["PENDENTE", "ENVIANDO"].includes(atual?.status) && !atual.erro; i++) {
    await new Promise((ok) => setTimeout(ok, 1000));
    const r = await accessApi.get(`/access/notificacoes/historico/${envio.id}`);
    if (!r.ok) break;
    atual = r.data;
  }
  if (atual.simulado) return { tipo: "alerta", mensagem: "Canal em modo simulado: ficou só no registro do sistema, não chegou a ninguém." };
  if (atual.status === "ENVIADO") return { tipo: "sucesso", mensagem: "O provedor aceitou o envio." };
  if (atual.erro) return { tipo: "erro", mensagem: `O provedor recusou: ${atual.erro}` };
  return { tipo: "info", mensagem: "O aviso está na fila. Acompanhe a situação no histórico." };
}

const ehTeste = (n) => (n.chaveIdempotencia || "").startsWith("TESTE:");

export function NotificacoesPage() {
  const { pode } = usePermissao();
  const configura = pode(PERM);
  const [aba, setAba] = useState("historico");
  const [canais, setCanais] = useState({ carregando: true, erro: "", itens: [] });
  const [teste, setTeste] = useState(false);
  const [versao, setVersao] = useState(0);
  const [feedback, setFeedback] = useState(null);

  const carregarCanais = useCallback(() => {
    return accessApi.get("/access/notificacoes/canais").then((r) => setCanais({ carregando: false, erro: r.erro, itens: comoLista(r.data) }));
  }, []);

  useEffect(() => {
    carregarCanais();
  }, [carregarCanais]);

  const simulados = canais.itens.filter((c) => c.simulado);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Notificações</h1>
          <p className="page-subtitle">Avisos automáticos para as famílias por e-mail e WhatsApp</p>
        </div>
        {configura && (
          <button className="btn btn-brand" onClick={() => setTeste(true)}>
            <Icon name="Zap" size={14} /> Enviar teste
          </button>
        )}
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />
      {canais.erro && <Feedback tipo="erro" mensagem={`Não foi possível conferir os canais: ${canais.erro}`} />}

      {simulados.length > 0 && (
        <Aviso tipo="alerta" titulo={`${simulados.map((c) => CANAIS[c.canal] || c.canal).join(" e ")} em modo simulado`}>
          As mensagens deste modo ficam só no registro do sistema e <strong>não chegam à família</strong>.
          {simulados.map((c) => <div key={c.canal}>{CANAIS[c.canal] || c.canal}: {c.motivoSimulacao}</div>)}
        </Aviso>
      )}

      <div className="tabs-header mb-4" role="tablist" aria-label="Notificações" style={{ overflowX: "auto" }}>
        {ABAS.map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={aba === chave}
            className={`tab-btn ${aba === chave ? "active" : ""}`}
            style={{ whiteSpace: "nowrap" }}
            onClick={() => setAba(chave)}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba !== "historico" && !configura && (
        <Aviso tipo="info" icone="Lock">Seu perfil pode consultar os envios, mas não mudar esta configuração.</Aviso>
      )}

      {aba === "historico" && <Historico key={versao} configura={configura} avisar={setFeedback} />}
      {aba === "canais" && <Canais canais={canais} configura={configura} avisar={setFeedback} recarregar={carregarCanais} />}
      {aba === "modelos" && configura && <Modelos avisar={setFeedback} />}
      {aba === "preferencias" && <Preferencias configura={configura} avisar={setFeedback} />}

      {teste && (
        <TesteModal
          canais={canais.itens}
          onFechar={() => setTeste(false)}
          onEnviado={() => setVersao((v) => v + 1)}
        />
      )}
    </div>
  );
}

/* ------------------------------ Histórico ------------------------------ */

const inicioDoDia = (data) => (data ? new Date(`${data}T00:00:00-03:00`).toISOString() : "");
const fimDoDia = (data) => (data ? new Date(`${data}T23:59:59-03:00`).toISOString() : "");

function Historico({ configura, avisar }) {
  const [canal, setCanal] = useState("");
  const [evento, setEvento] = useState("");
  const [status, setStatus] = useState("");
  const [destino, setDestino] = useState("");
  const [inicio, setInicio] = useState(isoComDiferencaDeDias(-7));
  const [fim, setFim] = useState(hojeIso());
  const [ver, setVer] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const lista = useLista("/access/notificacoes/historico", {
    canal, evento, status, destino: useTextoAtrasado(destino), inicio: inicioDoDia(inicio), fim: fimDoDia(fim),
  });

  const reenviar = async (envio) => {
    setOcupado(envio.id);
    const r = await accessApi.post(`/access/notificacoes/historico/${envio.id}/reenviar`, {});
    avisar(r.ok ? await resultadoDoEnvio(r.data) : { tipo: "erro", mensagem: r.erro });
    setOcupado("");
    if (!r.ok) return;
    setVer(null);
    lista.recarregar();
  };

  return (
    <>
      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field">
              <label className="form-label" htmlFor="nh-inicio">De</label>
              <input id="nh-inicio" className="form-input" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="nh-fim">Até</label>
              <input id="nh-fim" className="form-input" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
            <Escolha id="nh-canal" rotulo="Canal" valor={canal} onMudar={setCanal} opcoes={Object.entries(CANAIS)} />
            <Escolha id="nh-evento" rotulo="Aviso" valor={evento} onMudar={setEvento} opcoes={Object.entries(EVENTOS)} />
            <Escolha id="nh-status" rotulo="Situação" valor={status} onMudar={setStatus} opcoes={STATUS} />
            <div className="form-field" style={{ flex: "1 1 180px" }}>
              <label className="form-label" htmlFor="nh-destino">Destino</label>
              <input id="nh-destino" className="form-input" type="search" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="E-mail ou telefone" />
            </div>
          </div>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr><th>Quando</th><th>Aviso</th><th>Aluno</th><th>Destino</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={6}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="Bell"
              tituloVazio="Nenhum aviso no período"
              textoVazio="Os avisos aparecem aqui quando alguém passa na portaria ou retira um aluno."
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((n) => {
              const s = situacaoDoEnvio(n);
              return (
                <tr key={n.id}>
                  <td className="ac-mono">
                    {formatarHora(n.createdAt)}
                    <div className="ac-meta">{formatarData(n.createdAt)}</div>
                  </td>
                  <td>{ehTeste(n) ? "Teste de canal" : EVENTOS[n.evento] || n.evento}</td>
                  <td className="td-muted">{n.alunoNome || "—"}</td>
                  <td className="td-muted" style={{ overflowWrap: "anywhere" }}>
                    {n.destino}
                    <div className="ac-meta">{CANAIS[n.canal] || n.canal}</div>
                  </td>
                  <td><span className={`badge ${s.classe}`}>{s.label}</span></td>
                  <td>
                    <div className="ac-linha-acoes">
                      <button className="btn btn-ghost btn-sm" onClick={() => setVer(n)}><Icon name="Eye" size={13} /> Ver</button>
                      {configura && n.reenviavel && (
                        <button className="btn btn-secondary btn-sm" disabled={ocupado === n.id} onClick={() => reenviar(n)}>
                          <Icon name="RefreshCw" size={13} /> {ocupado === n.id ? "Enviando..." : "Reenviar"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      <Modal
        isOpen={!!ver}
        onClose={() => setVer(null)}
        title="Aviso enviado"
        footer={<button className="btn btn-secondary" onClick={() => setVer(null)}>Fechar</button>}
      >
        {ver && (
          <div className="form-grid">
            <div className="ac-kv">
              <Dado rotulo="Situação" valor={situacaoDoEnvio(ver).label} />
              <Dado rotulo="Canal" valor={CANAIS[ver.canal] || ver.canal} />
              <Dado rotulo="Destino" valor={ver.destino} />
              <Dado rotulo="Tentativas" valor={ver.tentativas ?? 0} />
              <Dado rotulo="Criado em" valor={formatarDataHora(ver.createdAt)} />
              {ver.enviadoEm && <Dado rotulo={ver.simulado ? "Registrado em" : "Enviado em"} valor={formatarDataHora(ver.enviadoEm)} />}
            </div>
            {ver.erro && <Aviso tipo="erro" titulo="O que o provedor respondeu">{ver.erro}</Aviso>}
            <div className="ac-subcard">
              {ver.assunto && <strong>{ver.assunto}</strong>}
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{ver.corpo}</p>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

/* -------------------------------- Canais ------------------------------- */

function lerJson(texto) {
  try {
    return JSON.parse(texto || "{}") || {};
  } catch {
    return {};
  }
}

function Canais({ canais, configura, avisar, recarregar }) {
  const [configs, setConfigs] = useState({ carregando: configura, erro: "", itens: [] });
  const [editar, setEditar] = useState(null);
  const [remover, setRemover] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [erroRemover, setErroRemover] = useState("");

  const carregar = useCallback(() => {
    if (!configura) return undefined;
    return accessApi.get("/access/notificacoes/configs").then((r) => setConfigs({ carregando: false, erro: r.erro, itens: comoLista(r.data) }));
  }, [configura]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const confirmarRemocao = async () => {
    setProcessando(true);
    setErroRemover("");
    const r = await accessApi.delete(`/access/notificacoes/configs/${remover.id}`);
    setProcessando(false);
    if (!r.ok) {
      setErroRemover(r.erro);
      return;
    }
    setRemover(null);
    avisar({ tipo: "sucesso", mensagem: "Configuração removida. O canal voltou ao modo simulado." });
    carregar();
    recarregar();
  };

  if (canais.carregando || canais.erro || configs.carregando || configs.erro) {
    return (
      <BlocoEstado
        carregando={canais.carregando || configs.carregando}
        erro={canais.erro || configs.erro}
        onTentarNovamente={() => {
          carregar();
          recarregar();
        }}
      />
    );
  }

  return (
    <>
      <div className="form-grid form-grid-2">
        {canais.itens.map((c) => {
          const config = configs.itens.find((x) => x.canal === c.canal);
          return (
            <section className="card" key={c.canal}>
              <div className="card-body">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <strong>{CANAIS[c.canal] || c.canal}</strong>
                  <span className={`badge ${c.simulado ? "badge-warning" : c.ativo ? "badge-success" : "badge-secondary"}`}>
                    {c.simulado ? "Simulado" : c.ativo ? "Enviando de verdade" : "Desligado"}
                  </span>
                </div>
                {c.simulado && <p className="ac-meta">{c.motivoSimulacao}</p>}
                {config ? (
                  <div className="ac-kv mt-3">
                    <Dado rotulo="Remetente" valor={config.remetente} />
                    <Dado rotulo="Limite por dia" valor={config.limiteDiario || "Sem limite"} />
                    <Dado rotulo={c.canal === "EMAIL" ? "Senha" : "Token"} valor={config.segredoConfigurado ? "Guardada" : "Não informada"} />
                  </div>
                ) : (
                  configura && <p className="ac-meta mt-2">Sem configuração.</p>
                )}
                {configura && (
                  <div className="ac-linha-acoes mt-3">
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditar({ canal: c.canal, config })}>
                      <Icon name="Settings" size={13} /> {config ? "Editar" : "Configurar"}
                    </button>
                    {config && (
                      <button
                        className="btn btn-ghost btn-sm text-danger"
                        onClick={() => {
                          setErroRemover("");
                          setRemover(config);
                        }}
                      >
                        <Icon name="Trash" size={13} /> Remover
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {editar && (
        <CanalModal
          canal={editar.canal}
          config={editar.config}
          onFechar={() => setEditar(null)}
          onSalvo={() => {
            setEditar(null);
            avisar({ tipo: "sucesso", mensagem: "Canal salvo. Envie um teste para confirmar." });
            carregar();
            recarregar();
          }}
        />
      )}

      <ConfirmarModal
        aberto={!!remover}
        titulo="Remover configuração"
        textoConfirmar="Remover"
        processando={processando}
        erro={erroRemover}
        onConfirmar={confirmarRemocao}
        onCancelar={() => setRemover(null)}
      >
        Os avisos por {CANAIS[remover?.canal]} deixam de chegar às famílias. A credencial guardada é apagada.
      </ConfirmarModal>
    </>
  );
}

function CanalModal({ canal, config, onFechar, onSalvo }) {
  const email = canal === "EMAIL";
  const [extra] = useState(() => lerJson(config?.configJson));
  const [form, setForm] = useState({
    remetente: config?.remetente || "",
    host: extra.host || "",
    porta: String(extra.porta ?? 587),
    usuario: extra.usuario || "",
    seguranca: extra.ssl === true || extra.ssl === "true" ? "ssl" : "starttls",
    segredo: "",
    limiteDiario: config ? config.limiteDiario || "" : 1000,
    ativo: config ? config.ativo : true,
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (k) => (e) => {
    setForm((p) => ({ ...p, [k]: e.target.value }));
    if (erros[k]) setErros((p) => ({ ...p, [k]: "" }));
  };

  const salvar = async () => {
    const e = {};
    if (!form.remetente.trim()) e.remetente = email ? "Informe o e-mail que aparece como remetente." : "Informe o id do número.";
    if (email && !form.host.trim()) e.host = "Informe o servidor de saída.";
    const porta = Number(form.porta);
    if (email && !(porta >= 1 && porta <= 65535)) e.porta = "Porta entre 1 e 65535.";
    if (!config?.segredoConfigurado && !form.segredo && !(email && !form.usuario.trim()))
      e.segredo = email ? "Informe a senha." : "Informe o token.";
    if (form.limiteDiario !== "" && Number(form.limiteDiario) < 0) e.limiteDiario = "Use zero ou mais.";
    setErros(e);
    if (Object.keys(e).length > 0) return;

    setSalvando(true);
    setErro("");
    const corpo = {
      canal,
      provider: email ? "smtp" : "META_CLOUD",
      remetente: form.remetente.trim(),
      configJson: email
        ? JSON.stringify({
            ...extra,
            host: form.host.trim(),
            porta,
            usuario: form.usuario.trim(),
            starttls: form.seguranca === "starttls",
            ssl: form.seguranca === "ssl",
          })
        : config?.configJson ?? null,
      // Em branco mantém a guardada: a tela nunca recebe a credencial de volta.
      segredo: form.segredo || null,
      limiteDiario: Number(form.limiteDiario) || 0, // zero = sem limite
      ativo: form.ativo,
    };
    const r = config
      ? await accessApi.put(`/access/notificacoes/configs/${config.id}`, corpo)
      : await accessApi.post("/access/notificacoes/configs", corpo);
    setSalvando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    onSalvo();
  };

  return (
    <Modal
      isOpen
      onClose={onFechar}
      title={`Canal de ${CANAIS[canal]}`}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }
    >
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />
        <Texto
          id="canal-remetente"
          rotulo={email ? "E-mail do remetente" : "Id do número (phone number id)"}
          dica={email ? "" : "Está no painel da Meta, na página do WhatsApp Business."}
          valor={form.remetente}
          onMudar={mudar("remetente")}
          erro={erros.remetente}
          max={160}
          obrigatorio
        />
        {email && (
          <>
            <div className="form-grid-2">
              <Texto id="canal-host" rotulo="Servidor de saída (SMTP)" valor={form.host} onMudar={mudar("host")} erro={erros.host} obrigatorio />
              <Texto id="canal-porta" rotulo="Porta" tipo="number" valor={form.porta} onMudar={mudar("porta")} erro={erros.porta} obrigatorio />
            </div>
            <div className="form-grid-2">
              <Texto id="canal-usuario" rotulo="Usuário" valor={form.usuario} onMudar={mudar("usuario")} autoComplete="off" />
              <div className="form-field">
                <label className="form-label" htmlFor="canal-seg">Segurança</label>
                <select id="canal-seg" className="form-select" value={form.seguranca} onChange={mudar("seguranca")}>
                  <option value="starttls">STARTTLS (porta 587)</option>
                  <option value="ssl">SSL (porta 465)</option>
                </select>
              </div>
            </div>
          </>
        )}
        <Texto
          id="canal-segredo"
          rotulo={email ? "Senha" : "Token de acesso"}
          tipo="password"
          autoComplete="new-password"
          valor={form.segredo}
          onMudar={mudar("segredo")}
          erro={erros.segredo}
          dica={config?.segredoConfigurado ? "Já existe uma guardada. Preencha só para trocar." : "Guardada cifrada. Não aparece de novo depois de salvar."}
        />
        <Texto id="canal-limite" rotulo="Limite de envios por dia" tipo="number" valor={form.limiteDiario} onMudar={mudar("limiteDiario")} erro={erros.limiteDiario} dica="Em branco, sem limite." />
        <SwitchCampo
          id="canal-ativo"
          rotulo="Canal ligado"
          descricao="Desligado, os avisos não saem por este canal."
          checked={form.ativo}
          onChange={(ativo) => setForm((p) => ({ ...p, ativo }))}
        />
      </div>
    </Modal>
  );
}

/* ------------------------------- Modelos ------------------------------- */

const VARIAVEIS = [
  ["aluno", "nome do aluno"], ["hora", "hora do fato"], ["data", "data do fato"], ["responsavel", "nome de quem recebe"],
  ["pessoa", "quem veio buscar (retirada)"], ["motivo", "motivo, quando houver"], ["ordemChegada", "posição na fila (retirada)"],
  ["tipo", "tipo da ocorrência"], ["gravidade", "gravidade da ocorrência"], ["descricao", "descrição da ocorrência"],
];
const MODELO_VAZIO = { evento: "ENTRADA_CONFIRMADA", canal: "EMAIL", assunto: "", corpo: "", templateExterno: "", ativo: true };

function Modelos({ avisar }) {
  const [estado, setEstado] = useState({ carregando: true, erro: "", itens: [] });
  const [editar, setEditar] = useState(null);
  const [remover, setRemover] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [erroRemover, setErroRemover] = useState("");

  const carregar = useCallback(() => {
    return accessApi.get("/access/notificacoes/templates").then((r) => setEstado({ carregando: false, erro: r.erro, itens: comoLista(r.data) }));
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const confirmarRemocao = async () => {
    setProcessando(true);
    setErroRemover("");
    const r = await accessApi.delete(`/access/notificacoes/templates/${remover.id}`);
    setProcessando(false);
    if (!r.ok) {
      setErroRemover(r.erro);
      return;
    }
    setRemover(null);
    avisar({ tipo: "sucesso", mensagem: "Modelo removido. O aviso volta a usar o texto padrão." });
    carregar();
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-4" style={{ flexWrap: "wrap" }}>
        <p className="ac-meta" style={{ flex: "1 1 260px" }}>Aviso sem modelo próprio usa o texto padrão do sistema.</p>
        <button className="btn btn-brand" onClick={() => setEditar(MODELO_VAZIO)}><Icon name="Plus" size={14} /> Novo modelo</button>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead><tr><th>Aviso</th><th>Canal</th><th>Texto</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            <LinhasEstado
              colSpan={5}
              carregando={estado.carregando}
              erro={estado.erro}
              vazio={estado.itens.length === 0}
              icone="FileText"
              tituloVazio="Nenhum modelo próprio"
              textoVazio="Todos os avisos usam o texto padrão."
              onTentarNovamente={carregar}
            />
            {!estado.carregando && !estado.erro && estado.itens.map((t) => (
              <tr key={t.id}>
                <td><strong>{EVENTOS[t.evento] || t.evento}</strong></td>
                <td className="td-muted">{CANAIS[t.canal] || t.canal}</td>
                <td className="td-muted">
                  {t.assunto && <div>{t.assunto}</div>}
                  <div className="ac-meta">{t.corpo.length > 90 ? `${t.corpo.slice(0, 90)}...` : t.corpo}</div>
                </td>
                <td><span className={`badge ${t.ativo ? "badge-success" : "badge-secondary"}`}>{t.ativo ? "Em uso" : "Desligado"}</span></td>
                <td>
                  <div className="ac-linha-acoes">
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditar(t)}><Icon name="Edit" size={13} /> Editar</button>
                    <button
                      className="btn btn-ghost btn-sm text-danger"
                      aria-label="Remover modelo"
                      title="Remover modelo"
                      onClick={() => {
                        setErroRemover("");
                        setRemover(t);
                      }}
                    >
                      <Icon name="Trash" size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editar && (
        <ModeloModal
          modelo={editar}
          onFechar={() => setEditar(null)}
          onSalvo={() => {
            setEditar(null);
            avisar({ tipo: "sucesso", mensagem: "Modelo salvo." });
            carregar();
          }}
        />
      )}

      <ConfirmarModal
        aberto={!!remover}
        titulo="Remover modelo"
        textoConfirmar="Remover"
        processando={processando}
        erro={erroRemover}
        onConfirmar={confirmarRemocao}
        onCancelar={() => setRemover(null)}
      >
        O aviso {EVENTOS[remover?.evento]} por {CANAIS[remover?.canal]} volta a usar o texto padrão.
      </ConfirmarModal>
    </>
  );
}

function ModeloModal({ modelo, onFechar, onSalvo }) {
  const [form, setForm] = useState({
    ...modelo,
    assunto: modelo.assunto || "",
    templateExterno: modelo.templateExterno || "",
  });
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [previa, setPrevia] = useState(null);
  const [vendo, setVendo] = useState(false);

  const mudar = (k) => (e) => {
    setForm((p) => ({ ...p, [k]: e.target.value }));
    setPrevia(null);
    if (erros[k]) setErros((p) => ({ ...p, [k]: "" }));
  };

  const preVisualizar = async () => {
    setVendo(true);
    setErro("");
    const r = await accessApi.post("/access/notificacoes/templates/preview", {
      evento: form.evento,
      canal: form.canal,
      assunto: form.assunto || null,
      corpo: form.corpo || null,
    });
    setVendo(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    setPrevia(r.data);
  };

  const salvar = async () => {
    const e = {};
    if (!form.corpo.trim()) e.corpo = "Escreva o texto do aviso.";
    if (form.canal === "EMAIL" && !form.assunto.trim()) e.assunto = "Informe o assunto do e-mail.";
    setErros(e);
    if (Object.keys(e).length > 0) return;
    setSalvando(true);
    setErro("");
    const corpo = {
      evento: form.evento,
      canal: form.canal,
      assunto: form.canal === "EMAIL" ? form.assunto.trim() : null,
      corpo: form.corpo,
      templateExterno: form.canal === "WHATSAPP" ? form.templateExterno.trim() || null : null,
      ativo: form.ativo,
    };
    const r = modelo.id
      ? await accessApi.put(`/access/notificacoes/templates/${modelo.id}`, corpo)
      : await accessApi.post("/access/notificacoes/templates", corpo);
    setSalvando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    onSalvo();
  };

  return (
    <Modal
      isOpen
      onClose={onFechar}
      title={modelo.id ? "Editar modelo" : "Novo modelo"}
      size="lg"
      footer={
        <>
          <button className="btn btn-secondary" onClick={preVisualizar} disabled={vendo}>
            <Icon name="Eye" size={14} /> {vendo ? "Gerando..." : "Pré-visualizar"}
          </button>
          <button className="btn btn-secondary" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
        </>
      }
    >
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />
        <div className="form-grid-2">
          <Escolha id="mod-evento" rotulo="Aviso" valor={form.evento} onMudar={(v) => mudar("evento")({ target: { value: v } })} opcoes={Object.entries(EVENTOS)} semTodos />
          <Escolha id="mod-canal" rotulo="Canal" valor={form.canal} onMudar={(v) => mudar("canal")({ target: { value: v } })} opcoes={Object.entries(CANAIS)} semTodos />
        </div>
        {form.canal === "EMAIL" ? (
          <Texto id="mod-assunto" rotulo="Assunto" valor={form.assunto} onMudar={mudar("assunto")} erro={erros.assunto} max={255} obrigatorio />
        ) : (
          <Texto
            id="mod-externo"
            rotulo="Nome do modelo aprovado na Meta"
            valor={form.templateExterno}
            onMudar={mudar("templateExterno")}
            max={120}
            dica="O WhatsApp oficial só entrega aviso com modelo aprovado. Sem ele, o envio real falha."
          />
        )}
        <div className="form-field">
          <label className="form-label required" htmlFor="mod-corpo">Texto</label>
          <textarea id="mod-corpo" className={`form-textarea ${erros.corpo ? "error" : ""}`} rows={5} value={form.corpo} onChange={mudar("corpo")} />
          {erros.corpo && <span className="form-error">{erros.corpo}</span>}
        </div>
        <div className="form-field">
          <span className="form-label">Inserir no texto</span>
          <div className="ac-linha-acoes">
            {VARIAVEIS.map(([v, ajuda]) => (
              <button
                key={v}
                type="button"
                className="btn btn-secondary btn-xs"
                title={ajuda}
                onClick={() => {
                  setPrevia(null);
                  setForm((p) => ({ ...p, corpo: `${p.corpo}{{${v}}}` }));
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <span className="form-hint">Foto e dado biométrico não podem ir em aviso automático.</span>
        </div>
        <SwitchCampo id="mod-ativo" rotulo="Modelo em uso" descricao="Desligado, o aviso usa o texto padrão." checked={form.ativo} onChange={(ativo) => setForm((p) => ({ ...p, ativo }))} />
        {previa && (
          <div className="ac-subcard">
            <div className="ac-subcard-titulo"><Icon name="Eye" size={14} /> Como a família recebe (dados de exemplo)</div>
            {previa.usouTemplatePadrao && <p className="ac-meta">Texto em branco: este é o padrão do sistema.</p>}
            {form.canal === "EMAIL" && previa.assunto && <strong>{previa.assunto}</strong>}
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{previa.corpo}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ----------------------------- Preferências ---------------------------- */

function Preferencias({ configura, avisar }) {
  const { pode } = usePermissao();
  const [responsavel, setResponsavel] = useState(null);
  const [resposta, setResposta] = useState(null);
  const [nova, setNova] = useState(null);
  const [erroNova, setErroNova] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [remover, setRemover] = useState(null);
  const [erroRemover, setErroRemover] = useState("");

  const id = responsavel?.id;
  const carregar = useCallback(() => {
    if (!id) return undefined;
    return accessApi.get(`/access/notificacoes/preferencias/titular/${id}`).then((r) => setResposta({ id, ...r }));
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const atual = resposta?.id === id ? resposta : null;
  const itens = comoLista(atual?.data);

  const alternar = async (p) => {
    const r = await accessApi.patch(`/access/notificacoes/preferencias/${p.id}?habilitado=${!p.habilitado}`);
    if (!r.ok) avisar({ tipo: "erro", mensagem: r.erro });
    carregar();
  };

  const destinoPadrao = (canal) => (canal === "EMAIL" ? responsavel?.email : responsavel?.whatsapp || responsavel?.telefone) || "";

  const salvar = async () => {
    if (!nova.destino.trim()) {
      setErroNova(nova.canal === "EMAIL" ? "Informe o e-mail." : "Informe o telefone com DDD.");
      return;
    }
    setSalvando(true);
    setErroNova("");
    const r = await accessApi.post("/access/notificacoes/preferencias", {
      titularTipo: "RESPONSAVEL",
      titularId: id,
      canal: nova.canal,
      evento: nova.evento || null,
      destino: nova.destino.trim(),
      habilitado: nova.habilitado,
    });
    setSalvando(false);
    if (!r.ok) {
      setErroNova(r.erro);
      return;
    }
    setNova(null);
    avisar({ tipo: "sucesso", mensagem: "Preferência salva." });
    carregar();
  };

  const confirmarRemocao = async () => {
    setSalvando(true);
    setErroRemover("");
    const r = await accessApi.delete(`/access/notificacoes/preferencias/${remover.id}`);
    setSalvando(false);
    if (!r.ok) {
      setErroRemover(r.erro);
      return;
    }
    setRemover(null);
    carregar();
  };

  if (!pode("RESPONSAVEIS_VER")) {
    return <Aviso tipo="info" icone="Lock">Seu perfil não consulta o cadastro de responsáveis.</Aviso>;
  }

  return (
    <>
      <div className="card mb-4">
        <div className="card-body">
          <div className="form-field">
            <label className="form-label" htmlFor="pref-resp">Responsável</label>
            <SeletorBusca
              id="pref-resp"
              caminho="/responsaveis"
              escolhido={responsavel}
              onEscolher={setResponsavel}
              detalhe={(r) => r.email || r.telefone || ""}
              placeholder="Digite o nome"
              vazio="Nenhum responsável encontrado."
            />
          </div>
        </div>
      </div>

      {!responsavel ? (
        <BlocoEstado vazio icone="Bell" tituloVazio="Escolha um responsável" textoVazio="As preferências de aviso dele aparecem aqui." />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 mb-4" style={{ flexWrap: "wrap" }}>
            <p className="ac-meta" style={{ flex: "1 1 260px" }}>
              A escolha para um aviso específico vale mais do que a escolha para todos.
            </p>
            {configura && (
              <button
                className="btn btn-brand"
                onClick={() => {
                  setErroNova("");
                  setNova({ canal: "EMAIL", evento: "", destino: destinoPadrao("EMAIL"), habilitado: true });
                }}
              >
                <Icon name="Plus" size={14} /> Nova preferência
              </button>
            )}
          </div>
          <div className="table-wrapper">
            <table className="data-table">
              <thead><tr><th>Aviso</th><th>Canal</th><th>Destino</th><th>Recebe</th><th></th></tr></thead>
              <tbody>
                <LinhasEstado
                  colSpan={5}
                  carregando={!atual}
                  erro={atual?.erro}
                  vazio={itens.length === 0}
                  icone="Bell"
                  tituloVazio="Nenhuma preferência registrada"
                  textoVazio="Sem preferência ligada, este responsável não deu aceite para receber avisos."
                  onTentarNovamente={carregar}
                />
                {atual?.ok && itens.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.evento ? EVENTOS[p.evento] || p.evento : "Todos os avisos"}</strong></td>
                    <td className="td-muted">{CANAIS[p.canal] || p.canal}</td>
                    <td className="td-muted" style={{ overflowWrap: "anywhere" }}>{p.destino}</td>
                    <td>
                      <span className={`badge ${p.podeReceber ? "badge-success" : "badge-secondary"}`}>{p.podeReceber ? "Sim" : "Não"}</span>
                      <div className="ac-meta">
                        {p.podeReceber && p.optInEm ? `aceite em ${formatarDataHora(p.optInEm)}` : p.optOutEm ? `recusa em ${formatarDataHora(p.optOutEm)}` : ""}
                      </div>
                    </td>
                    <td>
                      {configura && (
                        <div className="ac-linha-acoes">
                          <button className="btn btn-secondary btn-sm" onClick={() => alternar(p)}>{p.habilitado ? "Desligar" : "Ligar"}</button>
                          <button
                            className="btn btn-ghost btn-sm text-danger"
                            aria-label="Remover preferência"
                            title="Remover preferência"
                            onClick={() => {
                              setErroRemover("");
                              setRemover(p);
                            }}
                          >
                            <Icon name="Trash" size={13} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        isOpen={!!nova}
        onClose={() => setNova(null)}
        title="Nova preferência"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setNova(null)}>Cancelar</button>
            <button className="btn btn-brand" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
          </>
        }
      >
        {nova && (
          <div className="form-grid">
            <Feedback tipo="erro" mensagem={erroNova} />
            <Escolha
              id="pref-canal"
              rotulo="Canal"
              valor={nova.canal}
              onMudar={(canal) => setNova((p) => ({ ...p, canal, destino: destinoPadrao(canal) }))}
              opcoes={Object.entries(CANAIS)}
              semTodos
            />
            <Escolha id="pref-evento" rotulo="Aviso" valor={nova.evento} onMudar={(evento) => setNova((p) => ({ ...p, evento }))} opcoes={Object.entries(EVENTOS)} />
            <Texto
              id="pref-destino"
              rotulo={nova.canal === "EMAIL" ? "E-mail" : "Telefone com DDD"}
              valor={nova.destino}
              onMudar={(e) => setNova((p) => ({ ...p, destino: e.target.value }))}
              max={160}
              obrigatorio
            />
            <SwitchCampo
              id="pref-habilitado"
              rotulo="O responsável aceitou receber"
              descricao="Ligue só com o aceite da pessoa. A data do aceite fica gravada."
              checked={nova.habilitado}
              onChange={(habilitado) => setNova((p) => ({ ...p, habilitado }))}
            />
          </div>
        )}
      </Modal>

      <ConfirmarModal
        aberto={!!remover}
        titulo="Remover preferência"
        textoConfirmar="Remover"
        processando={salvando}
        erro={erroRemover}
        onConfirmar={confirmarRemocao}
        onCancelar={() => setRemover(null)}
      >
        O registro de aceite ou recusa também sai. Para parar os avisos e manter o registro, use Desligar.
      </ConfirmarModal>
    </>
  );
}

/* --------------------------------- Teste -------------------------------- */

function TesteModal({ canais, onFechar, onEnviado }) {
  const [form, setForm] = useState({ canal: "EMAIL", destino: "", mensagem: "" });
  const [resultado, setResultado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const simulado = canais.find((c) => c.canal === form.canal)?.simulado;

  const enviar = async () => {
    if (!form.destino.trim()) {
      setResultado({ tipo: "erro", mensagem: "Informe para onde enviar." });
      return;
    }
    setEnviando(true);
    setResultado(null);
    const r = await accessApi.post("/access/notificacoes/teste", {
      canal: form.canal,
      destino: form.destino.trim(),
      mensagem: form.mensagem.trim() || null,
    });
    setResultado(r.ok ? await resultadoDoEnvio(r.data) : { tipo: "erro", mensagem: r.erro });
    setEnviando(false);
    onEnviado();
  };

  return (
    <Modal
      isOpen
      onClose={onFechar}
      title="Enviar teste"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
          <button className="btn btn-brand" onClick={enviar} disabled={enviando}>{enviando ? "Enviando..." : "Enviar teste"}</button>
        </>
      }
    >
      <div className="form-grid">
        <Feedback {...(resultado || {})} />
        {simulado && !resultado && <Aviso tipo="alerta">Este canal está em modo simulado. O teste não vai chegar.</Aviso>}
        <Escolha id="teste-canal" rotulo="Canal" valor={form.canal} onMudar={(canal) => { setResultado(null); setForm((p) => ({ ...p, canal, destino: "" })); }} opcoes={Object.entries(CANAIS)} semTodos />
        <Texto id="teste-destino" rotulo={form.canal === "EMAIL" ? "E-mail" : "Telefone com DDD"} valor={form.destino} onMudar={(e) => setForm((p) => ({ ...p, destino: e.target.value }))} max={160} obrigatorio />
        <div className="form-field">
          <label className="form-label" htmlFor="teste-msg">Mensagem</label>
          <textarea id="teste-msg" className="form-textarea" rows={3} maxLength={1000} value={form.mensagem} onChange={(e) => setForm((p) => ({ ...p, mensagem: e.target.value }))} placeholder="Em branco, usa um texto padrão de teste." />
        </div>
      </div>
    </Modal>
  );
}

/* --------------------------------- Apoio -------------------------------- */

function Dado({ rotulo, valor }) {
  return (
    <div className="ac-kv-item">
      <span className="ac-kv-rot">{rotulo}</span>
      <span className="ac-kv-val" style={{ overflowWrap: "anywhere" }}>{valor || valor === 0 ? valor : "—"}</span>
    </div>
  );
}

function Escolha({ id, rotulo, valor, onMudar, opcoes, semTodos = false }) {
  return (
    <div className="form-field">
      <label className="form-label" htmlFor={id}>{rotulo}</label>
      <select id={id} className="form-select" value={valor} onChange={(e) => onMudar(e.target.value)}>
        {!semTodos && <option value="">Todos</option>}
        {opcoes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Texto({ id, rotulo, valor, onMudar, erro, dica, tipo = "text", max, obrigatorio = false, autoComplete }) {
  return (
    <div className="form-field">
      <label className={`form-label ${obrigatorio ? "required" : ""}`} htmlFor={id}>{rotulo}</label>
      <input id={id} className={`form-input ${erro ? "error" : ""}`} type={tipo} maxLength={max} value={valor} onChange={onMudar} autoComplete={autoComplete} />
      {erro ? <span className="form-error">{erro}</span> : dica ? <span className="form-hint">{dica}</span> : null}
    </div>
  );
}
