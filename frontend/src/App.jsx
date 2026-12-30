import { Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./contexts/AuthContext";
import { AdminLayout } from "./layouts/AdminLayout";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PrimeiroAcessoPage } from "./pages/PrimeiroAcessoPage";
import { ExigeModulo } from "./components/ExigeModulo";
import { SaasLayout } from "./layouts/SaasLayout";
import { LoginPage } from "./pages/LoginPage";
import { PainelSalaPage } from "./pages/access/PainelSalaPage";
// ── Controle de Acesso — cadastros, permanência e relatórios (fatia H) ──
// ── Portal da Família (layout próprio, sem sidebar administrativa) ──
import { PortalLayout } from "./layouts/PortalLayout";

/**
 * Cada tela é um arquivo próprio, baixado quando a pessoa abre. Num arquivo
 * só, a portaria esperava o download do financeiro e do SaaS inteiros antes
 * de ver a fila.
 */
const tela = (carregar, nome) => lazy(() => carregar().then((m) => ({ default: m[nome] })));

const SaasVisaoGeralPage = tela(() => import("./pages/saas/SaasVisaoGeralPage"), "SaasVisaoGeralPage");
const SaasPlanosPage = tela(() => import("./pages/saas/SaasPlanosPage"), "SaasPlanosPage");
const DashboardPage = tela(() => import("./pages/DashboardPage"), "DashboardPage");
const AjudaPage = tela(() => import("./pages/AjudaPage"), "AjudaPage");
const RedesEnsinoPage = tela(() => import("./pages/saas/RedesEnsinoPage"), "RedesEnsinoPage");
const EscolasPage = tela(() => import("./pages/EscolasPage"), "EscolasPage");
const CursosPage = tela(() => import("./pages/CursosPage"), "CursosPage");
const DisciplinasPage = tela(() => import("./pages/DisciplinasPage"), "DisciplinasPage");
const TurmasPage = tela(() => import("./pages/TurmasPage"), "TurmasPage");
const ProfessoresPage = tela(() => import("./pages/ProfessoresPage"), "ProfessoresPage");
const AlunosPage = tela(() => import("./pages/AlunosPage"), "AlunosPage");
const MatriculasPage = tela(() => import("./pages/MatriculasPage"), "MatriculasPage");
const DispositivosPage = tela(() => import("./pages/DispositivosPage"), "DispositivosPage");
const FrequenciaPage = tela(() => import("./pages/FrequenciaPage"), "FrequenciaPage");
const ConteudoMinistradoPage = tela(() => import("./pages/ConteudoMinistradoPage"), "ConteudoMinistradoPage");
const NotasPage = tela(() => import("./pages/NotasPage"), "NotasPage");
const BoletimPage = tela(() => import("./pages/BoletimPage"), "BoletimPage");
const FinanceiroPage = tela(() => import("./pages/FinanceiroPage"), "FinanceiroPage");
const UsuariosPage = tela(() => import("./pages/UsuariosPage"), "UsuariosPage");
const PerfisPermissoesPage = tela(() => import("./pages/PerfisPermissoesPage"), "PerfisPermissoesPage");
const AuditoriaPage = tela(() => import("./pages/AuditoriaPage"), "AuditoriaPage");
const ResponsaveisPage = tela(() => import("./pages/ResponsaveisPage"), "ResponsaveisPage");
const AvaliacaoPage = tela(() => import("./pages/AvaliacaoPage"), "AvaliacaoPage");
const CoordenacaoPage = tela(() => import("./pages/access/CoordenacaoPage"), "CoordenacaoPage");
const PortariasPage = tela(() => import("./pages/access/PortariasPage"), "PortariasPage");
const ZonasPage = tela(() => import("./pages/access/ZonasPage"), "ZonasPage");
const SalasPage = tela(() => import("./pages/access/SalasPage"), "SalasPage");
const TurmaSalasPage = tela(() => import("./pages/access/TurmaSalasPage"), "TurmaSalasPage");
const JornadasPage = tela(() => import("./pages/access/JornadasPage"), "JornadasPage");
const AlunoJornadasPage = tela(() => import("./pages/access/AlunoJornadasPage"), "AlunoJornadasPage");
const CalendarioPage = tela(() => import("./pages/access/CalendarioPage"), "CalendarioPage");
const PessoasAutorizadasPage = tela(() => import("./pages/access/PessoasAutorizadasPage"), "PessoasAutorizadasPage");
const AutorizacoesPage = tela(() => import("./pages/access/AutorizacoesPage"), "AutorizacoesPage");
const RestricoesPage = tela(() => import("./pages/access/RestricoesPage"), "RestricoesPage");
const EquipamentosAccessPage = tela(() => import("./pages/access/EquipamentosAccessPage"), "EquipamentosAccessPage");
const PaineisPage = tela(() => import("./pages/access/PaineisPage"), "PaineisPage");
const PermanenciaPage = tela(() => import("./pages/access/PermanenciaPage"), "PermanenciaPage");
const PresentesAgoraPage = tela(() => import("./pages/access/PresentesAgoraPage"), "PresentesAgoraPage");
const RelatoriosAccessPage = tela(() => import("./pages/access/RelatoriosAccessPage"), "RelatoriosAccessPage");
const OcorrenciasPage = tela(() => import("./pages/access/OcorrenciasPage"), "OcorrenciasPage");
const PortalHomePage = tela(() => import("./pages/portal/PortalHomePage"), "PortalHomePage");
const PortalHistoricoPage = tela(() => import("./pages/portal/PortalHistoricoPage"), "PortalHistoricoPage");
const PortalAutorizacoesPage = tela(() => import("./pages/portal/PortalAutorizacoesPage"), "PortalAutorizacoesPage");
const PortalNotificacoesPage = tela(() => import("./pages/portal/PortalNotificacoesPage"), "PortalNotificacoesPage");
const PortalAjudaPage = tela(() => import("./pages/portal/PortalAjudaPage"), "PortalAjudaPage");
const MeuPerfilPage = tela(() => import("./pages/MeuPerfilPage"), "MeuPerfilPage");
const NaoEncontradaPage = tela(() => import("./pages/NaoEncontradaPage"), "NaoEncontradaPage");
const MatrizCurricularPage = tela(() => import("./pages/MatrizCurricularPage"), "MatrizCurricularPage");
const VinculosProfessoresPage = tela(() => import("./pages/VinculosProfessoresPage"), "VinculosProfessoresPage");
const MediasPage = tela(() => import("./pages/MediasPage"), "MediasPage");
const RegrasAprovacaoPage = tela(() => import("./pages/RegrasAprovacaoPage"), "RegrasAprovacaoPage");
const NotificacoesPage = tela(() => import("./pages/access/NotificacoesPage"), "NotificacoesPage");
const AgentesPage = tela(() => import("./pages/access/AgentesPage"), "AgentesPage");
const BiometriaPage = tela(() => import("./pages/access/BiometriaPage"), "BiometriaPage");
const FechamentosPage = tela(() => import("./pages/access/FechamentosPage"), "FechamentosPage");
const RetiradasHistoricoPage = tela(() => import("./pages/access/RetiradasHistoricoPage"), "RetiradasHistoricoPage");
const AcessosPortalPage = tela(() => import("./pages/access/AcessosPortalPage"), "AcessosPortalPage");
const LgpdTitularPage = tela(() => import("./pages/access/LgpdTitularPage"), "LgpdTitularPage");

function ProtectedRoute({ children, requiredRoles }) {
  const { isAuthenticated, user } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Senha criada por outra pessoa: trocar vem antes de qualquer tela.
  if (user?.mustChangePassword) {
    return <PrimeiroAcessoPage />;
  }

  if (requiredRoles && requiredRoles.length > 0) {
    const hasRole = requiredRoles.some((r) => user?.roles?.includes(r));
    if (!hasRole) {
      return <Navigate to="/" replace />;
    }
  }

  return children;
}

/**
 * O responsável não é funcionário: o lugar dele é o Portal da Família.
 *
 * Sem este desvio ele caía no layout administrativo e via um Dashboard
 * vazio, porque a única permissão dele é PORTAL_ACESSAR — parecia sistema
 * quebrado, quando na verdade era a tela errada.
 */
function RotaPorPerfil({ children }) {
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  const soResponsavel = roles.length > 0 && roles.every((r) => r === "RESPONSAVEL");

  if (soResponsavel) {
    return <Navigate to="/portal" replace />;
  }

  // O superadmin vive no tenant MESTRE, que não é escola: o Dashboard da escola
  // sai vazio (sem alunos/turmas) e parece sistema quebrado — o mesmo motivo do
  // desvio do responsável acima. O lugar dele é o painel SaaS (/saas), de onde
  // ele entra numa rede. Só desvia ENQUANTO está no mestre: ao "entrar numa
  // rede" (selecionar-rede) o tenantNome passa a existir e ele vê o Dashboard
  // daquela escola normalmente. Sem isto, logar como superadmin caía num
  // Dashboard vazio e dava a impressão de "não tenho acesso a nada".
  const superAdminNoMestre = roles.includes("SUPER_ADMIN") && !user?.tenantNome;
  if (superAdminNoMestre) {
    return <Navigate to="/saas" replace />;
  }
  return children;
}

export default function App() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  return (
    <ErrorBoundary chave={location.pathname}>
    <Suspense fallback={<div className="carregando-tela" role="status">Carregando…</div>}>
    <Routes>
      {/* Public */}
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />}
      />

      {/* Painel de sala (Smart TV): fora do ProtectedRoute e fora do
          AdminLayout. A TV não faz login — ela se identifica com o token do
          dispositivo em `?token=`. */}
      <Route path="/painel/:slug" element={<PainelSalaPage />} />

      {/* Protected — all under AdminLayout */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <RotaPorPerfil>
              <AdminLayout />
            </RotaPorPerfil>
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        {/* Acadêmico */}
        {/* Sem `perm`: o tutorial é para todo mundo que entra — ele se
            recorta sozinho pelas permissões de quem está logado. */}
        <Route path="ajuda" element={<AjudaPage />} />
        <Route path="meu-perfil" element={<MeuPerfilPage />} />
        <Route path="cursos" element={<CursosPage />} />
        <Route path="disciplinas" element={<DisciplinasPage />} />
        <Route path="matriz-curricular" element={<MatrizCurricularPage />} />
        <Route path="vinculos-professores" element={<VinculosProfessoresPage />} />
        <Route path="regras-aprovacao" element={<RegrasAprovacaoPage />} />
        <Route path="turmas" element={<TurmasPage />} />
        <Route path="professores" element={<ProfessoresPage />} />
        <Route path="alunos" element={<AlunosPage />} />
        <Route path="responsaveis" element={<ResponsaveisPage />} />
        <Route path="matriculas" element={<MatriculasPage />} />
        {/* Diário de Classe */}
        <Route path="frequencia" element={<FrequenciaPage />} />
        <Route
          path="conteudo-ministrado"
          element={<ConteudoMinistradoPage />}
        />
        <Route path="avaliacoes" element={<AvaliacaoPage />} />
        <Route path="notas" element={<NotasPage />} />
        <Route path="boletim" element={<BoletimPage />} />
        <Route path="medias" element={<MediasPage />} />
        {/* Financeiro */}
        <Route path="financeiro" element={<FinanceiroPage />} />
        {/* Escola */}
        <Route path="dispositivos" element={<DispositivosPage />} />
        {/* Controle de acesso — bloco contratável. A rota-mãe explica quando
            a escola não tem o módulo, em vez de deixar cada tela dar 403. */}
        <Route element={<ExigeModulo codigo="ACCESS" />}>
          <Route path="access/coordenacao" element={<CoordenacaoPage />} />
          {/* Cadastros, permanência e relatórios (fatia H) */}
          <Route path="access/portarias" element={<PortariasPage />} />
          <Route path="access/zonas" element={<ZonasPage />} />
          <Route path="access/salas" element={<SalasPage />} />
          <Route path="access/turma-salas" element={<TurmaSalasPage />} />
          <Route path="access/jornadas" element={<JornadasPage />} />
          <Route path="access/aluno-jornadas" element={<AlunoJornadasPage />} />
          <Route path="access/calendario" element={<CalendarioPage />} />
          <Route
            path="access/pessoas-autorizadas"
            element={<PessoasAutorizadasPage />}
          />
          <Route path="access/autorizacoes" element={<AutorizacoesPage />} />
          <Route path="access/restricoes" element={<RestricoesPage />} />
          <Route
            path="access/equipamentos"
            element={<EquipamentosAccessPage />}
          />
          <Route path="access/paineis" element={<PaineisPage />} />
          <Route path="access/permanencia" element={<PermanenciaPage />} />
          <Route path="access/presentes-agora" element={<PresentesAgoraPage />} />
          <Route path="access/relatorios" element={<RelatoriosAccessPage />} />
          <Route path="access/ocorrencias" element={<OcorrenciasPage />} />
          <Route path="access/retiradas" element={<RetiradasHistoricoPage />} />
          <Route path="access/biometria" element={<BiometriaPage />} />
          <Route path="access/fechamentos" element={<FechamentosPage />} />
          <Route path="access/notificacoes" element={<NotificacoesPage />} />
          <Route path="access/agentes" element={<AgentesPage />} />
          <Route path="access/portal-familias" element={<AcessosPortalPage />} />
        </Route>

        {/* Sistema */}
        <Route path="usuarios" element={<UsuariosPage />} />
        <Route path="perfis" element={<PerfisPermissoesPage />} />
        <Route path="auditoria" element={<AuditoriaPage />} />
        <Route path="lgpd" element={<LgpdTitularPage />} />

        {/* Escolas (unidades) são da própria rede: quem tem ESCOLA_VER vê.
            Ficavam presas ao SUPER_ADMIN por engano. */}
        <Route path="escolas" element={<EscolasPage />} />
        <Route path="*" element={<NaoEncontradaPage />} />
      </Route>

      {/* Painel SaaS — a administração da Alfa, fora do painel da escola.
          Layout próprio, sem sidebar, como no AlfaControl. */}
      <Route
        path="/saas"
        element={
          <ProtectedRoute requiredRoles={["SUPER_ADMIN"]}>
            <SaasLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<SaasVisaoGeralPage />} />
        <Route path="redes" element={<RedesEnsinoPage />} />
        <Route path="planos" element={<SaasPlanosPage />} />
        <Route path="meu-perfil" element={<MeuPerfilPage />} />
        <Route path="*" element={<NaoEncontradaPage />} />
      </Route>

      {/* Portal da Família — layout próprio, sem sidebar administrativa (fatia H) */}
      <Route
        path="/portal"
        element={
          <ProtectedRoute>
            <PortalLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PortalHomePage />} />
        <Route path="historico" element={<PortalHistoricoPage />} />
        <Route path="autorizacoes" element={<PortalAutorizacoesPage />} />
        <Route path="notificacoes" element={<PortalNotificacoesPage />} />
        <Route path="ajuda" element={<PortalAjudaPage />} />
        <Route path="meu-perfil" element={<MeuPerfilPage />} />
        <Route path="*" element={<NaoEncontradaPage />} />
      </Route>
    </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
