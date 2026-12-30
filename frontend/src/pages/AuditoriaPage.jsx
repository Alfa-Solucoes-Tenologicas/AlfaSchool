import { useState, useEffect, useCallback } from "react";
import { api } from "../services/api";
import { Modal } from "../components/Modal";
import { Pagination } from "../components/Pagination";
import { Icon } from "../components/Icon";
import { formatarDataHora } from "../utils/tempo";
import { ACOES_FILTRO, MODULOS_FILTRO, corDaAcao, rotuloAcao, rotuloModulo } from "../utils/auditoria";

const PAGE_SIZE = 20;
const FILTROS_VAZIOS = { modulo: "", acao: "", usuario: "", dateFrom: "", dateTo: "" };

function Campo({ rotulo, children }) {
  return (
    <div>
      <div className="form-label">{rotulo}</div>
      <div style={{ marginTop: 4, overflowWrap: "anywhere" }}>{children || "—"}</div>
    </div>
  );
}

export function AuditoriaPage() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [filters, setFilters] = useState(FILTROS_VAZIOS);
  // O que está valendo na lista. Separado do formulário para a paginação não
  // aplicar sozinha um filtro que a pessoa ainda está montando.
  const [aplicados, setAplicados] = useState(FILTROS_VAZIOS);

  const load = useCallback(async (p, f) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: p, size: PAGE_SIZE });
      Object.entries(f).forEach(([k, v]) => { if (v) params.set(k, v); });
      const data = await api.get(`/auditoria?${params}`);
      setLogs(data?.content || []);
      setTotal(data?.totalElements ?? 0);
      setPage(p);
      setAplicados(f);
    } catch (err) {
      setError(err.message);
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(0, FILTROS_VAZIOS); }, [load]);

  const campo = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Auditoria</h1>
          <p className="page-subtitle">Quem fez o quê, quando e de onde</p>
        </div>
        <button className="btn btn-secondary" onClick={() => load(page, aplicados)} disabled={loading}>
          <Icon name="RefreshCw" size={14} />
          Atualizar
        </button>
      </div>

      <div className="card">
        <div className="card-body">
          <form className="filter-bar" onSubmit={(e) => { e.preventDefault(); load(0, filters); }}>
            <div className="form-field">
              <label className="form-label" htmlFor="auditoria-usuario">Usuário</label>
              <input id="auditoria-usuario" className="form-input" placeholder="Nome ou e-mail"
                value={filters.usuario} onChange={campo("usuario")} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="auditoria-modulo">Módulo</label>
              <select id="auditoria-modulo" className="form-select" value={filters.modulo} onChange={campo("modulo")}>
                <option value="">Todos</option>
                {MODULOS_FILTRO.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="auditoria-acao">Ação</label>
              <select id="auditoria-acao" className="form-select" value={filters.acao} onChange={campo("acao")}>
                <option value="">Todas</option>
                {ACOES_FILTRO.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="auditoria-de">De</label>
              <input id="auditoria-de" type="date" className="form-input" max={filters.dateTo || undefined}
                value={filters.dateFrom} onChange={campo("dateFrom")} />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="auditoria-ate">Até</label>
              <input id="auditoria-ate" type="date" className="form-input" min={filters.dateFrom || undefined}
                value={filters.dateTo} onChange={campo("dateTo")} />
            </div>
            <div className="form-field" style={{ justifyContent: "flex-end" }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" className="btn btn-brand"><Icon name="Filter" size={14} /> Filtrar</button>
                <button type="button" className="btn btn-secondary"
                  onClick={() => { setFilters(FILTROS_VAZIOS); load(0, FILTROS_VAZIOS); }}>
                  Limpar
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {error && <div className="login-error" role="alert"><Icon name="AlertCircle" size={14} /> {error}</div>}

      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Data / Hora</th>
              <th>Usuário</th>
              <th>Ação</th>
              <th>Módulo</th>
              <th>IP</th>
              <th>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 10 }).map((_, i) => (
                <tr key={i}>{Array.from({ length: 6 }).map((_, j) => <td key={j}><div className="skeleton skeleton-text" /></td>)}</tr>
              ))
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="empty-state">
                    <div className="empty-state-icon"><Icon name="Shield" size={28} /></div>
                    <h3>Nenhum registro encontrado</h3>
                    <p>{Object.values(aplicados).some(Boolean) ? "Ajuste ou limpe os filtros." : "As ações da equipe aparecem aqui."}</p>
                  </div>
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td className="td-muted">{formatarDataHora(log.timestamp)}</td>
                  <td>{log.usuarioNome}</td>
                  <td><span className={`badge ${corDaAcao(log.action)}`}>{rotuloAcao(log.action)}</span></td>
                  <td>{rotuloModulo(log.entity)}</td>
                  <td className="td-muted">{log.ipAddress || "—"}</td>
                  <td>
                    <button className="btn btn-ghost btn-sm" onClick={() => setSelected(log)} title="Ver detalhes" aria-label="Ver detalhes">
                      <Icon name="Eye" size={13} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} total={total} pageSize={PAGE_SIZE}
          onPageChange={(p) => load(p, aplicados)} />
      </div>

      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title="Detalhes do registro">
        {selected && (
          <div className="form-grid-2">
            <Campo rotulo="Data / Hora">{formatarDataHora(selected.timestamp)}</Campo>
            <Campo rotulo="IP">{selected.ipAddress}</Campo>
            <Campo rotulo="Usuário">{selected.usuarioNome}</Campo>
            <Campo rotulo="E-mail">{selected.usuarioEmail}</Campo>
            <Campo rotulo="Ação">{rotuloAcao(selected.action)}</Campo>
            <Campo rotulo="Módulo">{rotuloModulo(selected.entity)}</Campo>
            <Campo rotulo="Código do registro">{selected.entityId}</Campo>
          </div>
        )}
      </Modal>
    </div>
  );
}
