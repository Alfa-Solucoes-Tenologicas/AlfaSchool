import { useCallback, useEffect, useState } from "react";
import { accessApi, comoLista } from "../../services/accessCadastrosApi";
import { useLista, useTextoAtrasado } from "../../hooks/useLista";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { SePermitido } from "../../components/SePermitido";
import { SeletorAluno } from "../../components/SeletorAluno";
import { BlocoEstado, LinhasEstado } from "../../components/access/EstadoLista";
import { Aviso, Feedback } from "../../components/access/Feedback";
import { CampoFoto } from "../../components/access/CampoFoto";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { FotoPessoa } from "../../components/access/FotoPessoa";
import { SeletorBusca } from "../../components/access/SeletorBusca";
import { formatarDataHora } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const PERM = "ACESSO_BIOMETRIA_GERIR";

const TITULAR = {
  ALUNO: "Aluno",
  AUTORIZADA: "Pessoa autorizada",
  RESPONSAVEL: "Responsável",
  COLABORADOR: "Colaborador",
};

const SITUACAO_EQUIPAMENTO = {
  ACEITA: { label: "Gravada", classe: "badge-success" },
  ENVIADA: { label: "Enviada, sem confirmação", classe: "badge-info" },
  PENDENTE: { label: "Na fila", classe: "badge-warning" },
  RECUSADA: { label: "Recusada", classe: "badge-danger" },
  REMOVIDA: { label: "Removida", classe: "badge-secondary" },
  REMOCAO_PENDENTE: { label: "Remoção na fila", classe: "badge-warning" },
};

const FORM_VAZIO = {
  titularTipo: "ALUNO",
  titular: null,
  baseLegal: "",
  consentimentoObtido: false,
  consentimentoPor: "",
  consentimentoOrigem: "",
  consentimentoVersao: "",
  foto: "",
};

function situacaoDaFace(f) {
  if (f.consentimentoRevogadoEm) return { label: "Consentimento revogado", classe: "badge-danger" };
  if (!f.consentimentoObtido) return { label: "Sem consentimento", classe: "badge-warning" };
  return { label: "Consentimento válido", classe: "badge-success" };
}

export function BiometriaPage() {
  const [busca, setBusca] = useState("");
  const [titularTipo, setTitularTipo] = useState("");
  const [situacao, setSituacao] = useState("");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/access/faces/paginado", { q, titularTipo, situacao });
  const [form, setForm] = useState(null);
  const [aberta, setAberta] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const trocarFoto = (f) => {
    setAberta(null);
    setForm({
      ...FORM_VAZIO,
      titularTipo: f.titularTipo,
      titular: { id: f.titularId, nome: f.titularNome },
      baseLegal: f.baseLegal || "",
      // Depois de uma revogação o consentimento é outro: começa em branco.
      consentimentoObtido: f.consentimentoObtido && !f.consentimentoRevogadoEm,
      consentimentoPor: f.consentimentoRevogadoEm ? "" : f.consentimentoPor || "",
      consentimentoOrigem: f.consentimentoRevogadoEm ? "" : f.consentimentoOrigem || "",
      consentimentoVersao: f.consentimentoRevogadoEm ? "" : f.consentimentoVersao || "",
      fixo: true,
    });
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Biometria Facial</h1>
          <p className="page-subtitle">Rostos cadastrados, consentimento e situação em cada leitor</p>
        </div>
        <SePermitido perm={PERM}>
          <button className="btn btn-brand" onClick={() => setForm(FORM_VAZIO)}>
            <Icon name="ScanFace" size={14} /> Cadastrar rosto
          </button>
        </SePermitido>
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: "1 1 220px" }}>
              <label className="form-label" htmlFor="bio-busca">Pessoa</label>
              <input id="bio-busca" className="form-input" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite o nome" />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="bio-tipo">Quem é</label>
              <select id="bio-tipo" className="form-select" value={titularTipo} onChange={(e) => setTitularTipo(e.target.value)}>
                <option value="">Todos</option>
                {Object.entries(TITULAR).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="bio-situacao">Consentimento</label>
              <select id="bio-situacao" className="form-select" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
                <option value="">Todos</option>
                <option value="VALIDA">Válido</option>
                <option value="SEM_CONSENTIMENTO">Sem consentimento</option>
                <option value="REVOGADA">Revogado</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Pessoa</th>
              <th>Base legal</th>
              <th>Consentimento</th>
              <th>Leitores</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={5}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="ScanFace"
              tituloVazio="Nenhum rosto cadastrado"
              textoVazio="Cadastre um rosto ou ajuste os filtros."
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((f) => {
              const s = situacaoDaFace(f);
              return (
                <tr key={f.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <FotoPessoa foto={f.fotoUrl} nome={f.titularNome} size={36} />
                      <div>
                        <strong>{f.titularNome || "Cadastro removido"}</strong>
                        <div className="ac-meta">{TITULAR[f.titularTipo] || f.titularTipo}</div>
                      </div>
                    </div>
                  </td>
                  <td className="td-muted">{f.baseLegal || "Não informada"}</td>
                  <td><span className={`badge ${s.classe}`}>{s.label}</span></td>
                  <td className="td-muted">
                    <ResumoLeitores face={f} />
                  </td>
                  <td>
                    <button className="btn btn-ghost btn-sm" onClick={() => setAberta(f)}>
                      <Icon name="Eye" size={13} /> Abrir
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      {form && (
        <CadastroModal
          inicial={form}
          onFechar={() => setForm(null)}
          onSalvo={(nome) => {
            setForm(null);
            setFeedback({ tipo: "sucesso", mensagem: `Rosto de ${nome} cadastrado. Falta enviar aos leitores.` });
            lista.recarregar();
          }}
        />
      )}

      {aberta && (
        <DetalheFace
          face={lista.itens.find((f) => f.id === aberta.id) || aberta}
          onFechar={() => setAberta(null)}
          onMudou={lista.recarregar}
          onTrocarFoto={trocarFoto}
        />
      )}
    </div>
  );
}

function ResumoLeitores({ face }) {
  const partes = [
    [face.equipamentosAceitos, "gravado(s)"],
    [face.equipamentosPendentes, "na fila"],
    [face.equipamentosRecusados, "recusado(s)"],
  ].filter(([n]) => n > 0).map(([n, rotulo]) => `${n} ${rotulo}`);
  return (
    <>
      {partes.join(" · ") || "Em nenhum leitor"}
      {face.remocoesPendentes > 0 && (
        <div className="text-danger font-bold">{face.remocoesPendentes} remoção(ões) pendente(s)</div>
      )}
    </>
  );
}

function CadastroModal({ inicial, onFechar, onSalvo }) {
  const [form, setForm] = useState(inicial);
  const [erros, setErros] = useState({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const mudar = (k, v) => {
    setForm((p) => ({ ...p, [k]: v }));
    if (erros[k]) setErros((p) => ({ ...p, [k]: "" }));
  };

  // A foto só abre depois da base legal e do consentimento: nada de imagem de
  // criança na tela antes de alguém registrar com que direito.
  const liberado =
    !!form.titular && !!form.baseLegal.trim() && form.consentimentoObtido &&
    !!form.consentimentoPor.trim() && !!form.consentimentoOrigem.trim();

  const salvar = async () => {
    const e = {};
    if (!form.titular) e.titular = "Escolha a pessoa.";
    if (!form.baseLegal.trim()) e.baseLegal = "Informe a base legal.";
    if (!form.consentimentoObtido) e.consentimentoObtido = "Sem consentimento, o rosto não pode ser cadastrado.";
    if (!form.consentimentoPor.trim()) e.consentimentoPor = "Informe quem consentiu.";
    if (!form.consentimentoOrigem.trim()) e.consentimentoOrigem = "Informe como o consentimento foi dado.";
    if (!form.foto) e.foto = "Escolha ou tire a foto.";
    setErros(e);
    if (Object.keys(e).length > 0) return;

    setSalvando(true);
    setErro("");
    const r = await accessApi.post("/access/faces", {
      titularTipo: form.titularTipo,
      titularId: form.titular.id,
      fotoBase64: form.foto,
      baseLegal: form.baseLegal.trim(),
      consentimentoObtido: true,
      consentimentoVersao: form.consentimentoVersao.trim() || null,
      consentimentoOrigem: form.consentimentoOrigem.trim(),
      consentimentoPor: form.consentimentoPor.trim(),
    });
    setSalvando(false);
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    onSalvo(form.titular.nome);
  };

  return (
    <Modal
      isOpen
      onClose={onFechar}
      title={form.fixo ? "Atualizar foto e consentimento" : "Cadastrar rosto"}
      size="lg"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Feedback tipo="erro" mensagem={erro} />

        {form.fixo ? (
          <p><strong>{form.titular.nome}</strong> <span className="ac-meta">· {TITULAR[form.titularTipo]}</span></p>
        ) : (
          <>
            <div className="form-field">
              <label className="form-label required" htmlFor="face-tipo">De quem é o rosto</label>
              <select
                id="face-tipo"
                className="form-select"
                value={form.titularTipo}
                onChange={(e) => setForm((p) => ({ ...p, titularTipo: e.target.value, titular: null }))}
              >
                <option value="ALUNO">Aluno</option>
                <option value="AUTORIZADA">Pessoa autorizada a retirar</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label required" htmlFor="face-titular">Pessoa</label>
              {form.titularTipo === "ALUNO" ? (
                <SeletorAluno id="face-titular" aluno={form.titular} onEscolher={(a) => mudar("titular", a)} />
              ) : (
                <SeletorBusca
                  key="autorizada"
                  id="face-titular"
                  caminho="/access/pessoas-autorizadas"
                  escolhido={form.titular}
                  onEscolher={(p) => mudar("titular", p)}
                  detalhe={(p) => p.parentesco || ""}
                  placeholder="Digite o nome"
                  vazio="Nenhuma pessoa autorizada encontrada."
                />
              )}
              {erros.titular && <span className="form-error">{erros.titular}</span>}
            </div>
          </>
        )}

        <div className="ac-subcard">
          <div className="ac-subcard-titulo"><Icon name="ShieldCheck" size={14} /> Base legal e consentimento</div>
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label required" htmlFor="face-base">Base legal</label>
              <input
                id="face-base"
                className={`form-input ${erros.baseLegal ? "error" : ""}`}
                maxLength={40}
                list="face-bases"
                value={form.baseLegal}
                onChange={(e) => mudar("baseLegal", e.target.value)}
                placeholder="Ex.: Consentimento do responsável"
              />
              <datalist id="face-bases">
                <option value="Consentimento do responsável" />
                <option value="Consentimento do titular" />
              </datalist>
              {erros.baseLegal && <span className="form-error">{erros.baseLegal}</span>}
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label required" htmlFor="face-por">Quem consentiu</label>
                <input id="face-por" className={`form-input ${erros.consentimentoPor ? "error" : ""}`} maxLength={160} value={form.consentimentoPor} onChange={(e) => mudar("consentimentoPor", e.target.value)} placeholder="Nome do responsável legal" />
                {erros.consentimentoPor && <span className="form-error">{erros.consentimentoPor}</span>}
              </div>
              <div className="form-field">
                <label className="form-label required" htmlFor="face-origem">Como foi dado</label>
                <input id="face-origem" className={`form-input ${erros.consentimentoOrigem ? "error" : ""}`} maxLength={40} value={form.consentimentoOrigem} onChange={(e) => mudar("consentimentoOrigem", e.target.value)} placeholder="Ex.: termo assinado na matrícula" />
                {erros.consentimentoOrigem && <span className="form-error">{erros.consentimentoOrigem}</span>}
              </div>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="face-versao">Versão do termo</label>
              <input id="face-versao" className="form-input" maxLength={20} value={form.consentimentoVersao} onChange={(e) => mudar("consentimentoVersao", e.target.value)} placeholder="Ex.: 2026-01" />
            </div>
            <label className="form-checkbox">
              <input type="checkbox" checked={form.consentimentoObtido} onChange={(e) => mudar("consentimentoObtido", e.target.checked)} />
              <span>Confirmo que a escola tem o consentimento registrado e guardado</span>
            </label>
            {erros.consentimentoObtido && <span className="form-error">{erros.consentimentoObtido}</span>}
          </div>
        </div>

        <div className="form-field">
          <label className="form-label required" htmlFor="face-foto">Foto do rosto</label>
          {liberado ? (
            <CampoFoto id="face-foto" foto={form.foto} nome={form.titular.nome} onFoto={(f) => mudar("foto", f)} onRemover={() => mudar("foto", "")} />
          ) : (
            <p className="form-hint">Escolha a pessoa e preencha a base legal e o consentimento para liberar a foto.</p>
          )}
          {liberado && <span className="form-hint">De frente, com boa luz, sem óculos escuros nem boné.</span>}
          {erros.foto && <span className="form-error">{erros.foto}</span>}
        </div>
      </div>
    </Modal>
  );
}

function DetalheFace({ face, onFechar, onMudou, onTrocarFoto }) {
  const [equipamentos, setEquipamentos] = useState({ carregando: true, erro: "", itens: [] });
  const [ocupado, setOcupado] = useState("");
  const [mensagem, setMensagem] = useState(null);
  const [remover, setRemover] = useState(null);
  const [revogando, setRevogando] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [erroAcao, setErroAcao] = useState("");
  const [falhas, setFalhas] = useState(null);

  const id = face.id;
  const carregar = useCallback(() => {
    return accessApi.get(`/access/faces/${id}/equipamentos`).then((r) => setEquipamentos({ carregando: false, erro: r.erro, itens: comoLista(r.data) }));
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const valida = face.consentimentoObtido && !face.consentimentoRevogadoEm && face.ativo;
  const s = situacaoDaFace(face);

  const sincronizar = async (eq) => {
    setOcupado(eq.dispositivoId);
    setMensagem(null);
    const r = await accessApi.post(`/access/faces/${id}/sincronizar/${eq.dispositivoId}`, {});
    setOcupado("");
    if (!r.ok) setMensagem({ tipo: "erro", mensagem: `${eq.dispositivoNome}: ${r.erro}` });
    else if (r.data?.status === "ACEITA") setMensagem({ tipo: "sucesso", mensagem: `${eq.dispositivoNome} gravou o rosto.` });
    else if (r.data?.status === "RECUSADA")
      setMensagem({ tipo: "erro", mensagem: `${eq.dispositivoNome} recusou a foto. ${r.data?.detalhe || ""}`.trim() });
    else setMensagem({ tipo: "info", mensagem: `Envio para ${eq.dispositivoNome} na fila. O agente local grava em instantes, se o leitor estiver ligado.` });
    carregar();
    onMudou();
  };

  const confirmarRemocao = async () => {
    setProcessando(true);
    setErroAcao("");
    const r = await accessApi.delete(`/access/faces/${id}/dispositivos/${remover.dispositivoId}`);
    setProcessando(false);
    if (!r.ok) {
      setErroAcao(r.erro);
      carregar();
      return;
    }
    setMensagem(
      r.data?.status === "REMOVIDA"
        ? { tipo: "sucesso", mensagem: `Rosto removido de ${remover.dispositivoNome}.` }
        : { tipo: "alerta", mensagem: `Remoção na fila. O rosto sai de ${remover.dispositivoNome} assim que o agente local confirmar.` }
    );
    setRemover(null);
    carregar();
    onMudou();
  };

  const confirmarRevogacao = async (motivo) => {
    setProcessando(true);
    setErroAcao("");
    const r = await accessApi.post(`/access/faces/${id}/revogar-consentimento`, { motivo });
    setProcessando(false);
    if (!r.ok) {
      setErroAcao(r.erro);
      return;
    }
    setRevogando(false);
    const comFalha = r.data?.equipamentosComFalha || [];
    const pendentes = r.data?.equipamentosPendentes || [];
    setFalhas(comFalha);
    setMensagem(
      pendentes.length > 0
        ? {
            tipo: "alerta",
            mensagem: `Consentimento revogado. O agente local ainda vai tirar o rosto de: ${pendentes.join(", ")}. Confira a situação abaixo.`,
          }
        : comFalha.length === 0
        ? { tipo: "sucesso", mensagem: `Consentimento revogado. Rosto removido de ${r.data?.removidaDeEquipamentos ?? 0} leitor(es).` }
        : null
    );
    carregar();
    onMudou();
  };

  return (
    <>
      <Modal
        isOpen
        onClose={onFechar}
        title="Biometria"
        size="lg"
        footer={
          <>
            <SePermitido perm={PERM}>
              {(face.titularTipo === "ALUNO" || face.titularTipo === "AUTORIZADA") && (
                <button className="btn btn-secondary" onClick={() => onTrocarFoto(face)}>
                  <Icon name="ScanFace" size={14} /> {valida ? "Trocar foto" : "Registrar novo consentimento"}
                </button>
              )}
              {!face.consentimentoRevogadoEm && (
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    setErroAcao("");
                    setRevogando(true);
                  }}
                >
                  <Icon name="ShieldCheck" size={14} /> Revogar consentimento
                </button>
              )}
            </SePermitido>
            <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
          </>
        }
      >
        <div className="flex items-center gap-3 mb-4" style={{ flexWrap: "wrap" }}>
          <FotoPessoa foto={face.fotoUrl} nome={face.titularNome} size={64} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{face.titularNome || "Cadastro removido"}</strong>
            <div className="ac-meta">{TITULAR[face.titularTipo] || face.titularTipo}</div>
          </div>
          <span className={`badge ${s.classe}`}>{s.label}</span>
        </div>

        <Feedback {...(mensagem || {})} />
        {(falhas?.length > 0 || (face.consentimentoRevogadoEm && face.remocoesPendentes > 0)) && (
          <Aviso tipo="erro" titulo="O rosto ainda pode estar em leitores">
            {falhas?.length > 0 ? <>Não foi possível remover de: <strong>{falhas.join(", ")}</strong>. </> : null}
            O que está com “Remoção na fila” sai sozinho quando o leitor estiver ligado. Nos demais, use Remover até a
            situação mudar para Removida.
          </Aviso>
        )}

        <div className="ac-kv mb-4">
          <Dado rotulo="Base legal" valor={face.baseLegal} />
          <Dado rotulo="Quem consentiu" valor={face.consentimentoPor} />
          <Dado rotulo="Como foi dado" valor={face.consentimentoOrigem} />
          <Dado rotulo="Termo" valor={face.consentimentoVersao} />
          <Dado rotulo="Consentimento em" valor={face.consentimentoEm && formatarDataHora(face.consentimentoEm)} />
          {face.consentimentoRevogadoEm && <Dado rotulo="Revogado em" valor={formatarDataHora(face.consentimentoRevogadoEm)} />}
          {face.consentimentoRevogadoMotivo && <Dado rotulo="Motivo" valor={face.consentimentoRevogadoMotivo} />}
        </div>

        <div className="ac-subcard-titulo"><Icon name="Cpu" size={14} /> Situação em cada leitor</div>
        {equipamentos.carregando || equipamentos.erro || equipamentos.itens.length === 0 ? (
          <BlocoEstado
            carregando={equipamentos.carregando}
            erro={equipamentos.erro}
            vazio={equipamentos.itens.length === 0}
            icone="Cpu"
            tituloVazio="Nenhum leitor cadastrado"
            textoVazio="Cadastre os leitores em Equipamentos para enviar o rosto."
            onTentarNovamente={carregar}
          />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead><tr><th>Leitor</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {equipamentos.itens.map((eq) => {
                  const st = SITUACAO_EQUIPAMENTO[eq.status] || { label: "Não enviada", classe: "badge-secondary" };
                  const podeEstarNoLeitor = eq.status && eq.status !== "REMOVIDA" && eq.status !== "REMOCAO_PENDENTE";
                  return (
                    <tr key={eq.dispositivoId}>
                      <td>
                        <strong>{eq.dispositivoNome}</strong>
                        {!eq.dispositivoAtivo && <div className="ac-meta">leitor desativado</div>}
                        {eq.modoSync === "AGENTE" && <div className="ac-meta">quem envia é o agente local</div>}
                      </td>
                      <td>
                        <span className={`badge ${st.classe}`}>{st.label}</span>
                        {eq.sincronizadoEm && <div className="ac-meta">{formatarDataHora(eq.sincronizadoEm)}</div>}
                        {(eq.detalhe || eq.codigoErro) && <div className="ac-meta">{eq.detalhe || eq.codigoErro}</div>}
                      </td>
                      <td>
                        <SePermitido perm={PERM}>
                          <div className="ac-linha-acoes">
                            {valida && eq.dispositivoAtivo && (
                              <button className="btn btn-secondary btn-sm" disabled={ocupado === eq.dispositivoId} onClick={() => sincronizar(eq)}>
                                <Icon name="RefreshCw" size={13} /> {ocupado === eq.dispositivoId ? "Enviando..." : "Sincronizar"}
                              </button>
                            )}
                            {podeEstarNoLeitor && (
                              <button
                                className="btn btn-ghost btn-sm text-danger"
                                onClick={() => {
                                  setErroAcao("");
                                  setRemover(eq);
                                }}
                              >
                                <Icon name="Trash" size={13} /> Remover
                              </button>
                            )}
                          </div>
                        </SePermitido>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmarModal
        aberto={!!remover}
        titulo="Remover rosto do leitor"
        textoConfirmar="Remover"
        processando={processando}
        erro={erroAcao}
        onConfirmar={confirmarRemocao}
        onCancelar={() => setRemover(null)}
      >
        <strong>{face.titularNome}</strong> deixa de ser reconhecido em <strong>{remover?.dispositivoNome}</strong>.
        O cadastro e os outros leitores não mudam.
      </ConfirmarModal>

      <ConfirmarModal
        aberto={revogando}
        titulo="Revogar consentimento"
        textoConfirmar="Revogar e remover dos leitores"
        exigeMotivo
        rotuloMotivo="Motivo da revogação"
        dicaMotivo="Fica registrado no cadastro e aparece no relatório de dados do titular."
        processando={processando}
        erro={erroAcao}
        onConfirmar={confirmarRevogacao}
        onCancelar={() => setRevogando(false)}
      >
        O sistema para de usar o rosto de <strong>{face.titularNome}</strong> e tenta removê-lo de todos os
        leitores agora. Se algum não responder, a lista aparece em seguida.
      </ConfirmarModal>
    </>
  );
}

function Dado({ rotulo, valor }) {
  return (
    <div className="ac-kv-item">
      <span className="ac-kv-rot">{rotulo}</span>
      <span className="ac-kv-val">{valor || "—"}</span>
    </div>
  );
}
