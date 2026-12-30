import { useState, useRef, useEffect } from "react";
import { api } from "../services/api";
import { Link, useLocation } from "react-router-dom";
import { usePermissao } from "../hooks/usePermissao";
import { menuItems } from "../config/menuConfig";
import { rotuloDosPerfis } from "../utils/perfis";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../hooks/useTheme";
import { Icon } from "./Icon";

// O título vem do menu: eram duas listas, e cada tela nova esquecia uma delas
// (Frequência, Notas, Financeiro e outras apareciam como "AlfaSchool").
const TITULOS = {
  ...Object.fromEntries(menuItems.map((i) => [i.path, i.titulo || i.label])),
  "/ajuda": "Como usar o sistema",
  "/meu-perfil": "Meu Perfil",
};

/** O que a busca global procura, e a permissão que a API exige em cada um. */
const BUSCAS = [
  { rota: "alunos", rotulo: "Alunos", perm: "ALUNOS_VER" },
  { rota: "responsaveis", rotulo: "Responsáveis", perm: "RESPONSAVEIS_VER" },
  { rota: "professores", rotulo: "Professores", perm: "PROFESSORES_VER" },
];

function SearchGroup({ label, items, route, onEscolher }) {
  if (!items?.length) return null;
  return (
    <div style={{ borderBottom: "1px solid var(--color-border)", padding: "8px 0" }}>
      <div style={{ fontWeight: 600, fontSize: 13, color: "var(--color-text-2)", padding: "0 16px 4px" }}>
        {label}
      </div>
      {items.map((item) => (
        <Link
          key={item.id}
          className="busca-item"
          to={`/${route}?q=${encodeURIComponent(item.nome || item.email || "")}`}
          onClick={onEscolher}
        >
          {item.nome || item.email || "Sem nome"}
        </Link>
      ))}
    </div>
  );
}

export function Header({ onMenuToggle }) {
  const { user, logout, selecionarRede } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [searchResults, setSearchResults] = useState({});
  const [searchError, setSearchError] = useState("");
  const { pode } = usePermissao();
  const buscas = BUSCAS.filter((b) => pode(b.perm));
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchDropdown, setSearchDropdown] = useState(false);
  const dropdownRef = useRef(null);

  const pageTitle = TITULOS[location.pathname] || "AlfaSchool";

  useEffect(() => {
    function handler(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const getInitials = (nome) => {
    if (!nome) return "U";
    return nome.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
  };

  // Busca global. O número descarta resposta atrasada: sem ele, a de "Ma"
  // chegando depois da de "Maria" trocava o resultado na tela.
  const buscaAtual = useRef(0);
  useEffect(() => {
    const vez = ++buscaAtual.current;
    const termo = searchValue.trim();
    setSearchError("");
    if (!termo) {
      setSearchResults({});
      setSearchDropdown(false);
      return undefined;
    }
    setSearchLoading(true);
    setSearchDropdown(true);
    const espera = setTimeout(async () => {
      const q = encodeURIComponent(termo);
      try {
        const listas = await Promise.all(
          buscas.map((b) => api.get(`/${b.rota}?q=${q}&page=0&size=5`).then((r) => [b.rota, r?.content || []]))
        );
        if (vez === buscaAtual.current) setSearchResults(Object.fromEntries(listas));
      } catch (err) {
        if (vez === buscaAtual.current) { setSearchResults({}); setSearchError(err.message); }
      } finally {
        if (vez === buscaAtual.current) setSearchLoading(false);
      }
    }, 350);
    return () => clearTimeout(espera);
    // eslint-disable-next-line
  }, [searchValue]);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    function handleClick(e) {
      if (!e.target.closest(".header-search")) setSearchDropdown(false);
    }
    if (searchDropdown) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [searchDropdown]);

  const hasResults = Object.values(searchResults).some((lista) => lista.length > 0);
  const fecharBusca = () => { setSearchDropdown(false); setSearchValue(""); };

  return (
    <header className="header">
      <div className="header-left">
        <button className="hamburger-btn" onClick={onMenuToggle} title="Abrir menu" aria-label="Abrir menu">
          <Icon name="Menu" size={22} />
        </button>
        <span className="header-title">{pageTitle}</span>
      </div>

      <div className="header-center">
        {buscas.length > 0 && (
        <div className="header-search" style={{ position: "relative" }}>
          <span className="header-search-icon">
            <Icon name="Search" size={14} />
          </span>
          <input
            type="text"
            placeholder={`Pesquisar ${buscas.map((b) => b.rotulo.toLowerCase()).join(", ")}...`}
            aria-label="Pesquisar pessoas"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            onFocus={() => searchValue && setSearchDropdown(true)}
            style={{ minWidth: 220 }}
          />
          {searchDropdown && (
            <div
              className="header-search-dropdown"
              style={{
                position: "absolute",
                top: 40,
                left: 0,
                right: 0,
                background: "var(--color-bg-2)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                zIndex: 1000,
                boxShadow: "var(--shadow-md)",
                maxHeight: 380,
                overflowY: "auto",
              }}
            >
              {searchLoading && (
                <div style={{ padding: 16, textAlign: "center", color: "var(--color-text-2)" }}>
                  Buscando...
                </div>
              )}
              {!searchLoading && (
                <>
                  {buscas.map((b) => (
                    <SearchGroup key={b.rota} label={b.rotulo} route={b.rota}
                      items={searchResults[b.rota]} onEscolher={fecharBusca} />
                  ))}
                  {searchError && (
                    <div role="alert" style={{ padding: 16, color: "var(--color-danger)" }}>{searchError}</div>
                  )}
                  {!hasResults && !searchError && (
                    <div style={{ padding: 16, color: "var(--color-text-2)", textAlign: "center" }}>
                      Nenhum resultado encontrado
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      <div className="header-right">
        {/* Ajuda CONTEXTUAL: abre o tutorial já aberto na tela em que a
            pessoa está. Um tutorial que obriga a procurar o próprio assunto
            é lido uma vez e abandonado. */}
        <Link
          className="theme-toggle"
          to={`/ajuda#${encodeURIComponent(location.pathname)}`}
          title="Como usar esta tela"
          aria-label="Como usar esta tela"
        >
          <Icon name="Info" size={18} />
        </Link>

        <button
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === "dark" ? "Modo claro" : "Modo escuro"}
        >
          <Icon name={theme === "dark" ? "Sun" : "Moon"} size={18} />
        </button>

        <div className="dropdown" ref={dropdownRef}>
          <div
            className="header-user"
            onClick={() => setDropdownOpen((v) => !v)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setDropdownOpen((v) => !v)}
          >
            <div className="header-avatar">{getInitials(user?.nome)}</div>
            <div className="header-user-texto">
              <span className="header-user-name">{user?.nome || "Usuário"}</span>
              <span className="header-user-role">
                {user?.tenantNome ? `Super Admin · ${user.tenantNome}` : rotuloDosPerfis(user?.roles)}
              </span>
            </div>
            <Icon name="ChevronDown" size={16} style={{ color: "var(--color-text-2)" }} />
          </div>

          {dropdownOpen && (
            <div className="dropdown-menu">
              <Link className="dropdown-item" to="/meu-perfil" onClick={() => setDropdownOpen(false)}>
                <Icon name="UserCog" size={16} /> Meu Perfil
              </Link>
              {/* O painel da Alfa fica fora da sidebar da escola; este é o
                  caminho de volta para quem administra a plataforma. */}
              {user?.roles?.includes("SUPER_ADMIN") && (
                <button
                  className="dropdown-item"
                  onClick={async () => {
                    setDropdownOpen(false);
                    // Volta ao tenant mestre antes de abrir o SaaS: o token da
                    // rede visitada não deve seguir a pessoa para lá.
                    try { await selecionarRede(null); } catch { /* segue mesmo assim */ }
                    window.location.href = "/saas";
                  }}
                >
                  <Icon name="Settings" size={16} /> {user?.tenantNome ? "Voltar ao painel SaaS" : "Painel SaaS"}
                </button>
              )}
              {/* Antes do Sair: e' onde a pessoa procura quando esta perdida,
                  e o tutorial se recorta sozinho pelo perfil dela. */}
              <Link
                className="dropdown-item"
                to="/ajuda"
                onClick={() => setDropdownOpen(false)}
              >
                <Icon name="Info" size={16} /> Como usar o sistema
              </Link>
              <div className="dropdown-divider" />
              <button
                className="dropdown-item danger"
                onClick={() => {
                  setDropdownOpen(false);
                  logout();
                }}
              >
                <Icon name="LogOut" size={16} /> Sair
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
