package br.com.alfaschool.backend.application.access.notificacao;

import br.com.alfaschool.backend.application.access.notificacao.dto.CanalSituacaoResponse;
import br.com.alfaschool.backend.application.access.notificacao.sender.NotificacaoSender;
import br.com.alfaschool.backend.application.access.shared.NomesJdbc;
import br.com.alfaschool.backend.domain.access.notificacao.AccNotificacaoConfig;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccNotificacaoConfigRepository;
import br.com.alfaschool.backend.application.access.notificacao.dto.EnvioResponse;
import br.com.alfaschool.backend.application.access.notificacao.dto.TesteNotificacaoRequest;
import br.com.alfaschool.backend.domain.access.notificacao.AccNotificacaoEnvio;
import br.com.alfaschool.backend.domain.access.shared.CanalNotificacao;
import br.com.alfaschool.backend.domain.access.shared.EventoNotificacao;
import br.com.alfaschool.backend.domain.access.shared.StatusEnvio;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccNotificacaoEnvioRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Historico de avisos, reenvio manual e disparo de teste. */
@Service
public class NotificacaoHistoricoService {

    /**
     * Evento usado nos disparos de teste.
     *
     * <p>{@code EventoNotificacao} nao tem um valor TESTE (V42). Usamos
     * EQUIPAMENTO_OFFLINE porque e' o unico evento puramente operacional do
     * enum — ele nunca vai para familia, entao um teste nesse balde nao
     * contamina o historico que a escola le. A chave de idempotencia comeca
     * com "TESTE:", o que permite filtrar. Ver relatorio: o ideal e' um valor
     * TESTE proprio no enum.
     */
    static final EventoNotificacao EVENTO_TESTE = EventoNotificacao.EQUIPAMENTO_OFFLINE;

    private final AccNotificacaoEnvioRepository envioRepository;
    private final EnvioFilaWriter filaWriter;
    private final NotificacaoWorker worker;
    private final AccNotificacaoConfigRepository configRepository;
    private final List<NotificacaoSender> senders;
    private final NomesJdbc nomes;

    public NotificacaoHistoricoService(AccNotificacaoEnvioRepository envioRepository,
                                       EnvioFilaWriter filaWriter,
                                       NotificacaoWorker worker,
                                       AccNotificacaoConfigRepository configRepository,
                                       List<NotificacaoSender> senders,
                                       NomesJdbc nomes) {
        this.configRepository = configRepository;
        this.senders = senders;
        this.nomes = nomes;
        this.envioRepository = envioRepository;
        this.filaWriter = filaWriter;
        this.worker = worker;
    }

    /**
     * Historico paginado. Usa Specification, e nao JPQL com parametro opcional,
     * porque filtro nulo sobre enum e' fonte classica de erro de inferencia de
     * tipo no Hibernate.
     */
    public Page<EnvioResponse> historico(CanalNotificacao canal, EventoNotificacao evento, StatusEnvio status,
                                         Instant inicio, Instant fim, String destino, Pageable pageable) {
        UUID tenantId = tenantObrigatorio();

        Specification<AccNotificacaoEnvio> spec = (root, query, cb) -> {
            List<Predicate> ps = new ArrayList<>();
            // Filtro de tenant e' obrigatorio: nunca confiar em findById solto.
            ps.add(cb.equal(root.get("tenantId"), tenantId));
            if (canal != null) {
                ps.add(cb.equal(root.get("canal"), canal));
            }
            if (evento != null) {
                ps.add(cb.equal(root.get("evento"), evento));
            }
            if (status != null) {
                ps.add(cb.equal(root.get("status"), status));
            }
            if (inicio != null) {
                ps.add(cb.greaterThanOrEqualTo(root.get("createdAt"), inicio));
            }
            if (fim != null) {
                ps.add(cb.lessThanOrEqualTo(root.get("createdAt"), fim));
            }
            if (destino != null && !destino.isBlank()) {
                ps.add(cb.like(cb.lower(root.get("destino")), "%" + destino.toLowerCase() + "%"));
            }
            return cb.and(ps.toArray(new Predicate[0]));
        };

        Page<AccNotificacaoEnvio> pagina = envioRepository.findAll(spec, pageable);
        Map<UUID, String> alunos = nomes.alunos(tenantId,
                pagina.getContent().stream().map(AccNotificacaoEnvio::getAlunoId).toList());
        return pagina.map(e -> EnvioResponse.from(e)
                .comAluno(e.getAlunoId() == null ? null : alunos.get(e.getAlunoId())));
    }

    /** Situacao de cada canal, configurado ou nao: sem configuracao tambem se "envia", simulado. */
    public List<CanalSituacaoResponse> canais() {
        UUID tenantId = tenantObrigatorio();
        List<AccNotificacaoConfig> configs = configRepository.findByTenantIdAndDeletedFalseOrderByCanalAsc(tenantId);
        return Arrays.stream(CanalNotificacao.values()).map(canal -> {
            AccNotificacaoConfig config = configs.stream()
                    .filter(c -> c.getCanal() == canal).findFirst().orElse(null);
            // O worker so' enxerga config ATIVA; aqui vale a mesma regra.
            AccNotificacaoConfig emUso = config != null && config.isAtivo() ? config : null;
            String motivo = senders.stream().filter(s -> s.canal() == canal).findFirst()
                    .map(s -> s.motivoSimulacao(emUso)).orElse(null);
            return new CanalSituacaoResponse(canal, config != null, emUso != null, motivo != null, motivo);
        }).toList();
    }

    public EnvioResponse buscar(UUID id) {
        return EnvioResponse.from(carregar(id));
    }

    /**
     * Reenvio manual de um envio FALHOU. Zera tentativas e reagenda: quem
     * clica ja sabe que o problema foi resolvido (o e-mail foi corrigido, o
     * numero foi atualizado).
     */
    @Transactional
    public EnvioResponse reenviar(UUID id) {
        AccNotificacaoEnvio envio = carregar(id);
        if (envio.getStatus() == StatusEnvio.ENVIADO && !EnvioResponse.simulado(envio)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este aviso já foi entregue; reenviar duplicaria a mensagem para a família");
        }
        if (envio.getStatus() == StatusEnvio.ENVIANDO) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Este aviso está sendo enviado agora");
        }
        if (!EnvioResponse.dentroDaJanela(envio)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Este aviso tem mais de 24 horas e perdeu a validade. Fale com a família por outro meio");
        }
        // O estado devolvido e' o de "na fila": quem envia e' o worker, em
        // outra thread. Reler aqui traria a copia velha desta sessao.
        AccNotificacaoEnvio reaberto = filaWriter.reabrir(envio.getId()).orElse(envio);
        worker.processar(envio.getId());
        return EnvioResponse.from(reaberto);
    }

    /**
     * Dispara um teste para um destino informado. Nao consulta preferencias:
     * e' o operador testando a infraestrutura com o proprio contato, sem dado
     * de aluno envolvido.
     */
    @Transactional
    public EnvioResponse teste(TesteNotificacaoRequest request) {
        UUID tenantId = tenantObrigatorio();

        String assunto = request.assunto() != null && !request.assunto().isBlank()
                ? request.assunto() : "Teste de notificacao AlfaSchool";
        String corpo = request.mensagem() != null && !request.mensagem().isBlank()
                ? request.mensagem()
                : "Mensagem de teste do canal " + request.canal()
                        + ". Se voce recebeu isto, o canal esta funcionando.";

        AccNotificacaoEnvio envio = new AccNotificacaoEnvio();
        envio.setTenantId(tenantId);
        envio.setCanal(request.canal());
        envio.setEvento(EVENTO_TESTE);
        envio.setDestino(request.destino());
        envio.setAssunto(assunto);
        envio.setCorpo(corpo);
        envio.setAgendadoPara(Instant.now());
        // Chave unica por disparo: teste e' para ser repetivel.
        envio.setChaveIdempotencia("TESTE:" + UUID.randomUUID());

        AccNotificacaoEnvio salvo = filaWriter.gravarSeNovo(envio)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                        "Não foi possível enfileirar a mensagem de teste"));
        worker.processar(salvo.getId());
        return EnvioResponse.from(salvo);
    }

    private AccNotificacaoEnvio carregar(UUID id) {
        UUID tenantId = tenantObrigatorio();
        return envioRepository.findByIdAndTenantId(id, tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Envio não encontrado"));
    }

    private UUID tenantObrigatorio() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tenant não identificado na requisição");
        }
        return tenantId;
    }
}
