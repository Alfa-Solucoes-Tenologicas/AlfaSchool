"""Agente contra leitores falsos por HTTP de verdade: foto, remocao, porta, seis leitores."""
import base64
import time

import pytest

import device_api
from agent import Gateway
from backend_api import BackendApiError
from config import Config
from device_api import ControlIdDevice, DeviceApiError, FotoRecusadaError
from leitor_falso import Leitor, foto


@pytest.fixture(autouse=True)
def sem_espera(monkeypatch):
    monkeypatch.setattr(device_api, "ESPERA_CADASTRO_S", 0)


@pytest.fixture
def leitor():
    novo = Leitor()
    yield novo
    novo.servidor.shutdown()
    novo.servidor.server_close()


def api_de(leitor, senha="admin"):
    return ControlIdDevice("127.0.0.1", leitor.porta, "admin", senha, timeout=3, nome="PORTARIA")


def b64(binario):
    return base64.b64encode(binario).decode()


def test_grava_pessoa_grupo_e_rosto(leitor):
    api = api_de(leitor)
    leitor.atraso_usuario = 2           # leitor ainda gravando o cadastro
    api.gravar_usuario(1001, "ALUNO-1001")
    api.vincular_grupo(1001, 3)
    api.enviar_foto(1001, b64(foto()))
    assert 1001 in leitor.rostos and (1001, 3) in leitor.grupos


def test_regravar_atualiza_o_nome_e_nao_duplica(leitor):
    api = api_de(leitor)
    for nome in ("ANTIGO", "NOVO"):
        api.gravar_usuario(1001, nome)
        api.vincular_grupo(1001, 1)
    assert leitor.users[1001]["name"] == "NOVO"
    assert leitor.grupos == {(1001, 1)}


@pytest.mark.parametrize("arquivo", [
    foto(tamanho=(2000, 1500), largura_rosto=700),
    foto(modo="RGBA", formato="PNG"),
])
def test_foto_de_celular_e_png_chegam_como_o_leitor_aceita(leitor, arquivo):
    api = api_de(leitor)
    api.gravar_usuario(1, "x")
    api.enviar_foto(1, b64(arquivo))
    assert 1 in leitor.rostos


def test_rosto_distante_e_aproximado(leitor):
    api = api_de(leitor)
    api.gravar_usuario(1, "x")
    api.enviar_foto(1, b64(foto(largura_rosto=100)))     # 40px no leitor; minimo 60
    assert 1 in leitor.rostos
    assert len(leitor.fotos_recebidas) == 2


def test_foto_sem_rosto_volta_com_o_codigo_do_leitor(leitor):
    api = api_de(leitor)
    api.gravar_usuario(1, "x")
    with pytest.raises(FotoRecusadaError) as erro:
        api.enviar_foto(1, b64(foto(largura_rosto=0)))
    assert erro.value.codigo == 2
    with pytest.raises(FotoRecusadaError):
        api.enviar_foto(1, b64(b"isto nao e imagem"))


def test_remover_tira_rosto_grupo_e_cadastro_e_pode_repetir(leitor):
    api = api_de(leitor)
    api.gravar_usuario(1, "x")
    api.vincular_grupo(1)
    api.enviar_foto(1, b64(foto()))
    api.remover_usuario(1)
    api.remover_usuario(1)
    assert (leitor.users, leitor.grupos, leitor.rostos) == ({}, set(), {})


def test_porta_comum_usa_door_e_porta_com_secbox_usa_sec_box(leitor):
    api = api_de(leitor)
    api.acionar("door", "door=2")
    assert leitor.aberturas == [{"action": "door", "parameters": "door=2"}]
    leitor.sec_boxs = [{"id": 7, "enabled": True}, {"id": 65793, "enabled": True}]
    api.acionar("door", "door=1")
    assert leitor.aberturas[-1] == {"action": "sec_box", "parameters": "id=65793,reason=3"}


def test_porta_recusada_e_comando_estranho_viram_erro(leitor):
    api = api_de(leitor)
    leitor.recusar_porta = True
    with pytest.raises(DeviceApiError):
        api.acionar()
    with pytest.raises(DeviceApiError):
        api.acionar("reboot", "")


def test_lista_cadastros_em_paginas(leitor):
    leitor.users = {n: {"id": n} for n in range(1, 12)}
    assert api_de(leitor).listar_ids(pagina=5) == list(range(1, 12))


def test_erro_ao_listar_nunca_parece_leitor_vazio(leitor):
    leitor.load_objects = lambda d: (200, {})
    with pytest.raises(DeviceApiError):
        api_de(leitor).listar_ids()


# ─── seis leitores ───────────────────────────────────────────────────────────

class BackendFalso:
    """Guarda pendencias por leitor, como o backend de verdade."""

    def __init__(self, devices):
        self.devices = devices
        self.pend = {d["id"]: {} for d in devices}
        self.resultados = []
        self.eventos = []
        self.sinais = {}
        self.tarefas = []
        self.respostas = []

    def autenticar(self):
        return "t"

    def listar_dispositivos(self):
        return self.devices

    def pendencias(self, device_id, limite):
        return list(self.pend[device_id].values())[:limite]

    def confirmar_pendencia(self, device_id, face_id, resultado, foto_hash=None, codigo=None, mensagem=""):
        self.resultados.append((device_id, face_id, resultado, codigo))
        if resultado != "FALHOU":
            self.pend[device_id].pop(face_id)

    def enviar_inventario(self, device_id, ids):
        return {}

    def enviar_evento(self, corpo):
        self.eventos.append(corpo)

    def enviar_heartbeat(self, corpo):
        self.sinais[corpo["dispositivoId"]] = corpo

    def tarefas_pendentes(self):
        agora, self.tarefas = self.tarefas, []
        return agora

    def responder_tarefa(self, task_id, sucesso, erro=""):
        self.respostas.append((task_id, sucesso, erro))

    def gravar(self, device_id, user_id, imagem):
        self.pend[device_id][f"f{user_id}"] = {
            "faceId": f"f{user_id}", "acao": "GRAVAR", "deviceUserId": user_id,
            "nomeNoEquipamento": f"ALUNO-{user_id}", "grupoAcessoId": 1,
            "fotoBase64": b64(imagem), "fotoHash": "h"}


def esperar(condicao, limite=15):
    fim = time.time() + limite
    while time.time() < fim:
        if condicao():
            return True
        time.sleep(0.05)
    return False


@pytest.fixture
def escola(tmp_path):
    leitores = [Leitor() for _ in range(6)]
    devices = [{"id": f"d{n}", "nome": f"LEITOR {n}", "ip": "127.0.0.1", "porta": l.porta}
               for n, l in enumerate(leitores)]
    gateway = Gateway(Config({
        "backend": {"base_url": "https://escola.exemplo", "client_id": "u",
                    "username": "s", "password": "p"},
        "devices": [{"id": d["id"], "host": "127.0.0.1", "port": d["porta"], "password": "admin"}
                    for d in devices],
        "intervalos": {"heartbeat_s": 1, "eventos_s": 1, "fila_s": 1, "pessoas_s": 1, "tarefas_s": 1},
        "timeouts": {"dispositivo_s": 2},
        "dados_dir": str(tmp_path),
    }))
    gateway.backend = BackendFalso(devices)
    yield gateway, gateway.backend, leitores
    gateway.parar()
    for l in leitores:
        l.servidor.shutdown()
        l.servidor.server_close()


def test_seis_leitores_recebem_e_um_mudo_recebe_quando_volta(escola):
    gateway, backend, leitores = escola
    leitores[5].mudo = True
    for d in backend.devices:
        backend.gravar(d["id"], 1001, foto())
    gateway.iniciar()

    assert esperar(lambda: all(1001 in l.rostos for l in leitores[:5]))
    assert esperar(lambda: "d5" in backend.sinais)
    assert backend.sinais["d5"]["leitorOnline"] is False and backend.sinais["d5"]["erro"]
    assert backend.sinais["d0"]["leitorOnline"] is True
    assert "f1001" in backend.pend["d5"]             # nada se perdeu

    for n, l in enumerate(leitores[:5]):
        l.passar(2000 + n)
    assert esperar(lambda: len(backend.eventos) == 5)
    assert {e["dispositivoId"] for e in backend.eventos} == {f"d{n}" for n in range(5)}

    leitores[5].mudo = False
    assert esperar(lambda: 1001 in leitores[5].rostos)
    assert all(l.relogio for l in leitores)


def test_rosto_recusado_nao_segura_os_outros(escola):
    gateway, backend, leitores = escola
    backend.gravar("d0", 1, foto(largura_rosto=0))
    backend.gravar("d0", 2, foto())
    gateway.iniciar()
    assert esperar(lambda: 2 in leitores[0].rostos)
    assert ("d0", "f1", "RECUSADA", 2) in backend.resultados


def test_senha_errada_aparece_como_erro_do_leitor(escola):
    gateway, backend, leitores = escola
    leitores[2].senha = "trocada"
    gateway.iniciar()
    assert esperar(lambda: "d2" in backend.sinais)
    assert backend.sinais["d2"]["leitorOnline"] is False
    assert "login" in backend.sinais["d2"]["erro"].lower()


def test_comando_abre_so_a_porta_certa_e_uma_vez(escola):
    gateway, backend, leitores = escola
    backend.tarefas = [{"id": "t1", "tipo": "ACIONAR_ACESSO", "dispositivoId": "d3",
                        "parametros": '{"action":"door","parameters":"door=1"}'},
                       {"id": "t2", "tipo": "ACIONAR_ACESSO", "dispositivoId": "d99"},
                       {"id": "t3", "tipo": "FORMATAR", "dispositivoId": "d3"}]
    gateway.iniciar()
    assert esperar(lambda: len(backend.respostas) == 3)
    assert [len(l.aberturas) for l in leitores] == [0, 0, 0, 1, 0, 0]
    assert [r[1] for r in backend.respostas] == [True, False, False]


def test_leitor_que_sai_do_cadastro_para_e_ip_novo_e_adotado(escola):
    gateway, backend, leitores = escola
    gateway.iniciar()
    antiga = gateway.apis["d0"]
    backend.devices = [dict(backend.devices[0], porta=leitores[1].porta)]
    gateway._recarregar_dispositivos()
    assert list(gateway.apis) == ["d0"] and gateway.apis["d0"] is not antiga
    assert esperar(lambda: sum(t.is_alive() for t in gateway._threads) == 6)


def test_backend_fora_nao_derruba_as_rotinas(escola):
    gateway, backend, leitores = escola

    def cai(*a, **k):
        raise BackendApiError("sem internet", transitorio=True)

    original, backend.enviar_evento = backend.enviar_evento, cai
    gateway.iniciar()
    leitores[0].passar(7)
    assert esperar(lambda: gateway.fila.total() == 1)
    backend.enviar_evento = original
    assert esperar(lambda: gateway.fila.total() == 0, 40)
    assert len(backend.eventos) == 1
