package br.com.alfaschool.backend.application.access.agent.dto;

import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.UUID;

/** Conversa entre servidor e agente sobre quais rostos cada leitor deve ter. */
public final class SyncDtos {

    private SyncDtos() {
    }

    public enum Acao { GRAVAR, REMOVER }

    public enum Resultado {
        GRAVADA,
        /** O leitor analisou a foto e nao aceitou: repetir a mesma imagem nao adianta. */
        RECUSADA,
        REMOVIDA,
        /** Nao deu certo agora; volta no proximo ciclo. */
        FALHOU
    }

    /** nomeNoEquipamento e foto so' vem em GRAVAR. */
    public record Pendencia(
            UUID faceId,
            Acao acao,
            long deviceUserId,
            String nomeNoEquipamento,
            Integer grupoAcessoId,
            String fotoBase64,
            String fotoHash) {
    }

    public record ResultadoRequest(
            @NotNull(message = "resultado é obrigatório.") Resultado resultado,
            String fotoHash,
            Integer codigo,
            String mensagem) {
    }

    /** Os user_id que o leitor diz ter gravados. */
    public record InventarioRequest(
            @NotNull(message = "deviceUserIds é obrigatório.") List<Long> deviceUserIds) {
    }

    /** desconhecidos = cadastrados direto no leitor; o sistema nao mexe neles. */
    public record InventarioResponse(int regravar, int remover, int desconhecidos) {
    }
}
