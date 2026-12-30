const ROTULOS = {
  SUPER_ADMIN: "Super Admin",
  DIRETOR: "Diretor",
  COORDENACAO: "Coordenação",
  SECRETARIA: "Secretaria",
  PROFESSOR: "Professor",
  PORTARIA: "Portaria",
  FINANCEIRO: "Financeiro",
  RESPONSAVEL: "Responsável",
};

/** "COORDENACAO" → "Coordenação". Perfil criado pela escola sai com o nome que ela deu. */
export function rotuloDosPerfis(roles) {
  return (roles || []).map((r) => ROTULOS[r] || r).join(", ");
}
