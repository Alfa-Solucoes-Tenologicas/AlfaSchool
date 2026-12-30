package br.com.alfaschool.backend.application.avaliacao;

import br.com.alfaschool.backend.application.avaliacao.dto.AvaliacaoRequest;
import br.com.alfaschool.backend.application.avaliacao.dto.AvaliacaoResponse;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import br.com.alfaschool.backend.shared.web.Paginacao;
import jakarta.validation.Valid;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/avaliacoes")
public class AvaliacaoController {

    private final AvaliacaoService avaliacaoService;

    public AvaliacaoController(AvaliacaoService avaliacaoService) {
        this.avaliacaoService = avaliacaoService;
    }

    @GetMapping
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_DIARIO_VER')")
    public ResponseEntity<ApiResponse<Page<AvaliacaoResponse>>> list(
            @RequestParam(required = false) UUID turmaId,
            @RequestParam(required = false) UUID disciplinaId,
            @RequestParam(required = false) String periodo,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String tipo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {

        // O id desempata: sem ele, avaliacoes da mesma data (ou sem data) trocam
        // de lugar entre as paginas, e uma delas some da lista.
        Pageable pagina = Paginacao.de(page, size, Sort.by("dataAvaliacao").descending().and(Sort.by("id")));
        return ResponseEntity.ok(ApiResponse.of(200, "Avaliações",
                avaliacaoService.search(turmaId, disciplinaId, periodo, status, tipo, pagina)));
    }

    @GetMapping("/{id}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_DIARIO_VER')")
    public ResponseEntity<ApiResponse<AvaliacaoResponse>> getById(@PathVariable UUID id) {
        return ResponseEntity.ok(ApiResponse.of(200, "Avaliação", avaliacaoService.findById(id)));
    }

    @PostMapping
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_DIARIO_LANCAR')")
    public ResponseEntity<ApiResponse<AvaliacaoResponse>> create(@Valid @RequestBody AvaliacaoRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.of(201, "Avaliação criada", avaliacaoService.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_DIARIO_LANCAR')")
    public ResponseEntity<ApiResponse<AvaliacaoResponse>> update(@PathVariable UUID id,
            @Valid @RequestBody AvaliacaoRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Avaliação atualizada", avaliacaoService.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_DIARIO_LANCAR')")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable UUID id) {
        avaliacaoService.delete(id);
        return ResponseEntity.ok(ApiResponse.of(200, "Avaliação removida", null));
    }
}
