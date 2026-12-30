package br.com.alfaschool.backend.access.agent;

import br.com.alfaschool.backend.application.access.agent.GatewaySyncService;
import br.com.alfaschool.backend.application.access.agent.dto.SyncDtos;
import br.com.alfaschool.backend.application.access.agent.dto.SyncDtos.Acao;
import br.com.alfaschool.backend.application.access.agent.dto.SyncDtos.Resultado;
import br.com.alfaschool.backend.application.access.biometria.DeviceUserIdService;
import br.com.alfaschool.backend.application.access.biometria.FaceService;
import br.com.alfaschool.backend.application.access.biometria.FotoStorage;
import br.com.alfaschool.backend.application.access.controlid.ControlIdClient;
import br.com.alfaschool.backend.application.access.shared.NomesJdbc;
import br.com.alfaschool.backend.domain.access.biometria.AccFace;
import br.com.alfaschool.backend.domain.access.shared.StatusFaceSync;
import br.com.alfaschool.backend.domain.access.shared.TitularTipo;
import br.com.alfaschool.backend.domain.dispositivo.Dispositivo;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccFaceSyncRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DispositivoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Escola com seis leitores atendidos pelo agente local. */
@DataJpaTest(showSql = false)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
class GatewaySyncServiceTest {

    @Autowired private AccFaceRepository faces;
    @Autowired private AccFaceSyncRepository syncs;
    @Autowired private DispositivoRepository dispositivos;

    private final UUID tenant = UUID.randomUUID();
    private final FotoStorage fotos = mock(FotoStorage.class);
    private final ControlIdClient client = mock(ControlIdClient.class);
    private final List<Dispositivo> leitores = new ArrayList<>();
    private GatewaySyncService gateway;
    private FaceService faceService;
    private long proximoId = 1000;

    @BeforeEach
    void escola() {
        when(fotos.ler(any())).thenReturn("foto-1".getBytes());
        gateway = new GatewaySyncService(faces, syncs, fotos);
        faceService = new FaceService(faces, syncs, dispositivos, fotos,
                mock(DeviceUserIdService.class), client, mock(NomesJdbc.class));
        for (int i = 1; i <= 6; i++) {
            Dispositivo d = new Dispositivo();
            d.setTenantId(tenant);
            d.setNome("Leitor " + i);
            d.setDeleted(false);
            leitores.add(dispositivos.saveAndFlush(d));
        }
    }

    private AccFace face(boolean consentimento) {
        AccFace f = new AccFace();
        f.setTenantId(tenant);
        f.setDeleted(false);
        f.setTitularTipo(TitularTipo.ALUNO);
        f.setTitularId(UUID.randomUUID());
        f.setDeviceUserId(proximoId++);
        f.setFotoKey("k");
        f.setBaseLegal("CONSENTIMENTO");
        f.setConsentimentoObtido(consentimento);
        f.setConsentimentoEm(Instant.now());
        return faces.saveAndFlush(f);
    }

    private StatusFaceSync status(AccFace f, Dispositivo d) {
        return syncs.findByFaceIdAndDispositivoId(f.getId(), d.getId()).orElseThrow().getStatus();
    }

    private void responder(Dispositivo d, SyncDtos.Pendencia p, Resultado r) {
        gateway.confirmar(d, p.faceId(), new SyncDtos.ResultadoRequest(r, p.fotoHash(), null, null));
    }

    private void gravarEm(AccFace f, Dispositivo d) {
        responder(d, gateway.pendencias(d, 20).stream()
                .filter(p -> p.faceId().equals(f.getId())).findFirst().orElseThrow(), Resultado.GRAVADA);
    }

    @Test
    @DisplayName("cada leitor tem a sua fila: o desligado recebe tudo quando volta")
    void filaPorLeitor() {
        AccFace f = face(true);
        for (Dispositivo d : leitores.subList(0, 5)) {
            gravarEm(f, d);
            assertThat(gateway.pendencias(d, 20)).isEmpty();
        }
        assertThat(gateway.pendencias(leitores.get(5), 20)).singleElement()
                .satisfies(p -> {
                    assertThat(p.acao()).isEqualTo(Acao.GRAVAR);
                    assertThat(p.deviceUserId()).isEqualTo(f.getDeviceUserId());
                    assertThat(p.fotoBase64()).isNotBlank();
                });
        // Entregue e sem resposta (agente caiu): volta no proximo ciclo.
        assertThat(gateway.pendencias(leitores.get(5), 20)).hasSize(1);
    }

    @Test
    @DisplayName("sem consentimento não sai, e não ocupa o lugar de quem pode")
    void semConsentimento() {
        for (int i = 0; i < 30; i++) {
            face(false);
        }
        AccFace ok = face(true);
        assertThat(gateway.pendencias(leitores.get(0), 5)).extracting(SyncDtos.Pendencia::faceId)
                .containsExactly(ok.getId());
    }

    @Test
    @DisplayName("revogar consentimento tira de cada leitor onde o rosto esteve, e só confirma quando sai")
    void revogacao() {
        AccFace f = face(true);
        gravarEm(f, leitores.get(0));
        gateway.pendencias(leitores.get(1), 20);              // entregue, sem confirmacao

        var r = faceService.revogarConsentimento(tenant, f.getId(), UUID.randomUUID(), "pedido da família");
        assertThat(r.equipamentosPendentes()).containsExactlyInAnyOrder("Leitor 1", "Leitor 2");
        assertThat(r.equipamentosComFalha()).isEmpty();
        verifyNoInteractions(client);

        for (Dispositivo d : leitores.subList(0, 2)) {
            var p = gateway.pendencias(d, 20);
            assertThat(p).singleElement().extracting(SyncDtos.Pendencia::acao).isEqualTo(Acao.REMOVER);
            responder(d, p.get(0), Resultado.FALHOU);
            assertThat(status(f, d)).isEqualTo(StatusFaceSync.REMOCAO_PENDENTE);
            responder(d, gateway.pendencias(d, 20).get(0), Resultado.REMOVIDA);
            assertThat(status(f, d)).isEqualTo(StatusFaceSync.REMOVIDA);
            assertThat(gateway.pendencias(d, 20)).isEmpty();
        }
        assertThat(gateway.pendencias(leitores.get(5), 20)).isEmpty();
    }

    @Test
    @DisplayName("confirmação atrasada não desfaz a revogação que chegou no meio")
    void corridaComRevogacao() {
        AccFace f = face(true);
        Dispositivo d = leitores.get(0);
        var entregue = gateway.pendencias(d, 20).get(0);
        faceService.revogarConsentimento(tenant, f.getId(), UUID.randomUUID(), "x");
        responder(d, entregue, Resultado.GRAVADA);
        assertThat(status(f, d)).isEqualTo(StatusFaceSync.REMOCAO_PENDENTE);
        assertThat(gateway.pendencias(d, 20)).singleElement()
                .extracting(SyncDtos.Pendencia::acao).isEqualTo(Acao.REMOVER);
    }

    @Test
    @DisplayName("foto recusada não é repetida até trocarem a foto")
    void recusada() {
        AccFace f = face(true);
        Dispositivo d = leitores.get(0);
        var p = gateway.pendencias(d, 20).get(0);
        gateway.confirmar(d, f.getId(), new SyncDtos.ResultadoRequest(
                Resultado.RECUSADA, p.fotoHash(), 2, "Face not detected"));
        assertThat(status(f, d)).isEqualTo(StatusFaceSync.RECUSADA);
        assertThat(gateway.pendencias(d, 20)).isEmpty();
        faceService.sincronizar(tenant, f.getId(), d.getId());
        assertThat(gateway.pendencias(d, 20)).hasSize(1);
    }

    @Test
    @DisplayName("rosto que falha vai para o fim da fila")
    void falhaNaoTrava() {
        AccFace ruim = face(true);
        AccFace bom = face(true);
        Dispositivo d = leitores.get(0);
        responder(d, gateway.pendencias(d, 1).get(0), Resultado.FALHOU);
        assertThat(status(ruim, d)).isEqualTo(StatusFaceSync.PENDENTE);
        assertThat(gateway.pendencias(d, 1).get(0).faceId()).isEqualTo(bom.getId());
    }

    @Test
    @DisplayName("cadastro apagado sai do leitor")
    void excluida() {
        AccFace f = face(true);
        gravarEm(f, leitores.get(0));
        f.setDeleted(true);
        faces.saveAndFlush(f);
        assertThat(gateway.pendencias(leitores.get(0), 20)).singleElement()
                .extracting(SyncDtos.Pendencia::acao).isEqualTo(Acao.REMOVER);
        assertThat(gateway.pendencias(leitores.get(1), 20)).isEmpty();
    }

    @Test
    @DisplayName("conferência: leitor formatado é regravado, rosto indevido sai, cadastro manual fica")
    void inventario() {
        AccFace a = face(true);
        AccFace b = face(true);
        Dispositivo d = leitores.get(0);
        gravarEm(a, d);
        gravarEm(b, d);
        AccFace proibida = face(false);

        assertThat(gateway.inventario(d, List.of(a.getDeviceUserId(), b.getDeviceUserId())))
                .isEqualTo(new SyncDtos.InventarioResponse(0, 0, 0));

        var r = gateway.inventario(d, List.of(a.getDeviceUserId(), proibida.getDeviceUserId(), 5L));
        assertThat(r).isEqualTo(new SyncDtos.InventarioResponse(1, 1, 1));
        assertThat(gateway.pendencias(d, 20)).extracting(SyncDtos.Pendencia::faceId, SyncDtos.Pendencia::acao)
                .containsExactly(org.assertj.core.groups.Tuple.tuple(proibida.getId(), Acao.REMOVER),
                        org.assertj.core.groups.Tuple.tuple(b.getId(), Acao.GRAVAR));
    }

    @Test
    @DisplayName("remover de um leitor vale só para ele; leitor desativado avisa")
    void removerDeUm() {
        AccFace f = face(true);
        Dispositivo d = leitores.get(0);
        Dispositivo outro = leitores.get(1);
        gravarEm(f, d);
        gravarEm(f, outro);
        faceService.remover(tenant, f.getId(), d.getId());
        responder(d, gateway.pendencias(d, 20).get(0), Resultado.REMOVIDA);
        assertThat(gateway.pendencias(d, 20)).isEmpty();
        assertThat(status(f, outro)).isEqualTo(StatusFaceSync.ACEITA);

        outro.setAtivo(false);
        dispositivos.saveAndFlush(outro);
        assertThatThrownBy(() -> faceService.remover(tenant, f.getId(), outro.getId()))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("desativado");
    }
}
