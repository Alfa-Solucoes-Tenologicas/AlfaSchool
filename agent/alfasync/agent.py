"""AlfaSync School — gateway local.

Roda numa maquina DENTRO da escola. O backend esta na nuvem e nao alcanca a LAN
onde vivem os leitores faciais Control iD; o gateway alcanca os dois lados: fala
HTTP com os leitores na rede local e faz polling no backend.

Divisao de responsabilidade, sem excecao:
  o backend DECIDE, o gateway EXECUTA.
O gateway coleta a passagem e roda o comando que mandaram. Ele nunca decide
autorizacao por conta propria. (Regra offline — liberar acesso com a internet
caida — NAO esta implementada; seria uma etapa futura e mudaria essa divisao.)

Cada leitor tem as suas proprias rotinas, para um leitor mudo nao atrasar os
outros:
  heartbeat (~30s) · coleta de passagens (~5s) · rostos a gravar ou tirar (~30s)
E o gateway tem duas gerais: reenvio da fila (~15s) e comandos (~3s).
"""
import json
import logging
import logging.handlers
import os
import signal
import sys
import threading
import time
import uuid
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Tuple

import clock
from backend_api import BackendApi, BackendApiError
from config import Config, ConfigError, carregar, normalizar_device
from device_api import ControlIdDevice, DeviceApiError, FotoRecusadaError
from event_queue import EventQueue
from state import State

logger = logging.getLogger("alfasync")

VERSAO = "0.2.0"

# Quantas tentativas um evento aguenta contra uma rota que responde 404 antes de
# ser descartado. 404 no POST /events pode ser backend mais velho (a rota ainda
# nao existe) ou payload que nao casa com nenhum equipamento la. No primeiro caso
# desistir cedo perderia acesso; no segundo, insistir para sempre trava a fila.
# ~10 tentativas com backoff cobrem um deploy demorado e depois desistem.
MAX_TENTATIVAS_ROTA_AUSENTE = 10

# Lotes vazios consecutivos antes de concluir que o historico do leitor foi
# apagado. Como o `desde_id` e inclusivo, o log do cursor volta no lote como
# sentinela: lote vazio com cursor > 0 significa que aquele log nao existe mais.
# Nao reagimos ao primeiro: um lote vazio pontual (leitor ocupado, resposta
# truncada) dispararia uma reimportacao do historico inteiro sem necessidade.
POLLS_VAZIOS_ANTES_DE_REINICIAR = 3

RECARGA_DISPOSITIVOS_S = 300
# Relogio errado no leitor corrompe a apuracao de permanencia.
ACERTO_RELOGIO_S = 24 * 3600
# De quanto em quanto tempo conferir se o leitor tem mesmo o que deveria ter.
CONFERENCIA_S = 6 * 3600
LOTE_ROSTOS = 20


# ─── funcoes puras (testaveis sem rede) ──────────────────────────────────────

def montar_ext_id(device_id: Any, log_id: Any, epoch: Any) -> str:
    """Chave de idempotencia do evento.

    Inclui o epoch do acesso, e nao so o id do log: depois de um format do leitor
    os ids reiniciam do 1, e sem o epoch o acesso novo colidiria com um antigo
    ja enfileirado — a passagem de hoje seria silenciosamente ignorada pelo
    INSERT OR IGNORE.
    """
    return f"{device_id}:{log_id}:{epoch or 0}"


def montar_evento(device: Dict[str, Any], evento: Dict[str, Any]) -> Dict[str, Any]:
    """Traduz um access_log do leitor no corpo de POST /agent/events.

    Horario e codigo vao crus: converter o fuso do leitor e decidir o que cada
    codigo significa e trabalho do backend, num lugar so.
    """
    return {
        "dispositivoId": str(device["id"]),
        "deviceLogId": evento.get("id"),
        "deviceUserId": evento.get("user_id") or None,
        "time": evento.get("time") or None,
        "event": evento.get("event"),
        "raw": json.dumps(evento, ensure_ascii=False),
    }


def drenar_fila(fila: EventQueue, enviar: Callable[[Dict[str, Any]], Any],
                limite: int = 50,
                max_tentativas_rota_ausente: int = MAX_TENTATIVAS_ROTA_AUSENTE,
                agora: Optional[float] = None) -> Tuple[int, int]:
    """Tenta entregar os eventos pendentes. Devolve (enviados, descartados).

    A politica de erro mora aqui, e e o coracao do "a fila nao pode travar":

    * recusa DEFINITIVA (4xx que nao seja 401/429/404): o evento sai da fila. Ele
      nunca vai ser aceito; deixa-lo na frente travaria toda a fila, que e
      ordenada — nenhuma passagem posterior subiria. Bug real em producao.
    * 404 (rota ausente ou equipamento desconhecido): conta a tentativa e SEGUE
      para os proximos eventos. Descarta so depois de N tentativas.
    * transitorio (rede, 5xx, 429, 401 que nem a reautenticacao resolveu):
      conta a tentativa e PARA o ciclo. O backend esta fora; martelar as outras
      linhas so gasta bateria do nobreak.
    """
    enviados = 0
    descartados = 0
    for linha in fila.proximos(limite=limite, agora=agora):
        try:
            payload = json.loads(linha["payload"])
        except Exception:
            # Payload ilegivel nao vai ficar legivel na proxima tentativa.
            fila.descartar(linha["id"], motivo=f"payload corrompido (id {linha['id']})")
            descartados += 1
            continue

        try:
            enviar(payload)
            fila.marcar_enviado(linha["id"])
            enviados += 1
        except BackendApiError as e:
            if getattr(e, "rota_ausente", False) or e.status_code == 404:
                if linha.get("attempts", 0) + 1 >= max_tentativas_rota_ausente:
                    fila.descartar(linha["id"], motivo=f"404 persistente: {e}")
                    descartados += 1
                else:
                    fila.marcar_falha(linha["id"], str(e), agora=agora)
                continue
            if e.definitivo:
                fila.descartar(linha["id"], motivo=str(e))
                descartados += 1
                continue
            fila.marcar_falha(linha["id"], str(e), agora=agora)
            break
        except Exception as e:  # pragma: no cover — rede ja vem como BackendApiError
            fila.marcar_falha(linha["id"], str(e), agora=agora)
            break
    return enviados, descartados


def mesclar_dispositivos(do_config: List[Dict[str, Any]],
                         do_backend: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """A lista do backend manda; o config completa o que falta (senha do leitor).

    Casa por id e, se nao achar, por IP. Leitor que so existe no config fica de
    fora: sem o id do backend, toda passagem dele seria recusada.
    """
    por_host = {d["host"]: d for d in do_config if d.get("host")}
    por_id = {d["id"]: d for d in do_config if d.get("id")}

    resultado: List[Dict[str, Any]] = []
    for bruto in do_backend:
        device = normalizar_device(bruto)
        local = por_id.get(device["id"]) or por_host.get(device["host"]) or {}
        if not device["host"]:
            device["host"] = local.get("host", "")
        # Login e senha: o config sempre ganha — e ele que o tecnico atualiza.
        if local.get("password"):
            device["password"] = local["password"]
            device["username"] = local["username"]
        if device["host"]:
            resultado.append(device)
        else:
            logger.warning(f"Equipamento {device['nome']} esta sem IP no cadastro — ignorado.")
    return resultado


def tem_id_do_backend(device: Dict[str, Any]) -> bool:
    try:
        uuid.UUID(str(device.get("id")))
        return True
    except ValueError:
        return False


def parametros_da_tarefa(tarefa: Dict[str, Any]) -> Dict[str, Any]:
    try:
        dados = json.loads(tarefa.get("parametros") or "{}")
    except ValueError:
        return {}
    return dados if isinstance(dados, dict) else {}


# ─── gateway ──────────────────────────────────────────────────────────────────

class Gateway:
    def __init__(self, config: Config):
        self.config = config
        self.backend = BackendApi(
            config.backend_url, config.client_id, config.username, config.password,
            timeout=config.timeout_backend, verify_ssl=config.verify_ssl,
            agent_version=VERSAO, pedir_senhas=config.senhas_do_servidor,
        )
        self.state = State(config.state_path)
        self.fila = EventQueue(config.fila_path, backoff_base=config.backoff_base_s,
                               backoff_teto=config.backoff_teto_s)

        self.devices: Dict[str, Dict[str, Any]] = {}
        self.apis: Dict[str, ControlIdDevice] = {}
        self._devices_lock = threading.RLock()

        self._parar = threading.Event()
        self._threads: List[threading.Thread] = []
        # Um sinal de parada por leitor, para ele poder sair sem parar o gateway.
        self._parar_leitor: Dict[str, threading.Event] = {}
        self._erro_leitor: Dict[str, str] = {}
        self._relogio_em: Dict[str, float] = {}
        self._conferido_em: Dict[str, float] = {}
        self._ultima_carga_devices = 0.0
        # Lotes vazios consecutivos por equipamento. So em memoria de proposito:
        # um restart recomeca a tolerancia, o que e o lado conservador do erro.
        self._polls_vazios: Dict[str, int] = {}

        # Quedas sao logadas por TRANSICAO, nunca por ciclo. Com polling de 5s,
        # uma noite de internet fora geraria dezenas de milhares de linhas iguais
        # e giraria o log rotativo, apagando justamente o que explica a falha.
        self._leitor_online: Dict[str, bool] = {}
        self._backend_ok: Optional[bool] = None
        self._backend_caiu_em: float = 0.0
        # Sem este lock, duas rotinas que descobrem a queda no mesmo instante
        # logam a transicao duas vezes.
        self._log_lock = threading.Lock()

    # ─── ciclo de vida ────────────────────────────────────────────────────────

    def iniciar(self) -> None:
        logger.info(f"AlfaSync School {VERSAO} — gateway local iniciando.")
        logger.info(f"Backend: {self.config.backend_url} | unidade: {self.config.client_id}")
        try:
            self.backend.autenticar()
        except BackendApiError as e:
            # Sem backend o gateway ainda serve: coleta do leitor e guarda na fila.
            logger.warning(f"Nao autenticou agora ({e}) — seguindo; tentarei a cada ciclo.")

        self._recarregar_dispositivos()

        for nome, alvo, intervalo in (
            ("equipamentos", self._worker_equipamentos, 30.0),
            ("fila", self._worker_fila, self.config.intervalo_fila),
            ("tarefas", self._worker_tarefas, self.config.intervalo_tarefas),
        ):
            self._iniciar_rotina(nome, alvo, intervalo, self._parar)
        logger.info("Gateway ativo. Ctrl+C encerra.")

    def _iniciar_rotina(self, nome: str, alvo: Callable[[], None], intervalo: float,
                        parar: threading.Event) -> None:
        thread = threading.Thread(target=self._laco, args=(nome, alvo, intervalo, parar),
                                  name=f"alfasync-{nome}", daemon=True)
        thread.start()
        self._threads = [t for t in self._threads if t.is_alive()] + [thread]

    def _ajustar_rotinas(self) -> None:
        """Liga as rotinas de leitor novo e desliga as de leitor que saiu da lista."""
        rotinas = (
            ("heartbeat", self._heartbeat, self.config.intervalo_heartbeat),
            ("passagens", self._coletar_eventos, self.config.intervalo_eventos),
            ("rostos", self._sincronizar_rostos, self.config.intervalo_pessoas),
        )
        for device_id in list(self._parar_leitor):
            if device_id not in self.devices:
                self._parar_leitor.pop(device_id).set()
        for device_id, device in self.devices.items():
            if device_id in self._parar_leitor:
                continue
            parar = self._parar_leitor[device_id] = threading.Event()
            for nome, metodo, intervalo in rotinas:
                self._iniciar_rotina(f"{device['nome']}/{nome}",
                                     self._para_o_leitor(device_id, metodo), intervalo, parar)

    def _para_o_leitor(self, device_id: str, metodo: Callable) -> Callable[[], None]:
        def rodar() -> None:
            # Busca a cada ciclo: IP ou senha podem ter mudado no cadastro.
            with self._devices_lock:
                device, api = self.devices.get(device_id), self.apis.get(device_id)
            if device and api:
                metodo(device, api)
        return rodar

    def parar(self, *_args) -> None:
        if self._parar.is_set():
            return
        logger.info("Encerrando o gateway…")
        self._parar.set()
        with self._devices_lock:
            for sinal in self._parar_leitor.values():
                sinal.set()
        limite = time.time() + 15      # no total: sao tres rotinas por leitor
        for thread in list(self._threads):
            if thread is not threading.current_thread():
                thread.join(timeout=max(0.1, limite - time.time()))
        # A fila e o state fecham por ultimo: o ultimo evento coletado precisa
        # estar gravado em disco antes do processo morrer.
        self.state.salvar()
        self.fila.fechar()
        for api in list(self.apis.values()):
            api.fechar()
        logging.shutdown()

    def aguardar(self) -> None:
        while not self._parar.is_set():
            self._parar.wait(1.0)

    def _laco(self, nome: str, alvo: Callable[[], None], intervalo: float,
              parar: threading.Event) -> None:
        """Cada worker num laco proprio. Excecao aqui nunca derruba as outras rotinas."""
        while not parar.is_set():
            inicio = time.time()
            try:
                alvo()
            except Exception as e:
                logger.error(f"[{nome}] erro inesperado: {e}", exc_info=logger.isEnabledFor(logging.DEBUG))
            resto = intervalo - (time.time() - inicio)
            parar.wait(max(0.5, resto))

    # ─── equipamentos ─────────────────────────────────────────────────────────

    def _worker_equipamentos(self) -> None:
        # Sem leitor nenhum (backend fora na partida), tenta a cada ciclo.
        if not self.devices or time.time() - self._ultima_carga_devices > RECARGA_DISPOSITIVOS_S:
            self._recarregar_dispositivos()

    def _recarregar_dispositivos(self) -> None:
        try:
            lista = mesclar_dispositivos(self.config.devices, self.backend.listar_dispositivos())
        except BackendApiError as e:
            if self.devices:
                logger.debug(f"Lista de equipamentos nao atualizada: {e}")
                return
            lista = [d for d in self.config.devices if tem_id_do_backend(d)]
            logger.warning(f"Nao consegui listar equipamentos no backend ({e}) — "
                           f"{len(lista)} leitor(es) pelo config.json.")

        campos = ("host", "port", "username", "password")
        with self._devices_lock:
            anteriores, self.devices = self.devices, {d["id"]: d for d in lista}
            for device in lista:
                antigo = anteriores.get(device["id"])
                if antigo and device["id"] in self.apis \
                        and all(antigo[c] == device[c] for c in campos):
                    continue
                if device["id"] in self.apis:
                    self.apis.pop(device["id"]).fechar()
                if not device["password"]:
                    logger.warning(f"{device['nome']}: sem senha do leitor. Preencha 'devices' no "
                                   "config.json ou ligue 'usar_senhas_do_servidor'.")
                self.apis[device["id"]] = ControlIdDevice(
                    host=device["host"], port=device["port"],
                    username=device["username"], password=device["password"],
                    timeout=self.config.timeout_dispositivo,
                    sessao_ttl=self.config.sessao_ttl_s, nome=device["nome"],
                )
            for device_id in list(self.apis):
                if device_id not in self.devices:
                    self.apis.pop(device_id).fechar()
            if not self._parar.is_set():
                self._ajustar_rotinas()
        self._ultima_carga_devices = time.time()
        if anteriores.keys() != self.devices.keys():
            descricao = ", ".join(f"{d['nome']} ({d['host']})" for d in lista) or "nenhum"
            logger.info(f"{len(lista)} equipamento(s) sob este gateway: {descricao}")

    # ─── log por transicao ────────────────────────────────────────────────────

    def _marcar_leitor(self, device: Dict[str, Any], online: bool, motivo: str = "") -> None:
        with self._log_lock:
            anterior = self._leitor_online.get(device["id"])
            self._leitor_online[device["id"]] = online
            self._erro_leitor[device["id"]] = "" if online else motivo
        if anterior == online:
            if not online:
                logger.debug(f"{device['nome']} segue fora do ar: {motivo}")
            return
        if online:
            logger.info(f"{device['nome']} ({device['host']}) respondendo de novo.")
        else:
            logger.warning(f"{device['nome']} ({device['host']}) fora do ar: "
                           + (motivo or "sem resposta. Confira energia, cabo e IP."))

    def _marcar_backend(self, ok: bool, motivo: str = "") -> None:
        with self._log_lock:
            if self._backend_ok == ok:
                if not ok:
                    logger.debug(f"Backend segue inacessivel: {motivo}")
                return
            anterior_caiu_em = self._backend_caiu_em
            self._backend_ok = ok
            self._backend_caiu_em = 0.0 if ok else time.time()

        if ok:
            if anterior_caiu_em:
                fora = int(time.time() - anterior_caiu_em)
                logger.info(f"Backend reconectado apos {fora}s. Drenando a fila.")
        else:
            logger.warning(f"Backend inacessivel: {motivo} — eventos vao para a fila local.")

    # ─── rotinas de cada leitor ───────────────────────────────────────────────

    def _heartbeat(self, device: Dict[str, Any], api: ControlIdDevice) -> None:
        alcancavel, _ = api.ping(timeout=min(3.0, self.config.timeout_dispositivo))
        erro = "" if alcancavel else "O leitor não responde na rede da escola. Confira energia, cabo e IP."
        if alcancavel:
            try:
                # Responder na rede nao basta: com a senha errada o leitor aparece
                # vivo e nenhuma passagem e lida.
                self._acertar_relogio(device, api)
                api.verificar_acesso()
            except DeviceApiError as e:
                alcancavel, erro = False, str(e)
        self._marcar_leitor(device, alcancavel, erro)
        try:
            self.backend.enviar_heartbeat({
                "dispositivoId": str(device["id"]), "leitorOnline": alcancavel,
                "erro": erro[:250] or None,
            })
            self._marcar_backend(True)
        except BackendApiError as e:
            self._marcar_backend(False, str(e))

    def _acertar_relogio(self, device: Dict[str, Any], api: ControlIdDevice) -> None:
        if time.time() - self._relogio_em.get(device["id"], 0) < ACERTO_RELOGIO_S:
            return
        aceito = api.acertar_relogio(datetime.now(clock.TZ_ESCOLA))
        self._relogio_em[device["id"]] = time.time()
        if aceito:
            logger.info(f"{device['nome']}: relogio acertado.")
        else:
            logger.warning(f"{device['nome']}: o leitor nao aceita acerto de relogio — confira a hora na tela dele.")

    def _coletar_eventos(self, device: Dict[str, Any], api: ControlIdDevice) -> None:
        device_id = device["id"]
        cursor = self.state.last_event_id(device_id)
        try:
            eventos = api.listar_eventos(desde_id=cursor, limite=self.config.eventos_lote)
        except DeviceApiError as e:
            self._marcar_leitor(device, False, str(e))
            return
        self._marcar_leitor(device, True)

        eventos = sorted((e for e in eventos if e.get("id") is not None),
                         key=lambda e: int(e.get("id", 0)))[:self.config.eventos_lote]
        # O corte acima e de proposito: ha leitor que ignora o limite e devolve
        # milhares de uma vez. O resto vem no proximo ciclo, pelo cursor.

        # ── Contador do leitor reiniciado (bug classico) ──────────────────
        # Dois sintomas, porque o firmware pode dar qualquer um dos dois:
        #
        # (a) lote VAZIO com cursor > 0. E o caso comum: o filtro e
        #     `id > cursor-1`, entao depois de um format (ids voltam ao 1)
        #     nenhum log novo satisfaz o filtro e o leitor responde vazio
        #     para sempre. Sem tratar isso, o gateway fica mudo em silencio:
        #     nenhum erro no log, e a lista de presenca simplesmente vazia.
        # (b) lote com id MENOR que o cursor, quando o firmware ignora o
        #     filtro e devolve o historico do inicio.
        if not eventos:
            if cursor > 0:
                vazios = self._polls_vazios.get(device_id, 0) + 1
                self._polls_vazios[device_id] = vazios
                if vazios >= POLLS_VAZIOS_ANTES_DE_REINICIAR:
                    logger.warning(
                        f"{device['nome']}: {vazios} leituras seguidas sem o log de "
                        f"referencia (cursor {cursor}) — historico do leitor foi "
                        "limpo. Reimportando do inicio."
                    )
                    self.state.set_last_event_id(device_id, 0)
                    self.state.salvar()
                    self._polls_vazios[device_id] = 0
            else:
                self.state.concluir_carga_inicial(device_id)
            return
        self._polls_vazios[device_id] = 0

        if self.state.detectar_reinicio_contador(device_id, int(eventos[0]["id"])):
            cursor = 0

        if int(eventos[-1]["id"]) <= cursor:
            self.state.concluir_carga_inicial(device_id)    # alcancamos o presente
            return
        inicial = self.state.em_carga_inicial(device_id)
        novos = antigos = 0
        for evento in eventos:
            if self._parar.is_set():
                break
            event_id = int(evento.get("id", 0))
            if event_id <= cursor:
                continue    # sentinela / ja processado

            epoch = evento.get("time") or 0
            atraso = -clock.desvio_do_relogio(epoch) if epoch else 0
            if inicial and atraso > self.config.historico_inicial_horas * 3600:
                # Leitor que ja estava em uso: isto e o historico do sistema
                # anterior, com numeros de pessoa que aqui sao de outra gente.
                antigos += 1
                cursor = event_id
                self.state.set_last_event_id(device_id, event_id)
                continue
            if inicial:
                inicial = False
                self.state.concluir_carga_inicial(device_id)

            clock.checar_relogio(device["nome"], epoch)
            payload = montar_evento(device, evento)
            ext_id = montar_ext_id(device_id, event_id, epoch)

            # Entra na fila ANTES de tentar o envio: se o processo morrer entre
            # o envio e a gravacao do cursor, a passagem nao se perde. O par
            # (device_id, ext_id) e unico, entao isso nunca duplica.
            self.fila.enfileirar(str(device_id), ext_id, payload)
            try:
                self.backend.enviar_evento(payload)
                self.fila.remover_por_ext(str(device_id), ext_id)
                self._marcar_backend(True)
                novos += 1
            except BackendApiError as e:
                if e.definitivo:
                    # Recusa definitiva nao e queda: o backend esta de pe e
                    # disse nao. O evento fica na fila e sai de la no
                    # proximo ciclo de reenvio (drenar_fila), com o motivo.
                    logger.warning(f"{device['nome']}: backend recusou o acesso: {e}")
                else:
                    self._marcar_backend(False, str(e))
            cursor = event_id
            self.state.set_last_event_id(device_id, event_id)

        self.state.salvar()
        if antigos:
            logger.info(f"{device['nome']}: {antigos} passagem(ns) antiga(s) ignorada(s) no primeiro contato.")
        if novos:
            logger.info(f"{device['nome']}: {novos} passagem(ns) registrada(s).")

    def _sincronizar_rostos(self, device: Dict[str, Any], api: ControlIdDevice) -> None:
        """Grava e tira deste leitor o que o backend diz que falta NESTE leitor.

        Leitor fora do ar nao perde nada: a pendencia so some do backend quando
        confirmamos, e volta inteira quando ele voltar.
        """
        if not self._leitor_online.get(device["id"]):
            return
        try:
            self._conferir(device, api)
            while not self._parar.is_set():
                pendencias = self.backend.pendencias(device["id"], LOTE_ROSTOS)
                falhas = sum(not self._aplicar(device, api, p) for p in pendencias)
                if falhas or len(pendencias) < LOTE_ROSTOS:
                    return
        except DeviceApiError as e:
            self._marcar_leitor(device, False, str(e))
        except BackendApiError as e:
            if e.transitorio:
                self._marcar_backend(False, str(e))
            else:
                logger.warning(f"{device['nome']}: backend recusou a sincronizacao: {e}")

    def _conferir(self, device: Dict[str, Any], api: ControlIdDevice) -> None:
        """Manda ao backend o que o leitor tem de verdade (leitor formatado volta vazio)."""
        if time.time() - self._conferido_em.get(device["id"], 0) < CONFERENCIA_S:
            return
        ids = api.listar_ids()
        r = self.backend.enviar_inventario(device["id"], ids)
        self._conferido_em[device["id"]] = time.time()
        logger.info(f"{device['nome']}: {len(ids)} cadastro(s) no leitor, {r.get('regravar', 0)} a "
                    f"regravar, {r.get('remover', 0)} a tirar, {r.get('desconhecidos', 0)} feito(s) "
                    "direto no leitor.")

    def _aplicar(self, device: Dict[str, Any], api: ControlIdDevice, p: Dict[str, Any]) -> bool:
        """Executa uma pendencia e conta o resultado. False = nao deu, volta depois."""
        user_id = int(p["deviceUserId"])
        resposta: Dict[str, Any] = {"foto_hash": p.get("fotoHash")}
        try:
            if p["acao"] == "REMOVER":
                api.remover_usuario(user_id)
                resultado = "REMOVIDA"
            else:
                api.gravar_usuario(user_id, p.get("nomeNoEquipamento") or str(user_id))
                api.vincular_grupo(user_id, p.get("grupoAcessoId") or 1)
                api.enviar_foto(user_id, p["fotoBase64"])
                resultado = "GRAVADA"
        except FotoRecusadaError as e:
            resultado = "RECUSADA"
            resposta.update(codigo=e.codigo, mensagem=e.motivo)
        except DeviceApiError as e:
            if e.conexao:
                raise       # leitor caiu no meio: nao e problema desta pessoa
            resultado = "FALHOU"
            resposta["mensagem"] = str(e)
        self.backend.confirmar_pendencia(device["id"], p["faceId"], resultado, **resposta)
        nivel = logger.info if resultado in ("GRAVADA", "REMOVIDA") else logger.warning
        nivel(f"{device['nome']}: rosto {user_id} {resultado.lower()}"
              + (f" — {resposta['mensagem']}" if resposta.get("mensagem") else ""))
        return resultado != "FALHOU"

    # ─── rotinas gerais ───────────────────────────────────────────────────────

    def _worker_fila(self) -> None:
        enviados, descartados = drenar_fila(
            self.fila, self.backend.enviar_evento, limite=self.config.fila_lote,
        )
        if enviados or descartados:
            logger.info(f"Fila: {enviados} reenviado(s), {descartados} descartado(s), "
                        f"{self.fila.total()} restante(s).")
        self.fila.prune_old(self.config.fila_retencao_horas)

    def _worker_tarefas(self) -> None:
        try:
            tarefas = self.backend.tarefas_pendentes()
        except BackendApiError as e:
            logger.debug(f"Falha ao buscar tarefas: {e}")
            return
        for tarefa in tarefas:
            erro = ""
            try:
                self._executar_tarefa(tarefa)
            except Exception as e:
                erro = str(e) or type(e).__name__
            self.backend.responder_tarefa(tarefa.get("id"), not erro, erro)
            nivel = logger.warning if erro else logger.info
            nivel(f"Comando {tarefa.get('tipo')}: {erro or 'ok'}")

    def _executar_tarefa(self, tarefa: Dict[str, Any]) -> None:
        """Comando do backend, nao decisao do gateway: alguem clicou em "liberar"."""
        if tarefa.get("tipo") != "ACIONAR_ACESSO":
            raise ValueError(f"comando desconhecido: {tarefa.get('tipo')!r}")
        device_id = str(tarefa.get("dispositivoId"))
        with self._devices_lock:
            api = self.apis.get(device_id)
        if api is None:
            raise ValueError(f"equipamento {device_id} nao esta neste gateway")
        dados = parametros_da_tarefa(tarefa)
        api.acionar(str(dados.get("action")), str(dados.get("parameters")))


# ─── log e main ───────────────────────────────────────────────────────────────

def configurar_log(config: Config) -> None:
    """Arquivo rotativo E tela: quem instala olha a tela, quem da suporte le o arquivo."""
    raiz = logging.getLogger()
    raiz.setLevel(getattr(logging, config.log_nivel, logging.INFO))
    for handler in list(raiz.handlers):
        raiz.removeHandler(handler)

    formato = logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s",
                                datefmt="%Y-%m-%d %H:%M:%S")

    tela = logging.StreamHandler(sys.stdout)
    tela.setFormatter(formato)
    raiz.addHandler(tela)

    try:
        os.makedirs(os.path.dirname(os.path.abspath(config.log_arquivo)), exist_ok=True)
        arquivo = logging.handlers.RotatingFileHandler(
            config.log_arquivo, maxBytes=config.log_max_bytes,
            backupCount=config.log_backups, encoding="utf-8",
        )
        arquivo.setFormatter(formato)
        raiz.addHandler(arquivo)
    except Exception as e:
        # Sem permissao de escrita o gateway ainda roda; so perde o historico.
        print(f"AVISO: log em arquivo desativado ({e})", file=sys.stderr)

    logging.getLogger("urllib3").setLevel(logging.WARNING)


def main(argv: Optional[List[str]] = None) -> int:
    argv = argv if argv is not None else sys.argv[1:]
    caminho = argv[0] if argv else None
    try:
        config = carregar(caminho)
    except ConfigError as e:
        print(f"ERRO DE CONFIGURACAO\n{e}", file=sys.stderr)
        return 2

    configurar_log(config)
    gateway = Gateway(config)

    def encerrar(signum, _frame):
        logger.info(f"Sinal {signum} recebido.")
        gateway.parar()

    signal.signal(signal.SIGINT, encerrar)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, encerrar)

    try:
        gateway.iniciar()
        gateway.aguardar()
    except KeyboardInterrupt:
        pass
    finally:
        gateway.parar()
    return 0


if __name__ == "__main__":
    sys.exit(main())
