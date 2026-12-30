package br.com.alfaschool.backend.application.diario;

import br.com.alfaschool.backend.application.diario.dto.RegraAprovacaoRequest;
import br.com.alfaschool.backend.application.diario.dto.RegraAprovacaoResponse;
import br.com.alfaschool.backend.domain.diario.RegraAprovacao;
import br.com.alfaschool.backend.domain.diario.TipoEnsino;
import br.com.alfaschool.backend.infrastructure.persistence.repository.RegraAprovacaoRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Nota minima, frequencia minima e recuperacao, por tipo de ensino.
 *
 * <p>A tela e o calculo leem a regra daqui, do MESMO metodo
 * ({@link #efetiva}): o que a direcao ve como "em vigor" e' o que o boletim
 * aplica.
 *
 * <p>As linhas modelo que a V28 grava no tenant zero nao entram na conta: o
 * filtro de tenant as esconde de toda consulta, entao elas nunca valeram. O
 * padrao em vigor sempre foi o de {@link #criarPadrao}.
 */
@Service
public class RegraAprovacaoService {

    /** {@code medias.conceito} guarda ate' 20 caracteres (V55). */
    private static final int CONCEITO_MAX = 20;

    private final RegraAprovacaoRepository regraAprovacaoRepository;

    public RegraAprovacaoService(RegraAprovacaoRepository regraAprovacaoRepository) {
        this.regraAprovacaoRepository = regraAprovacaoRepository;
    }

    /** A regra que vale para a escola: a dela ou, sem ela, o padrao do sistema. */
    public RegraAprovacao efetiva(UUID tenantId, TipoEnsino tipo) {
        return regraAprovacaoRepository
                .findByTenantIdAndTipoEnsinoAndDeletedFalse(tenantId, tipo)
                .orElseGet(() -> criarPadrao(tipo));
    }

    public List<RegraAprovacaoResponse> list() {
        UUID tenantId = requiredTenant();
        return Arrays.stream(TipoEnsino.values())
                .map(tipo -> RegraAprovacaoResponse.from(efetiva(tenantId, tipo)))
                .toList();
    }

    @Transactional
    public RegraAprovacaoResponse salvar(RegraAprovacaoRequest request) {
        UUID tenantId = requiredTenant();
        TipoEnsino tipo = request.tipoEnsino();
        RegraAprovacao regra = efetiva(tenantId, tipo);
        regra.setTenantId(tenantId);

        if (request.frequenciaMinimaAprovacao() != null) {
            regra.setFrequenciaMinimaAprovacao(request.frequenciaMinimaAprovacao());
        }
        // O infantil nao reprova por nota nem tem recuperacao: o calculo ignora
        // esses campos, e grava-los diria a direcao que valem alguma coisa.
        if (tipo != TipoEnsino.INFANTIL) {
            if (request.notaMinimaAprovacao() != null) {
                regra.setNotaMinimaAprovacao(request.notaMinimaAprovacao());
            }
            if (request.permiteRecuperacao() != null) {
                regra.setPermiteRecuperacao(request.permiteRecuperacao());
            }
        }
        if (tipo == TipoEnsino.TECNICO) {
            if (request.exigeProjetoFinal() != null) regra.setExigeProjetoFinal(request.exigeProjetoFinal());
            if (request.usaConceito() != null) regra.setUsaConceito(request.usaConceito());
        }
        if (request.conceitosPossiveis() != null && Boolean.TRUE.equals(regra.getUsaConceito())) {
            regra.setConceitosPossiveis(conceitosValidos(tipo, request.conceitosPossiveis()));
        }
        return RegraAprovacaoResponse.from(regraAprovacaoRepository.save(regra));
    }

    @Transactional
    public void restaurarPadrao(TipoEnsino tipo) {
        regraAprovacaoRepository.findByTenantIdAndTipoEnsinoAndDeletedFalse(requiredTenant(), tipo)
                .ifPresent(regra -> {
                    regra.setDeleted(true);
                    regraAprovacaoRepository.save(regra);
                });
    }

    /**
     * O calculo reparte a nota em 3 faixas no infantil e 5 no tecnico, do melhor
     * para o pior. Com conceitos a menos ele completava com letras soltas ("B"),
     * misturando "Ótimo" e "B" no mesmo boletim.
     */
    private String conceitosValidos(TipoEnsino tipo, String informado) {
        int esperado = tipo == TipoEnsino.INFANTIL ? 3 : 5;
        List<String> conceitos = Arrays.stream(informado.split(","))
                .map(String::trim).filter(c -> !c.isEmpty()).toList();
        if (conceitos.size() != esperado) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Informe exatamente " + esperado + " conceitos, do melhor para o pior, separados por vírgula.");
        }
        if (conceitos.stream().anyMatch(c -> c.length() > CONCEITO_MAX)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Cada conceito deve ter no máximo " + CONCEITO_MAX + " caracteres.");
        }
        return conceitos.stream().collect(Collectors.joining(","));
    }

    private RegraAprovacao criarPadrao(TipoEnsino tipo) {
        RegraAprovacao regra = new RegraAprovacao();
        regra.setTipoEnsino(tipo);
        regra.setNotaMinimaAprovacao(new BigDecimal("6.00"));
        regra.setFrequenciaMinimaAprovacao(new BigDecimal("75.00"));
        regra.setPermiteRecuperacao(true);

        if (tipo == TipoEnsino.INFANTIL) {
            regra.setUsaNotaNumerica(false);
            regra.setUsaConceito(true);
            regra.setConceitosPossiveis("Ótimo,Bom,Regular");
            regra.setUsaAvaliacaoDescritiva(true);
            regra.setPermiteRecuperacao(false);
        }

        return regra;
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
