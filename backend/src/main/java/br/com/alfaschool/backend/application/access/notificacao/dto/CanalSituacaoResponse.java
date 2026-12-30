package br.com.alfaschool.backend.application.access.notificacao.dto;

import br.com.alfaschool.backend.domain.access.shared.CanalNotificacao;

/**
 * O canal entrega de verdade ou so' simula? Legivel por quem apenas consulta
 * o historico: sem remetente, sem servidor e sem credencial.
 */
public record CanalSituacaoResponse(
        CanalNotificacao canal,
        boolean configurado,
        boolean ativo,
        boolean simulado,
        String motivoSimulacao
) {
}
