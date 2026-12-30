import { useState } from "react";
import { api } from "../services/api";
import { Icon } from "./Icon";

const VAZIO = { atual: "", nova: "", repetir: "" };

/** Troca da própria senha. Usado em Meu Perfil e no primeiro acesso. */
export function TrocaSenhaForm({ onTrocada, textoBotao = "Trocar senha" }) {
  const [form, setForm] = useState(VAZIO);
  const [erros, setErros] = useState({});
  const [salvando, setSalvando] = useState(false);

  const campo = (chave) => (e) => {
    setForm((p) => ({ ...p, [chave]: e.target.value }));
    setErros((p) => ({ ...p, [chave]: "", geral: "" }));
  };

  const enviar = async (e) => {
    e.preventDefault();
    const novos = {};
    if (!form.atual) novos.atual = "Informe a senha atual.";
    if (form.nova.length < 8) novos.nova = "Use ao menos 8 caracteres.";
    else if (form.nova === form.atual) novos.nova = "A nova senha precisa ser diferente da atual.";
    if (form.repetir !== form.nova) novos.repetir = "As duas senhas não são iguais.";
    setErros(novos);
    if (Object.keys(novos).length > 0) return;

    setSalvando(true);
    try {
      await api.post("/auth/alterar-senha", { senhaAtual: form.atual, novaSenha: form.nova });
      setForm(VAZIO);
      onTrocada?.();
    } catch (err) {
      setErros({ geral: err.message });
    } finally {
      setSalvando(false);
    }
  };

  const linha = (chave, rotulo, autoComplete) => (
    <div className="form-field">
      <label className="form-label required" htmlFor={`senha-${chave}`}>{rotulo}</label>
      <input
        id={`senha-${chave}`}
        type="password"
        className={`form-input ${erros[chave] ? "error" : ""}`}
        autoComplete={autoComplete}
        maxLength={72}
        value={form[chave]}
        onChange={campo(chave)}
        aria-invalid={erros[chave] ? "true" : undefined}
      />
      {erros[chave] && <span className="form-error">{erros[chave]}</span>}
    </div>
  );

  return (
    <form className="form-grid" onSubmit={enviar} noValidate>
      {erros.geral && (
        <div className="login-error" role="alert"><Icon name="AlertCircle" size={14} /> {erros.geral}</div>
      )}
      {linha("atual", "Senha atual", "current-password")}
      {linha("nova", "Nova senha", "new-password")}
      {linha("repetir", "Repita a nova senha", "new-password")}
      <div>
        <button type="submit" className="btn btn-brand" disabled={salvando}>
          {salvando ? "Salvando..." : textoBotao}
        </button>
      </div>
    </form>
  );
}
