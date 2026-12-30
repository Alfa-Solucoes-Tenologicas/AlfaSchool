package br.com.alfaschool.backend.cadastro;

import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.infrastructure.persistence.repository.CursoRepository;
import br.com.alfaschool.backend.application.aluno.AlunoService;
import br.com.alfaschool.backend.application.aluno.dto.AlunoRequest;
import br.com.alfaschool.backend.application.matricula.MatriculaService;
import br.com.alfaschool.backend.application.matricula.dto.MatriculaRequest;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.application.access.biometria.FotoStorage;
import br.com.alfaschool.backend.application.access.biometria.FotoUrlAssinada;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.MatriculaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.TurmaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Regras de cadastro que o sistema deixava passar e foram medidas contra a API
 * antes de serem corrigidas. Cada teste aqui corresponde a um defeito
 * observado, nao a um cenario imaginado.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CadastroRegrasTest {

    private static final UUID TENANT = UUID.randomUUID();
    private static final UUID ALUNO = UUID.randomUUID();
    private static final UUID TURMA = UUID.randomUUID();

    @Mock private AlunoRepository alunoRepository;
    @Mock private MatriculaRepository matriculaRepository;
    @Mock private TurmaRepository turmaRepository;
    @Mock private UnitRepository unitRepository;
    @Mock private CursoRepository cursoRepository;
    @Mock private MediaService mediaService;
    @Mock private FotoStorage fotoStorage;
    @Mock private FotoUrlAssinada fotoUrlAssinada;

    private AlunoService alunos;
    private MatriculaService matriculas;

    @BeforeEach
    void setUp() {
        alunos = new AlunoService(alunoRepository, fotoStorage, fotoUrlAssinada, unitRepository);
        matriculas = new MatriculaService(matriculaRepository, alunoRepository, turmaRepository, unitRepository,
                cursoRepository, mediaService);
        TenantContext.setTenantId(TENANT);
        when(alunoRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(matriculaRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        // TenantReferencia resolve por findById + getTenantId da propria entidade.
        when(alunoRepository.findById(ALUNO)).thenReturn(Optional.of(alunoDoTenant()));
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    // ---------------------------------------------------------------- CPF

    @Test
    @DisplayName("CPF e' gravado so' em digitos, venha com mascara ou sem")
    void cpfNormalizado() {
        AlunoRequest req = alunoCom("111.444.777-35");
        assertThat(alunos.create(req).cpf()).isEqualTo("11144477735");
    }

    @Test
    @DisplayName("mudar a mascara nao burla a checagem de CPF duplicado")
    void cpfDuplicadoApesarDaMascara() {
        Aluno existente = new Aluno();
        existente.setNome("Pedro");
        existente.setCpf("11144477735");
        when(alunoRepository.findByTenantIdAndCpfAndDeletedFalse(TENANT, "11144477735"))
                .thenReturn(Optional.of(existente));

        assertThatThrownBy(() -> alunos.create(alunoCom("111.444.777-35")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Pedro")
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    @DisplayName("CPF com digito verificador errado e' recusado")
    void cpfInvalidoRecusado() {
        assertThatThrownBy(() -> alunos.create(alunoCom("123.456.789-00")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
    }

    @Test
    @DisplayName("CPF em branco continua valido — crianca pequena pode nao ter")
    void cpfOpcional() {
        assertThat(alunos.create(alunoCom(null)).cpf()).isNull();
        assertThat(alunos.create(alunoCom("   ")).cpf()).isNull();
    }

    // -------------------------------------------------------- referencias

    @Test
    @DisplayName("unidade de outra escola (ou inexistente) nao e' aceita no aluno")
    void unidadeForaDoTenant() {
        UUID outra = UUID.randomUUID();
        when(unitRepository.findById(outra)).thenReturn(Optional.empty());
        AlunoRequest req = new AlunoRequest("Ana", null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, outra, null);
        assertThatThrownBy(() -> alunos.create(req))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Unidade")
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("matricula com aluno de outra escola e' recusada antes de gravar")
    void matriculaComAlunoForaDoTenant() {
        UUID deOutraEscola = UUID.randomUUID();
        when(alunoRepository.findById(deOutraEscola)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> matriculas.create(matriculaCom(deOutraEscola, TURMA)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Aluno");
    }

    // --------------------------------------------------------- capacidade

    @Test
    @DisplayName("turma lotada recusa nova matricula")
    void turmaLotada() {
        prepararTurma(1);
        when(matriculaRepository.countByTenantIdAndTurmaIdAndStatusAndDeletedFalse(TENANT, TURMA, "ativa"))
                .thenReturn(1L);

        assertThatThrownBy(() -> matriculas.create(matriculaCom(ALUNO, TURMA)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("lotada")
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    @DisplayName("turma com vaga aceita a matricula")
    void turmaComVaga() {
        prepararTurma(30);
        when(matriculaRepository.countByTenantIdAndTurmaIdAndStatusAndDeletedFalse(TENANT, TURMA, "ativa"))
                .thenReturn(29L);
        assertThat(matriculas.create(matriculaCom(ALUNO, TURMA))).isNotNull();
    }

    // ---------------------------------------------------------- duplicata

    @Test
    @DisplayName("o update tambem barra matricula repetida (o create ja barrava)")
    void matriculaDuplicadaNoUpdate() {
        prepararTurma(40);
        UUID id = UUID.randomUUID();
        Matricula existente = new Matricula();
        existente.setTenantId(TENANT);
        existente.setAlunoId(ALUNO);
        existente.setTurmaId(TURMA);
        when(matriculaRepository.findById(id)).thenReturn(Optional.of(existente));
        when(matriculaRepository.existsByTenantIdAndAlunoIdAndTurmaIdAndDeletedFalseAndIdNot(
                TENANT, ALUNO, TURMA, id)).thenReturn(true);

        assertThatThrownBy(() -> matriculas.update(id, matriculaCom(ALUNO, TURMA)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("já matriculado")
                .extracting(e -> ((ResponseStatusException) e).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
    }

    // ------------------------------------------------------------- numero

    @Test
    @DisplayName("numero de matricula continua do maior ja emitido para a escola")
    void numeroSequencialPorEscola() {
        prepararTurma(40);
        String prefixo = java.time.Year.now().getValue()
                + TENANT.toString().replace("-", "").substring(0, 4).toUpperCase();
        when(matriculaRepository.maiorNumeroComPrefixo(eq(TENANT), eq(prefixo)))
                .thenReturn(prefixo + "00041");

        assertThat(matriculas.create(matriculaCom(ALUNO, TURMA)).numeroMatricula())
                .isEqualTo(prefixo + "00042");
    }

    @Test
    @DisplayName("primeira matricula da escola comeca em 1, nao no total do sistema")
    void primeiroNumeroDaEscola() {
        prepararTurma(40);
        when(matriculaRepository.maiorNumeroComPrefixo(any(), any())).thenReturn(null);
        assertThat(matriculas.create(matriculaCom(ALUNO, TURMA)).numeroMatricula())
                .endsWith("00001");
    }

    // ------------------------------------------------------------ apoio

    /** TenantReferencia confere o getTenantId() da propria entidade. */
    private Aluno alunoDoTenant() {
        Aluno a = new Aluno();
        a.setTenantId(TENANT);
        a.setNome("Ana");
        return a;
    }

    private void prepararTurma(int capacidade) {
        Turma turma = new Turma();
        turma.setTenantId(TENANT);
        turma.setNome("3o ano A");
        turma.setCapacidadeMaxima(capacidade);
        when(turmaRepository.findById(TURMA)).thenReturn(Optional.of(turma));
        when(alunoRepository.findById(ALUNO)).thenReturn(Optional.of(alunoDoTenant()));
    }

    private AlunoRequest alunoCom(String cpf) {
        return new AlunoRequest("Ana", cpf, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null);
    }

    private MatriculaRequest matriculaCom(UUID alunoId, UUID turmaId) {
        return new MatriculaRequest(alunoId, turmaId, null, null, null, null, null, null, null);
    }
}
