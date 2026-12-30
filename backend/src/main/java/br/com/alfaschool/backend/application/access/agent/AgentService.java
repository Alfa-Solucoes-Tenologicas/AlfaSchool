package br.com.alfaschool.backend.application.access.agent;

import br.com.alfaschool.backend.domain.access.equipamento.TipoAgentTask;
import br.com.alfaschool.backend.application.access.controlid.AcionamentoAcesso;
import java.util.Set;
import br.com.alfaschool.backend.application.access.agent.dto.AgentDtos;
import br.com.alfaschool.backend.application.access.evento.EventoIngestaoService;
import br.com.alfaschool.backend.application.access.evento.dto.LeituraBruta;
import br.com.alfaschool.backend.application.access.evento.dto.ResultadoIngestao;
import br.com.alfaschool.backend.domain.access.equipamento.AccAgentTask;
import br.com.alfaschool.backend.domain.access.equipamento.StatusAgentTask;
import br.com.alfaschool.backend.domain.access.shared.OrigemEvento;
import br.com.alfaschool.backend.domain.access.shared.TipoIdentificacao;
import br.com.alfaschool.backend.domain.dispositivo.Dispositivo;
import br.com.alfaschool.backend.infrastructure.crypto.SegredoCifrador;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccAgentTaskRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.DispositivoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Lado servidor do protocolo do agente local.
 *
 * O backend vive na nuvem e nao alcanca a LAN da escola. Toda a conversa
 * e' iniciada pelo agente: ele busca o que sincronizar, empurra o que
 * leu e pega comandos numa fila. Nao ha callback do servidor para dentro
 * da rede da escola, e o desenho assume isso em vez de tentar contorna-lo.
 */
@Service
public class AgentService {

    private static final Logger log = LoggerFactory.getLogger(AgentService.class);

    private static final long VALIDADE_ACIONAMENTO_S = 30;

    private final DispositivoRepository dispositivos;
    private final AccAgentTaskRepository tarefas;
    private final EventoIngestaoService ingestao;
    private final SegredoCifrador cifrador;

    public AgentService(DispositivoRepository dispositivos,
                        AccAgentTaskRepository tarefas,
                        EventoIngestaoService ingestao,
                        SegredoCifrador cifrador) {
        this.dispositivos = dispositivos;
        this.tarefas = tarefas;
        this.ingestao = ingestao;
        this.cifrador = cifrador;
    }

    // =================================================================
    // Equipamentos
    // =================================================================

    /**
     * Equipamentos da unidade do agente.
     *
     * @param incluirSenha quando true, a senha de administracao do
     *        equipamento vai em CLARO no payload. Ver o javadoc de
     *        {@link AgentDtos.DeviceDto} — exige HTTPS e cada uso e'
     *        logado para que o vazamento nao seja silencioso.
     */
    @Transactional(readOnly = true)
    public List<AgentDtos.DeviceDto> devices(UUID tenantId, UUID unitId, boolean incluirSenha) {
        if (incluirSenha) {
            log.warn("Agente da unidade {} solicitou as senhas dos equipamentos em claro. "
                    + "Confirme que a rota está sob HTTPS e sem body logging no proxy.", unitId);
        }
        List<Dispositivo> todos = dispositivos
                .findByTenantIdAndDeletedFalse(tenantId, Pageable.unpaged())
                .getContent();
        List<AgentDtos.DeviceDto> saida = new ArrayList<>();
        for (Dispositivo d : todos) {
            if (!d.isAtivo()) {
                continue;
            }
            // unitId null na credencial = agente da escola inteira.
            if (unitId != null && !unitId.equals(d.getUnitId())) {
                continue;
            }
            String senha = null;
            if (incluirSenha && d.getSenhaCifrada() != null) {
                senha = cifrador.decifrar(d.getSenhaCifrada());
                if (senha == null) {
                    log.warn("Senha do equipamento {} não pôde ser decifrada (chave rotacionada?).",
                            d.getNome());
                }
            }
            saida.add(AgentDtos.DeviceDto.from(d, senha));
        }
        return saida;
    }

    /** O leitor, se existir, estiver ativo e for da unidade deste agente. */
    @Transactional(readOnly = true)
    public Dispositivo leitorDoAgente(UUID tenantId, UUID unitId, UUID dispositivoId) {
        return dispositivos.findById(dispositivoId)
                .filter(d -> tenantId.equals(d.getTenantId()))
                .filter(d -> Boolean.FALSE.equals(d.getDeleted()) && d.isAtivo())
                .filter(d -> unitId == null || unitId.equals(d.getUnitId()))
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Equipamento não encontrado."));
    }

    // =================================================================
    // Eventos
    // =================================================================

    public AgentDtos.EventResponse evento(UUID tenantId, AgentDtos.EventRequest req) {
        LeituraBruta leitura = new LeituraBruta(
                req.dispositivoId(),
                req.deviceLogId(),
                req.deviceUserId(),
                req.time(),
                null,
                req.event(),
                null,
                TipoIdentificacao.FACE,
                null,
                req.motivo(),
                OrigemEvento.AGENTE,
                req.raw());
        ResultadoIngestao r = ingestao.registrar(tenantId, leitura);
        return new AgentDtos.EventResponse(r.eventoId(), r.replay());
    }

    // =================================================================
    // Heartbeat
    // =================================================================

    /**
     * Marca o equipamento como vivo.
     *
     * Quem sonda o leitor e' o agente, que esta na mesma rede; daqui da
     * nuvem ele nao e' alcancavel (192.168.x).
     */
    @Transactional
    public void heartbeat(UUID tenantId, UUID unitId, AgentDtos.HeartbeatRequest req) {
        Dispositivo d = leitorDoAgente(tenantId, unitId, req.dispositivoId());
        if (req.agentVersion() != null && !req.agentVersion().isBlank()) {
            d.setAgentVersion(req.agentVersion().length() > 20
                    ? req.agentVersion().substring(0, 20) : req.agentVersion());
        }
        if (Boolean.FALSE.equals(req.leitorOnline())) {
            // Agente vivo, leitor mudo: marcar online aqui era pintar de
            // verde o leitor desligado enquanto o agente funcionasse.
            d.setOnline(false);
            d.setUltimoErro(req.erro() == null || req.erro().isBlank()
                    ? "O leitor não respondeu ao agente local." : req.erro());
        } else {
            Instant agora = Instant.now();
            d.setUltimoHeartbeat(agora);
            d.setUltimoPing(agora);
            d.setOnline(true);
            d.setUltimoErro(null);
        }
        dispositivos.save(d);
    }

    // =================================================================
    // Fila de tarefas
    // =================================================================

    @Transactional
    public List<AgentDtos.TaskDto> tarefasPendentes(UUID tenantId, UUID unitId, UUID dispositivoId) {
        // So' os leitores deste agente: a escola com um agente por unidade
        // perdia o comando para o agente errado, que o marcava como entregue.
        Set<UUID> meus = devices(tenantId, unitId, false).stream()
                .map(AgentDtos.DeviceDto::id).collect(java.util.stream.Collectors.toSet());
        List<AccAgentTask> pendentes = tarefas.buscarPendentes(
                tenantId, StatusAgentTask.PENDENTE, dispositivoId, Instant.now(),
                PageRequest.of(0, 50));
        List<AgentDtos.TaskDto> saida = new ArrayList<>();
        for (AccAgentTask t : pendentes) {
            if (!meus.contains(t.getDispositivoId())) {
                continue;
            }
            // Marca ENVIADA na entrega: se o agente morrer antes de
            // responder, a tarefa fica visivel como pendurada em vez de
            // ser reentregue para sempre a cada polling.
            t.setStatus(StatusAgentTask.ENVIADA);
            t.setTentativas(t.getTentativas() + 1);
            tarefas.save(t);
            saida.add(AgentDtos.TaskDto.from(t));
        }
        return saida;
    }

    /**
     * Pede ao agente para acionar porta ou catraca. Vale por pouco tempo:
     * abrir a porta minutos depois do pedido e' pior do que nao abrir.
     */
    @Transactional
    public void enfileirarAcionamento(Dispositivo d, AcionamentoAcesso acionamento) {
        AccAgentTask t = new AccAgentTask();
        t.setTenantId(d.getTenantId());
        t.setDispositivoId(d.getId());
        t.setTipo(TipoAgentTask.ACIONAR_ACESSO);
        t.setParametros("{\"action\":\"" + acionamento.action() + "\",\"parameters\":\""
                + acionamento.parametros() + "\"}");
        t.setExpiraEm(Instant.now().plusSeconds(VALIDADE_ACIONAMENTO_S));
        tarefas.save(t);
    }

    @Transactional
    public AgentDtos.TaskDto resultado(UUID tenantId, UUID tarefaId, AgentDtos.TaskResultRequest req) {
        AccAgentTask t = tarefas.findByIdAndTenantId(tarefaId, tenantId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Tarefa não encontrada."));
        t.setStatus(req.sucesso() ? StatusAgentTask.CONCLUIDA : StatusAgentTask.FALHOU);
        t.setResultado(req.resultado());
        t.setConcluidoEm(Instant.now());
        return AgentDtos.TaskDto.from(tarefas.save(t));
    }
}
