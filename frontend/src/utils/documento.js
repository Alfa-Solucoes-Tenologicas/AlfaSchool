/**
 * Máscara e validação de CPF, CEP e telefone.
 *
 * Isto morava dentro de PessoasAutorizadasPage, a única tela que tinha máscara
 * de CPF. As telas de Alunos, Responsáveis e Professores não tinham nenhuma —
 * e o backend comparava a string crua, então "111.444.777-35" e "11144477735"
 * criavam dois cadastros para a mesma pessoa. O backend agora normaliza; a
 * máscara aqui existe para que a secretaria veja o CPF formatado enquanto
 * digita, e para avisar do dígito errado antes de enviar.
 */

export function somenteDigitos(v) {
  return (v || "").replace(/\D/g, "");
}

export function formatarCpf(v) {
  const d = somenteDigitos(v).slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

/** Confere os dois dígitos verificadores. Mesma regra do CpfUtils do backend. */
export function cpfValido(cpf) {
  const d = somenteDigitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(d[i]) * (10 - i);
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== Number(d[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(d[i]) * (11 - i);
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  return resto === Number(d[10]);
}

export function formatarCep(v) {
  const d = somenteDigitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function cepValido(cep) {
  const d = somenteDigitos(cep);
  return d.length === 0 || d.length === 8;
}

/** (27) 99999-0000 ou (27) 3333-0000. */
export function formatarTelefone(v) {
  const d = somenteDigitos(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function telefoneValido(tel) {
  const d = somenteDigitos(tel);
  return d.length === 0 || d.length === 10 || d.length === 11;
}

export function emailValido(email) {
  const e = (email || "").trim();
  return e.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

/** As 27 UFs. Vazio é aceito: endereço é opcional no cadastro. */
export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG",
  "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];
