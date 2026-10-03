package br.com.alfaschool.backend.application.shared;

import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DisciplinaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ProfessorRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/**
 * Confere que um id recebido no corpo da requisicao existe e pertence ao
 * tenant de quem esta logado.
 *
 * Por que isto existe, e nao basta a chave estrangeira do banco:
 *
 * 1. A FK nao conhece tenant. O id da turma de outra escola satisfaz a FK
 *    perfeitamente — e grava um vinculo entre escolas, que e' exatamente o
 *    que o isolamento por tenant_id existe para impedir.
 * 2. Quando a FK barra (id que nao existe em lugar nenhum), o erro chega como
 *    violacao de integridade com SQLState 23000, indistinguivel de chave
 *    duplicada. O cliente recebia "Ja existe um registro com esses dados" e
 *    ia procurar um duplicado que nao existe.
 *
 * Validar antes de gravar troca os dois casos por uma mensagem que diz qual
 * campo esta errado.
 */
@Component
public class ReferenciasDoTenant {

    private final UnitRepository unidades;
    private final AlunoRepository alunos;
    private final TurmaRepository turmas;
    private final CursoRepository cursos;
    private final DisciplinaRepository disciplinas;
    private final ProfessorRepository professores;

    public ReferenciasDoTenant(UnitRepository unidades,
                               AlunoRepository alunos,
                               TurmaRepository turmas,
                               CursoRepository cursos,
                               DisciplinaRepository disciplinas,
                               ProfessorRepository professores) {
        this.unidades = unidades;
        this.alunos = alunos;
        this.turmas = turmas;
        this.cursos = cursos;
        this.disciplinas = disciplinas;
        this.professores = professores;
    }

    /** Unidade e' opcional em quase todo cadastro: null passa, id invalido nao. */
    public void exigirUnidade(UUID tenantId, UUID unitId) {
        if (unitId == null) {
            return;
        }
        if (!unidades.existsByIdAndTenantIdAndDeletedFalse(unitId, tenantId)) {
            recusar("A unidade informada");
        }
    }

    public void exigirAluno(UUID tenantId, UUID alunoId) {
        if (alunoId == null || !alunos.existsByIdAndTenantIdAndDeletedFalse(alunoId, tenantId)) {
            recusar("O aluno informado");
        }
    }

    public void exigirTurma(UUID tenantId, UUID turmaId) {
        if (turmaId == null || !turmas.existsByIdAndTenantIdAndDeletedFalse(turmaId, tenantId)) {
            recusar("A turma informada");
        }
    }

    public void exigirCurso(UUID tenantId, UUID cursoId) {
        if (cursoId == null || !cursos.existsByIdAndTenantIdAndDeletedFalse(cursoId, tenantId)) {
            recusar("O curso informado");
        }
    }

    public void exigirDisciplina(UUID tenantId, UUID disciplinaId) {
        if (disciplinaId == null || !disciplinas.existsByIdAndTenantIdAndDeletedFalse(disciplinaId, tenantId)) {
            recusar("A disciplina informada");
        }
    }

    public void exigirProfessor(UUID tenantId, UUID professorId) {
        if (professorId == null || !professores.existsByIdAndTenantIdAndDeletedFalse(professorId, tenantId)) {
            recusar("O professor informado");
        }
    }

    /**
     * 422 e nao 404: o recurso da URL existe, o que esta errado e' um campo do
     * corpo. A mensagem nao distingue "nao existe" de "e' de outra escola" de
     * proposito — a diferenca entre as duas confirmaria para um curioso que
     * aquele id existe em algum lugar.
     */
    private void recusar(String sujeito) {
        throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                sujeito + " não existe nesta escola.");
    }
}
