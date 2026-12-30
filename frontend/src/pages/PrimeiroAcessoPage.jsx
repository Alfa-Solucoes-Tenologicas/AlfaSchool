import { useAuth } from "../contexts/AuthContext";
import { TrocaSenhaForm } from "../components/TrocaSenhaForm";

/**
 * Quem recebeu a senha de outra pessoa troca antes de continuar. Vale para
 * a equipe e para a família: a senha provisória foi digitada por alguém.
 */
export function PrimeiroAcessoPage() {
  const { user, logout, updateUserInfo } = useAuth();
  return (
    <div className="login-page">
      <div className="login-bg-shapes" />
      <div className="login-card" style={{ position: "relative", zIndex: 1 }}>
        <h1 className="page-title">Crie a sua senha</h1>
        <p className="page-subtitle" style={{ marginBottom: 20 }}>
          Olá, {user?.nome?.split(" ")[0] || "bem-vindo"}. A senha que você usou foi criada por outra
          pessoa. Escolha uma que só você saiba para continuar.
        </p>
        <TrocaSenhaForm
          textoBotao="Salvar e continuar"
          onTrocada={() => updateUserInfo({ mustChangePassword: false })}
        />
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={logout}>
          Sair
        </button>
      </div>
    </div>
  );
}
