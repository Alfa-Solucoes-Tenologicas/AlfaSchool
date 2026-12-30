import { useState, useEffect, useCallback } from "react";
import { accessApi, comoLista, comoTotal, qs } from "../../services/accessCadastrosApi";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Icon } from "../../components/Icon";
import { LinhasEstado } from "../../components/access/EstadoLista";
import { Feedback } from "../../components/access/Feedback";
import { exportarCsv } from "../../utils/exportCsv";
import { formatarDataHora, hojeIso } from "../../utils/tempo";
import { useRefAtual } from "../../hooks/useRefAtual";
import { SePermitido } from "../../components/SePermitido";
import { SeletorAluno } from "../../components/SeletorAluno";
import "../../styles/accessCadastros.css";

const PAGE_SIZE = 20;

// Estes valores sao o enum TipoOcorrencia do backend, nao rotulos livres.
// A lista anterior era inventada e nao tinha UMA correspondencia sequer:
// salvar dava 400 e filtrar por tipo tambem.
const TIPOS = [
  { valor: "TENTATIVA_NAO_AUTORIZADA", label: "Tentativa de retirada não autorizada" },
  { valor: "PESSOA_DESCONHECIDA", label: "Pessoa não reconhecida na portaria" },
  { valor: "RESTRICAO_JUDICIAL", label: "Restrição judicial" },
  { valor: "RETIRADA_MANUAL", label: "Retirada manual pela coordenação" },
  { valor: "HORARIO_EXCEDIDO", label: "Aluno não retirado no horário" },
  { valor: "EQUIPAMENTO_OFFLINE", label: "Equipamento fora do ar" },
  { valor: "SAIDA_SEM_REGISTRO", label: "Saída sem registro" },
  { valor: "ENTRADA_DUPLICADA", label: "Entrada duplicada" },
];

const GRAVIDADES = [
  { valor: "BAIXA", label: "Baixa", classe: "badge-secondary" },
  { valor: "MEDIA", label: "Média", classe: "badge-info" },
  { valor: "ALTA", label: "Alta", classe: "badge-warning" },
  { valor: "CRITICA", label: "Crítica", classe: "badge-danger" },
];

// Enum StatusOcorrencia: ABERTA -> EM_TRATATIVA -> FECHADA.
const STATUS = [
  { valor: "ABERTA", label: "Aberta", classe: "badge-danger" },
  { valor: "EM_TRATATIVA", label: "Em tratativa", classe: "badge-warning" },
  { valor: "FECHADA", label: "Fechada", classe: "badge-success" },
];

const FORM_VAZIO = {
  tipo: "TENTATIVA_NAO_AUTORIZADA",
  gravidade: "MEDIA",
  aluno: null,
  dataHora: "",
  descricao: "",
};

export function OcorrenciasPage() {
  const [itens, setItens] = useState([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroGravidade, setFiltroGravidade] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("ABERTA");
  const [busca, setBusca] = useState("");

  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState(FORM_VAZIO);
  const [erros, setErros] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState("");

  const [tratar, setTratar] = useState(null);
  const [formTrativa, setFormTrativa] = useState({ tratativa: "", fechar: true });
  const [errosTrativa, setErrosTrativa] = useState({});
  const [tratando, setTratando] = useState(false);
  const [erroTrativa, setErroTrativa] = useState("");

  const [detalhe, setDetalhe] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const carregar = useCallback(
    async (p = 0) => {
      setCarregando(true);
      setErro("");
      const r = await accessApi.get(
        `/access/ocorrencias?${qs({
          page: p,
          size: PAGE_SIZE,
          tipo: filtroTipo,
          gravidade: filtroGravidade,
          status: filtroStatus,
          q: busca,
        })}`
      );
      if (r.ok) {
        setItens(comoLista(r.data));
        setTotal(comoTotal(r.data));
        setPagina(p);
      } else {
        setItens([]);
        setTotal(0);
        setErro(r.erro);
      }
      setCarregando(false);
    },
    [filtroTipo, filtroGravidade, filtroStatus, busca]
  );
  const carregarAtual = useRefAtual(carregar);

  useEffect(() => {
    carregar(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rotulo = (lista, valor) => lista.find((x) => x.valor === valor)?.label || valor || "—";
  const classe = (lista, valor) => lista.find((x) => x.valor === valor)?.classe || "badge-secondary";

  const abrirNova = () => {
    setForm({ ...FORM_VAZIO, dataHora: `${hojeIso()}T${new Date().toTimeString().slice(0, 5)}` });
    setErros({});
    setErroForm("");
    setModalAberto(true);
  };

  const validar = () => {
    const e = {};
    if (!form.tipo) e.tipo = "Escolha o tipo.";
    if (!form.gravidade) e.gravidade = "Escolha a gravidade.";
    if (!form.dataHora) e.dataHora = "Informe quando aconteceu.";
    else if (new Date(form.dataHora) > new Date()) e.dataHora = "O horário ainda não chegou.";
    if (form.descricao.trim().length < 10) e.descricao = "Descreva o que aconteceu (mínimo 10 caracteres).";
    setErros(e);
    return Object.keys(e).length === 0;
  };

  const salvar = async () => {
    if (!validar()) return;
    setSalvando(true);
    setErroForm("");
    const r = await accessApi.post("/access/ocorrencias", {
      tipo: form.tipo,
      gravidade: form.gravidade,
      alunoId: form.aluno?.id || null,
      ocorridoEm: new Date(form.dataHora).toISOString(),
      descricao: form.descricao.trim(),
    });
    setSalvando(false);
    if (!r.ok) {
      setErroForm(r.erro);
      return;
    }
    setModalAberto(false);
    setFeedback({ tipo: "sucesso", mensagem: "Ocorrência registrada." });
    carregar(pagina);
  };

  const abrirTratamento = (item) => {
    setTratar(item);
    setFormTrativa({ tratativa: item.tratativa || "", fechar: true });
    setErrosTrativa({});
    setErroTrativa("");
  };

  const salvarTratamento = async () => {
    const e = {};
    if (formTrativa.tratativa.trim().length < 10)
      e.tratativa = "Descreva o que foi feito (mínimo 10 caracteres) — é o que fica no histórico.";
    setErrosTrativa(e);
    if (Object.keys(e).length > 0) return;

    setTratando(true);
    setErroTrativa("");
    const r = await accessApi.post(`/access/ocorrencias/${tratar.id}/tratar`, {
      tratativa: formTrativa.tratativa.trim(),
    });
    if (!r.ok) {
      setTratando(false);
      setErroTrativa(r.erro);
      return;
    }
    if (formTrativa.fechar) {
      const f = await accessApi.post(`/access/ocorrencias/${tratar.id}/fechar`);
      if (!f.ok) {
        setTratando(false);
        setErroTrativa(`A tratativa foi salva, mas a ocorrência não foi fechada: ${f.erro}`);
        carregar(pagina);
        return;
      }
    }
    setTratando(false);
    setTratar(null);
    setFeedback({
      tipo: "sucesso",
      mensagem: formTrativa.fechar ? "Tratativa registrada e ocorrência fechada." : "Tratativa registrada. A ocorrência continua aberta.",
    });
    carregar(pagina);
  };

  const exportar = () =>
    exportarCsv(
      "ocorrencias",
      [
        { key: "ocorridoEm", label: "Data e hora", format: formatarDataHora },
        { key: "tipo", label: "Tipo", format: (v) => rotulo(TIPOS, v) },
        { key: "gravidade", label: "Gravidade", format: (v) => rotulo(GRAVIDADES, v) },
        { key: "alunoNome", label: "Aluno" },
        { key: "status", label: "Status", format: (v) => rotulo(STATUS, v) },
        { key: "descricao", label: "Descrição" },
        { key: "tratadoPorNome", label: "Tratada por" },
        { key: "tratativa", label: "Tratativa" },
      ],
      itens
    );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Ocorrências</h1>
          <p className="page-subtitle">Eventos do controle de acesso que exigem alguém olhando</p>
        </div>
        <div className="ac-linha-acoes">
          <button className="btn btn-secondary" onClick={exportar} disabled={itens.length === 0}>
            <Icon name="Download" size={14} /> CSV
          </button>
          <SePermitido perm="ACESSO_OCORRENCIAS_TRATAR">
            <button className="btn btn-brand" onClick={abrirNova}>
              <Icon name="Plus" size={14} /> Nova Ocorrência
            </button>
          </SePermitido>
        </div>
      </div>

      <Feedback {...(feedback || {})} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-body">
          <div className="filter-bar">
            <div className="form-field" style={{ flex: 1 }}>
              <input
                className="form-input"
                aria-label="Buscar na descrição"
                placeholder="Buscar na descrição..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && carregar(0)}
              />
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Tipo" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
                <option value="">Todos os tipos</option>
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <select
                className="form-select"
                value={filtroGravidade}
                onChange={(e) => setFiltroGravidade(e.target.value)}
              >
                <option value="">Todas as gravidades</option>
                {GRAVIDADES.map((g) => (
                  <option key={g.valor} value={g.valor}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <select className="form-select" aria-label="Status" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
                <option value="">Todos os status</option>
                {STATUS.map((s) => (
                  <option key={s.valor} value={s.valor}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn btn-brand" onClick={() => carregar(0)}>
              <Icon name="Filter" size={14} /> Filtrar
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                setBusca("");
                setFiltroTipo("");
                setFiltroGravidade("");
                setFiltroStatus("");
                setTimeout(() => carregarAtual.current(0), 0);
              }}
            >
              Limpar
            </button>
          </div>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Quando</th>
              <th>Tipo</th>
              <th>Gravidade</th>
              <th>Aluno</th>
              <th>Descrição</th>
              <th>Status</th>
              <th>Tratamento</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado
              colSpan={8}
              carregando={carregando}
              erro={erro}
              vazio={itens.length === 0}
              icone="AlertCircle"
              tituloVazio="Nenhuma ocorrência"
              textoVazio="Nada pendente com os filtros atuais — o que é bom sinal."
              onTentarNovamente={() => carregar(pagina)}
            />
            {!carregando &&
              !erro &&
              itens.map((item) => (
                <tr key={item.id}>
                  <td className="td-muted">{formatarDataHora(item.ocorridoEm)}</td>
                  <td>{rotulo(TIPOS, item.tipo)}</td>
                  <td>
                    <span className={`badge ${classe(GRAVIDADES, item.gravidade)}`}>
                      {rotulo(GRAVIDADES, item.gravidade)}
                    </span>
                  </td>
                  <td className="td-muted">{item.alunoNome || "—"}</td>
                  <td className="td-muted truncate" style={{ maxWidth: 260 }}>
                    {item.descricao}
                  </td>
                  <td>
                    <span className={`badge ${classe(STATUS, item.status)}`}>{rotulo(STATUS, item.status)}</span>
                  </td>
                  <td className="td-muted">
                    {item.tratadoPorNome ? (
                      <>
                        {item.tratadoPorNome}
                        <div className="ac-meta">{formatarDataHora(item.tratadoEm)}</div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <div className="ac-linha-acoes">
                      <button className="btn btn-ghost btn-sm" title="Ver detalhes" onClick={() => setDetalhe(item)}>
                        <Icon name="Eye" size={13} />
                      </button>
                      {item.status !== "FECHADA" && (
                        <SePermitido perm="ACESSO_OCORRENCIAS_TRATAR">
                          <button className="btn btn-secondary btn-sm" onClick={() => abrirTratamento(item)}>
                            <Icon name="CheckSquare" size={13} /> Tratar
                          </button>
                        </SePermitido>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <Pagination
          page={pagina}
          totalPages={Math.ceil(total / PAGE_SIZE)}
          total={total}
          pageSize={PAGE_SIZE}
          onPageChange={(p) => carregar(p)}
        />
      </div>

      <Modal
        isOpen={modalAberto}
        onClose={() => setModalAberto(false)}
        title="Nova ocorrência"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setModalAberto(false)}>
              Cancelar
            </button>
            <button className="btn btn-brand" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Registrar"}
            </button>
          </>
        }
      >
        <Feedback tipo="erro" mensagem={erroForm} />
        <div className="form-grid">
          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label required" htmlFor="ocorrencias-tipo">Tipo</label>
              <select id="ocorrencias-tipo"
                className="form-select"
                value={form.tipo}
                onChange={(e) => setForm((p) => ({ ...p, tipo: e.target.value }))}
              >
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label required" htmlFor="ocorrencias-gravidade">Gravidade</label>
              <select id="ocorrencias-gravidade"
                className="form-select"
                value={form.gravidade}
                onChange={(e) => setForm((p) => ({ ...p, gravidade: e.target.value }))}
              >
                {GRAVIDADES.map((g) => (
                  <option key={g.valor} value={g.valor}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="form-label" htmlFor="ocorrencias-aluno-id">Aluno envolvido</label>
              <SePermitido
                perm="ALUNOS_VER"
                fallback={<span className="form-hint">Seu perfil não consulta a lista de alunos. Escreva o nome na descrição.</span>}
              >
                <SeletorAluno
                  id="ocorrencias-aluno-id"
                  aluno={form.aluno}
                  onEscolher={(aluno) => setForm((p) => ({ ...p, aluno }))}
                />
                <span className="form-hint">Deixe em branco se não houver aluno envolvido.</span>
              </SePermitido>
            </div>
            <div className="form-field">
              <label className="form-label required" htmlFor="ocorrencias-data-hora">Quando aconteceu</label>
              <input id="ocorrencias-data-hora"
                className={`form-input ${erros.dataHora ? "error" : ""}`}
                type="datetime-local"
                value={form.dataHora}
                onChange={(e) => {
                  setForm((p) => ({ ...p, dataHora: e.target.value }));
                  if (erros.dataHora) setErros((p) => ({ ...p, dataHora: "" }));
                }}
              />
              {erros.dataHora && <span className="form-error">{erros.dataHora}</span>}
            </div>
          </div>

          <div className="form-field">
            <label className="form-label required" htmlFor="ocorrencias-descricao">Descrição</label>
            <textarea id="ocorrencias-descricao"
              className={`form-textarea ${erros.descricao ? "error" : ""}`}
              rows={4}
              value={form.descricao}
              onChange={(e) => {
                setForm((p) => ({ ...p, descricao: e.target.value }));
                if (erros.descricao) setErros((p) => ({ ...p, descricao: "" }));
              }}
            />
            {erros.descricao && <span className="form-error">{erros.descricao}</span>}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!tratar}
        onClose={() => setTratar(null)}
        title="Tratar ocorrência"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setTratar(null)}>
              Cancelar
            </button>
            <button className="btn btn-brand" onClick={salvarTratamento} disabled={tratando}>
              {tratando ? "Salvando..." : "Registrar tratativa"}
            </button>
          </>
        }
      >
        {tratar && (
          <>
            <div className="ac-kv mb-4">
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Quando</span>
                <span className="ac-kv-val">{formatarDataHora(tratar.ocorridoEm)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Tipo</span>
                <span className="ac-kv-val">{rotulo(TIPOS, tratar.tipo)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Gravidade</span>
                <span className="ac-kv-val">{rotulo(GRAVIDADES, tratar.gravidade)}</span>
              </div>
            </div>
            <p className="ac-meta mb-4">{tratar.descricao}</p>

            <Feedback tipo="erro" mensagem={erroTrativa} />
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label required" htmlFor="ocorrencias-o-que-foi-feito">O que foi feito</label>
                <textarea id="ocorrencias-o-que-foi-feito"
                  className={`form-textarea ${errosTrativa.tratativa ? "error" : ""}`}
                  rows={4}
                  value={formTrativa.tratativa}
                  onChange={(e) => {
                    setFormTrativa((p) => ({ ...p, tratativa: e.target.value }));
                    if (errosTrativa.tratativa) setErrosTrativa((p) => ({ ...p, tratativa: "" }));
                  }}
                  placeholder="Ex.: contato com a mãe às 17h50; aluno retirado pelo pai com autorização temporária."
                />
                {errosTrativa.tratativa ? (
                  <span className="form-error">{errosTrativa.tratativa}</span>
                ) : (
                  <span className="form-hint">Fica registrado com o seu usuário e a data/hora.</span>
                )}
              </div>
              <div className="form-field">
                <label className="form-label required" htmlFor="ocorrencias-situacao">Depois de registrar</label>
                <select id="ocorrencias-situacao"
                  className="form-select"
                  value={formTrativa.fechar ? "FECHAR" : "MANTER"}
                  onChange={(e) => setFormTrativa((p) => ({ ...p, fechar: e.target.value === "FECHAR" }))}
                >
                  <option value="FECHAR">Fechar a ocorrência</option>
                  <option value="MANTER">Manter em tratativa, ainda há o que fazer</option>
                </select>
                {formTrativa.fechar && <span className="form-hint">Ocorrência fechada não pode mais ser alterada.</span>}
              </div>
            </div>
          </>
        )}
      </Modal>

      <Modal
        isOpen={!!detalhe}
        onClose={() => setDetalhe(null)}
        title="Detalhes da ocorrência"
        footer={
          <button className="btn btn-secondary" onClick={() => setDetalhe(null)}>
            Fechar
          </button>
        }
      >
        {detalhe && (
          <>
            <div className="ac-kv mb-4">
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Quando</span>
                <span className="ac-kv-val">{formatarDataHora(detalhe.ocorridoEm)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Tipo</span>
                <span className="ac-kv-val">{rotulo(TIPOS, detalhe.tipo)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Gravidade</span>
                <span className="ac-kv-val">{rotulo(GRAVIDADES, detalhe.gravidade)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Status</span>
                <span className="ac-kv-val">{rotulo(STATUS, detalhe.status)}</span>
              </div>
              <div className="ac-kv-item">
                <span className="ac-kv-rot">Aluno</span>
                <span className="ac-kv-val">{detalhe.alunoNome || "—"}</span>
              </div>
            </div>

            <div className="ac-subcard">
              <div className="ac-subcard-titulo">Descrição</div>
              <p className="ac-meta">{detalhe.descricao}</p>
            </div>

            {detalhe.tratativa && (
              <div className="ac-subcard">
                <div className="ac-subcard-titulo">Tratativa</div>
                <p className="ac-meta">{detalhe.tratativa}</p>
                <p className="ac-meta mt-2">
                  Por <strong>{detalhe.tratadoPorNome || "—"}</strong> em {formatarDataHora(detalhe.tratadoEm)}
                </p>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
