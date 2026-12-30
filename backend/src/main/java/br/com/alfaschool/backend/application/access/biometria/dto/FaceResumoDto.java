package br.com.alfaschool.backend.application.access.biometria.dto;

import br.com.alfaschool.backend.domain.access.shared.TitularTipo;

import java.time.Instant;
import java.util.UUID;

/**
 * Linha da tela de biometria: de quem e' o rosto, em que pe esta o
 * consentimento e em quantos leitores ele esta de verdade.
 */
public record FaceResumoDto(
        UUID id,
        TitularTipo titularTipo,
        UUID titularId,
        String titularNome,
        String fotoUrl,
        String baseLegal,
        boolean consentimentoObtido,
        Instant consentimentoEm,
        String consentimentoVersao,
        String consentimentoOrigem,
        String consentimentoPor,
        Instant consentimentoRevogadoEm,
        String consentimentoRevogadoMotivo,
        boolean ativo,
        int equipamentosAceitos,
        int equipamentosPendentes,
        int equipamentosRecusados,
        int remocoesPendentes,
        Instant atualizadoEm
) {
}
