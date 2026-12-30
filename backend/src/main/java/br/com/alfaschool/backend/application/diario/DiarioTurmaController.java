package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.AlunoDiarioResponse;
import br.com.alfaschool.backend.shared.response.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/diario")
public class DiarioTurmaController {

    private final DiarioTurmaService diarioTurmaService;

    public DiarioTurmaController(DiarioTurmaService diarioTurmaService) {
        this.diarioTurmaService = diarioTurmaService;
    }

    /** Alunos com matricula ativa na turma. E' a lista da chamada, das notas e do boletim. */
    @GetMapping("/turmas/{turmaId}/alunos")
    @PreAuthorize("isAuthenticated() and hasAnyAuthority('PERM_DIARIO_VER','PERM_NOTAS_VER')")
    public ResponseEntity<ApiResponse<List<AlunoDiarioResponse>>> listarAlunos(@PathVariable UUID turmaId) {
        return ResponseEntity.ok(ApiResponse.of(200, "Alunos da turma", diarioTurmaService.listarAlunos(turmaId)));
    }
}
