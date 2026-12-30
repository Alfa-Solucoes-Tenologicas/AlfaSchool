package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.RegraAprovacaoRequest;
import br.com.alfaschool.backend.application.diario.dto.RegraAprovacaoResponse;
import br.com.alfaschool.backend.domain.diario.TipoEnsino;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/regras-aprovacao")
public class RegraAprovacaoController {

    private final RegraAprovacaoService regraAprovacaoService;

    public RegraAprovacaoController(RegraAprovacaoService regraAprovacaoService) {
        this.regraAprovacaoService = regraAprovacaoService;
    }

    /** Um item por tipo de ensino. {@code id} nulo = a escola usa o padrao do sistema. */
    @GetMapping
    @PreAuthorize("isAuthenticated() and hasAnyAuthority('PERM_NOTAS_VER','PERM_TURMAS_VER')")
    public ResponseEntity<ApiResponse<List<RegraAprovacaoResponse>>> list() {
        return ResponseEntity.ok(ApiResponse.of(200, "Regras de aprovação", regraAprovacaoService.list()));
    }

    /** Cria ou altera a regra do tipo de ensino informado no corpo. */
    @PutMapping
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_CURSOS_GERIR')")
    public ResponseEntity<ApiResponse<RegraAprovacaoResponse>> salvar(@Valid @RequestBody RegraAprovacaoRequest request) {
        return ResponseEntity.ok(ApiResponse.of(200, "Regra salva", regraAprovacaoService.salvar(request)));
    }

    /** Descarta a regra da escola e volta ao padrao do sistema. */
    @DeleteMapping("/{tipoEnsino}")
    @PreAuthorize("isAuthenticated() and hasAuthority('PERM_CURSOS_GERIR')")
    public ResponseEntity<ApiResponse<Void>> restaurarPadrao(@PathVariable TipoEnsino tipoEnsino) {
        regraAprovacaoService.restaurarPadrao(tipoEnsino);
        return ResponseEntity.ok(ApiResponse.of(200, "Regra padrão restaurada", null));
    }
}
