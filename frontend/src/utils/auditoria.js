/** Tradução dos códigos da trilha. As rotas novas caem no texto humanizado. */
const ACOES = {
  CRIOU: "Criou",
  ALTEROU: "Alterou",
  EXCLUIU: "Excluiu",
  LOGIN_SUCCESS: "Entrou no sistema",
  LOGIN_FAILED: "Falha de login",
  USUARIO_CRIADO: "Criou usuário",
  USUARIO_ATUALIZADO: "Alterou usuário",
  USUARIO_EXCLUIDO: "Excluiu usuário",
  USUARIO_SENHA_REDEFINIDA: "Redefiniu a senha de outra pessoa",
  USUARIO_SENHA_TROCADA: "Trocou a própria senha",
  USUARIO_PAPEL_ATRIBUIDO: "Atribuiu perfil",
  USUARIO_PERMISSOES_EXTRAS_ALTERADAS: "Alterou permissões extras",
  PLANO_FINANCEIRO_CRIADO: "Criou plano financeiro",
  PLANO_FINANCEIRO_ATUALIZADO: "Alterou plano financeiro",
  PLANO_FINANCEIRO_EXCLUIDO: "Excluiu plano financeiro",
  CONTRATO_CRIADO: "Criou contrato",
  CONTRATO_ENCERRADO: "Encerrou contrato",
  COBRANCAS_GERADAS: "Gerou cobranças do mês",
  COBRANCA_EMITIDA: "Emitiu cobrança",
  COBRANCA_PAGA: "Recebeu cobrança",
  COBRANCA_ESTORNADA: "Estornou recebimento",
  COBRANCA_CANCELADA: "Cancelou cobrança",
  PERFIL_CRIADO: "Criou perfil",
  PERFIL_EXCLUIDO: "Excluiu perfil",
  PERFIL_PERMISSOES_ALTERADAS: "Alterou permissões do perfil",
  SAAS_ACESSO_REDE: "Suporte entrou na escola",
};

const MODULOS = {
  USER: "Usuários",
  ROLE: "Perfis",
  TENANT: "Rede de ensino",
  ALUNOS: "Alunos",
  RESPONSAVEIS: "Responsáveis",
  PROFESSORES: "Professores",
  TURMAS: "Turmas",
  CURSOS: "Cursos",
  DISCIPLINAS: "Disciplinas",
  MATRICULAS: "Matrículas",
  FREQUENCIAS: "Frequência",
  AVALIACOES: "Avaliações",
  NOTAS: "Notas",
  FINANCEIRO: "Financeiro",
  ACCESS_RETIRADAS: "Retirada de alunos",
  ACCESS_AUTORIZACOES: "Autorizações de retirada",
  ACCESS_RESTRICOES: "Restrições judiciais",
  ACCESS_OCORRENCIAS: "Ocorrências",
  UNIDADES: "Escolas",
};

const humanizar = (codigo) => {
  const texto = String(codigo || "").replace(/^ACCESS_/, "").replace(/_/g, " ").toLowerCase();
  return texto ? texto[0].toUpperCase() + texto.slice(1) : "—";
};

export const rotuloAcao = (codigo) => ACOES[codigo] || humanizar(codigo);
export const rotuloModulo = (codigo) => MODULOS[codigo] || humanizar(codigo);
export const ACOES_FILTRO = Object.entries(ACOES);
export const MODULOS_FILTRO = Object.entries(MODULOS);

export function corDaAcao(codigo = "") {
  if (/EXCLU|FAILED|CANCEL|NEGAR|REVOG|SUSPENS/.test(codigo)) return "badge-danger";
  if (/^CRI|CRIAD/.test(codigo)) return "badge-success";
  if (/LOGIN/.test(codigo)) return "badge-secondary";
  return "badge-info";
}
