import { useState } from "react";
import { api } from "../services/api";
import { useLista } from "../hooks/useLista";
import { useConsulta, buscarTudo } from "../hooks/useConsulta";
import { usePermissao } from "../hooks/usePermissao";
import { formatarData } from "../utils/tempo";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { ConfirmarModal } from "../components/access/ConfirmarModal";
import { Feedback } from "../components/access/Feedback";
import { LinhasEstado } from "../components/access/EstadoLista";
import { SeletorTurmaDisciplina } from "../components/diario/SeletorTurmaDisciplina";
import { AvaliacaoFormModal } from "../components/diario/AvaliacaoFormModal";
import { LancamentoNotas } from "../components/diario/LancamentoNotas";
import { useDescarte } from "../components/diario/useDescarte";
import {
  STATUS_AVALIACAO, TIPOS_AVALIACAO, formatarNota, opcoesPeriodo, rotuloPeriodo, rotuloTipo, statusAvaliacao,
} from "../components/diario/vocabulario";

const SEM_FILTRO = { turmaId: "", disciplinaId: "", periodo: "", tipo: "", status: "" };

export function AvaliacaoPage() {
  const { pode } = usePermissao();
  const podeEditar = pode("DIARIO_LANCAR");
  const podeVerNotas = pode("NOTAS_VER");
  const [filtros, setFiltros] = useState(SEM_FILTRO);
  const lista = useLista("/avaliacoes", filtros);
  const turmas = useConsulta("/turmas", buscarTudo);
  const disciplinas = useConsulta("/disciplinas", buscarTudo);
  const [formulario, setFormulario] = useState(null); // {avaliacao} ou {avaliacao: null} para nova
  const [lancando, setLancando] = useState(null);
  const [excluindo, setExcluindo] = useState(null);
  const [erroExcluir, setErroExcluir] = useState("");
  const [processando, setProcessando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const descarte = useDescarte();
  const fecharNotas = () => descarte.tentar(() => setLancando(null));

  const filtrar = (campo) => (v) => setFiltros((f) => ({ ...f, [campo]: v?.target ? v.target.value : v }));
  const nome = (consulta, id) => consulta.dados?.find((x) => x.id === id)?.nome || "—";
  const filtrado = Object.values(filtros).some(Boolean);

  const excluir = async () => {
    setProcessando(true);
    setErroExcluir("");
    try {
      await api.delete(`/avaliacoes/${excluindo.id}`);
      setExcluindo(null);
      setAviso({ tipo: "sucesso", mensagem: "Avaliação excluída." });
      lista.recarregar();
    } catch (e) {
      setErroExcluir(e.message);
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Avaliações</h1>
          <p className="page-subtitle">Provas, trabalhos e atividades que formam a média</p>
        </div>
        {podeEditar && (
          <button className="btn btn-brand" onClick={() => setFormulario({ avaliacao: null })}>
            <Icon name="Plus" size={14} /> Nova avaliação
          </button>
        )}
      </div>

      <SeletorTurmaDisciplina prefixo="avaliacao" opcional turmaId={filtros.turmaId} onTurma={filtrar("turmaId")}
        disciplinaId={filtros.disciplinaId} onDisciplina={filtrar("disciplinaId")}>
        <div className="form-field">
          <label className="form-label" htmlFor="avaliacao-periodo">Período</label>
          <select id="avaliacao-periodo" className="form-select" value={filtros.periodo} onChange={filtrar("periodo")}>
            <option value="">Todos</option>
            {opcoesPeriodo([...lista.itens.map((a) => a.periodo), filtros.periodo]).map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="avaliacao-tipo">Tipo</label>
          <select id="avaliacao-tipo" className="form-select" value={filtros.tipo} onChange={filtrar("tipo")}>
            <option value="">Todos</option>
            {TIPOS_AVALIACAO.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label className="form-label" htmlFor="avaliacao-status">Status</label>
          <select id="avaliacao-status" className="form-select" value={filtros.status} onChange={filtrar("status")}>
            <option value="">Todos</option>
            {STATUS_AVALIACAO.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        {filtrado && (
          <button className="btn btn-secondary" onClick={() => setFiltros(SEM_FILTRO)}>Limpar</button>
        )}
      </SeletorTurmaDisciplina>

      <Feedback tipo={aviso?.tipo} mensagem={aviso?.mensagem} onFechar={() => setAviso(null)} />

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Avaliação</th><th>Turma</th><th>Disciplina</th><th>Período</th><th>Data</th>
              <th>Peso</th><th>Vale</th><th>Notas</th><th>Status</th><th>Ações</th>
            </tr>
          </thead>
          <tbody>
            <LinhasEstado colSpan={10} carregando={lista.carregando} erro={lista.erro} vazio={lista.itens.length === 0}
              icone="ClipboardCheck" tituloVazio="Nenhuma avaliação encontrada"
              textoVazio={filtrado ? "Nenhuma avaliação com esses filtros." : "Crie a primeira avaliação para lançar notas."}
              onTentarNovamente={lista.recarregar} />
            {!lista.carregando && !lista.erro && lista.itens.map((a) => {
              const status = statusAvaliacao(a.status);
              return (
                <tr key={a.id}>
                  <td><strong>{a.nome}</strong><div className="ac-meta">{rotuloTipo(a.tipo)}</div></td>
                  <td className="td-muted">{nome(turmas, a.turmaId)}</td>
                  <td className="td-muted">{nome(disciplinas, a.disciplinaId)}</td>
                  <td className="td-muted">{a.periodo ? rotuloPeriodo(a.periodo) : "—"}</td>
                  <td className="td-muted">{a.dataAvaliacao ? formatarData(a.dataAvaliacao) : "—"}</td>
                  <td className="td-muted">{formatarNota(a.peso)}</td>
                  <td className="td-muted">{formatarNota(a.notaMaxima)}</td>
                  <td className="td-muted">{a.notasLancadas}</td>
                  <td><span className={`badge ${status.badge}`}>{status.label}</span></td>
                  <td>
                    <div className="td-actions">
                      {podeVerNotas && (
                        <button className="btn btn-secondary btn-sm" onClick={() => setLancando(a)}>
                          <Icon name="Edit3" size={13} /> Notas
                        </button>
                      )}
                      {podeEditar && (
                        <>
                          <button className="btn btn-ghost btn-sm" onClick={() => setFormulario({ avaliacao: a })}
                            title="Editar" aria-label={`Editar ${a.nome}`}><Icon name="Edit" size={13} /></button>
                          <button className="btn btn-ghost btn-sm text-danger"
                            onClick={() => { setErroExcluir(""); setExcluindo(a); }}
                            title="Excluir" aria-label={`Excluir ${a.nome}`}><Icon name="Trash" size={13} /></button>
                        </>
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

      {formulario && (
        <AvaliacaoFormModal avaliacao={formulario.avaliacao} turmaId={filtros.turmaId} disciplinaId={filtros.disciplinaId}
          onFechar={() => setFormulario(null)}
          onSalva={() => {
            setAviso({ tipo: "sucesso", mensagem: formulario.avaliacao ? "Avaliação atualizada." : "Avaliação criada." });
            setFormulario(null);
            lista.recarregar();
          }} />
      )}

      <Modal isOpen={!!lancando} onClose={fecharNotas} size="lg"
        title={lancando ? `Notas — ${lancando.nome}` : ""}
        footer={<button className="btn btn-secondary" onClick={fecharNotas}>Fechar</button>}>
        {lancando && (
          <>
            <p className="ac-meta">{nome(turmas, lancando.turmaId)} · {nome(disciplinas, lancando.disciplinaId)}</p>
            <LancamentoNotas key={lancando.id} avaliacao={lancando} onSalvo={lista.recarregar} onAlterado={descarte.marcar} />
          </>
        )}
      </Modal>

      <ConfirmarModal aberto={!!excluindo} titulo="Excluir esta avaliação?" textoConfirmar="Excluir"
        processando={processando} erro={erroExcluir} onCancelar={() => setExcluindo(null)} onConfirmar={excluir}>
        <p><strong>{excluindo?.nome}</strong></p>
        <p className="mt-2">
          {excluindo?.notasLancadas > 0
            ? `As ${excluindo.notasLancadas} nota(s) lançada(s) saem junto e a média desses alunos é recalculada.`
            : "Nenhuma nota foi lançada nesta avaliação."}
        </p>
      </ConfirmarModal>
      {descarte.janela}
    </div>
  );
}
