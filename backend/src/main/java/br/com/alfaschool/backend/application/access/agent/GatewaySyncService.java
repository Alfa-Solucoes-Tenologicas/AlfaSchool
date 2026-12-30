package br.com.alfaschool.backend.application.access.agent;

import br.com.alfaschool.backend.application.access.agent.dto.SyncDtos;
import br.com.alfaschool.backend.application.access.biometria.FaceService;
import br.com.alfaschool.backend.application.access.biometria.FotoStorage;
import br.com.alfaschool.backend.application.access.controlid.ControlIdFotoErros;
import br.com.alfaschool.backend.domain.access.biometria.AccFace;
import br.com.alfaschool.backend.domain.access.biometria.AccFaceSync;
import br.com.alfaschool.backend.domain.access.shared.StatusFaceSync;
import br.com.alfaschool.backend.domain.dispositivo.Dispositivo;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceSyncRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * O que falta fazer em CADA leitor atendido pelo agente local.
 *
 * A pendencia mora em acc_face_sync, por par (rosto, leitor), e so' some
 * quando o agente confirma. Um cursor unico para a escola inteira nao
 * serve: com seis leitores e um desligado, o cursor avancava pelos outros
 * cinco e o sexto nunca mais recebia aquela pessoa — nem a remocao dela.
 */
@Service
public class GatewaySyncService {

    private static final Logger log = LoggerFactory.getLogger(GatewaySyncService.class);

    private static final int LOTE_MAXIMO = 50;

    private final AccFaceRepository faces;
    private final AccFaceSyncRepository sincronizacoes;
    private final FotoStorage fotos;

    public GatewaySyncService(AccFaceRepository faces, AccFaceSyncRepository sincronizacoes,
                              FotoStorage fotos) {
        this.faces = faces;
        this.sincronizacoes = sincronizacoes;
        this.fotos = fotos;
    }

    @Transactional
    public List<SyncDtos.Pendencia> pendencias(Dispositivo leitor, int limite) {
        int tamanho = Math.max(1, Math.min(limite, LOTE_MAXIMO));
        List<SyncDtos.Pendencia> saida = new ArrayList<>();
        // Remocao primeiro: rosto sem consentimento dentro do leitor e'
        // mais urgente que cadastro novo.
        for (AccFace face : faces.paraRemoverDoLeitor(leitor.getTenantId(), leitor.getId(),
                PageRequest.of(0, tamanho))) {
            marcar(leitor, face, StatusFaceSync.REMOCAO_PENDENTE, null);
            saida.add(new SyncDtos.Pendencia(face.getId(), SyncDtos.Acao.REMOVER,
                    face.getDeviceUserId(), null, leitor.getGrupoAcessoId(), null, null));
        }
        if (saida.size() == tamanho) {
            return saida;
        }
        for (AccFace face : faces.paraGravarNoLeitor(leitor.getTenantId(), leitor.getId(),
                leitor.isSincronizaAuto(), PageRequest.of(0, tamanho - saida.size()))) {
            byte[] conteudo;
            try {
                conteudo = fotos.ler(face.getFotoKey());
            } catch (RuntimeException e) {
                log.warn("Foto da face {} indisponível no armazenamento: {}", face.getId(), e.getMessage());
                AccFaceSync s = obterOuCriar(leitor, face);
                s.recusar("FOTO_INDISPONIVEL", "A foto não foi encontrada. Cadastre a foto de novo.");
                sincronizacoes.save(s);
                continue;
            }
            String hash = FaceService.hashDaFoto(conteudo);
            // ENVIADA ja' na entrega: se o consentimento cair antes da
            // resposta, a revogacao sabe que o rosto pode estar no leitor.
            marcar(leitor, face, StatusFaceSync.ENVIADA, hash);
            saida.add(new SyncDtos.Pendencia(face.getId(), SyncDtos.Acao.GRAVAR,
                    face.getDeviceUserId(), FaceService.nomeParaEquipamento(face),
                    leitor.getGrupoAcessoId(), Base64.getEncoder().encodeToString(conteudo), hash));
        }
        return saida;
    }

    /** Grava o que o leitor respondeu, sem deixar resposta velha apagar pedido novo. */
    @Transactional
    public void confirmar(Dispositivo leitor, UUID faceId, SyncDtos.ResultadoRequest req) {
        AccFaceSync s = sincronizacoes.findByFaceIdAndDispositivoId(faceId, leitor.getId())
                .filter(x -> leitor.getTenantId().equals(x.getTenantId()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Pendência não encontrada."));
        boolean gravacaoAtual = s.getStatus() == StatusFaceSync.ENVIADA
                && s.getFotoHash() != null && s.getFotoHash().equals(req.fotoHash());

        switch (req.resultado()) {
            case GRAVADA -> {
                if (gravacaoAtual) {
                    s.aceitar(req.fotoHash());
                } else {
                    // Trocaram a foto ou pediram remocao no meio do caminho:
                    // o pedido novo continua, mas o rosto esta' la' dentro.
                    s.setSincronizadoEm(java.time.Instant.now());
                }
            }
            case RECUSADA -> {
                if (gravacaoAtual) {
                    ControlIdFotoErros.Recusa r = ControlIdFotoErros.traduzir(req.codigo(), req.mensagem());
                    s.recusar(r.codigo(), r.mensagem());
                    s.setFotoHash(null);
                }
            }
            case REMOVIDA -> {
                if (s.getStatus() == StatusFaceSync.REMOCAO_PENDENTE) {
                    FaceService.marcarRemovida(s);
                } else {
                    s.setSincronizadoEm(null);
                }
            }
            case FALHOU -> {
                if (s.getStatus() == StatusFaceSync.ENVIADA) {
                    s.setStatus(StatusFaceSync.PENDENTE);
                }
                s.setTentativas(s.getTentativas() + 1);
                s.setCodigoErro("COMUNICACAO");
                s.setDetalhe(req.mensagem());
            }
        }
        sincronizacoes.save(s);
    }

    /**
     * Confere o que o leitor diz ter com o que ele deveria ter.
     *
     * Leitor formatado ou trocado volta vazio e o painel seguiria dizendo
     * "gravada" para todo mundo. E o contrario: rosto que deveria ter saido
     * e continua la'.
     */
    @Transactional
    public SyncDtos.InventarioResponse inventario(Dispositivo leitor, List<Long> deviceUserIds) {
        Set<Long> noLeitor = new HashSet<>(deviceUserIds);
        List<AccFace> daEscola = faces.findByTenantId(leitor.getTenantId());
        Map<UUID, AccFaceSync> situacao = sincronizacoes
                .findByTenantIdAndDispositivoId(leitor.getTenantId(), leitor.getId()).stream()
                .collect(Collectors.toMap(AccFaceSync::getFaceId, Function.identity()));

        // Cadastro refeito pode reaproveitar o numero: vale o que esta' vivo.
        Set<Long> autorizados = daEscola.stream()
                .filter(f -> !Boolean.TRUE.equals(f.getDeleted()) && FaceService.motivoDeBloqueio(f) == null)
                .map(AccFace::getDeviceUserId).collect(Collectors.toSet());

        int regravar = 0;
        int remover = 0;
        for (AccFace f : daEscola) {
            AccFaceSync s = situacao.get(f.getId());
            boolean presente = noLeitor.contains(f.getDeviceUserId());
            boolean autorizado = !Boolean.TRUE.equals(f.getDeleted()) && FaceService.motivoDeBloqueio(f) == null;
            if (autorizado) {
                if (!presente && s != null && s.getStatus() == StatusFaceSync.ACEITA) {
                    s.setStatus(StatusFaceSync.PENDENTE);
                    s.setFotoHash(null);
                    s.setSincronizadoEm(null);
                    sincronizacoes.save(s);
                    regravar++;
                } else if (presente && s != null && s.getStatus() == StatusFaceSync.REMOVIDA) {
                    s.setStatus(StatusFaceSync.REMOCAO_PENDENTE);
                    sincronizacoes.save(s);
                    remover++;
                }
            } else if (presente && !autorizados.contains(f.getDeviceUserId())
                    && (s == null || s.getStatus() != StatusFaceSync.REMOCAO_PENDENTE)) {
                marcar(leitor, f, StatusFaceSync.REMOCAO_PENDENTE, null);
                remover++;
            }
        }
        Set<Long> conhecidos = daEscola.stream().map(AccFace::getDeviceUserId).collect(Collectors.toSet());
        int desconhecidos = (int) noLeitor.stream().filter(id -> !conhecidos.contains(id)).count();
        if (regravar + remover > 0) {
            log.info("Conferência do leitor {}: {} rosto(s) a regravar, {} a remover.",
                    leitor.getNome(), regravar, remover);
        }
        return new SyncDtos.InventarioResponse(regravar, remover, desconhecidos);
    }

    private void marcar(Dispositivo leitor, AccFace face, StatusFaceSync status, String hash) {
        AccFaceSync s = obterOuCriar(leitor, face);
        s.setStatus(status);
        s.setFotoHash(hash);
        sincronizacoes.save(s);
    }

    private AccFaceSync obterOuCriar(Dispositivo leitor, AccFace face) {
        return sincronizacoes.findByFaceIdAndDispositivoId(face.getId(), leitor.getId())
                .orElseGet(() -> {
                    AccFaceSync s = new AccFaceSync();
                    s.setTenantId(leitor.getTenantId());
                    s.setFaceId(face.getId());
                    s.setDispositivoId(leitor.getId());
                    return s;
                });
    }
}
