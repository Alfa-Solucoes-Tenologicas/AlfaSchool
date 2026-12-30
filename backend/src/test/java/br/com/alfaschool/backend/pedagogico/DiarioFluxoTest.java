package br.com.alfaschool.backend.pedagogico;

import br.com.alfaschool.backend.application.avaliacao.AvaliacaoService;
import br.com.alfaschool.backend.application.avaliacao.dto.AvaliacaoRequest;
import br.com.alfaschool.backend.application.diario.BoletimService;
import br.com.alfaschool.backend.application.diario.DiarioTurmaService;
import br.com.alfaschool.backend.application.diario.MediaService;
import br.com.alfaschool.backend.application.diario.RegraAprovacaoService;
import br.com.alfaschool.backend.application.diario.dto.AlunoDiarioResponse;
import br.com.alfaschool.backend.application.diario.dto.BoletimResponse;
import br.com.alfaschool.backend.application.diario.dto.FrequenciaLoteRequest;
import br.com.alfaschool.backend.application.diario.dto.MediaResponse;
import br.com.alfaschool.backend.application.diario.dto.RegraAprovacaoRequest;
import br.com.alfaschool.backend.application.diario.strategy.EducationRuleFactory;
import br.com.alfaschool.backend.application.diario.strategy.InfantilRule;
import br.com.alfaschool.backend.application.diario.strategy.RegularEducationRule;
import br.com.alfaschool.backend.application.diario.strategy.TecnicoRule;
import br.com.alfaschool.backend.application.frequencia.FrequenciaService;
import br.com.alfaschool.backend.application.matricula.MatriculaService;
import br.com.alfaschool.backend.application.matricula.dto.MatriculaRequest;
import br.com.alfaschool.backend.application.matricula.dto.MatriculaResponse;
import br.com.alfaschool.backend.application.nota.NotaService;
import br.com.alfaschool.backend.application.nota.dto.NotaLoteRequest;
import br.com.alfaschool.backend.application.nota.dto.NotaRequest;
import br.com.alfaschool.backend.application.nota.dto.NotaResponse;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.domain.avaliacao.Avaliacao;
import br.com.alfaschool.backend.domain.curso.Curso;
import br.com.alfaschool.backend.domain.diario.HistoricoNota;
import br.com.alfaschool.backend.domain.diario.SituacaoAluno;
import br.com.alfaschool.backend.domain.diario.StatusFrequencia;
import br.com.alfaschool.backend.domain.diario.TipoEnsino;
import br.com.alfaschool.backend.domain.disciplina.Disciplina;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.shared.BaseEntity;
import br.com.alfaschool.backend.domain.turma.Turma;
import br.com.alfaschool.backend.infrastructure.persistence.repository.HistoricoNotaRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * O caminho inteiro do diario contra um banco de verdade (H2): chamada e nota
 * entram, media e boletim saem — sem UPDATE manual no meio. Com mocks, o
 * defeito principal (nota gravada sem matricula, media que nunca casa) passava
 * despercebido, porque cada peca isolada estava "certa".
 */
@DataJpaTest(showSql = false)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
@Import({DiarioTurmaService.class, MediaService.class, RegraAprovacaoService.class, EducationRuleFactory.class,
        RegularEducationRule.class, InfantilRule.class, TecnicoRule.class, NotaService.class,
        FrequenciaService.class, AvaliacaoService.class, BoletimService.class, MatriculaService.class})
class DiarioFluxoTest {

    private static final LocalDate DIA = LocalDate.of(2026, 3, 10);

    @Autowired private TestEntityManager em;
    @Autowired private DiarioTurmaService diario;
    @Autowired private NotaService notas;
    @Autowired private FrequenciaService frequencias;
    @Autowired private AvaliacaoService avaliacoes;
    @Autowired private MediaService medias;
    @Autowired private BoletimService boletins;
    @Autowired private RegraAprovacaoService regras;
    @Autowired private MatriculaService matriculas;
    @Autowired private HistoricoNotaRepository historicoRepository;

    private final UUID escola = UUID.randomUUID();
    private final UUID outraEscola = UUID.randomUUID();
    private Turma turma;
    private Disciplina matematica;
    private Matricula ana;
    private Matricula bia;

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(escola);
        turma = turma(escola, "6º A", "Fundamental", 40);
        matematica = disciplina(escola, "Matemática", turma.getCursoId());
        ana = matricula(escola, "Ana", turma, "ativa");
        bia = matricula(escola, "Bia", turma, "ativa");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    // ------------------------------------------------------ lista da turma

    @Test
    @DisplayName("a lista do diario traz a turma inteira, so' ativos, em ordem — sem cortar em 20")
    void listaDaTurmaCompleta() {
        IntStream.range(0, 30).forEach(i -> matricula(escola, "Zeca " + (10 + i), turma, "ativa"));
        matricula(escola, "Cancelado", turma, "cancelada");
        matricula(escola, "Trancado", turma, "trancada");

        List<AlunoDiarioResponse> lista = diario.listarAlunos(turma.getId());

        assertThat(lista).hasSize(32);
        assertThat(lista).extracting(AlunoDiarioResponse::nome)
                .startsWith("Ana", "Bia").doesNotContain("Cancelado", "Trancado");
        assertThat(lista.get(0).matriculaId()).isEqualTo(ana.getId());
    }

    @Test
    @DisplayName("turma de outra escola nao abre lista")
    void listaDeOutraEscola() {
        TenantContext.setTenantId(outraEscola);
        recusa(() -> diario.listarAlunos(turma.getId()), HttpStatus.NOT_FOUND, "Turma");
    }

    // --------------------------------------------------------------- notas

    @Test
    @DisplayName("nota lancada sem matriculaId recebe a matricula e ja' sai na media do periodo e do ano")
    void notaPreencheMatriculaECalculaMedia() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        NotaResponse nota = notas.lancar(new NotaRequest(ana.getAlunoId(), null, prova, bd("8"), null, null));

        assertThat(nota.matriculaId()).isEqualTo(ana.getId());
        List<MediaResponse> calculadas = medias.listByMatricula(ana.getId());
        assertThat(calculadas).extracting(MediaResponse::periodo).containsExactlyInAnyOrder(null, "1bim");
        assertThat(calculadas).allSatisfy(m -> assertThat(m.media()).isEqualByComparingTo("8"));
    }

    @Test
    @DisplayName("lote: campo em branco nao vira nota, e o que foi digitado entra na media ponderada")
    void loteIgnoraBranco() {
        UUID prova = avaliacao("Prova", "1bim", "10", "3");
        UUID trabalho = avaliacao("Trabalho", "1bim", "5", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "6"), item(bia, null))));
        notas.lancarLote(new NotaLoteRequest(trabalho, List.of(item(ana, "5"))));

        assertThat(notas.listByAvaliacao(prova)).hasSize(1);
        // (6 x 3 + 10 x 1) / 4: o trabalho vale 5 e tirou 5, logo 10 na escala.
        assertThat(mediaDe(ana, "1bim").media()).isEqualByComparingTo("7");
    }

    @Test
    @DisplayName("lote com uma nota invalida nao grava nenhuma e diz de quem e' o erro")
    void loteTudoOuNada() {
        UUID prova = avaliacao("Prova", "1bim", "5", "1");
        recusa(() -> notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "4"), item(bia, "7")))),
                HttpStatus.UNPROCESSABLE_ENTITY, "Bia: Nota 7 excede");
        assertThat(notas.listByAvaliacao(prova)).isEmpty();
    }

    @Test
    @DisplayName("nota so' entra para quem tem matricula ativa na turma da avaliacao")
    void notaDeAlunoForaDaTurma() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        Matricula deOutraTurma = matricula(escola, "Caio", turma(escola, "7º A", "Fundamental", 40), "ativa");
        Turma turmaAlheia = turma(outraEscola, "6º A", "Fundamental", 40);
        Matricula deOutraEscola = matricula(outraEscola, "Davi", turmaAlheia, "ativa");

        for (Matricula m : List.of(deOutraTurma, deOutraEscola)) {
            recusa(() -> notas.lancar(new NotaRequest(m.getAlunoId(), m.getId(), prova, bd("8"), null, null)),
                    HttpStatus.UNPROCESSABLE_ENTITY, "sem matrícula ativa");
        }
    }

    @Test
    @DisplayName("avaliacao de outra escola nao recebe nota nem mostra as que tem")
    void avaliacaoDeOutraEscola() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancar(new NotaRequest(ana.getAlunoId(), null, prova, bd("8"), null, null));

        TenantContext.setTenantId(outraEscola);
        recusa(() -> notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "1")))),
                HttpStatus.NOT_FOUND, "Avaliação");
        assertThat(notas.listByAvaliacao(prova)).isEmpty();
        assertThat(medias.listByMatricula(ana.getId())).isEmpty();
        assertThat(medias.recalcular(List.of(ana.getId()), matematica.getId())).isEmpty();
    }

    @Test
    @DisplayName("apagar o valor da nota fica no historico e tira a nota da media")
    void limparNotaDeixaRastro() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        NotaResponse nota = notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "8")))).get(0);
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, null))));

        assertThat(mediaDe(ana, "1bim").media()).isNull();
        assertThat(historicoRepository.findByTenantIdAndNotaIdOrderByAlteradoEmDesc(escola, nota.id()))
                .extracting(HistoricoNota::getTipoAlteracao)
                .containsExactlyInAnyOrder("LANCAMENTO", "ALTERACAO");
    }

    @Test
    @DisplayName("recuperacao maior que a nota substitui a nota na media")
    void recuperacaoEntraNaMedia() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(
                new NotaLoteRequest.Item(ana.getAlunoId(), bd("4"), bd("7"), null))));
        assertThat(mediaDe(ana, "1bim").media()).isEqualByComparingTo("7");
    }

    // ----------------------------------------------------------- avaliacoes

    @Test
    @DisplayName("mudar o peso da avaliacao refaz a media sem ninguem relancar nota")
    void pesoRecalcula() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        UUID trabalho = avaliacao("Trabalho", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "4"))));
        notas.lancarLote(new NotaLoteRequest(trabalho, List.of(item(ana, "8"))));
        assertThat(mediaDe(ana, "1bim").media()).isEqualByComparingTo("6");

        avaliacoes.update(trabalho, pedido("Trabalho", "1bim", "10", "3", true));
        assertThat(mediaDe(ana, "1bim").media()).isEqualByComparingTo("7");
    }

    @Test
    @DisplayName("mudar o periodo da avaliacao leva a nota para o periodo novo e esvazia o antigo")
    void periodoRecalculaOsDois() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "8"))));
        avaliacoes.update(prova, pedido("Prova", "2bim", "10", "1", true));

        assertThat(mediaDe(ana, "1bim").media()).isNull();
        assertThat(mediaDe(ana, "2bim").media()).isEqualByComparingTo("8");
    }

    @Test
    @DisplayName("excluir a avaliacao exclui as notas dela e refaz a media")
    void excluirAvaliacao() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        UUID trabalho = avaliacao("Trabalho", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "2"))));
        notas.lancarLote(new NotaLoteRequest(trabalho, List.of(item(ana, "8"))));
        avaliacoes.delete(prova);

        assertThat(notas.listByAvaliacao(prova)).isEmpty();
        assertThat(mediaDe(ana, "1bim").media()).isEqualByComparingTo("8");
    }

    @Test
    @DisplayName("com nota lancada, a nota maxima nao desce abaixo dela nem a avaliacao muda de disciplina")
    void avaliacaoComNotaNaoEncolhe() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "9"))));

        recusa(() -> avaliacoes.update(prova, pedido("Prova", "1bim", "5", "1", true)),
                HttpStatus.UNPROCESSABLE_ENTITY, "nota máxima");
        Disciplina historia = disciplina(escola, "História", turma.getCursoId());
        recusa(() -> avaliacoes.update(prova, new AvaliacaoRequest(turma.getId(), historia.getId(), "Prova", "prova",
                        BigDecimal.ONE, DIA, BigDecimal.TEN, "1bim", null, null, null, null, null, true)),
                HttpStatus.CONFLICT, "já tem notas");
    }

    @Test
    @DisplayName("a lista de avaliacoes diz quantas notas cada uma tem e filtra por tipo")
    void contagemDeNotas() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "9"), item(bia, "7"))));

        assertThat(avaliacoes.search(turma.getId(), matematica.getId(), null, null, null, PageRequest.of(0, 10)))
                .singleElement().satisfies(a -> assertThat(a.notasLancadas()).isEqualTo(2));
        assertThat(avaliacoes.search(turma.getId(), null, "", null, "prova", PageRequest.of(0, 10))).hasSize(1);
        assertThat(avaliacoes.search(turma.getId(), null, null, null, "seminario", PageRequest.of(0, 10))).isEmpty();
    }

    // ----------------------------------------------------------- frequencia

    @Test
    @DisplayName("chamada em lote grava a matricula e atualiza o percentual; refazer nao duplica")
    void chamadaCalculaFrequencia() {
        chamada(1, StatusFrequencia.PRESENTE);
        assertThat(mediaDe(ana, null).percentualFrequencia()).isEqualByComparingTo("100");
        chamada(1, StatusFrequencia.AUSENTE);
        assertThat(mediaDe(ana, null).percentualFrequencia()).isEqualByComparingTo("0");
        assertThat(mediaDe(ana, null).totalAulas()).isEqualTo(1);
    }

    @Test
    @DisplayName("aula dupla: a segunda aula do dia conta separada da primeira")
    void aulaDupla() {
        chamada(1, StatusFrequencia.PRESENTE);
        chamada(2, StatusFrequencia.AUSENTE);
        assertThat(mediaDe(ana, null).totalAulas()).isEqualTo(2);
        assertThat(mediaDe(ana, null).percentualFrequencia()).isEqualByComparingTo("50");
    }

    @Test
    @DisplayName("todos presentes confere turma, disciplina e escola, e tambem alimenta a media")
    void todosPresentes() {
        frequencias.marcarTodosPresentes(turma.getId(), matematica.getId(), DIA, null);
        assertThat(mediaDe(bia, null).percentualFrequencia()).isEqualByComparingTo("100");

        Disciplina alheia = disciplina(outraEscola, "Física", null);
        recusa(() -> frequencias.marcarTodosPresentes(turma.getId(), alheia.getId(), DIA, null),
                HttpStatus.BAD_REQUEST, "Disciplina");
        TenantContext.setTenantId(outraEscola);
        recusa(() -> frequencias.marcarTodosPresentes(turma.getId(), matematica.getId(), DIA, null),
                HttpStatus.NOT_FOUND, "Turma");
    }

    @Test
    @DisplayName("aluno de outra escola nao entra na chamada")
    void chamadaComAlunoAlheio() {
        Matricula alheia = matricula(outraEscola, "Davi", turma(outraEscola, "X", "Fundamental", 40), "ativa");
        recusa(() -> frequencias.registrarLote(new FrequenciaLoteRequest(turma.getId(), matematica.getId(), DIA, 1,
                        List.of(new FrequenciaLoteRequest.FrequenciaAlunoItem(alheia.getAlunoId(), alheia.getId(), null, null)))),
                HttpStatus.UNPROCESSABLE_ENTITY, "sem matrícula ativa");
    }

    // -------------------------------------------------------------- boletim

    @Test
    @DisplayName("boletim sai pronto so' com nota e chamada, com a situacao final")
    void boletimSemPassoManual() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "8"), item(bia, "3"))));
        chamada(1, StatusFrequencia.PRESENTE);

        BoletimResponse b = boletins.gerarBoletim(ana.getId(), "");
        assertThat(b.mediaGeral()).isEqualByComparingTo("8");
        assertThat(b.frequenciaGeral()).isEqualByComparingTo("100");
        assertThat(b.situacaoGeral()).isEqualTo(SituacaoAluno.APROVADO);
        assertThat(boletins.gerarBoletim(bia.getId(), null).situacaoGeral()).isEqualTo(SituacaoAluno.REPROVADO);
    }

    @Test
    @DisplayName("a regra de aprovacao nova vale no proximo boletim de quem cursa, e nao no de quem concluiu")
    void regraNovaValeParaQuemCursa() {
        UUID prova = avaliacao("Prova", null, "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "6.5"), item(bia, "6.5"))));
        chamada(1, StatusFrequencia.PRESENTE);
        matriculas.concluir(bia.getId());

        regras.salvar(regra(TipoEnsino.FUNDAMENTAL, "7", "75", null));

        assertThat(boletins.gerarBoletim(ana.getId(), null).situacaoGeral()).isEqualTo(SituacaoAluno.RECUPERACAO);
        assertThat(boletins.gerarBoletim(bia.getId(), null).situacaoGeral()).isEqualTo(SituacaoAluno.APROVADO);
    }

    @Test
    @DisplayName("quem muda de turma leva as notas: a media nao some")
    void transferenciaPreservaNotas() {
        UUID prova = avaliacao("Prova", "1bim", "10", "1");
        notas.lancarLote(new NotaLoteRequest(prova, List.of(item(ana, "8"))));
        Turma destino = turma(escola, "6º B", "Fundamental", 40);

        matriculas.update(ana.getId(), pedidoMatricula(ana, destino));

        assertThat(medias.listByTurma(destino.getId(), matematica.getId())).isNotEmpty()
                .allSatisfy(m -> assertThat(m.media()).isEqualByComparingTo("8"));
        BoletimResponse b = boletins.gerarBoletim(ana.getId(), null);
        assertThat(b.turmaNome()).isEqualTo("6º B");
        assertThat(b.mediaGeral()).isEqualByComparingTo("8");
        assertThat(b.disciplinas()).filteredOn(d -> d.disciplinaId().equals(matematica.getId()))
                .singleElement().satisfies(d -> assertThat(d.avaliacoes()).hasSize(1));
    }

    @Test
    @DisplayName("boletim de outra escola nao abre")
    void boletimDeOutraEscola() {
        TenantContext.setTenantId(outraEscola);
        recusa(() -> boletins.gerarBoletim(ana.getId(), null), HttpStatus.NOT_FOUND, "Matrícula");
    }

    // ---------------------------------------------------------------- regra

    @Test
    @DisplayName("a regra de uma escola nao vale para a outra, e restaurar volta ao padrao")
    void regraPorEscola() {
        regras.salvar(regra(TipoEnsino.MEDIO, "7", "80", null));
        assertThat(regras.efetiva(escola, TipoEnsino.MEDIO).getNotaMinimaAprovacao()).isEqualByComparingTo("7");
        assertThat(regras.efetiva(outraEscola, TipoEnsino.MEDIO).getNotaMinimaAprovacao()).isEqualByComparingTo("6");

        regras.restaurarPadrao(TipoEnsino.MEDIO);
        assertThat(regras.list()).hasSize(4).allSatisfy(r -> assertThat(r.id()).isNull());
    }

    @Test
    @DisplayName("infantil exige exatamente tres conceitos, e o conceito escolhido chega ao boletim")
    void conceitosDoInfantil() {
        recusa(() -> regras.salvar(regra(TipoEnsino.INFANTIL, null, "60", "Bom,Regular")),
                HttpStatus.UNPROCESSABLE_ENTITY, "3 conceitos");
        regras.salvar(regra(TipoEnsino.INFANTIL, null, "60", "Atingiu, Em processo, Iniciando"));

        turma = turma(escola, "Pré", "Infantil", 40);
        matematica = disciplina(escola, "Numeracia", turma.getCursoId());
        Matricula duda = matricula(escola, "Duda", turma, "ativa");
        UUID atividade = avaliacao("Atividade", null, "10", "1");
        notas.lancarLote(new NotaLoteRequest(atividade, List.of(item(duda, "7"))));

        assertThat(mediaDe(duda, null).media()).isNull();
        assertThat(mediaDe(duda, null).conceito()).isEqualTo("Em processo");
    }

    // ------------------------------------------------------------ matricula

    @Test
    @DisplayName("lista de matriculas filtra situacao, ano e nome no servidor e traz os nomes")
    void listaDeMatriculas() {
        matricula(escola, "Cancelado", turma, "cancelada");
        matricula(outraEscola, "Ana", turma(outraEscola, "X", "Fundamental", 40), "ativa");
        PageRequest pagina = PageRequest.of(0, 1);

        var ativas = matriculas.list(null, turma.getId(), "ativa", 2026, null, pagina);
        assertThat(ativas.getTotalElements()).isEqualTo(2);
        assertThat(ativas.getContent()).hasSize(1);
        assertThat(matriculas.list(null, null, null, 2020, null, pagina)).isEmpty();
        MatriculaResponse achada = matriculas.list(null, null, null, null, "ana", PageRequest.of(0, 10))
                .getContent().get(0);
        assertThat(achada.id()).isEqualTo(ana.getId());
        assertThat(achada.alunoNome()).isEqualTo("Ana");
        assertThat(achada.turmaNome()).isEqualTo("6º A");
        assertThat(achada.cursoNome()).isEqualTo("Curso 6º A");
    }

    @Test
    @DisplayName("transferir para turma lotada e' recusado, mesmo faltando so' um")
    void transferenciaRespeitaCapacidade() {
        Turma cheia = turma(escola, "6º B", "Fundamental", 1);
        matricula(escola, "Caio", cheia, "ativa");
        recusa(() -> matriculas.update(ana.getId(), pedidoMatricula(ana, cheia)), HttpStatus.CONFLICT, "lotada");
    }

    @Test
    @DisplayName("reativar nao passa por cima da capacidade da turma")
    void reativarRespeitaCapacidade() {
        Turma pequena = turma(escola, "6º B", "Fundamental", 1);
        Matricula trancada = matricula(escola, "Caio", pequena, "trancada");
        matricula(escola, "Davi", pequena, "ativa");
        recusa(() -> matriculas.reativar(trancada.getId()), HttpStatus.CONFLICT, "lotada");
    }

    @Test
    @DisplayName("a matricula nao troca de aluno, nem vai para turma de outra escola")
    void matriculaNaoTrocaDeDono() {
        recusa(() -> matriculas.update(ana.getId(), new MatriculaRequest(bia.getAlunoId(), turma.getId(),
                null, null, null, null, null, null, null)), HttpStatus.UNPROCESSABLE_ENTITY, "não pode ser trocado");
        Turma alheia = turma(outraEscola, "X", "Fundamental", 40);
        recusa(() -> matriculas.update(ana.getId(), pedidoMatricula(ana, alheia)), HttpStatus.BAD_REQUEST, "Turma");
    }

    // ------------------------------------------------------------- montagem

    private void recusa(org.assertj.core.api.ThrowableAssert.ThrowingCallable acao, HttpStatus status, String trecho) {
        assertThatThrownBy(acao).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining(trecho)
                .extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(status);
    }

    private MediaResponse mediaDe(Matricula m, String periodo) {
        return medias.listByMatricula(m.getId()).stream()
                .filter(x -> java.util.Objects.equals(x.periodo(), periodo)).findFirst().orElseThrow();
    }

    private void chamada(int aula, StatusFrequencia statusDaAna) {
        frequencias.registrarLote(new FrequenciaLoteRequest(turma.getId(), matematica.getId(), DIA, aula, List.of(
                new FrequenciaLoteRequest.FrequenciaAlunoItem(ana.getAlunoId(), null, statusDaAna, null),
                new FrequenciaLoteRequest.FrequenciaAlunoItem(bia.getAlunoId(), null, null, null))));
    }

    private UUID avaliacao(String nome, String periodo, String maxima, String peso) {
        return avaliacoes.create(pedido(nome, periodo, maxima, peso, true)).id();
    }

    private AvaliacaoRequest pedido(String nome, String periodo, String maxima, String peso, boolean recuperacao) {
        return new AvaliacaoRequest(turma.getId(), matematica.getId(), nome, "prova", bd(peso), DIA, bd(maxima),
                periodo, null, null, null, null, null, recuperacao);
    }

    private static NotaLoteRequest.Item item(Matricula m, String nota) {
        return new NotaLoteRequest.Item(m.getAlunoId(), nota == null ? null : bd(nota), null, null);
    }

    private static MatriculaRequest pedidoMatricula(Matricula m, Turma destino) {
        return new MatriculaRequest(m.getAlunoId(), destino.getId(), null, null, null, null, null, null, null);
    }

    private static RegraAprovacaoRequest regra(TipoEnsino tipo, String nota, String freq, String conceitos) {
        return new RegraAprovacaoRequest(tipo, null, null, null, nota == null ? null : bd(nota), bd(freq),
                null, null, null, null, null, null, conceitos, null);
    }

    private static BigDecimal bd(String v) {
        return new BigDecimal(v);
    }

    private <T extends BaseEntity> T gravar(UUID tenant, T e) {
        e.setTenantId(tenant);
        return em.persistAndFlush(e);
    }

    private Turma turma(UUID tenant, String nome, String nivel, int capacidade) {
        Curso curso = new Curso();
        curso.setNome("Curso " + nome);
        curso.setNivel(nivel);
        gravar(tenant, curso);
        Turma t = new Turma();
        t.setNome(nome);
        t.setCursoId(curso.getId());
        t.setAnoLetivo(2026);
        t.setCapacidadeMaxima(capacidade);
        return gravar(tenant, t);
    }

    private Disciplina disciplina(UUID tenant, String nome, UUID cursoId) {
        Disciplina d = new Disciplina();
        d.setNome(nome);
        d.setCursoId(cursoId);
        return gravar(tenant, d);
    }

    private Matricula matricula(UUID tenant, String nome, Turma t, String status) {
        Aluno a = new Aluno();
        a.setNome(nome);
        gravar(tenant, a);
        Matricula m = new Matricula();
        m.setAlunoId(a.getId());
        m.setTurmaId(t.getId());
        m.setStatus(status);
        m.setDataMatricula(DIA);
        m.setNumeroMatricula(UUID.randomUUID().toString().substring(0, 12));
        return gravar(tenant, m);
    }
}
