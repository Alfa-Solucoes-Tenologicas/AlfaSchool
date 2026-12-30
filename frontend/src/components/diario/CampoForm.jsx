/** Rótulo + campo + erro/dica de um formulário de cadastro. `children` é o input, com o mesmo `id`. */
export function CampoForm({ id, rotulo, obrigatorio, erro, dica, children }) {
  return (
    <div className="form-field">
      <label className={`form-label ${obrigatorio ? "required" : ""}`} htmlFor={id}>{rotulo}</label>
      {children}
      {erro ? <span className="form-error">{erro}</span> : dica && <span className="form-hint">{dica}</span>}
    </div>
  );
}
