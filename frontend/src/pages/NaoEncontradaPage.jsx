import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";

export function NaoEncontradaPage() {
  return (
    <div className="page">
      <div className="empty-state">
        <div className="empty-state-icon"><Icon name="Search" size={28} /></div>
        <h1 className="page-title">Página não encontrada</h1>
        <p>Este endereço não existe no AlfaSchool. Confira o link ou volte ao início.</p>
        <Link to="/" className="btn btn-brand">Voltar ao início</Link>
      </div>
    </div>
  );
}
