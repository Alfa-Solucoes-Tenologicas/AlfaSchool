package br.com.alfaschool.backend.application.financeiro;

import br.com.alfaschool.backend.application.financeiro.dto.*;
import br.com.alfaschool.backend.application.shared.AuditService;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.domain.shared.AuditLog;
import br.com.alfaschool.backend.infrastructure.persistence.repository.*;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

/**
 * Contra o H2, e nao com repositorio falso: metade das regras daqui
 * (idempotencia, isolamento, vencido x a vencer) mora nas consultas.
 *
 * O relogio marca 15/09/2026 as 22h30 em Sao Paulo — ja dia 16 em UTC, a
 * faixa em que "hoje" calculado no fuso errado antecipa o vencimento.
 */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class FinanceiroServiceTest {

    private static final LocalDate HOJE = LocalDate.of(2026, 9, 15);

    @Autowired private PlanoFinanceiroRepository planoRepository;
    @Autowired private ContratoRepository contratoRepository;
    @Autowired private CobrancaRepository cobrancaRepository;
    @Autowired private AlunoRepository alunoRepository;
    @Autowired private ResponsavelRepository responsavelRepository;
    @Autowired private MatriculaRepository matriculaRepository;
    @Autowired private AuditLogRepository auditLogRepository;
    @Autowired private AuditService auditService;

    private final UUID escolaA = UUID.randomUUID();
    private final UUID escolaB = UUID.randomUUID();
    private FinanceiroService service;
    private UUID ana;

    @BeforeEach
    void setUp() {
        service = new FinanceiroService(planoRepository, contratoRepository, cobrancaRepository, alunoRepository,
                responsavelRepository, matriculaRepository, auditService,
                Clock.fixed(Instant.parse("2026-09-16T01:30:00Z"), FinanceiroService.FUSO_ESCOLA));
        TenantContext.setTenantId(escolaA);
        ana = aluno(escolaA, "Ana Souza");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    // ------------------------------------------------------------ recorrencia

    @Test
    @DisplayName("mensal com inicio passado cobra do inicio ate' o mes corrente")
    void mensalRetroativo() {
        contrato(ana, plano("mensal"), "2026-07-10", null);

        assertThat(vencimentos("")).containsExactly("2026-07-10", "2026-08-10", "2026-09-10");
        assertThat(cobrancas("")).allSatisfy(c -> {
            assertThat(c.valor()).isEqualByComparingTo("1200.00");
            assertThat(c.alunoNome()).isEqualTo("Ana Souza");
        });
    }

    @Test
    @DisplayName("a rotina emite o mes seguinte uma vez so', por mais que rode")
    void geracaoIdempotente() {
        contrato(ana, plano("mensal"), "2026-09-10", null);

        assertThat(service.gerarCompetencia(escolaA, YearMonth.of(2026, 9)).geradas()).isZero();
        assertThat(service.gerarCompetencia(escolaA, YearMonth.of(2026, 10)))
                .isEqualTo(new GeracaoResponse("2026-10", 1, 0));
        assertThat(service.gerarCompetencia(escolaA, YearMonth.of(2026, 10)))
                .isEqualTo(new GeracaoResponse("2026-10", 0, 1));
        assertThat(vencimentos("")).containsExactly("2026-09-10", "2026-10-10");
    }

    @Test
    @DisplayName("a rotina roda sem TenantContext, com o tenant explicito")
    void geracaoSemContexto() {
        contrato(ana, plano("mensal"), "2026-09-10", null);
        TenantContext.clear();

        assertThat(service.gerarCompetencia(escolaA, YearMonth.of(2026, 10)).geradas()).isEqualTo(1);
    }

    @Test
    @DisplayName("cobranca cancelada nao e' emitida de novo")
    void canceladaNaoVolta() {
        contrato(ana, plano("mensal"), "2026-09-20", null);
        service.cancelarCobranca(cobrancas("").getFirst().id(), "Bolsa neste mês");

        assertThat(service.gerarCobrancas("2026-09").geradas()).isZero();
    }

    @Test
    @DisplayName("dia 31 cai no ultimo dia do mes curto e volta ao 31")
    void diaTrintaEUm() {
        contrato(ana, plano("mensal"), "2026-08-31", null);
        service.gerarCobrancas("2026-10");

        assertThat(vencimentos("")).containsExactly("2026-08-31", "2026-09-30", "2026-10-31");
    }

    @Test
    @DisplayName("trimestral e semestral cobram a cada 3 e 6 meses; unico, uma vez")
    void outrasPeriodicidades() {
        contrato(ana, plano("trimestral"), "2026-02-05", null);
        assertThat(vencimentos("")).containsExactly("2026-02-05", "2026-05-05", "2026-08-05");

        UUID bia = aluno(escolaA, "Bia");
        contrato(bia, plano("semestral"), "2026-02-05", null);
        assertThat(service.listCobrancas(bia, null, null, null, null, pagina()).getContent()).hasSize(2);

        UUID caio = aluno(escolaA, "Caio");
        contrato(caio, plano("único"), "2026-02-05", null);
        assertThat(service.listCobrancas(caio, null, null, null, null, pagina()).getContent()).hasSize(1);
    }

    @Test
    @DisplayName("anual emite as 12 mensalidades na criacao e para nelas")
    void anual() {
        contrato(ana, plano("anual"), "2026-02-05", null);

        assertThat(cobrancas("")).hasSize(12);
        assertThat(service.gerarCobrancas("2027-02").geradas()).isZero();
    }

    @Test
    @DisplayName("nada e' cobrado depois da data de termino")
    void respeitaDataFim() {
        contrato(ana, plano("mensal"), "2026-07-10", "2026-08-31");

        assertThat(vencimentos("")).containsExactly("2026-07-10", "2026-08-10");
        assertThat(service.gerarCobrancas("2026-10").geradas()).isZero();
    }

    // --------------------------------------------------------------- contrato

    @Test
    @DisplayName("encerrar cancela o que ia vencer e mantem o vencido e o pago")
    void encerramento() {
        UUID id = contrato(ana, plano("anual"), "2026-07-10", null).id();
        service.registrarPagamento(cobrancas("vencido").getFirst().id(), HOJE);

        ContratoResponse encerrado = service.encerrarContrato(id);

        assertThat(encerrado.status()).isEqualTo("encerrado");
        assertThat(encerrado.dataFim()).isEqualTo(HOJE);
        assertThat(cobrancas("pago")).hasSize(1);
        assertThat(vencimentos("vencido")).containsExactly("2026-08-10", "2026-09-10");
        assertThat(cobrancas("a_vencer")).isEmpty();
        assertThat(cobrancas("cancelado")).hasSize(9)
                .allSatisfy(c -> assertThat(c.cancelamentoMotivo()).isEqualTo("Contrato encerrado"));
        assertThat(service.gerarCobrancas("2026-10").geradas()).isZero();
        recusa(HttpStatus.CONFLICT, () -> service.encerrarContrato(id));
    }

    @Test
    @DisplayName("contrato que nao comecou encerra sem terminar antes do inicio")
    void encerraAntesDeComecar() {
        UUID id = contrato(ana, plano("mensal"), "2026-11-10", null).id();

        assertThat(service.encerrarContrato(id).dataFim()).isEqualTo(LocalDate.of(2026, 11, 10));
        assertThat(cobrancas("aberto")).isEmpty();
    }

    @Test
    @DisplayName("mesmo aluno no mesmo plano e' recusado; renovacao apos o termino, aceita")
    void contratoDuplicado() {
        UUID plano = plano("mensal");
        contrato(ana, plano, "2026-01-10", "2026-06-30");
        recusa(HttpStatus.CONFLICT, () -> contrato(ana, plano, "2026-06-01", null));

        assertThat(contrato(ana, plano, "2026-07-10", null).planoNome()).isEqualTo("Plano mensal");
    }

    @Test
    @DisplayName("plano inativo ou excluido, termino antes do inicio e ano digitado errado sao recusados")
    void contratoInvalido() {
        UUID inativo = service.createPlano(new PlanoFinanceiroRequest("Antigo", new BigDecimal("10"), "mensal", null, false)).id();
        recusa(HttpStatus.CONFLICT, () -> contrato(ana, inativo, "2026-09-01", null));
        service.deletePlano(inativo);
        recusa(HttpStatus.NOT_FOUND, () -> contrato(ana, inativo, "2026-09-01", null));

        UUID plano = plano("mensal");
        recusa(HttpStatus.BAD_REQUEST, () -> contrato(ana, plano, "2026-09-10", "2026-09-01"));
        recusa(HttpStatus.BAD_REQUEST, () -> contrato(ana, plano, "0026-09-10", null));
        assertThat(cobrancas("")).isEmpty();
    }

    @Test
    @DisplayName("plano com contrato ativo nao e' excluido nem muda de periodicidade")
    void planoEmUso() {
        UUID plano = plano("mensal");
        contrato(ana, plano, "2026-09-10", null);

        recusa(HttpStatus.CONFLICT, () -> service.deletePlano(plano));
        recusa(HttpStatus.CONFLICT, () -> service.updatePlano(plano,
                new PlanoFinanceiroRequest("X", BigDecimal.TEN, "anual", null, true)));

        // Reajuste vale para a proxima; a ja emitida fica como estava.
        service.updatePlano(plano, new PlanoFinanceiroRequest("X", new BigDecimal("1300"), "mensal", null, true));
        service.gerarCobrancas("2026-10");
        assertThat(cobrancas("")).extracting(c -> c.valor().intValue()).containsExactly(1200, 1300);
    }

    // --------------------------------------------------------------- dinheiro

    @Test
    @DisplayName("pagar duas vezes e' recusado e nao troca a data do primeiro pagamento")
    void pagamentoDuplo() {
        UUID id = avulsa(ana, "2026-09-01").id();
        service.registrarPagamento(id, LocalDate.of(2026, 9, 2));

        recusa(HttpStatus.CONFLICT, () -> service.registrarPagamento(id, HOJE));
        recusa(HttpStatus.CONFLICT, () -> service.cancelarCobranca(id, "Engano da secretaria"));
        assertThat(cobrancas("pago").getFirst().dataPagamento()).isEqualTo(LocalDate.of(2026, 9, 2));
    }

    @Test
    @DisplayName("pagamento sem data assume hoje no fuso da escola; data futura e' recusada")
    void dataDoPagamento() {
        UUID id = avulsa(ana, "2026-09-01").id();
        recusa(HttpStatus.BAD_REQUEST, () -> service.registrarPagamento(id, HOJE.plusDays(1)));
        assertThat(service.registrarPagamento(id, null).dataPagamento()).isEqualTo(HOJE);
    }

    @Test
    @DisplayName("estorno reabre a cobranca, guarda motivo e data desfeita, e permite pagar de novo")
    void estorno() {
        UUID id = avulsa(ana, "2026-09-01").id();
        recusa(HttpStatus.CONFLICT, () -> service.estornarPagamento(id, "Nunca foi pago"));
        service.registrarPagamento(id, LocalDate.of(2026, 9, 2));

        CobrancaResponse c = service.estornarPagamento(id, "Cheque devolvido");

        assertThat(c.situacao()).isEqualTo("vencido");
        assertThat(c.dataPagamento()).isNull();
        assertThat(c.estornoMotivo()).isEqualTo("Cheque devolvido");
        assertThat(c.estornoPagamentoEm()).isEqualTo(LocalDate.of(2026, 9, 2));
        assertThat(service.registrarPagamento(id, HOJE).situacao()).isEqualTo("pago");
    }

    @Test
    @DisplayName("cobranca cancelada nao pode ser paga")
    void canceladaNaoSePaga() {
        UUID id = avulsa(ana, "2026-09-01").id();
        assertThat(service.cancelarCobranca(id, "Emitida em dobro").cancelamentoMotivo()).isEqualTo("Emitida em dobro");
        recusa(HttpStatus.CONFLICT, () -> service.registrarPagamento(id, HOJE));
    }

    @Test
    @DisplayName("o que vence hoje ainda nao esta vencido, e o resumo bate com a lista")
    void resumo() {
        avulsa(ana, "2026-09-14");
        avulsa(ana, "2026-09-15");
        service.registrarPagamento(avulsa(ana, "2026-08-01").id(), LocalDate.of(2026, 9, 1));
        service.registrarPagamento(avulsa(ana, "2026-08-02").id(), LocalDate.of(2026, 8, 31));

        ResumoFinanceiroResponse r = service.resumo();

        assertThat(vencimentos("vencido")).containsExactly("2026-09-14");
        assertThat(vencimentos("a_vencer")).containsExactly("2026-09-15");
        assertThat(r.quantidadeVencida()).isEqualTo(1);
        assertThat(r.quantidadeAVencer()).isEqualTo(1);
        assertThat(r.quantidadeRecebidaNoMes()).isEqualTo(1);
        assertThat(r.vencido()).isEqualByComparingTo("50");
        assertThat(r.aVencer()).isEqualByComparingTo("50");
        assertThat(r.recebidoNoMes()).isEqualByComparingTo("50");
    }

    @Test
    @DisplayName("filtros por aluno, periodo e contrato")
    void filtros() {
        UUID bruno = aluno(escolaA, "Bruno Lima");
        avulsa(ana, "2026-09-20");
        avulsa(bruno, "2026-10-20");

        assertThat(service.listCobrancas(null, "aberto", null, null, "LIMA", pagina()).getContent())
                .extracting(CobrancaResponse::alunoNome).containsExactly("Bruno Lima");
        assertThat(service.listCobrancas(null, null, LocalDate.of(2026, 9, 1), LocalDate.of(2026, 9, 30), null, pagina())
                .getContent()).extracting(CobrancaResponse::alunoNome).containsExactly("Ana Souza");
        recusa(HttpStatus.BAD_REQUEST, () -> cobrancas("qualquer"));

        contrato(ana, plano("mensal"), "2026-09-10", null);
        assertThat(service.listContratos(null, "ativo", "ana", PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(service.listContratos(null, "encerrado", null, PageRequest.of(0, 10))).isEmpty();
    }

    @Test
    @DisplayName("cada ato de dinheiro deixa trilha na escola certa")
    void auditoria() {
        UUID id = avulsa(ana, "2026-09-01").id();
        service.registrarPagamento(id, HOJE);
        service.estornarPagamento(id, "Lançado no aluno errado");
        service.cancelarCobranca(id, "Lançado no aluno errado");

        assertThat(auditLogRepository.findAll().stream()
                .filter(l -> escolaA.equals(l.getTenantId()) && id.equals(l.getEntityId())))
                .extracting(AuditLog::getAction)
                .containsExactlyInAnyOrder("COBRANCA_EMITIDA", "COBRANCA_PAGA", "COBRANCA_ESTORNADA", "COBRANCA_CANCELADA");
    }

    // ------------------------------------------------------------- isolamento

    @Test
    @DisplayName("uma escola nao ve, nao paga, nao encerra e nao fatura o que e' da outra")
    void isolamento() {
        UUID planoA = plano("mensal");
        UUID contratoA = contrato(ana, planoA, "2026-09-10", null).id();
        UUID cobrancaA = cobrancas("").getFirst().id();

        TenantContext.setTenantId(escolaB);
        assertThat(cobrancas("")).isEmpty();
        assertThat(service.listContratos(null, null, null, PageRequest.of(0, 10))).isEmpty();
        assertThat(service.resumo().quantidadeVencida()).isZero();
        recusa(HttpStatus.NOT_FOUND, () -> service.registrarPagamento(cobrancaA, HOJE));
        recusa(HttpStatus.NOT_FOUND, () -> service.cancelarCobranca(cobrancaA, "Tentativa alheia"));
        recusa(HttpStatus.NOT_FOUND, () -> service.estornarPagamento(cobrancaA, "Tentativa alheia"));
        recusa(HttpStatus.NOT_FOUND, () -> service.encerrarContrato(contratoA));
        recusa(HttpStatus.NOT_FOUND, () -> service.deletePlano(planoA));
        assertThat(service.gerarCobrancas("2026-10").geradas()).isZero();

        // Aluno da outra escola num contrato ou cobranca desta.
        UUID planoB = plano("mensal");
        recusa(HttpStatus.BAD_REQUEST, () -> contrato(ana, planoB, "2026-09-10", null));
        recusa(HttpStatus.BAD_REQUEST, () -> avulsa(ana, "2026-09-10"));
        UUID deB = aluno(escolaB, "Davi");
        recusa(HttpStatus.NOT_FOUND, () -> contrato(deB, planoA, "2026-09-10", null));
    }

    // ---------------------------------------------------------------- apoio

    private UUID aluno(UUID tenant, String nome) {
        Aluno a = new Aluno();
        a.setTenantId(tenant);
        a.setNome(nome);
        return alunoRepository.save(a).getId();
    }

    private UUID plano(String periodicidade) {
        return service.createPlano(new PlanoFinanceiroRequest(
                "Plano " + periodicidade, new BigDecimal("1200.00"), periodicidade, null, true)).id();
    }

    private ContratoResponse contrato(UUID aluno, UUID plano, String inicio, String fim) {
        return service.createContrato(new ContratoRequest(aluno, null, plano, null,
                LocalDate.parse(inicio), fim == null ? null : LocalDate.parse(fim), null));
    }

    private CobrancaResponse avulsa(UUID aluno, String vencimento) {
        return service.createCobrancaAvulsa(new CobrancaAvulsaRequest(
                aluno, "Material", new BigDecimal("50"), LocalDate.parse(vencimento)));
    }

    private List<CobrancaResponse> cobrancas(String situacao) {
        return service.listCobrancas(null, situacao, null, null, null, pagina()).getContent();
    }

    private List<String> vencimentos(String situacao) {
        return cobrancas(situacao).stream().map(c -> c.vencimento().toString()).toList();
    }

    private static PageRequest pagina() {
        return PageRequest.of(0, 100, Sort.by("vencimento"));
    }

    private static void recusa(HttpStatus esperado, ThrowingCallable acao) {
        ResponseStatusException e = catchThrowableOfType(ResponseStatusException.class, acao);
        assertThat(e).isNotNull();
        assertThat(e.getStatusCode()).isEqualTo(esperado);
    }
}
