const SITUACOES = {
  a_vencer: ["A vencer", "text-warning"],
  vencido: ["Vencida", "text-danger"],
  pago: ["Paga", "text-success"],
  cancelado: ["Cancelada", "text-muted"],
  ativo: ["Ativo", "text-success"],
  inativo: ["Inativo", "text-muted"],
  encerrado: ["Encerrado", "text-muted"],
};

/** Ponto + palavra, como manda o .interface-design/system.md. */
export function Situacao({ valor }) {
  const [rotulo, cor] = SITUACOES[valor] || [valor || "—", "text-muted"];
  return (
    <span className={`status-dot text-sm font-medium ${cor}`} style={{ whiteSpace: "nowrap" }}>
      {rotulo}
    </span>
  );
}
