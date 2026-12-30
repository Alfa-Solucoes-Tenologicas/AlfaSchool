"""Coleta de eventos ponta a ponta, com leitor e backend falsos.

Cobre a fiacao que os testes de unidade nao pegam: cursor, fila, idempotencia e
a reacao ao contador do leitor reiniciar.
"""
import calendar
import time

import pytest

from agent import Gateway
from backend_api import BackendApiError
from config import Config
from device_api import DeviceApiError


def coletar(gateway):
    for device_id, device in gateway.devices.items():
        gateway._coletar_eventos(device, gateway.apis[device_id])


def epoch(dia, hora, minuto):
    return calendar.timegm((2026, 9, dia, hora, minuto, 0, 0, 0))


class LeitorFake:
    """So o que o worker usa do ControlIdDevice."""

    def __init__(self, eventos=None):
        self.eventos = eventos or []
        self.host = "192.168.0.10"
        self.nome = "PORTARIA"

    def listar_eventos(self, desde_id=0, limite=200):
        return [e for e in self.eventos if int(e["id"]) >= int(desde_id)]

    def ping(self, timeout=3.0):
        return True, 5

    def fechar(self):
        pass


DEVICE = {"id": "7", "nome": "PORTARIA", "host": "192.168.0.10", "port": 80,
          "username": "admin", "password": "x", "modelo": "controlid_idface",
          "door_id": 1, "ativo": True}


@pytest.fixture
def gateway(tmp_path):
    cfg = Config({
        "backend": {"base_url": "https://escola.exemplo", "client_id": "uuid-1",
                    "username": "SYNC", "password": "senha"},
        "devices": [],
        "dados_dir": str(tmp_path),
        "historico_inicial_horas": 10 ** 6,    # as datas dos testes sao fixas
    })
    g = Gateway(cfg)
    yield g
    g.fila.fechar()


def instalar_leitor(gateway, leitor):
    gateway.devices = {"7": dict(DEVICE)}
    gateway.apis = {"7": leitor}


def test_evento_novo_vai_ao_backend_e_avanca_o_cursor(gateway):
    leitor = LeitorFake([{"id": 10, "user_id": 500, "time": epoch(18, 7, 30), "event": 4}])
    instalar_leitor(gateway, leitor)
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p)

    coletar(gateway)

    assert len(enviados) == 1
    assert enviados[0]["deviceUserId"] == 500
    assert enviados[0]["time"] == epoch(18, 7, 30)
    assert gateway.state.last_event_id("7") == 10
    assert gateway.fila.total() == 0        # entregue: nao fica na fila


def test_sentinela_nao_e_reenviada(gateway):
    """`desde_id` e inclusivo: o ultimo log volta no lote e deve ser ignorado."""
    leitor = LeitorFake([{"id": 10, "user_id": 500, "time": epoch(18, 7, 30), "event": 4}])
    instalar_leitor(gateway, leitor)
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p)

    coletar(gateway)
    coletar(gateway)
    assert len(enviados) == 1


def test_backend_fora_guarda_na_fila_sem_perder_passagem(gateway):
    leitor = LeitorFake([{"id": 10, "user_id": 500, "time": epoch(18, 7, 30), "event": 4}])
    instalar_leitor(gateway, leitor)

    def cai(_payload):
        raise BackendApiError("sem internet", transitorio=True)

    gateway.backend.enviar_evento = cai
    coletar(gateway)

    assert gateway.fila.total() == 1
    # E o reenvio entrega quando a internet volta, uma vez so.
    entregues = []
    gateway.backend.enviar_evento = lambda p: entregues.append(p)
    gateway._worker_fila()
    assert len(entregues) == 1
    assert gateway.fila.total() == 0


def test_contador_reiniciado_reimporta_em_vez_de_travar(gateway):
    """Leitor formatado: ids voltam ao 1 e o gateway precisa voltar junto.

    Sintoma real: o filtro e `id > cursor-1`, entao com o cursor em 48312 e os
    ids de volta ao 1 o leitor responde SEMPRE VAZIO. Sem tratar, o gateway fica
    mudo em silencio — nenhum erro no log e nenhuma presenca registrada.
    """
    leitor = LeitorFake([{"id": 1, "user_id": 500, "time": epoch(18, 8, 0), "event": 4},
                         {"id": 2, "user_id": 501, "time": epoch(18, 8, 1), "event": 4}])
    instalar_leitor(gateway, leitor)
    gateway.state.set_last_event_id("7", 48312)
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p)

    # O leitor so devolve o que casa com o filtro: com o cursor la na frente, nada.
    for _ in range(2):
        coletar(gateway)
    assert enviados == []                          # tolerancia a lote vazio pontual
    assert gateway.state.last_event_id("7") == 48312

    coletar(gateway)                      # terceiro vazio: zera o cursor
    assert gateway.state.last_event_id("7") == 0

    coletar(gateway)                      # agora reimporta
    assert len(enviados) == 2
    assert gateway.state.last_event_id("7") == 2


def test_lote_vazio_pontual_nao_reimporta(gateway):
    """Um leitor ocupado pode devolver vazio uma vez; isso nao e format."""
    leitor = LeitorFake([{"id": 10, "user_id": 1, "time": epoch(18, 8, 0), "event": 4}])
    instalar_leitor(gateway, leitor)
    gateway.backend.enviar_evento = lambda p: None
    coletar(gateway)
    assert gateway.state.last_event_id("7") == 10

    leitor.eventos = []                            # soluco do firmware
    coletar(gateway)
    coletar(gateway)
    assert gateway.state.last_event_id("7") == 10  # cursor preservado


def test_firmware_que_ignora_o_filtro_tambem_e_detectado(gateway):
    """Outro sintoma do mesmo bug: o lote volta com ids menores que o cursor."""
    class LeitorSemFiltro(LeitorFake):
        def listar_eventos(self, desde_id=0, limite=200):
            return list(self.eventos)

    leitor = LeitorSemFiltro([{"id": 1, "user_id": 500, "time": epoch(18, 8, 0), "event": 4}])
    instalar_leitor(gateway, leitor)
    gateway.state.set_last_event_id("7", 48312)
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p)

    coletar(gateway)
    assert len(enviados) == 1
    assert gateway.state.last_event_id("7") == 1


def test_leitor_mudo_nao_derruba_os_outros(gateway):
    class LeitorMudo(LeitorFake):
        def listar_eventos(self, desde_id=0, limite=200):
            raise DeviceApiError("timeout")

    gateway.devices = {"7": dict(DEVICE), "8": dict(DEVICE, id="8", nome="QUADRA")}
    bom = LeitorFake([{"id": 3, "user_id": 1, "time": epoch(18, 9, 0), "event": 4}])
    gateway.apis = {"7": LeitorMudo(), "8": bom}
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p)

    coletar(gateway)
    assert len(enviados) == 1


def test_historico_do_sistema_anterior_nao_sobe_no_primeiro_contato(gateway):
    """Leitor usado: o access_logs traz anos de passagens com numeros de outra gente."""
    gateway.config.historico_inicial_horas = 72
    agora = int(time.time()) - 3 * 3600          # relogio de parede da escola
    leitor = LeitorFake([
        {"id": 1, "user_id": 1000, "time": agora - 90 * 86400, "event": 7},
        {"id": 2, "user_id": 1000, "time": agora - 60, "event": 7},
    ])
    instalar_leitor(gateway, leitor)
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p["deviceLogId"])
    coletar(gateway)
    assert enviados == [2]

    # Depois do primeiro contato nada e velho demais: leitor que ficou fora uma
    # semana entrega tudo o que guardou.
    leitor.eventos.append({"id": 3, "user_id": 1000, "time": agora - 7 * 86400, "event": 7})
    coletar(gateway)
    assert enviados == [2, 3]


def test_leitor_que_ignora_o_limite_e_lido_em_partes(gateway):
    gateway.config.eventos_lote = 10
    instalar_leitor(gateway, LeitorFake(
        [{"id": n, "user_id": 1, "time": epoch(18, 8, 0), "event": 7} for n in range(1, 26)]))
    enviados = []
    gateway.backend.enviar_evento = lambda p: enviados.append(p["deviceLogId"])
    for esperado in (10, 19, 25):
        coletar(gateway)
        assert gateway.state.last_event_id("7") >= esperado - 1
    coletar(gateway)
    assert enviados == list(range(1, 26))
