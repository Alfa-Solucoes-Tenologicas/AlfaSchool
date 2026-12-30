package br.com.alfaschool.backend.application.access.biometria;

import br.com.alfaschool.backend.application.access.shared.NomesJdbc;
import br.com.alfaschool.backend.domain.access.shared.TitularTipo;
import java.util.Map;
import java.util.Set;
import br.com.alfaschool.backend.application.access.biometria.dto.CadastroFaceRequest;
import br.com.alfaschool.backend.application.access.controlid.ControlIdClient;
import br.com.alfaschool.backend.application.access.controlid.ControlIdException;
import br.com.alfaschool.backend.application.access.controlid.FotoRecusadaException;
import br.com.alfaschool.backend.application.access.controlid.dto.ControlIdUsuario;
import br.com.alfaschool.backend.domain.access.biometria.AccFace;
import br.com.alfaschool.backend.domain.access.biometria.AccFaceSync;
import br.com.alfaschool.backend.domain.access.shared.ModoSync;
import br.com.alfaschool.backend.domain.access.shared.StatusFaceSync;
import br.com.alfaschool.backend.domain.dispositivo.Dispositivo;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceSyncRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DispositivoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.ArrayList;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

/**
 * Cadastro e sincronizacao de faces.
 *
 * Duas invariantes, ambas com historia:
 *
 * 1. Nenhuma foto sai daqui para um equipamento sem base legal declarada
 *    E consentimento registrado. A checagem esta no caminho de
 *    exportacao, nao numa tela — porque telas se contornam.
 *
 * 2. O veredito e' gravado POR EQUIPAMENTO. "Sincronizado" nao e' um
 *    estado da face: e' um estado do par (face, leitor). Sem isso a tela
 *    afirma que a crianca esta cadastrada enquanto a catraca da entrada
 *    nunca aceitou a imagem.
 */
@Service
public class FaceService {

    private static final Logger log = LoggerFactory.getLogger(FaceService.class);

    private final AccFaceRepository faces;
    private final AccFaceSyncRepository sincronizacoes;
    private final DispositivoRepository dispositivos;
    private final FotoStorage fotos;
    private final DeviceUserIdService deviceUserIds;
    private final ControlIdClient client;
    private final NomesJdbc nomes;

    public FaceService(AccFaceRepository faces,
                       AccFaceSyncRepository sincronizacoes,
                       DispositivoRepository dispositivos,
                       FotoStorage fotos,
                       DeviceUserIdService deviceUserIds,
                       ControlIdClient client,
                       NomesJdbc nomes) {
        this.nomes = nomes;
        this.faces = faces;
        this.sincronizacoes = sincronizacoes;
        this.dispositivos = dispositivos;
        this.fotos = fotos;
        this.deviceUserIds = deviceUserIds;
        this.client = client;
    }

    // =================================================================
    // Cadastro
    // =================================================================

    @Transactional
    public AccFace cadastrar(UUID tenantId, CadastroFaceRequest req) {
        exigirTitular(tenantId, req.titularTipo(), req.titularId());
        byte[] conteudo = decodificar(req.fotoBase64());
        try {
            ImagemValidador.validar(conteudo, Long.MAX_VALUE);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }

        Optional<AccFace> existente = faces
                .findByTenantIdAndTitularTipoAndTitularIdAndDeletedFalse(
                        tenantId, req.titularTipo(), req.titularId());

        AccFace face = existente.orElseGet(AccFace::new);
        boolean nova = existente.isEmpty();
        if (nova) {
            face.setTenantId(tenantId);
            face.setTitularTipo(req.titularTipo());
            face.setTitularId(req.titularId());
            // O device_user_id e' estavel por pessoa: trocar a foto NAO
            // troca o numero, senao o equipamento acumularia usuarios
            // fantasma a cada atualizacao de retrato.
            face.setDeviceUserId(deviceUserIds.proximo(tenantId));
        } else if (face.isConsentimentoObtido() && !req.consentimentoObtido()) {
            // Desmarcar aqui deixaria o rosto dentro dos leitores com o
            // consentimento apagado. Quem retira passa pela revogacao, que
            // tira a face de cada equipamento.
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este cadastro tem consentimento registrado. Para retirá-lo, use Revogar consentimento.");
        }
        String fotoAnterior = nova ? null : face.getFotoKey();
        boolean voltouAtras = face.getConsentimentoRevogadoEm() != null;

        String chave;
        try {
            chave = fotos.salvar(tenantId, conteudo);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
        face.setFotoKey(chave);
        face.setAtivo(true);
        face.setBaseLegal(req.baseLegal());
        face.setConsentimentoObtido(req.consentimentoObtido());
        if (req.consentimentoObtido()
                && (face.getConsentimentoEm() == null || face.getConsentimentoRevogadoEm() != null)) {
            // Consentimento dado de novo depois de uma revogacao vale a
            // partir de agora. Sem limpar a revogacao, a familia que voltou
            // atras ficava bloqueada para sempre.
            if (face.getConsentimentoRevogadoEm() != null) {
                log.info("Novo consentimento para a face {} apos revogacao em {} por {} ({})",
                        face.getId(), face.getConsentimentoRevogadoEm(),
                        face.getConsentimentoRevogadoPor(), face.getConsentimentoRevogadoMotivo());
            }
            face.setConsentimentoEm(Instant.now());
            face.setConsentimentoRevogadoEm(null);
            face.setConsentimentoRevogadoPor(null);
            face.setConsentimentoRevogadoMotivo(null);
        }
        face.setConsentimentoVersao(req.consentimentoVersao());
        face.setConsentimentoOrigem(req.consentimentoOrigem());
        face.setConsentimentoPor(req.consentimentoPor());

        AccFace salva = faces.save(face);

        // Foto trocada invalida todo veredito anterior: o leitor precisa
        // avaliar a imagem NOVA. Deixar ACEITA de uma foto que nao existe
        // mais e' a mentira que acc_face_sync existe para impedir.
        sincronizacoes.findByTenantIdAndFaceId(tenantId, salva.getId()).forEach(s -> {
            // Leitor de onde a escola tirou o rosto continua sem ele: trocar
            // a foto nao desfaz a remocao. Consentimento novo desfaz.
            if (!voltouAtras && (s.getStatus() == StatusFaceSync.REMOVIDA
                    || s.getStatus() == StatusFaceSync.REMOCAO_PENDENTE)) {
                return;
            }
            s.setStatus(StatusFaceSync.PENDENTE);
            s.setFotoHash(null);
            s.setCodigoErro(null);
            s.setDetalhe(null);
            sincronizacoes.save(s);
        });

        // So' agora: apagar antes de gravar a nova deixava o cadastro
        // apontando para um arquivo que nao existia mais se a nova falhasse.
        if (fotoAnterior != null && !fotoAnterior.equals(chave)) {
            fotos.remover(fotoAnterior);
        }
        return salva;
    }

    /** O nome do titular vai para a tela: id de outra escola nao pode entrar. */
    private void exigirTitular(UUID tenantId, TitularTipo tipo, UUID titularId) {
        List<UUID> ids = List.of(titularId);
        Map<UUID, String> achado = switch (tipo) {
            case ALUNO -> nomes.alunos(tenantId, ids);
            case RESPONSAVEL -> nomes.responsaveis(tenantId, ids);
            case AUTORIZADA -> nomes.pessoasAutorizadas(tenantId, ids);
            case COLABORADOR -> nomes.usuarios(tenantId, ids);
            default -> Map.of();
        };
        if (!achado.containsKey(titularId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Titular inválido.");
        }
    }

    // =================================================================
    // Exportacao para o equipamento
    // =================================================================

    /**
     * Envia a face para um equipamento e grava o veredito.
     *
     * @throws ExportacaoBiometriaBloqueadaException sem base legal ou
     *         consentimento. A tentativa fica registrada em
     *         acc_face_sync como RECUSADA com codigo SEM_BASE_LEGAL /
     *         SEM_CONSENTIMENTO: auditoria de LGPD precisa ver que o
     *         sistema barrou, nao apenas que nada aconteceu.
     */
    @Transactional(noRollbackFor = ExportacaoBiometriaBloqueadaException.class)
    public AccFaceSync sincronizar(UUID tenantId, UUID faceId, UUID dispositivoId) {
        AccFace face = faces.findByIdAndTenantIdAndDeletedFalse(faceId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Face não encontrada."));
        Dispositivo dispositivo = dispositivos.findById(dispositivoId)
                .filter(d -> tenantId.equals(d.getTenantId()))
                .filter(d -> Boolean.FALSE.equals(d.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Equipamento não encontrado."));

        AccFaceSync sync = obterOuCriarSync(tenantId, face.getId(), dispositivo.getId());

        String bloqueio = motivoDeBloqueio(face);
        if (bloqueio != null) {
            String mensagem = "Biometria não exportada: " + descricaoDoBloqueio(bloqueio)
                    + " (LGPD Art. 11 e Art. 14).";
            log.warn("Exportação de face {} para o equipamento {} bloqueada: {}",
                    face.getId(), dispositivo.getNome(), bloqueio);
            sync.recusar(bloqueio, mensagem);
            sincronizacoes.save(sync);
            throw new ExportacaoBiometriaBloqueadaException(bloqueio, mensagem);
        }

        byte[] conteudo = fotos.ler(face.getFotoKey());
        String hash = hashDaFoto(conteudo);

        if (dispositivo.getModoSync() == ModoSync.AGENTE) {
            // O servidor nao alcanca a rede da escola: fica na fila deste
            // leitor e o agente busca no proximo ciclo.
            if (sync.getStatus() != StatusFaceSync.ACEITA || !hash.equals(sync.getFotoHash())) {
                sync.setStatus(StatusFaceSync.PENDENTE);
                sync.setCodigoErro(null);
                sync.setDetalhe(null);
                sync.setTentativas(0);
                sincronizacoes.save(sync);
            }
            return sync;
        }

        // Mesma imagem ja aceita neste leitor: nao reenvia. Num ciclo
        // diario com 2000 alunos isso e' a diferenca entre reenviar tudo
        // toda madrugada e reenviar so' quem mudou de foto.
        if (sync.getStatus() == StatusFaceSync.ACEITA && hash.equals(sync.getFotoHash())) {
            return sync;
        }

        sync.setStatus(StatusFaceSync.ENVIADA);
        sincronizacoes.save(sync);

        try {
            client.sincronizarUsuario(dispositivo, new ControlIdUsuario(
                    face.getDeviceUserId(),
                    String.valueOf(face.getDeviceUserId()),
                    nomeParaEquipamento(face)));
            client.enviarFoto(dispositivo, face.getDeviceUserId(), conteudo);
            sync.aceitar(hash);
        } catch (FotoRecusadaException e) {
            // Recusa e' definitiva para ESTES bytes: guarda o motivo
            // legivel e NAO guarda o hash, para que a mesma foto nao seja
            // considerada "ja enviada" numa proxima varredura.
            sync.recusar(e.getCodigo(), e.getMessage());
        } catch (ControlIdException e) {
            // Falha de comunicacao e' transitoria: volta para PENDENTE
            // para o proximo ciclo tentar de novo.
            sync.setStatus(StatusFaceSync.PENDENTE);
            sync.setCodigoErro("COMUNICACAO");
            sync.setDetalhe(e.getMessage());
            sync.setTentativas(sync.getTentativas() + 1);
        }
        return sincronizacoes.save(sync);
    }

    /**
     * Remove a face do equipamento e marca REMOVIDA.
     *
     * Falha NAO e' engolida: face que continua no leitor depois de uma
     * "remocao" bem-sucedida e' uma crianca desligada da escola ainda
     * entrando pela catraca.
     */
    @Transactional
    public AccFaceSync remover(UUID tenantId, UUID faceId, UUID dispositivoId) {
        AccFace face = faces.findByIdAndTenantIdAndDeletedFalse(faceId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Face não encontrada."));
        Dispositivo dispositivo = dispositivos.findById(dispositivoId)
                .filter(d -> tenantId.equals(d.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Equipamento não encontrado."));

        AccFaceSync sync = obterOuCriarSync(tenantId, face.getId(), dispositivo.getId());
        if (dispositivo.getModoSync() == ModoSync.AGENTE) {
            if (!podeEstarNoLeitor(sync)) {
                marcarRemovida(sync);
            } else if (atendidoPeloAgente(dispositivo)) {
                sync.setStatus(StatusFaceSync.REMOCAO_PENDENTE);
                sync.setTentativas(0);
            } else {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "O leitor " + dispositivo.getNome()
                        + " está desativado e o agente não fala mais com ele. Apague o rosto na tela do próprio leitor.");
            }
            return sincronizacoes.save(sync);
        }

        client.removerFoto(dispositivo, face.getDeviceUserId());
        client.revogarAcesso(dispositivo, face.getDeviceUserId());
        marcarRemovida(sync);
        return sincronizacoes.save(sync);
    }

    /**
     * Revogacao do consentimento pela familia.
     *
     * <h2>Por que nao e' so' virar um booleano</h2>
     * O dado biometrico ja' foi gravado DENTRO dos leitores. Marcar
     * "revogado" no banco e deixar o rosto no equipamento seria dizer que a
     * familia retirou o consentimento enquanto a crianca continua entrando
     * pela catraca com aquele dado. A revogacao so' vale quando a face sai
     * de cada leitor onde foi gravada.
     *
     * <h2>O que acontece se um leitor nao responder</h2>
     * A revogacao NAO e' desfeita: o consentimento e' da familia e nao
     * depende de equipamento estar no ar. Mas os leitores que falharam sao
     * devolvidos na resposta, com nome, para alguem ir atras — some-los em
     * silencio deixaria o rosto num equipamento com o consentimento
     * revogado no papel.
     *
     * Base: LGPD Art. 8 par. 5 — revogacao a qualquer momento, gratuita e
     * facilitada. Nao se pede motivo; ele e' opcional e serve a escola.
     */
    @Transactional
    public RevogacaoConsentimento revogarConsentimento(UUID tenantId, UUID faceId,
                                                       UUID usuarioId, String motivo) {
        AccFace face = faces.findByIdAndTenantIdAndDeletedFalse(faceId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Face não encontrada."));

        List<String> equipamentosComFalha = new ArrayList<>();
        List<String> equipamentosPendentes = new ArrayList<>();
        int removidos = 0;

        for (AccFaceSync sync : sincronizacoes.findByTenantIdAndFaceId(tenantId, faceId)) {
            if (!podeEstarNoLeitor(sync)) {
                continue;
            }
            Dispositivo dispositivo = dispositivos.findById(sync.getDispositivoId())
                    .filter(d -> tenantId.equals(d.getTenantId()))
                    .orElse(null);
            if (dispositivo == null) {
                equipamentosComFalha.add("Equipamento não encontrado no cadastro");
                continue;
            }
            if (atendidoPeloAgente(dispositivo)) {
                sync.setStatus(StatusFaceSync.REMOCAO_PENDENTE);
                sync.setTentativas(0);
                sincronizacoes.save(sync);
                equipamentosPendentes.add(dispositivo.getNome());
                continue;
            }
            try {
                client.removerFoto(dispositivo, face.getDeviceUserId());
                client.revogarAcesso(dispositivo, face.getDeviceUserId());
                marcarRemovida(sync);
                sincronizacoes.save(sync);
                removidos++;
            } catch (RuntimeException e) {
                log.error("Revogacao do consentimento da face {}: o leitor {} nao removeu o rosto",
                        faceId, dispositivo.getNome(), e);
                sync.setCodigoErro("REVOGACAO_FALHOU");
                sync.setDetalhe(e.getMessage());
                sincronizacoes.save(sync);
                equipamentosComFalha.add(dispositivo.getNome());
            }
        }

        Instant agora = Instant.now();
        face.setConsentimentoObtido(false);
        face.setConsentimentoRevogadoEm(agora);
        face.setConsentimentoRevogadoPor(usuarioId);
        face.setConsentimentoRevogadoMotivo(motivo);
        // Inativa tambem: sem isso o proximo sincronismo automatico
        // reenviaria o rosto que acabou de ser removido.
        face.setAtivo(false);
        faces.save(face);

        log.info("Consentimento revogado: face={} removida de {} leitor(es), {} falha(s)",
                faceId, removidos, equipamentosComFalha.size());
        return new RevogacaoConsentimento(faceId, agora, removidos, equipamentosComFalha, equipamentosPendentes);
    }

    static boolean atendidoPeloAgente(Dispositivo d) {
        return d.getModoSync() == ModoSync.AGENTE && d.isAtivo() && !Boolean.TRUE.equals(d.getDeleted());
    }

    public static void marcarRemovida(AccFaceSync sync) {
        sync.setStatus(StatusFaceSync.REMOVIDA);
        sync.setSincronizadoEm(null);
        sync.setTentativas(0);
        sync.setFotoHash(null);
        sync.setCodigoErro(null);
        sync.setDetalhe(null);
    }

    /**
     * O rosto PODE estar dentro deste leitor? Na duvida, sim.
     *
     * Olhar so' o status atual nao basta: trocar a foto devolve a linha para
     * PENDENTE com a imagem antiga ainda gravada no equipamento, e uma foto
     * nova recusada vira RECUSADA nas mesmas condicoes. Revogar pulando estes
     * casos deixava o rosto da crianca na catraca.
     */
    private static boolean podeEstarNoLeitor(AccFaceSync sync) {
        if (sync.getStatus() == StatusFaceSync.REMOVIDA) {
            return false;
        }
        if (sync.getSincronizadoEm() != null
                || sync.getStatus() == StatusFaceSync.ENVIADA
                || sync.getStatus() == StatusFaceSync.REMOCAO_PENDENTE
                || sync.getStatus() == StatusFaceSync.ACEITA) {
            return true;
        }
        // Barrada aqui dentro, por falta de consentimento: nunca saiu.
        return sync.getTentativas() > 0 && !BLOQUEIOS.contains(String.valueOf(sync.getCodigoErro()));
    }

    private static final Set<String> BLOQUEIOS =
            Set.of("SEM_BASE_LEGAL", "SEM_CONSENTIMENTO", "CONSENTIMENTO_REVOGADO", "FACE_INATIVA");

    /**
     * @param equipamentosComFalha leitores que NAO confirmaram a remocao.
     * @param equipamentosPendentes leitores atendidos pelo agente local, que
     *        vai tirar o rosto e confirmar. Ate' la' ele PODE estar no leitor.
     */
    public record RevogacaoConsentimento(UUID faceId, Instant revogadoEm,
                                         int removidaDeEquipamentos,
                                         List<String> equipamentosComFalha,
                                         List<String> equipamentosPendentes) {
    }

    // =================================================================
    // Apoio
    // =================================================================

    /** @return codigo do bloqueio, ou null quando a exportacao e' permitida */
    public static String motivoDeBloqueio(AccFace face) {
        if (face.getBaseLegal() == null || face.getBaseLegal().isBlank()) {
            return "SEM_BASE_LEGAL";
        }
        if (face.getConsentimentoRevogadoEm() != null) {
            // Distinto de "nunca houve consentimento": aqui a familia
            // RETIROU, e a mensagem precisa dizer isso a quem tentar
            // reenviar o rosto para um leitor.
            return "CONSENTIMENTO_REVOGADO";
        }
        if (!face.isConsentimentoObtido()) {
            return "SEM_CONSENTIMENTO";
        }
        if (!face.isAtivo()) {
            return "FACE_INATIVA";
        }
        return null;
    }

    private String descricaoDoBloqueio(String codigo) {
        return switch (codigo) {
            case "SEM_BASE_LEGAL" -> "não há base legal declarada para o tratamento";
            case "SEM_CONSENTIMENTO" -> "o consentimento do responsável não foi registrado";
            case "CONSENTIMENTO_REVOGADO" -> "o responsável revogou o consentimento";
            case "FACE_INATIVA" -> "o cadastro biométrico está inativo";
            default -> codigo;
        };
    }

    private AccFaceSync obterOuCriarSync(UUID tenantId, UUID faceId, UUID dispositivoId) {
        return sincronizacoes.findByFaceIdAndDispositivoId(faceId, dispositivoId)
                .orElseGet(() -> {
                    AccFaceSync s = new AccFaceSync();
                    s.setTenantId(tenantId);
                    s.setFaceId(faceId);
                    s.setDispositivoId(dispositivoId);
                    s.setStatus(StatusFaceSync.PENDENTE);
                    return s;
                });
    }

    /**
     * O equipamento so' precisa de um rotulo para a tela dele. Mandar o
     * nome completo da crianca para dentro do leitor amplia a superficie
     * de exposicao sem necessidade: quem le a tela da portaria ja sabe
     * quem passou pelo painel do sistema.
     */
    public static String nomeParaEquipamento(AccFace face) {
        return face.getTitularTipo().name() + "-" + face.getDeviceUserId();
    }

    public static String hashDaFoto(byte[] conteudo) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(conteudo);
            StringBuilder sb = new StringBuilder(64);
            for (byte b : digest) {
                sb.append(Character.forDigit((b >> 4) & 0xF, 16));
                sb.append(Character.forDigit(b & 0xF, 16));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 indisponível na JVM", e);
        }
    }

    private byte[] decodificar(String base64) {
        try {
            String limpo = base64.contains(",")
                    ? base64.substring(base64.indexOf(',') + 1)
                    : base64;
            return Base64.getDecoder().decode(limpo.replaceAll("\\s", "")
                    .getBytes(StandardCharsets.UTF_8));
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Foto em base64 inválida.");
        }
    }
}
