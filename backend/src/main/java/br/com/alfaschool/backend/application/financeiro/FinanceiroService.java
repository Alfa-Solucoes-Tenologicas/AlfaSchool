package br.com.alfaschool.backend.application.financeiro;

import br.com.alfaschool.backend.application.financeiro.dto.*;
import br.com.alfaschool.backend.application.shared.AuditService;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.domain.financeiro.*;
import br.com.alfaschool.backend.domain.matricula.Matricula;
import br.com.alfaschool.backend.domain.responsavel.Responsavel;
import br.com.alfaschool.backend.domain.shared.BaseEntity;
import br.com.alfaschool.backend.infrastructure.persistence.repository.*;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.TenantReferencia;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Planos, contratos e cobrancas da escola.
 *
 * <h2>O que o valor e a periodicidade do plano significam</h2>
 * O valor e' o de CADA cobranca. A partir da data de inicio do contrato, no
 * mesmo dia do mes:
 * <ul>
 *   <li>{@code mensal}: uma por mes, ate' o fim ou o encerramento;</li>
 *   <li>{@code trimestral} / {@code semestral}: uma a cada 3 / 6 meses;</li>
 *   <li>{@code anual}: anuidade em 12 mensalidades, todas emitidas na
 *       criacao do contrato (e' o que o sistema sempre fez);</li>
 *   <li>{@code unico}: uma so'.</li>
 * </ul>
 */
@Service
public class FinanceiroService {

    static final ZoneId FUSO_ESCOLA = ZoneId.of("America/Sao_Paulo");

    /** Formato gravado em cobrancas.competencia. */
    private static final DateTimeFormatter COMPETENCIA = DateTimeFormatter.ofPattern("MM/yyyy");
    private static final int PARCELAS_ANUIDADE = 12;
    private static final int MAX_MESES_ADIANTE = 12;
    private static final int MAX_ANOS_RETROATIVOS = 5;

    private static final String PENDENTE = "pendente";
    private static final String PAGO = "pago";
    private static final String CANCELADO = "cancelado";
    private static final String ATIVO = "ativo";

    private final PlanoFinanceiroRepository planoRepository;
    private final ContratoRepository contratoRepository;
    private final CobrancaRepository cobrancaRepository;
    private final AlunoRepository alunoRepository;
    private final ResponsavelRepository responsavelRepository;
    private final MatriculaRepository matriculaRepository;
    private final AuditService auditService;
    private final Clock clock;

    /** O @Autowired e' obrigatorio: com dois construtores o container nao escolhe sozinho. */
    @Autowired
    public FinanceiroService(PlanoFinanceiroRepository planoRepository,
                              ContratoRepository contratoRepository,
                              CobrancaRepository cobrancaRepository,
                              AlunoRepository alunoRepository,
                              ResponsavelRepository responsavelRepository,
                              MatriculaRepository matriculaRepository,
                              AuditService auditService) {
        this(planoRepository, contratoRepository, cobrancaRepository, alunoRepository,
                responsavelRepository, matriculaRepository, auditService, Clock.system(FUSO_ESCOLA));
    }

    /** Construtor com relogio injetado — usado nos testes de borda de data. */
    public FinanceiroService(PlanoFinanceiroRepository planoRepository,
                              ContratoRepository contratoRepository,
                              CobrancaRepository cobrancaRepository,
                              AlunoRepository alunoRepository,
                              ResponsavelRepository responsavelRepository,
                              MatriculaRepository matriculaRepository,
                              AuditService auditService,
                              Clock clock) {
        this.planoRepository = planoRepository;
        this.contratoRepository = contratoRepository;
        this.cobrancaRepository = cobrancaRepository;
        this.alunoRepository = alunoRepository;
        this.responsavelRepository = responsavelRepository;
        this.matriculaRepository = matriculaRepository;
        this.auditService = auditService;
        this.clock = clock;
    }

    // ─── Planos ───────────────────────────────────────────────────────────────

    public Page<PlanoFinanceiroResponse> listPlanos(Pageable pageable) {
        return planoRepository.findByTenantIdAndDeletedFalse(requiredTenant(), pageable)
                .map(PlanoFinanceiroResponse::from);
    }

    public List<PlanoFinanceiroResponse> listPlanosAtivos() {
        return planoRepository.findByTenantIdAndDeletedFalseAndAtivoTrue(requiredTenant())
                .stream().map(PlanoFinanceiroResponse::from).toList();
    }

    @Transactional
    public PlanoFinanceiroResponse createPlano(PlanoFinanceiroRequest request) {
        PlanoFinanceiro p = new PlanoFinanceiro();
        p.setTenantId(requiredTenant());
        return salvarPlano(p, request, "PLANO_FINANCEIRO_CRIADO");
    }

    /** O valor novo vale so' para as cobrancas emitidas daqui em diante. */
    @Transactional
    public PlanoFinanceiroResponse updatePlano(UUID id, PlanoFinanceiroRequest request) {
        PlanoFinanceiro p = planoDoTenant(id);
        if (request.periodicidade() != null && !canonica(request.periodicidade()).equals(p.getPeriodicidade())
                && contratoRepository.existsByTenantIdAndPlanoIdAndStatusAndDeletedFalse(p.getTenantId(), id, ATIVO)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este plano tem contratos ativos; mudar a periodicidade alteraria a cobrança deles. Crie um plano novo.");
        }
        return salvarPlano(p, request, "PLANO_FINANCEIRO_ATUALIZADO");
    }

    @Transactional
    public void deletePlano(UUID id) {
        PlanoFinanceiro p = planoDoTenant(id);
        if (contratoRepository.existsByTenantIdAndPlanoIdAndStatusAndDeletedFalse(p.getTenantId(), id, ATIVO)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este plano tem contratos ativos. Encerre os contratos ou desative o plano para não oferecê-lo mais.");
        }
        p.setDeleted(true);
        planoRepository.save(p);
        auditService.registrarAcao("PLANO_FINANCEIRO_EXCLUIDO", "FINANCEIRO", id);
    }

    // ─── Contratos ────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public Page<ContratoResponse> listContratos(UUID alunoId, String status, String q, Pageable pageable) {
        UUID tenantId = requiredTenant();
        Page<Contrato> pagina = contratoRepository.buscar(
                tenantId, alunoId, textoOuNulo(status), textoOuNulo(q), pageable);
        Map<UUID, String> alunos = nomes(alunoRepository, pagina, Contrato::getAlunoId, Aluno::getNome);
        Map<UUID, String> responsaveis = nomes(responsavelRepository, pagina, Contrato::getResponsavelId, Responsavel::getNome);
        Map<UUID, PlanoFinanceiro> planos = porId(planoRepository, tenantId,
                pagina.getContent().stream().map(Contrato::getPlanoId).toList());
        return pagina.map(c -> ContratoResponse.from(c, alunos.get(c.getAlunoId()),
                c.getResponsavelId() == null ? null : responsaveis.get(c.getResponsavelId()),
                planos.get(c.getPlanoId())));
    }

    /**
     * Cria o contrato e emite as cobrancas do inicio ate' o mes corrente (as
     * 12, no anual). Um inicio no passado gera os meses ja decorridos: eles
     * sao devidos pelo contrato, e a rotina so' cuida do mes corrente.
     */
    @Transactional
    public ContratoResponse createContrato(ContratoRequest request) {
        UUID tenantId = requiredTenant();
        Aluno aluno = TenantReferencia.exigir(alunoRepository, request.alunoId(), "Aluno não encontrado nesta escola.");
        Responsavel responsavel = TenantReferencia.exigir(responsavelRepository, request.responsavelId(),
                "Responsável não encontrado nesta escola.");
        Matricula matricula = TenantReferencia.exigir(matriculaRepository, request.matriculaId(),
                "Matrícula não encontrada nesta escola.");
        if (matricula != null && !request.alunoId().equals(matricula.getAlunoId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A matrícula informada é de outro aluno.");
        }
        PlanoFinanceiro plano = planoDoTenant(request.planoId());
        if (!plano.isAtivo()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este plano está inativo e não aceita contratos novos.");
        }
        if (request.dataFim() != null && request.dataFim().isBefore(request.dataInicio())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "A data de término não pode ser anterior à data de início.");
        }
        // O ano digitado pela metade (0026) emitiria milhares de mensalidades vencidas.
        if (request.dataInicio().isBefore(LocalDate.now(clock).minusYears(MAX_ANOS_RETROATIVOS))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "A data de início não pode ter mais de " + MAX_ANOS_RETROATIVOS + " anos. Confira o ano digitado.");
        }
        // Renovacao e' permitida: o contrato anterior tem fim marcado antes do novo comecar.
        boolean sobrepoe = contratoRepository.findByTenantIdAndAlunoIdAndPlanoIdAndStatusAndDeletedFalse(
                        tenantId, request.alunoId(), request.planoId(), ATIVO).stream()
                .anyMatch(c -> (c.getDataFim() == null || !c.getDataFim().isBefore(request.dataInicio()))
                        && (request.dataFim() == null || !request.dataFim().isBefore(c.getDataInicio())));
        if (sobrepoe) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este aluno já tem um contrato ativo neste plano para o período. Encerre o contrato atual antes de criar outro.");
        }

        Contrato c = new Contrato();
        c.setTenantId(tenantId);
        c.setAlunoId(request.alunoId());
        c.setResponsavelId(request.responsavelId());
        c.setPlanoId(request.planoId());
        c.setMatriculaId(request.matriculaId());
        c.setDataInicio(request.dataInicio());
        c.setDataFim(request.dataFim());
        c.setObs(request.obs());
        c.setStatus(ATIVO);
        Contrato saved = contratoRepository.save(c);

        gerarCobrancasIniciais(saved, plano);
        auditService.registrarAcao("CONTRATO_CRIADO", "FINANCEIRO", saved.getId());
        return ContratoResponse.from(saved, aluno.getNome(), responsavel == null ? null : responsavel.getNome(), plano);
    }

    /**
     * Encerra hoje: as pendentes que ainda vao vencer sao canceladas; as
     * vencidas continuam em aberto, porque o periodo foi usado e e' devido.
     */
    @Transactional
    public ContratoResponse encerrarContrato(UUID id) {
        UUID tenantId = requiredTenant();
        LocalDate hoje = LocalDate.now(clock);
        Contrato c = contratoRepository.findById(id)
                .filter(x -> doTenant(x, tenantId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Contrato não encontrado"));
        if (!ATIVO.equals(c.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este contrato já está encerrado.");
        }
        c.setStatus("encerrado");
        if (c.getDataFim() == null || c.getDataFim().isAfter(hoje)) {
            // Contrato que nem comecou nao pode terminar antes do proprio inicio.
            c.setDataFim(hoje.isBefore(c.getDataInicio()) ? c.getDataInicio() : hoje);
        }
        Contrato saved = contratoRepository.save(c);

        List<Cobranca> futuras = cobrancaRepository.buscarPendentesFuturas(tenantId, id, hoje);
        for (Cobranca futura : futuras) {
            futura.setStatus(CANCELADO);
            futura.setCancelamentoMotivo("Contrato encerrado");
        }
        cobrancaRepository.saveAll(futuras);
        auditService.registrarAcao("CONTRATO_ENCERRADO", "FINANCEIRO", id);

        return ContratoResponse.from(saved,
                nomeDe(alunoRepository, c.getAlunoId(), Aluno::getNome),
                nomeDe(responsavelRepository, c.getResponsavelId(), Responsavel::getNome),
                planoRepository.findById(c.getPlanoId()).filter(p -> tenantId.equals(p.getTenantId())).orElse(null));
    }

    // ─── Cobranças ────────────────────────────────────────────────────────────

    /**
     * @param situacao aberto (a vencer + vencido), a_vencer, vencido, pago,
     *                 cancelado; nulo traz todas
     */
    @Transactional(readOnly = true)
    public Page<CobrancaResponse> listCobrancas(UUID alunoId, String situacao, LocalDate de, LocalDate ate,
                                                String q, Pageable pageable) {
        LocalDate hoje = LocalDate.now(clock);
        String status = switch (situacao == null ? "" : situacao) {
            case "" -> null;
            case "aberto", "a_vencer", "vencido" -> PENDENTE;
            case PAGO, CANCELADO -> situacao;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Situação deve ser aberto, a_vencer, vencido, pago ou cancelado.");
        };
        if ("a_vencer".equals(situacao) && (de == null || de.isBefore(hoje))) {
            de = hoje;
        }
        if ("vencido".equals(situacao) && (ate == null || !ate.isBefore(hoje))) {
            ate = hoje.minusDays(1);
        }
        Page<Cobranca> pagina = cobrancaRepository.buscar(
                requiredTenant(), alunoId, status, de, ate, textoOuNulo(q), pageable);
        Map<UUID, String> alunos = nomes(alunoRepository, pagina, Cobranca::getAlunoId, Aluno::getNome);
        return pagina.map(c -> CobrancaResponse.from(c, alunos.get(c.getAlunoId()), hoje));
    }

    @Transactional(readOnly = true)
    public ResumoFinanceiroResponse resumo() {
        UUID tenantId = requiredTenant();
        LocalDate hoje = LocalDate.now(clock);
        LocalDate inicioMes = hoje.withDayOfMonth(1);
        LocalDate fimMes = YearMonth.from(hoje).atEndOfMonth();
        return new ResumoFinanceiroResponse(
                cobrancaRepository.somarAVencer(tenantId, hoje),
                cobrancaRepository.countByTenantIdAndStatusAndVencimentoGreaterThanEqualAndDeletedFalse(tenantId, PENDENTE, hoje),
                cobrancaRepository.somarVencido(tenantId, hoje),
                cobrancaRepository.countByTenantIdAndStatusAndVencimentoBeforeAndDeletedFalse(tenantId, PENDENTE, hoje),
                cobrancaRepository.somarRecebido(tenantId, inicioMes, fimMes),
                cobrancaRepository.countByTenantIdAndStatusAndDataPagamentoBetweenAndDeletedFalse(tenantId, PAGO, inicioMes, fimMes));
    }

    @Transactional
    public CobrancaResponse createCobrancaAvulsa(CobrancaAvulsaRequest request) {
        TenantReferencia.exigir(alunoRepository, request.alunoId(), "Aluno não encontrado nesta escola.");
        Cobranca c = new Cobranca();
        c.setTenantId(requiredTenant());
        c.setAlunoId(request.alunoId());
        c.setDescricao(request.descricao().trim());
        c.setValor(request.valor());
        c.setVencimento(request.vencimento());
        return salvarCobranca(c, "COBRANCA_EMITIDA");
    }

    @Transactional
    public CobrancaResponse registrarPagamento(UUID id, LocalDate dataPagamento) {
        LocalDate hoje = LocalDate.now(clock);
        Cobranca c = cobrancaParaAtualizar(id);
        exigirPendente(c);
        if (dataPagamento != null && dataPagamento.isAfter(hoje)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A data do pagamento não pode ser futura.");
        }
        c.setStatus(PAGO);
        c.setDataPagamento(dataPagamento != null ? dataPagamento : hoje);
        return salvarCobranca(c, "COBRANCA_PAGA");
    }

    /** Desfaz a baixa: a cobranca volta a ficar em aberto (e vencida, se ja passou da data). */
    @Transactional
    public CobrancaResponse estornarPagamento(UUID id, String motivo) {
        Cobranca c = cobrancaParaAtualizar(id);
        if (!PAGO.equals(c.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Só é possível estornar uma cobrança paga.");
        }
        c.setStatus(PENDENTE);
        c.setEstornoPagamentoEm(c.getDataPagamento());
        c.setEstornoMotivo(motivo.trim());
        c.setDataPagamento(null);
        return salvarCobranca(c, "COBRANCA_ESTORNADA");
    }

    @Transactional
    public CobrancaResponse cancelarCobranca(UUID id, String motivo) {
        Cobranca c = cobrancaParaAtualizar(id);
        exigirPendente(c);
        c.setStatus(CANCELADO);
        c.setCancelamentoMotivo(motivo.trim());
        return salvarCobranca(c, "COBRANCA_CANCELADA");
    }

    // ─── Geração recorrente ───────────────────────────────────────────────────

    /** Botao "Gerar cobrancas da competencia". {@code competencia} em AAAA-MM. */
    @Transactional
    public GeracaoResponse gerarCobrancas(String competencia) {
        YearMonth mes = YearMonth.parse(competencia);
        if (mes.isAfter(YearMonth.now(clock).plusMonths(MAX_MESES_ADIANTE))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Só é possível gerar cobranças até " + MAX_MESES_ADIANTE + " meses à frente.");
        }
        return gerarCompetencia(requiredTenant(), mes);
    }

    /**
     * Emite o que falta da competencia numa escola. Idempotente: contrato que
     * ja tem cobranca nela, mesmo cancelada, e' pulado.
     *
     * <p>Recebe o tenant explicito porque a rotina roda sem TenantContext.
     */
    @Transactional
    public GeracaoResponse gerarCompetencia(UUID tenantId, YearMonth mes) {
        String competencia = mes.format(COMPETENCIA);
        List<Contrato> contratos = contratoRepository.buscarFaturaveis(tenantId);
        Set<UUID> jaCobrados = cobrancaRepository.contratosJaCobrados(tenantId, competencia);
        Map<UUID, PlanoFinanceiro> planos = porId(planoRepository, tenantId,
                contratos.stream().map(Contrato::getPlanoId).toList());

        List<Cobranca> novas = new ArrayList<>();
        int existentes = 0;
        for (Contrato contrato : contratos) {
            if (jaCobrados.contains(contrato.getId())) {
                existentes++;
                continue;
            }
            PlanoFinanceiro plano = planos.get(contrato.getPlanoId());
            if (plano != null) {
                vencimentoNaCompetencia(contrato, plano.getPeriodicidade(), mes)
                        .ifPresent(vencimento -> novas.add(novaCobranca(contrato, plano, vencimento)));
            }
        }
        if (!novas.isEmpty()) {
            cobrancaRepository.saveAll(novas);
            auditService.registrarAcao(tenantId, "COBRANCAS_GERADAS", "FINANCEIRO", null);
        }
        return new GeracaoResponse(mes.toString(), novas.size(), existentes);
    }

    // ─── Internos ─────────────────────────────────────────────────────────────

    private void gerarCobrancasIniciais(Contrato contrato, PlanoFinanceiro plano) {
        YearMonth inicio = YearMonth.from(contrato.getDataInicio());
        YearMonth ultimo = YearMonth.now(clock);
        if ("anual".equals(plano.getPeriodicidade())) {
            ultimo = inicio.plusMonths(PARCELAS_ANUIDADE - 1);
        } else if (ultimo.isBefore(inicio)) {
            ultimo = inicio;
        }
        List<Cobranca> cobrancas = new ArrayList<>();
        for (YearMonth mes = inicio; !mes.isAfter(ultimo); mes = mes.plusMonths(1)) {
            vencimentoNaCompetencia(contrato, plano.getPeriodicidade(), mes)
                    .ifPresent(vencimento -> cobrancas.add(novaCobranca(contrato, plano, vencimento)));
        }
        cobrancaRepository.saveAll(cobrancas);
    }

    /** Unica regra de recorrencia: vale para a criacao do contrato, a rotina e o botao. */
    private static Optional<LocalDate> vencimentoNaCompetencia(Contrato contrato, String periodicidade, YearMonth mes) {
        long meses = ChronoUnit.MONTHS.between(YearMonth.from(contrato.getDataInicio()), mes);
        if (meses < 0) {
            return Optional.empty();
        }
        boolean cobra = switch (periodicidade) {
            case "mensal" -> true;
            case "trimestral" -> meses % 3 == 0;
            case "semestral" -> meses % 6 == 0;
            case "anual" -> meses < PARCELAS_ANUIDADE;
            default -> meses == 0;
        };
        // plusMonths ja ajusta dia 31 para o ultimo dia do mes curto.
        LocalDate vencimento = contrato.getDataInicio().plusMonths(meses);
        if (!cobra || (contrato.getDataFim() != null && vencimento.isAfter(contrato.getDataFim()))) {
            return Optional.empty();
        }
        return Optional.of(vencimento);
    }

    private static Cobranca novaCobranca(Contrato contrato, PlanoFinanceiro plano, LocalDate vencimento) {
        String competencia = vencimento.format(COMPETENCIA);
        boolean mensalidade = Set.of("mensal", "anual").contains(plano.getPeriodicidade());
        Cobranca c = new Cobranca();
        c.setTenantId(contrato.getTenantId());
        c.setContratoId(contrato.getId());
        c.setAlunoId(contrato.getAlunoId());
        c.setValor(plano.getValor());
        c.setDescricao((mensalidade ? "Mensalidade " : "Parcela ") + competencia + " — " + plano.getNome());
        c.setVencimento(vencimento);
        c.setStatus(PENDENTE);
        c.setCompetencia(competencia);
        return c;
    }

    private PlanoFinanceiroResponse salvarPlano(PlanoFinanceiro p, PlanoFinanceiroRequest request, String acao) {
        p.setNome(request.nome().trim());
        p.setValor(request.valor());
        if (request.periodicidade() != null) {
            p.setPeriodicidade(canonica(request.periodicidade()));
        }
        p.setDescricao(request.descricao());
        if (request.ativo() != null) p.setAtivo(request.ativo());
        PlanoFinanceiro saved = planoRepository.save(p);
        auditService.registrarAcao(acao, "FINANCEIRO", saved.getId());
        return PlanoFinanceiroResponse.from(saved);
    }

    private static String canonica(String periodicidade) {
        return "único".equals(periodicidade) ? "unico" : periodicidade;
    }

    private CobrancaResponse salvarCobranca(Cobranca c, String acao) {
        Cobranca saved = cobrancaRepository.save(c);
        auditService.registrarAcao(acao, "FINANCEIRO", saved.getId());
        return CobrancaResponse.from(saved, nomeDe(alunoRepository, c.getAlunoId(), Aluno::getNome), LocalDate.now(clock));
    }

    private PlanoFinanceiro planoDoTenant(UUID id) {
        UUID tenantId = requiredTenant();
        return planoRepository.findById(id)
                .filter(x -> doTenant(x, tenantId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Plano não encontrado"));
    }

    private Cobranca cobrancaParaAtualizar(UUID id) {
        return cobrancaRepository.buscarParaAtualizar(requiredTenant(), id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Cobrança não encontrada"));
    }

    private static void exigirPendente(Cobranca c) {
        if (PAGO.equals(c.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Esta cobrança já está paga. Estorne o pagamento antes, se foi lançado por engano.");
        }
        if (CANCELADO.equals(c.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Esta cobrança está cancelada.");
        }
    }

    private static boolean doTenant(BaseEntity e, UUID tenantId) {
        return tenantId.equals(e.getTenantId()) && !Boolean.TRUE.equals(e.getDeleted());
    }

    /**
     * Busca em lote para a pagina inteira. Confere o tenant de cada linha
     * porque contratos antigos foram gravados sem validar o aluno, e o nome de
     * uma crianca de outra escola nao pode aparecer aqui. Excluidos entram:
     * o historico financeiro continua legivel.
     */
    private static <T extends BaseEntity> Map<UUID, T> porId(JpaRepository<T, UUID> repo, UUID tenantId, List<UUID> ids) {
        List<UUID> unicos = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (unicos.isEmpty()) {
            return Map.of();
        }
        return repo.findAllById(unicos).stream()
                .filter(e -> tenantId.equals(e.getTenantId()))
                .collect(Collectors.toMap(BaseEntity::getId, Function.identity()));
    }

    private <E, T extends BaseEntity> Map<UUID, String> nomes(JpaRepository<T, UUID> repo, Page<E> pagina,
                                                              Function<E, UUID> id, Function<T, String> nome) {
        return porId(repo, requiredTenant(), pagina.getContent().stream().map(id).toList()).entrySet().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, e -> nome.apply(e.getValue())));
    }

    private <T extends BaseEntity> String nomeDe(JpaRepository<T, UUID> repo, UUID id, Function<T, String> nome) {
        T e = id == null ? null : porId(repo, requiredTenant(), List.of(id)).get(id);
        return e == null ? null : nome.apply(e);
    }

    private static String textoOuNulo(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
