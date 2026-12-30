import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { TrocaSenhaForm } from "../components/TrocaSenhaForm";
import { Feedback } from "../components/access/Feedback";
import { rotuloDosPerfis } from "../utils/perfis";

/** Os dados de quem está logado. Serve à equipe e ao Portal da Família. */
export function MeuPerfilPage() {
  const { user } = useAuth();
  const [feedback, setFeedback] = useState(null);

  const dados = [
    ["Nome", user?.nome],
    ["E-mail de acesso", user?.email],
    ["Perfil", rotuloDosPerfis(user?.roles)],
    ["Escola", user?.tenantNome || user?.escolaNome],
  ];

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Meu Perfil</h1>
          <p className="page-subtitle">Seus dados de acesso e a sua senha</p>
        </div>
      </div>

      <Feedback tipo={feedback?.tipo} mensagem={feedback?.mensagem} onFechar={() => setFeedback(null)} />

      <div className="card">
        <div className="card-header"><span className="card-title">Dados de acesso</span></div>
        <div className="card-body">
          <div className="form-grid-2">
            {dados.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <div className="form-label">{rotulo}</div>
                <div style={{ marginTop: 4, overflowWrap: "anywhere" }}>{valor || "—"}</div>
              </div>
            ))}
          </div>
          <p className="form-hint" style={{ marginTop: 16 }}>
            Para corrigir nome, e-mail ou perfil, fale com quem administra os usuários da escola.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><span className="card-title">Trocar senha</span></div>
        <div className="card-body" style={{ maxWidth: 440 }}>
          <TrocaSenhaForm
            onTrocada={() => setFeedback({ tipo: "sucesso", mensagem: "Senha trocada. Use a nova no próximo acesso." })}
          />
        </div>
      </div>
    </div>
  );
}
