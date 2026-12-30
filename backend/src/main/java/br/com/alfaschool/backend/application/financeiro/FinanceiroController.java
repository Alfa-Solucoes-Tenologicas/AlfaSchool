package br.com.alfaschool.backend.application.financeiro;

import br.com.alfaschool.backend.application.financeiro.dto.*;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import br.com.alfaschool.backend.shared.web.Paginacao;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/financeiro")
public class FinanceiroController {

    private final FinanceiroService financeiroService;

    public FinanceiroController(FinanceiroService financeiroService) {
        this.financeiroService = financeiroService;
    }

    // ─── Planos ───────────────────────────────────────────────────────────────

    @GetMapping("/planos")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_VER')")
    public ResponseEntity<ApiResponse<Page<PlanoFinanceiroResponse>>> listPlanos(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.of(200, "Planos listados",
                financeiroService.listPlanos(Paginacao.de(page, size, Sort.by("nome").ascending()))));
    }

    @GetMapping("/planos/ativos")
    // Quem matricula precisa escolher o plano, e secretaria nao tem
    // FINANCEIRO_VER — sem esta segunda via a tela de matricula tomaria 403.
    @PreAuthorize("isAuthenticated() and (hasAuthority('PERM_FINANCEIRO_VER')"
            + " or hasAuthority('PERM_MATRICULAS_GERIR'))")
    public ResponseEntity<ApiResponse<List<PlanoFinanceiroResponse>>> listPlanosAtivos() {
        return ResponseEntity.ok(ApiResponse.of(200, "Planos ativos", financeiroService.listPlanosAtivos()));
    }

    @PostMapping("/planos")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<PlanoFinanceiroResponse>> createPlano(
            @Valid @RequestBody PlanoFinanceiroRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(201, "Plano criado", financeiroService.createPlano(request)));
    }

    @PutMapping("/planos/{id}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<PlanoFinanceiroResponse>> updatePlano(@PathVariable UUID id,
            @Valid @RequestBody PlanoFinanceiroRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Plano atualizado", financeiroService.updatePlano(id, request)));
    }

    @DeleteMapping("/planos/{id}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<Void>> deletePlano(@PathVariable UUID id) {
        financeiroService.deletePlano(id);
        return ResponseEntity.ok(ApiResponse.of(200, "Plano removido", null));
    }

    // ─── Contratos ────────────────────────────────────────────────────────────

    @GetMapping("/contratos")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_VER')")
    public ResponseEntity<ApiResponse<Page<ContratoResponse>>> listContratos(
            @RequestParam(required = false) UUID alunoId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        // O id desempata: numa escola dezenas de contratos comecam no mesmo dia,
        // e sem ordem total a mesma linha aparece em duas paginas.
        Sort ordem = Sort.by("dataInicio").descending().and(Sort.by("id"));
        return ResponseEntity.ok(ApiResponse.of(200, "Contratos",
                financeiroService.listContratos(alunoId, status, q, Paginacao.de(page, size, ordem))));
    }

    @PostMapping("/contratos")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<ContratoResponse>> createContrato(
            @Valid @RequestBody ContratoRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(201, "Contrato criado", financeiroService.createContrato(request)));
    }

    @PatchMapping("/contratos/{id}/encerrar")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<ContratoResponse>> encerrarContrato(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(200, "Contrato encerrado", financeiroService.encerrarContrato(id)));
    }

    // ─── Cobranças ────────────────────────────────────────────────────────────

    @GetMapping("/resumo")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_VER')")
    public ResponseEntity<ApiResponse<ResumoFinanceiroResponse>> resumo() {
        return ResponseEntity.ok(ApiResponse.of(200, "Resumo financeiro", financeiroService.resumo()));
    }

    @GetMapping("/cobrancas")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_VER')")
    public ResponseEntity<ApiResponse<Page<CobrancaResponse>>> listCobrancas(
            @RequestParam(required = false) UUID alunoId,
            @RequestParam(required = false) String situacao,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate vencimentoDe,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate vencimentoAte,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        // Em aberto: a mais atrasada primeiro. Historico: a mais recente primeiro.
        Sort ordem = "pago".equals(situacao) || "cancelado".equals(situacao)
                ? Sort.by("vencimento").descending() : Sort.by("vencimento").ascending();
        return ResponseEntity.ok(ApiResponse.of(200, "Cobranças",
                financeiroService.listCobrancas(alunoId, situacao, vencimentoDe, vencimentoAte, q,
                        Paginacao.de(page, size, ordem.and(Sort.by("id"))))));
    }

    @PostMapping("/cobrancas")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<CobrancaResponse>> createCobrancaAvulsa(
            @Valid @RequestBody CobrancaAvulsaRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(201, "Cobrança emitida", financeiroService.createCobrancaAvulsa(request)));
    }

    @PostMapping("/cobrancas/gerar")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<GeracaoResponse>> gerarCobrancas(
            @Valid @RequestBody GerarCobrancasRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Cobranças geradas",
                financeiroService.gerarCobrancas(request.competencia())));
    }

    @PatchMapping("/cobrancas/{id}/pagar")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<CobrancaResponse>> registrarPagamento(
            @PathVariable UUID id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dataPagamento) {
        return ResponseEntity.ok(ApiResponse.of(200, "Pagamento registrado",
                financeiroService.registrarPagamento(id, dataPagamento)));
    }

    @PatchMapping("/cobrancas/{id}/estornar")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<CobrancaResponse>> estornarPagamento(@PathVariable UUID id,
            @Valid @RequestBody MotivoRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Pagamento estornado",
                financeiroService.estornarPagamento(id, request.motivo())));
    }

    @PatchMapping("/cobrancas/{id}/cancelar")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_FINANCEIRO_GERIR')")
    public ResponseEntity<ApiResponse<CobrancaResponse>> cancelarCobranca(@PathVariable UUID id,
            @Valid @RequestBody MotivoRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Cobrança cancelada",
                financeiroService.cancelarCobranca(id, request.motivo())));
    }
}
