"""Cliente HTTP do leitor facial Control iD, na rede local da escola.

O protocolo e simples e cheio de armadilhas:

* `/login.fcgi` devolve {"session": "..."} e essa sessao vai na QUERY STRING de
  toda chamada seguinte. Fazer login a cada operacao derruba o desempenho do
  leitor (ele guarda poucas sessoes simultaneas e comeca a recusar). Por isso a
  sessao fica em cache com TTL e so e refeita quando expira ou quando o leitor
  responde 401/403.
* Todo request tem timeout explicito. Um leitor mudo — cabo solto, fonte
  queimada, IP trocado pelo roteador — nao pode segurar o ciclo inteiro: o
  gateway atende varios equipamentos e precisa continuar coletando dos outros.
* O corpo vai sempre por `json.dumps`. Montar JSON concatenando string quebra no
  primeiro aluno chamado "D'Avila" ou com aspas no nome, e o erro so aparece em
  producao, no cadastro de uma pessoa especifica.

Este modulo nao decide nada: ele le eventos e executa comandos. Quem autoriza e
o backend.
"""
import base64
import json
import logging
import threading
import time
import urllib.parse
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import requests

import foto
from backend_api import classificar_erro_de_rede

logger = logging.getLogger(__name__)


class DeviceApiError(Exception):
    def __init__(self, mensagem: str, status_code: Optional[int] = None,
                 corpo: str = "", conexao: bool = False):
        super().__init__(mensagem)
        self.status_code = status_code
        self.corpo = corpo
        # Leitor inalcancavel (e nao "o leitor respondeu que nao"): insistir com
        # as outras pessoas agora so gastaria um timeout por cabeca.
        self.conexao = conexao


class FotoRecusadaError(DeviceApiError):
    """O leitor analisou a foto e nao aceitou. Repetir a mesma imagem nao adianta."""

    def __init__(self, codigo: Optional[int], motivo: str):
        super().__init__(f"foto recusada pelo leitor: {motivo}")
        self.codigo = codigo
        self.motivo = motivo


def conexao_morta(exc: BaseException) -> bool:
    """O leitor fechou a conexao ociosa e nos a reusamos: o pedido nem chegou.

    Timeout e conexao recusada ficam de fora: ali o leitor esta fora de verdade.
    """
    if not isinstance(exc, requests.exceptions.ConnectionError):
        return False
    texto = str(exc).lower()
    return any(t in texto for t in ("connection aborted", "connection reset", "remotedisconnected"))


# Espera entre criar a pessoa e mandar a foto, quando o leitor ainda nao a ve.
ESPERA_CADASTRO_S = 2.0

# Id de fabrica da SecBox (modulo externo que aciona a fechadura).
SEC_BOX_PADRAO = 65793

# Unicos comandos que o gateway repassa ao leitor.
ACOES_PERMITIDAS = {"door", "sec_box", "catra"}


class ControlIdDevice:
    """Um equipamento. Uma instancia por leitor, compartilhada entre as threads."""

    def __init__(self, host: str, port: int = 80, username: str = "admin",
                 password: str = "", timeout: float = 8.0, sessao_ttl: float = 300.0,
                 nome: str = ""):
        self.base_url = f"http://{host}:{port}"
        self.host = host
        self.nome = nome or host
        self.username = username
        self.password = password
        self.timeout = timeout
        self.sessao_ttl = sessao_ttl

        self._sessao_token: Optional[str] = None
        self._sessao_expira_em: float = 0.0
        # Lock reentrante: heartbeat, coleta de eventos e execucao de tarefas
        # rodam em threads diferentes e compartilham este objeto (mesma sessao,
        # mesmo leitor). Sem serializar, um `create_objects` no meio de um
        # `user_set_image` corrompe o cadastro da face — so uma das duas "cola".
        self._lock = threading.RLock()
        self._http = requests.Session()

    def _enviar(self, url: str, repetir: bool = True, **kwargs):
        """POST que tenta mais uma vez se a conexao guardada ja estava morta.

        Sempre sob self._lock. `repetir=False` em comando que nao pode sair duas
        vezes: se o rele pulsou e a resposta se perdeu, repetir abre a porta de novo.
        """
        try:
            return self._http.post(url, **kwargs)
        except requests.exceptions.ConnectionError as e:
            if not (repetir and conexao_morta(e)):
                raise
            logger.debug(f"{self.nome}: conexao ociosa encerrada pelo leitor — repetindo.")
            self._http.close()
            return self._http.post(url, **kwargs)

    # ─── sessao ───────────────────────────────────────────────────────────────

    def _sessao_valida(self) -> bool:
        return bool(self._sessao_token) and time.time() < self._sessao_expira_em

    def invalidar_sessao(self) -> None:
        with self._lock:
            self._sessao_token = None
            self._sessao_expira_em = 0.0

    def _garantir_sessao(self) -> str:
        with self._lock:
            if self._sessao_valida():
                return str(self._sessao_token)
            return self._login()

    def _login(self) -> str:
        url = f"{self.base_url}/login.fcgi"
        corpo = json.dumps({"login": self.username, "password": self.password})
        try:
            resposta = self._enviar(
                url, data=corpo, headers={"Content-Type": "application/json"},
                timeout=self.timeout,
            )
        except requests.RequestException as e:
            categoria, frase = classificar_erro_de_rede(e)
            raise DeviceApiError(f"Sem conexao com {self.nome} ({self.host}) [{categoria}]: {frase}",
                                 conexao=True)

        if resposta.status_code >= 400:
            raise DeviceApiError(
                f"{self.nome}: login recusado pelo leitor (HTTP {resposta.status_code}). "
                "Confira usuario e senha do equipamento.",
                status_code=resposta.status_code,
                corpo=(resposta.text or "")[:200],
            )
        try:
            token = (resposta.json() or {}).get("session")
        except ValueError:
            raise DeviceApiError(f"{self.nome}: login devolveu corpo que nao e JSON.")
        if not token:
            raise DeviceApiError(f"{self.nome}: login sem 'session' na resposta.")

        self._sessao_token = str(token)
        # Renova um pouco antes do TTL configurado: evita a corrida entre "faltam
        # 2s para expirar" e a chamada que sai agora.
        self._sessao_expira_em = time.time() + max(30.0, self.sessao_ttl - 15.0)
        logger.debug(f"{self.nome}: sessao aberta no leitor.")
        return self._sessao_token

    # ─── chamada generica ────────────────────────────────────────────────────

    def _post(self, endpoint: str, corpo: Optional[Dict[str, Any]] = None,
              timeout: Optional[float] = None, tolerar_400: bool = False,
              repetir: bool = True, _repetiu: bool = False) -> Dict[str, Any]:
        """POST autenticado em um .fcgi. A sessao vai na query string."""
        with self._lock:
            token = self._garantir_sessao()
            url = f"{self.base_url}{endpoint}?" + urllib.parse.urlencode({"session": token})
            dados = json.dumps(corpo if corpo is not None else {})
            try:
                resposta = self._enviar(
                    url, repetir=repetir, data=dados,
                    headers={"Content-Type": "application/json"},
                    timeout=timeout or self.timeout,
                )
            except requests.RequestException as e:
                categoria, frase = classificar_erro_de_rede(e)
                raise DeviceApiError(
                    f"{self.nome}: falha em {endpoint} [{categoria}]: {frase}",
                    conexao=True,
                )

            if resposta.status_code in (401, 403) and not _repetiu:
                # Sessao morreu antes do TTL (reinicio do leitor, limpeza interna).
                # Uma unica retentativa com sessao nova; mais que isso mascara
                # credencial errada em loop.
                logger.debug(f"{self.nome}: sessao expirada no leitor — refazendo login.")
                self.invalidar_sessao()
                return self._post(endpoint, corpo, timeout=timeout,
                                  tolerar_400=tolerar_400, repetir=repetir, _repetiu=True)

            texto = (resposta.text or "")[:500]
            if resposta.status_code == 400:
                # O firmware usa 400 tanto para "ja existe" quanto para "payload
                # rejeitado". Quem chama decide; aqui so devolvemos o corpo.
                if not tolerar_400:
                    logger.warning(f"{self.nome}: HTTP 400 em {endpoint}: {texto}")
                return {"http_400": True, "corpo": texto}

            if resposta.status_code >= 400:
                raise DeviceApiError(
                    f"{self.nome}: HTTP {resposta.status_code} em {endpoint}",
                    status_code=resposta.status_code, corpo=texto,
                )

            if not (resposta.content or b"").strip():
                return {}
            try:
                resultado = resposta.json()
            except ValueError:
                return {}
            return resultado if isinstance(resultado, dict) else {"resultado": resultado}

    # ─── leitura ──────────────────────────────────────────────────────────────

    def ping(self, timeout: float = 3.0) -> Tuple[bool, Optional[int]]:
        """Sonda leve, em conexao propria: nao segura o lock do equipamento.

        Devolve (alcancavel, milissegundos). Usada pelo heartbeat para dizer ao
        backend se o leitor esta de pe.
        """
        inicio = time.time()
        try:
            requests.get(self.base_url, timeout=timeout)
            return True, int((time.time() - inicio) * 1000)
        except requests.RequestException:
            return False, None

    def verificar_acesso(self) -> None:
        """Levanta DeviceApiError se o leitor recusar o login."""
        self._garantir_sessao()

    def numero_de_serie(self) -> Optional[str]:
        try:
            info = self._post("/system_information.fcgi", {}, timeout=self.timeout)
        except DeviceApiError:
            return None
        for chave in ("serial", "serial_number", "device_id"):
            if info.get(chave):
                return str(info[chave])
        return None

    def listar_eventos(self, desde_id: int = 0, limite: int = 200) -> List[Dict[str, Any]]:
        """access_logs com id >= desde_id.

        O filtro e por id, nunca por `time`: o firmware aplica o `limit` antes de
        qualquer ordenacao, entao filtrar por horario devolve sempre os N logs
        mais antigos e os eventos novos nunca aparecem depois que o historico
        interno passa do limite.

        `desde_id` e inclusivo de proposito (implementado como `> desde_id - 1`,
        o unico operador confirmado no firmware): o ultimo log ja processado volta
        no lote como sentinela. Lote vazio com desde_id > 0 significa que aquele
        log sumiu — historico apagado (ver state.detectar_reinicio_contador).
        """
        corpo = {
            "object": "access_logs",
            "fields": ["id", "user_id", "time", "event", "device_id"],
            "where": {"access_logs": {"id": {">": int(desde_id) - 1}}},
            "limit": int(limite),
        }
        resultado = self._post("/load_objects.fcgi", corpo)
        eventos = resultado.get("access_logs", [])
        return [e for e in eventos if isinstance(e, dict)]

    def listar_ids(self, pagina: int = 500) -> List[int]:
        """Os user_id gravados no leitor.

        Qualquer resposta estranha levanta erro: confundir falha com "leitor
        vazio" faria a escola inteira ser regravada.
        """
        def carregar(corpo: Dict[str, Any]) -> List[Dict[str, Any]]:
            r = self._post("/load_objects.fcgi", corpo)
            if not isinstance(r.get("users"), list):
                raise DeviceApiError(f"{self.nome}: o leitor nao listou os cadastros: {r}")
            return r["users"]

        ids: List[int] = []
        inicio = 0
        while True:
            lote = carregar({"object": "users", "limit": pagina, "offset": inicio})
            if not lote and inicio == 0:
                # Ha firmware que devolve vazio quando recebe limit/offset.
                lote = carregar({"object": "users"})
                return [int(u["id"]) for u in lote if u.get("id") is not None]
            ids.extend(int(u["id"]) for u in lote if u.get("id") is not None)
            if len(lote) < pagina:
                return ids
            inicio += pagina

    def sec_box_ativa(self) -> Optional[int]:
        """Id da SecBox em uso, ou None. Firmware sem a tabela responde 400: nao tem."""
        r = self._post("/load_objects.fcgi", {"object": "sec_boxs"}, tolerar_400=True)
        ativas = [int(b["id"]) for b in (r.get("sec_boxs") or [])
                  if b.get("enabled") and b.get("id") is not None]
        if not ativas:
            return None
        return SEC_BOX_PADRAO if SEC_BOX_PADRAO in ativas else ativas[0]

    # ─── escrita ──────────────────────────────────────────────────────────────

    def gravar_usuario(self, user_id: int, nome: str) -> None:
        """Cria a pessoa com o id que o backend mandou, ou atualiza o nome.

        O id vem do backend de proposito: e ele que casa o evento com o aluno.
        `create_objects` de quem ja existe devolve 400 e NAO atualiza nada, por
        isso o `modify_objects` em seguida.
        """
        valores = {"name": str(nome or "")[:80], "registration": str(user_id)}
        r = self._post("/create_objects.fcgi",
                       {"object": "users", "values": [{"id": int(user_id), **valores}]},
                       tolerar_400=True)
        if not r.get("http_400"):
            return
        r = self._post("/modify_objects.fcgi", {
            "object": "users", "values": valores, "where": {"users": {"id": int(user_id)}},
        }, tolerar_400=True)
        if r.get("http_400"):
            raise DeviceApiError(f"{self.nome}: cadastro recusado pelo leitor: {r.get('corpo')}",
                                 status_code=400)

    def vincular_grupo(self, user_id: int, group_id: int = 1) -> None:
        """Poe a pessoa no grupo que tem a regra de acesso.

        Sem grupo, o leitor reconhece o rosto e nega a passagem.
        """
        r = self._post("/create_objects.fcgi", {
            "object": "user_groups",
            "values": [{"user_id": int(user_id), "group_id": int(group_id)}],
        }, tolerar_400=True)
        corpo = str(r.get("corpo", "")).lower()
        if r.get("http_400") and not any(t in corpo for t in ("unique", "constraint", "exist")):
            raise DeviceApiError(f"{self.nome}: grupo de acesso recusado pelo leitor: {corpo}",
                                 status_code=400)

    def enviar_foto(self, user_id: int, foto_base64: str, timeout: float = 30.0) -> None:
        """Grava o rosto. Se o leitor o achar longe, aproxima e tenta uma vez mais.

        FotoRecusadaError = o leitor nao quer esta imagem. DeviceApiError = nao
        deu para enviar agora.
        """
        try:
            imagem = foto.abrir(base64.b64decode(foto_base64))
        except Exception as e:
            raise FotoRecusadaError(1, f"arquivo de imagem invalido ({e})")

        with self._lock:
            resposta = self._postar_foto(user_id, foto.ajustar(imagem), timeout)
            codigo, motivo = self._recusa(resposta)
            scores = resposta.get("scores") or {}
            if motivo and (codigo == 5 or "too distant" in motivo.lower()) \
                    and scores.get("bounds_width"):
                logger.info(f"{self.nome}: rosto pequeno na foto de {user_id} — aproximando.")
                resposta = self._postar_foto(user_id, foto.aproximar(imagem, scores), timeout)
                codigo, motivo = self._recusa(resposta)
        if motivo:
            raise FotoRecusadaError(codigo, motivo)

    @staticmethod
    def _recusa(resposta: Dict[str, Any]) -> Tuple[Optional[int], str]:
        """O leitor recusa com HTTP 200 e success=false."""
        if resposta.get("success", True):
            return None, ""
        erro = (resposta.get("errors") or [{}])[0]
        return erro.get("code"), str(erro.get("message") or "sem motivo informado")

    def _postar_foto(self, user_id: int, jpeg: bytes, timeout: float) -> Dict[str, Any]:
        for tentativa in range(4):
            params = urllib.parse.urlencode({
                "session": self._garantir_sessao(),
                "user_id": int(user_id),
                "timestamp": int(time.time()),
            })
            try:
                r = self._enviar(f"{self.base_url}/user_set_image.fcgi?{params}", data=jpeg,
                                 headers={"Content-Type": "application/octet-stream"},
                                 timeout=timeout)
            except requests.RequestException as e:
                categoria, frase = classificar_erro_de_rede(e)
                raise DeviceApiError(f"{self.nome}: falha ao enviar foto [{categoria}]: {frase}",
                                     conexao=True)
            texto = (r.text or "")[:300]
            if r.status_code in (401, 403) and tentativa == 0:
                self.invalidar_sessao()
                continue
            if "user does not exist" in texto.lower() and tentativa < 3:
                # O leitor acabou de criar a pessoa e ainda nao terminou de gravar.
                time.sleep(ESPERA_CADASTRO_S)
                continue
            if r.status_code >= 400:
                raise DeviceApiError(
                    f"{self.nome}: o leitor nao recebeu a foto (HTTP {r.status_code}) {texto}",
                    status_code=r.status_code, corpo=texto)
            try:
                corpo = r.json()
            except ValueError:
                corpo = {}
            return corpo if isinstance(corpo, dict) else {}
        raise DeviceApiError(f"{self.nome}: a pessoa {user_id} nao apareceu no leitor.")

    def remover_usuario(self, user_id: int) -> None:
        """Tira rosto, grupo e cadastro. Levanta erro se qualquer parte nao sair.

        A foto sai primeiro e por comando proprio: nem todo firmware a apaga
        junto com o cadastro, e e ela o dado biometrico.
        """
        uid = int(user_id)
        passos = [
            ("/user_destroy_image.fcgi", {"user_id": uid}),
            ("/destroy_objects.fcgi", {"object": "user_groups", "where": {"user_groups": {"user_id": uid}}}),
            ("/destroy_objects.fcgi", {"object": "users", "where": {"users": {"id": uid}}}),
        ]
        for endpoint, corpo in passos:
            r = self._post(endpoint, corpo, tolerar_400=True)
            texto = str(r.get("corpo", ""))
            ausente = any(t in texto.lower() for t in ("not exist", "not found"))
            if r.get("http_400") and not ausente:
                raise DeviceApiError(f"{self.nome}: o leitor recusou a remocao: {texto}",
                                     status_code=400)

    def acionar(self, acao: str = "door", parametros: str = "door=1") -> None:
        """Abre porta ou libera catraca, e confere se o leitor aceitou.

        Porta com SecBox: `door` pulsa so o rele interno, responde OK e a porta
        fica fechada. `door` com `id=N` tem o mesmo defeito. Sem repeticao: se a
        resposta se perdeu depois do pulso, repetir abriria duas vezes.
        """
        if acao not in ACOES_PERMITIDAS:
            raise DeviceApiError(f"{self.nome}: comando nao permitido: {acao!r}")
        if acao == "door":
            sec_box = self.sec_box_ativa()
            if sec_box is not None:
                acao, parametros = "sec_box", f"id={sec_box},reason=3"
        r = self._post("/execute_actions.fcgi",
                       {"actions": [{"action": acao, "parameters": parametros}]}, repetir=False)
        if r.get("http_400"):
            raise DeviceApiError(f"{self.nome}: o leitor recusou o comando: {r.get('corpo')}",
                                 status_code=400)
        for item in r.get("actions") or []:
            if item.get("status") not in (None, "allowed"):
                raise DeviceApiError(f"{self.nome}: o leitor recusou o comando: {item['status']}")

    def acertar_relogio(self, agora: datetime) -> bool:
        """Poe o relogio de parede do leitor na hora da escola. False = nao suporta."""
        r = self._post("/set_system_time.fcgi", {
            "day": agora.day, "month": agora.month, "year": agora.year,
            "hour": agora.hour, "minute": agora.minute, "second": agora.second,
        }, tolerar_400=True)
        return not r.get("http_400")

    def fechar(self) -> None:
        try:
            self._http.close()
        except Exception:
            pass
