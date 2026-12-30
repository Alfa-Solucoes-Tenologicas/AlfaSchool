import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { usePermissao } from "../hooks/usePermissao";
import { Aviso } from "../components/access/Feedback";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/api";
import { Icon } from "../components/Icon";

function KpiSkeleton() {
  return (
    <div className="kpi-grid">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="skeleton skeleton-kpi" />
      ))}
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skeleton skeleton-row" style={{ marginBottom: 1 }} />
      ))}
    </div>
  );
}

const KPI_META = [
  { key: "totalAlunos",      label: "Total de Alunos",    icon: "GraduationCap", color: "brand"   },
  { key: "totalTurmas",      label: "Turmas Ativas",      icon: "Users",         color: "success" },
  { key: "matriculasAtivas", label: "Matrículas Ativas",  icon: "ClipboardList", color: "info"    },
  { key: "totalCursos",      label: "Cursos Cadastrados", icon: "BookOpen",      color: "warning" },
];

const TIPO_ALERTA = { WARNING: "alerta", CRITICAL: "erro", ERROR: "erro" };

const ATALHOS = [
  { label: "Central de Coordenação", path: "/access/coordenacao", icon: "UserCheck", perm: "ACESSO_PAINEL_VER" },
  { label: "Fazer chamada", path: "/frequencia", icon: "CalendarCheck", perm: "DIARIO_LANCAR" },
  { label: "Lançar notas", path: "/notas", icon: "FileText", perm: "NOTAS_LANCAR" },
  { label: "Matrículas", path: "/matriculas", icon: "ClipboardList", perm: "MATRICULAS_GERIR" },
  { label: "Alunos", path: "/alunos", icon: "GraduationCap", perm: "ALUNOS_VER" },
  { label: "Turmas", path: "/turmas", icon: "Users", perm: "TURMAS_VER" },
  { label: "Financeiro", path: "/financeiro", icon: "DollarSign", perm: "FINANCEIRO_VER" },
  { label: "Autorizações de retirada", path: "/access/autorizacoes", icon: "ShieldCheck", perm: "ACESSO_AUTORIZACOES_VER" },
];

export function DashboardPage() {
  const { user } = useAuth();
  const { pode } = usePermissao();
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setDados(await api.get("/dashboard"));
    } catch (err) {
      // Um traço no lugar do número parecia "zero alunos"; erro é erro.
      setDados(null);
      // 403 aqui é perfil sem painel (não falha): mostra só os atalhos.
      if (err.status !== 403) setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const kpis = dados?.schoolKpis;
  const stats = dados?.stats || [];
  const activity = dados?.recentMatriculas || [];
  const alertas = (dados?.alerts || []).filter((a) => a.severity !== "SUCCESS");
  const atalhos = ATALHOS.filter((a) => pode(a.perm));

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Bom dia";
    if (h < 18) return "Boa tarde";
    return "Boa noite";
  };

  return (
    <div className="page">
      {/* Welcome */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {getGreeting()}, {user?.nome?.split(" ")[0] || "Usuário"}!
          </h1>
          <p className="page-subtitle">
            Aqui está um resumo do sistema — {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn btn-secondary"
            onClick={load}
            disabled={loading}
          >
            <Icon name="RefreshCw" size={14} />
            Atualizar
          </button>
        </div>
      </div>

      {error && (
        <div className="login-error">
          <Icon name="AlertCircle" size={14} /> {error}
        </div>
      )}

      {alertas.map((a) => (
        <Aviso key={`${a.type}-${a.message}`} tipo={TIPO_ALERTA[a.severity] || "info"}>{a.message}</Aviso>
      ))}

      {/* KPIs — principais. Só para quem vê alunos: a API nem manda os números
          para os outros, e a tela mostrava quatro cartões com traço. */}
      {(loading ? pode("ALUNOS_VER") : !!kpis) && (
      <div className="card">
        <div className="card-header">
          <span className="card-title">Visão Geral</span>
        </div>
        <div className="card-body">
          {loading ? (
            <KpiSkeleton />
          ) : (
            <div className="kpi-grid">
              {KPI_META.map((m) => (
                <div className="kpi-card" key={m.key}>
                  <div className="kpi-card-header">
                    <span className="kpi-label">{m.label}</span>
                    <div className={`kpi-icon ${m.color}`}>
                      <Icon name={m.icon} size={18} />
                    </div>
                  </div>
                  <div className="kpi-value">{kpis?.[m.key] ?? "—"}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Stats operacionais */}
      {!loading && stats.length > 0 && (
        <div className="card">
          <div className="card-header">
            <span className="card-title">Operacional do Dia</span>
          </div>
          <div className="card-body">
            <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
              {stats.map((s) => {
                const meta = {
                  totalStudents:  { icon: "GraduationCap", color: "brand"   },
                  totalStaff:     { icon: "UserCog",       color: "info"    },
                  attendanceToday:{ icon: "CheckSquare",   color: "success" },
                  accessToday:    { icon: "DoorOpen",      color: "brand"   },
                  overduePayments:{ icon: "AlertCircle",   color: "danger"  },
                }[s.key] || { icon: "BarChart2", color: "secondary" };
                return (
                  <div className="kpi-card" key={s.key}>
                    <div className="kpi-card-header">
                      <span className="kpi-label">{s.title}</span>
                      <div className={`kpi-icon ${meta.color}`}>
                        <Icon name={meta.icon} size={18} />
                      </div>
                    </div>
                    <div className="kpi-value">{s.value}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Recent Activity */}
      {pode("MATRICULAS_VER") && (
      <div className="card">
        <div className="card-header">
          <span className="card-title">Últimas Matrículas</span>
          <Link to="/matriculas" className="btn btn-ghost btn-sm">
            Ver todas <Icon name="ArrowRight" size={13} />
          </Link>
        </div>
        <div className="card-body-flush">
          {loading ? (
            <div style={{ padding: "12px 20px" }}>
              <ActivitySkeleton />
            </div>
          ) : activity.length === 0 ? (
            <div className="empty-state" style={{ padding: "40px 20px" }}>
              <div className="empty-state-icon">
                <Icon name="ClipboardList" size={28} />
              </div>
              <h3>Nenhuma matrícula recente</h3>
              <p>As últimas matrículas realizadas aparecerão aqui.</p>
            </div>
          ) : (
            <div className="activity-list" style={{ padding: "0 20px" }}>
              {activity.map((item, i) => (
                <div className="activity-item" key={item.id || i}>
                  <div className="activity-dot" />
                  <div className="activity-content">
                    <div className="activity-title">
                      {item.aluno_nome || item.alunoNome || "Aluno"}
                    </div>
                    <div className="activity-meta">
                      {item.turma_nome || item.turmaNome || ""}
                      {item.status ? ` · ${item.status}` : ""}
                    </div>
                  </div>
                  <div className="activity-time">
                    {item.data_matricula
                      ? new Date(item.data_matricula + "T00:00:00").toLocaleDateString("pt-BR")
                      : item.dataMatricula
                      ? new Date(item.dataMatricula + "T00:00:00").toLocaleDateString("pt-BR")
                      : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {atalhos.length > 0 && (
        <div className="card">
          <div className="card-header">
            <span className="card-title">Acesso Rápido</span>
          </div>
          <div className="card-body">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {atalhos.map((a) => (
                <Link key={a.path} to={a.path} className="btn btn-secondary">
                  <Icon name={a.icon} size={14} />
                  {a.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
