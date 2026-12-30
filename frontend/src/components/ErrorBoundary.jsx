import { Component } from "react";
import { Icon } from "./Icon";

/**
 * Um erro de JavaScript numa tela apagava o sistema inteiro: página em
 * branco, sem menu e sem explicação. Aqui só o miolo cai, e a pessoa sabe o
 * que fazer. `chave` muda com a rota, então navegar já recupera.
 */
export class ErrorBoundary extends Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    console.error("Falha ao desenhar a tela", erro, info?.componentStack);
  }

  componentDidUpdate(anterior) {
    if (this.state.erro && anterior.chave !== this.props.chave) this.setState({ erro: null });
  }

  render() {
    if (!this.state.erro) return this.props.children;
    // Depois de uma publicação nova, a aba antiga pede um arquivo que não
    // existe mais. Recarregar resolve, e é o que o botão faz.
    const versaoNova = /dynamically imported module|Importing a module script failed|ChunkLoad/i.test(
      this.state.erro?.message || ""
    );
    return (
      <div className="page">
        <div className="empty-state" role="alert">
          <div className="empty-state-icon"><Icon name="AlertTriangle" size={28} /></div>
          <h3>{versaoNova ? "O sistema foi atualizado" : "Esta tela encontrou um erro"}</h3>
          <p>
            {versaoNova
              ? "Recarregue a página para usar a versão nova."
              : "O restante do sistema continua funcionando. Recarregue; se repetir, avise o suporte dizendo o que você estava fazendo."}
          </p>
          <button className="btn btn-brand" onClick={() => window.location.reload()}>
            <Icon name="RefreshCw" size={14} /> Recarregar
          </button>
        </div>
      </div>
    );
  }
}
