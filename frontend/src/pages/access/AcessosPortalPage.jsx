import { useState } from "react";
import { accessApi } from "../../services/accessCadastrosApi";
import { useLista, useTextoAtrasado } from "../../hooks/useLista";
import { usePermissao } from "../../hooks/usePermissao";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Aviso, Feedback } from "../../components/access/Feedback";
import { ConfirmarModal } from "../../components/access/ConfirmarModal";
import { SeletorBusca } from "../../components/access/SeletorBusca";
import { TokenUnico } from "../../components/access/TokenUnico";
import { formatarDataHora } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

/**
 * A API de vínculos do portal pede USUARIOS_GERIR: dar acesso é criar conta.
 * Quem só consulta responsáveis chega aqui pelo menu e precisa entender por
 * que não há lista, em vez de ver um erro de permissão.
 */
export function AcessosPortalPage() {
  const { pode } = usePermissao();
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Acesso das Famílias</h1>
          <p className="page-subtitle">Quem entra no portal para acompanhar o aluno</p>
        </div>
      </div>
      {pode("USUARIOS_GERIR") ? (
        <Acessos />
      ) : (
        <Aviso tipo="alerta" titulo="Seu perfil não cria acessos" icone="Lock">
          Dar acesso ao portal é criar uma conta de usuário. Peça à direção ou a quem administra os
          usuários da escola.
        </Aviso>
      )}
    </div>
  );
}

function situacaoDe(r) {
  if (!r.userId) return { label: "Sem acesso", classe: "badge-secondary" };
  if (!r.podeAcessarPortal) return { label: "Conta sem permissão do portal", classe: "badge-warning" };
  if (!r.userAtivo) return { label: "Conta desativada", classe: "badge-warning" };
  return { label: "Com acesso", classe: "badge-success" };
}

function Acessos() {
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("SEM_ACESSO");
  const q = useTextoAtrasado(busca);
  const lista = useLista("/access/portal/vinculos", { q, situacao });

  const [dar, setDar] = useState(null); // { responsavel, modo, email, usuario }
  const [erroDar, setErroDar] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [criado, setCriado] = useState(null);
  const [retirar, setRetirar] = useState(null);
  const [erroRetirar, setErroRetirar] = useState("");
  const [feedback, setFeedback] = useState(null);

  const abrir = (r) => {
    setErroDar("");
    setDar({ responsavel: r, modo: "novo", email: r.email || "", usuario: null });
  };

  const salvar = async () => {
    const { responsavel, modo, usuario } = dar;
    const email = dar.email.trim();
    if (modo === "novo" && !/^\S+@\S+\.\S+$/.test(email)) {
      setErroDar("Informe um e-mail válido. É com ele que a família entra.");
      return;
    }
    if (modo === "existente" && !usuario) {
      setErroDar("Escolha o usuário.");
      return;
    }
    setSalvando(true);
    setErroDar("");
    const r = modo === "novo"
      ? await accessApi.post("/access/portal/vinculos/acesso", { responsavelId: responsavel.responsavelId, email })
      : await accessApi.post("/access/portal/vinculos", { responsavelId: responsavel.responsavelId, userId: usuario.id });
    setSalvando(false);
    if (!r.ok) {
      setErroDar(r.erro);
      return;
    }
    setDar(null);
    lista.recarregar();
    if (modo === "novo") setCriado({ ...r.data, nome: responsavel.nome });
    else setFeedback({ tipo: "sucesso", mensagem: `${responsavel.nome} já pode entrar no portal com a conta escolhida.` });
  };

  const confirmarRetirada = async () => {
    setSalvando(true);
    setErroRetirar("");
    const r = await accessApi.delete(`/access/portal/vinculos/${retirar.responsavelId}`);
    setSalvando(false);
    if (!r.ok) {
      setErroRetirar(r.erro);
      return;
    }
    setFeedback({ tipo: "sucesso", mensagem: `${retirar.nome} não acessa mais o portal.` });
    setRetirar(null);
    lista.recarregar();
  };

  return (
    <>
      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: "1 1 220px" }}>
              <label className="form-label" htmlFor="acp-busca">Responsável</label>
              <input id="acp-busca" className="form-input" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite o nome ou o e-mail" />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="acp-situacao">Situação</label>
              <select id="acp-situacao" className="form-select" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
                <option value="SEM_ACESSO">Sem acesso</option>
                <option value="COM_ACESSO">Com acesso</option>
                <option value="">Todos</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Responsável</th>
              <th>Alunos</th>
              <th>Conta</th>
              <th>Último acesso</th>
              <th>Situação</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={6}
              carregando={lista.carregando}
              erro={lista.erro}
              vazio={lista.itens.length === 0}
              icone="Users2"
              tituloVazio={situacao === "SEM_ACESSO" && !q ? "Todos os responsáveis já têm acesso" : "Nenhum responsável encontrado"}
              textoVazio="Troque o filtro de situação ou a busca."
              onTentarNovamente={lista.recarregar}
            />
            {!lista.carregando && !lista.erro && lista.itens.map((r) => {
              const s = situacaoDe(r);
              return (
                <tr key={r.responsavelId}>
                  <td>
                    <strong>{r.nome}</strong>
                    <div className="ac-meta">{r.email || "sem e-mail no cadastro"}</div>
                  </td>
                  <td className="td-muted">{r.alunos || "Nenhum aluno vinculado"}</td>
                  <td className="td-muted">
                    {r.userEmail || "—"}
                    {r.userNome && r.userNome !== r.nome && <div className="ac-meta">{r.userNome}</div>}
                  </td>
                  <td className="td-muted">{r.userId ? (r.ultimoLogin ? formatarDataHora(r.ultimoLogin) : "Nunca entrou") : "—"}</td>
                  <td><span className={`badge ${s.classe}`}>{s.label}</span></td>
                  <td>
                    {r.userId ? (
                      <button
                        className="btn btn-ghost btn-sm text-danger"
                        onClick={() => {
                          setErroRetirar("");
                          setRetirar(r);
                        }}
                      >
                        <Icon name="XCircle" size={13} /> Retirar acesso
                      </button>
                    ) : (
                      <button className="btn btn-secondary btn-sm" onClick={() => abrir(r)}>
                        <Icon name="UserPlus" size={13} /> Dar acesso
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination {...lista.paginacao} />
      </div>

      <Modal
        isOpen={!!dar}
        onClose={() => setDar(null)}
        title="Dar acesso ao portal"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setDar(null)}>Cancelar</button>
            <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : dar?.modo === "novo" ? "Criar acesso" : "Vincular conta"}
            </button>
          </>
        }
      >
        {dar && (
          <div className="form-grid">
            <Feedback tipo="erro" mensagem={erroDar} />
            <p>
              <strong>{dar.responsavel.nome}</strong> vai acompanhar{" "}
              {dar.responsavel.alunos ? <strong>{dar.responsavel.alunos}</strong> : "os alunos vinculados ao cadastro"}.
            </p>
            {!dar.responsavel.alunos && (
              <Aviso tipo="alerta">
                Este responsável ainda não está ligado a nenhum aluno. O portal vai abrir vazio até a
                secretaria fazer o vínculo no cadastro do aluno.
              </Aviso>
            )}
            {dar.responsavel.emailRepetido && (
              <Aviso tipo="alerta">
                Há mais de um responsável com este e-mail no cadastro. Confira se é a pessoa certa.
              </Aviso>
            )}
            <div className="tabs-header" role="tablist" aria-label="Tipo de conta">
              {[["novo", "Criar conta"], ["existente", "Usar conta que já existe"]].map(([m, rotulo]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={dar.modo === m}
                  className={`tab-btn ${dar.modo === m ? "active" : ""}`}
                  onClick={() => {
                    setErroDar("");
                    setDar((p) => ({ ...p, modo: m }));
                  }}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            {dar.modo === "novo" ? (
              <div className="form-field">
                <label className="form-label required" htmlFor="acp-email">E-mail de acesso</label>
                <input
                  id="acp-email"
                  className="form-input"
                  type="email"
                  maxLength={160}
                  value={dar.email}
                  onChange={(e) => setDar((p) => ({ ...p, email: e.target.value }))}
                />
                <span className="form-hint">
                  A senha provisória aparece na próxima tela, uma única vez. A família troca no primeiro acesso.
                </span>
              </div>
            ) : (
              <div className="form-field">
                <label className="form-label required" htmlFor="acp-usuario">Usuário</label>
                <SeletorBusca
                  id="acp-usuario"
                  caminho="/users"
                  escolhido={dar.usuario}
                  onEscolher={(usuario) => setDar((p) => ({ ...p, usuario }))}
                  nome={(u) => u.name}
                  detalhe={(u) => u.email}
                  placeholder="Digite o nome ou o e-mail"
                  vazio="Nenhum usuário encontrado."
                />
                <span className="form-hint">
                  Para quem já trabalha na escola e também é da família. A conta mantém o que já podia fazer.
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>

      <TokenUnico
        aberto={!!criado}
        token={criado?.senhaProvisoria || ""}
        titulo="Senha provisória"
        descricao={criado ? `Entregue a ${criado.nome}. O e-mail de acesso é ${criado.email}, e a senha será trocada no primeiro acesso.` : ""}
        onFechar={() => setCriado(null)}
      />

      <ConfirmarModal
        aberto={!!retirar}
        titulo="Retirar acesso ao portal"
        textoConfirmar="Retirar acesso"
        processando={salvando}
        erro={erroRetirar}
        onConfirmar={confirmarRetirada}
        onCancelar={() => setRetirar(null)}
      >
        <strong>{retirar?.nome}</strong> deixa de ver os alunos no portal. Se a conta só servia para o
        portal, ela é desativada. O cadastro do responsável e a permissão para buscar o aluno não mudam.
      </ConfirmarModal>
    </>
  );
}
