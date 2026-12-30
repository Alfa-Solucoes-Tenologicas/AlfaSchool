package br.com.alfaschool.backend.application.access.biometria.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Um leitor da escola e a situacao deste rosto nele. {@code status} nulo quer
 * dizer que o rosto nunca foi enviado para aquele leitor.
 */
public record FaceEquipamentoDto(
        UUID dispositivoId,
        String dispositivoNome,
        boolean dispositivoAtivo,
        String modoSync,
        String status,
        String codigoErro,
        String detalhe,
        int tentativas,
        Instant sincronizadoEm
) {
}
