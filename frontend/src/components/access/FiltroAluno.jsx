import { useState } from "react";
import { Modal } from "../Modal";
import { Icon } from "../Icon";
import { SeletorAluno } from "../SeletorAluno";

/**
 * Filtro de aluno numa barra de filtros: um botão que abre a busca.
 *
 * O <select> com a lista de alunos parava no 200º da escola. A busca fica num
 * modal porque os resultados não cabem na barra.
 */
export function FiltroAluno({ aluno, onEscolher, rotulo = "Aluno", textoVazio = "Todos os alunos" }) {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="form-field">
      <span className="form-label">{rotulo}</span>
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => setAberto(true)}>
          <Icon name="Users" size={14} /> {aluno ? aluno.nome : textoVazio}
        </button>
        {aluno && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Tirar o filtro de aluno"
            onClick={() => onEscolher(null)}
          >
            <Icon name="X" size={13} />
          </button>
        )}
      </div>
      {aberto && (
        <Modal isOpen onClose={() => setAberto(false)} title="Escolher aluno" size="sm">
          <label className="form-label" htmlFor="filtro-aluno-busca">Nome ou CPF</label>
          <SeletorAluno
            id="filtro-aluno-busca"
            aluno={null}
            onEscolher={(a) => {
              onEscolher(a);
              setAberto(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
