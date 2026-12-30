package br.com.alfaschool.backend.pedagogico;

import br.com.alfaschool.backend.application.curso.CursoService;
import br.com.alfaschool.backend.application.diario.ConteudoMinistradoService;
import br.com.alfaschool.backend.application.diario.dto.ConteudoMinistradoRequest;
import br.com.alfaschool.backend.application.disciplina.DisciplinaService;
import br.com.alfaschool.backend.application.matriz.MatrizCurricularService;
import br.com.alfaschool.backend.application.matriz.dto.MatrizRequest;
import br.com.alfaschool.backend.application.matriz.dto.MatrizResponse;
import br.com.alfaschool.backend.application.professor.ProfessorService;
import br.com.alfaschool.backend.application.turma.TurmaService;
import br.com.alfaschool.backend.application.vinculo.VinculoController;
import br.com.alfaschool.backend.application.vinculo.VinculoService;
import br.com.alfaschool.backend.application.vinculo.dto.VinculoRequest;
import br.com.alfaschool.backend.application.vinculo.dto.VinculoResponse;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.domain.disciplina.Disciplina;
import br.com.alfaschool.backend.domain.professor.Professor;
import br.com.alfaschool.backend.domain.shared.BaseEntity;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Cursos, turmas, disciplinas, professores e as ligacoes entre eles. */
@DataJpaTest(showSql = false)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
@Import({CursoService.class, TurmaService.class, DisciplinaService.class, ProfessorService.class,
        VinculoService.class, MatrizCurricularService.class, ConteudoMinistradoService.class})
class CadastroPedagogicoTest {

    @Autowired private TestEntityManager em;
    @Autowired private CursoService cursos;
    @Autowired private TurmaService turmas;
    @Autowired private DisciplinaService disciplinas;
    @Autowired private ProfessorService professores;
    @Autowired private VinculoService vinculos;
    @Autowired private MatrizCurricularService matriz;
    @Autowired private ConteudoMinistradoService conteudos;

    private final UUID escola = UUID.randomUUID();
    private final UUID outraEscola = UUID.randomUUID();
    private Curso curso;
    private Turma turma;
    private Disciplina disciplina;
    private Professor professor;
    private Disciplina alheia;

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(escola);
        curso = new Curso();
        curso.setNome("Fundamental");
        curso.setCodigo("EF2");
        gravar(escola, curso);
        turma = new Turma();
        turma.setNome("6º A");
        turma.setCursoId(curso.getId());
        turma.setAnoLetivo(2026);
        turma.setProfessorResponsavel("Marta");
        gravar(escola, turma);
        disciplina = novaDisciplina(escola, "Matemática");
        professor = new Professor();
        professor.setNome("Rui");
        gravar(escola, professor);
        alheia = novaDisciplina(outraEscola, "Física");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    @DisplayName("vinculo volta com os nomes, e a lista de uma escola nao mostra a da outra")
    void vinculoComNomes() {
        vinculos.create(new VinculoRequest(professor.getId(), turma.getId(), disciplina.getId()));
        VinculoResponse v = vinculos.list(null, null).get(0);
        assertThat(List.of(v.professorNome(), v.turmaNome(), v.disciplinaNome()))
                .containsExactly("Rui", "6º A", "Matemática");
        assertThat(vinculos.list(turma.getId(), UUID.randomUUID())).isEmpty();

        TenantContext.setTenantId(outraEscola);
        assertThat(vinculos.list(null, null)).isEmpty();
        assertThat(vinculos.list(turma.getId(), null)).isEmpty();
    }

    @Test
    @DisplayName("vinculo, matriz e conteudo recusam disciplina de outra escola")
    void referenciaAlheia() {
        recusa(() -> vinculos.create(new VinculoRequest(professor.getId(), turma.getId(), alheia.getId())),
                HttpStatus.BAD_REQUEST, "Disciplina");
        recusa(() -> matriz.create(new MatrizRequest(curso.getId(), alheia.getId(), "ANUAL", 80, true)),
                HttpStatus.BAD_REQUEST, "Disciplina");
        recusa(() -> conteudos.create(new ConteudoMinistradoRequest(turma.getId(), alheia.getId(), null,
                LocalDate.of(2026, 3, 10), "Frações", null, null)), HttpStatus.BAD_REQUEST, "Disciplina");
    }

    @Test
    @DisplayName("vinculos seguem a permissao de TURMAS, nao a de responsaveis")
    void permissaoDosVinculos() {
        assertThat(Arrays.stream(VinculoController.class.getDeclaredMethods())
                .filter(m -> m.isAnnotationPresent(PreAuthorize.class))
                .map(m -> m.getAnnotation(PreAuthorize.class).value()))
                .hasSize(3).allMatch(v -> v.contains("PERM_TURMAS_"));
    }

    @Test
    @DisplayName("matriz: edita carga horaria e nao deixa repetir a disciplina no periodo")
    void matrizEditavel() {
        MatrizResponse item = matriz.create(new MatrizRequest(curso.getId(), disciplina.getId(), " ANUAL ", 80, true));
        assertThat(item.periodo()).isEqualTo("ANUAL");
        assertThat(item.disciplinaNome()).isEqualTo("Matemática");
        recusa(() -> matriz.create(new MatrizRequest(curso.getId(), disciplina.getId(), "ANUAL", 80, true)),
                HttpStatus.CONFLICT, "já vinculada");
        assertThat(matriz.update(item.id(), new MatrizRequest(curso.getId(), disciplina.getId(), "ANUAL", 120, false))
                .cargaHoraria()).isEqualTo(120);
        TenantContext.setTenantId(outraEscola);
        recusa(() -> matriz.delete(item.id()), HttpStatus.NOT_FOUND, "Vínculo");
    }

    @Test
    @DisplayName("nao se exclui curso com turma, nem turma, disciplina ou professor com vinculo")
    void exclusaoComVinculo() {
        vinculos.create(new VinculoRequest(professor.getId(), turma.getId(), disciplina.getId()));
        recusa(() -> cursos.delete(curso.getId()), HttpStatus.CONFLICT, "turmas");
        recusa(() -> turmas.delete(turma.getId()), HttpStatus.CONFLICT, "professores vinculados");
        recusa(() -> disciplinas.delete(disciplina.getId()), HttpStatus.CONFLICT, "professor vinculado");
        recusa(() -> professores.delete(professor.getId()), HttpStatus.CONFLICT, "vinculado a turmas");

        vinculos.delete(vinculos.list(null, null).get(0).id());
        professores.delete(professor.getId());
        disciplinas.delete(disciplina.getId());
        turmas.delete(turma.getId());
        cursos.delete(curso.getId());
        assertThat(cursos.list(null, null, PageRequest.of(0, 10))).isEmpty();
    }

    @Test
    @DisplayName("buscas acham pelo que a tela promete: codigo do curso, professor e ano da turma")
    void buscas() {
        PageRequest pagina = PageRequest.of(0, 10);
        assertThat(cursos.list("ef2", "PRESENCIAL", pagina)).hasSize(1);
        assertThat(cursos.list(null, "ead", pagina)).isEmpty();
        assertThat(turmas.list("marta", curso.getId(), 2026, pagina)).hasSize(1);
        assertThat(turmas.list(null, null, 2025, pagina)).isEmpty();
        TenantContext.setTenantId(outraEscola);
        assertThat(turmas.list("marta", null, null, pagina)).isEmpty();
    }

    @Test
    @DisplayName("editar o conteudo nao pode cair em cima do registro de outra aula")
    void conteudoDuplicadoNaEdicao() {
        LocalDate dia = LocalDate.of(2026, 3, 10);
        Disciplina historia = novaDisciplina(escola, "História");
        conteudos.create(new ConteudoMinistradoRequest(turma.getId(), disciplina.getId(), null, dia, "A", null, null));
        UUID id = conteudos.create(new ConteudoMinistradoRequest(turma.getId(), historia.getId(), null, dia, "B",
                null, null)).id();
        recusa(() -> conteudos.update(id, new ConteudoMinistradoRequest(turma.getId(), disciplina.getId(), null, dia,
                "B", null, null)), HttpStatus.CONFLICT, "Já existe conteúdo");
    }

    private void recusa(ThrowingCallable acao, HttpStatus status, String trecho) {
        assertThatThrownBy(acao).isInstanceOf(ResponseStatusException.class).hasMessageContaining(trecho)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(status);
    }

    private Disciplina novaDisciplina(UUID tenant, String nome) {
        Disciplina d = new Disciplina();
        d.setNome(nome);
        return gravar(tenant, d);
    }

    private <T extends BaseEntity> T gravar(UUID tenant, T e) {
        e.setTenantId(tenant);
        return em.persistAndFlush(e);
    }
}
