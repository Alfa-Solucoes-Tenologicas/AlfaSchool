"""Estado: reinicio do contador do leitor e primeiro contato."""
import os

import pytest

from state import State


@pytest.fixture
def estado(tmp_path):
    return State(str(tmp_path / "state.json"))


def test_detecta_reinicio_do_contador_do_leitor(estado):
    """Leitor formatado: access_logs.id volta a contar do 1.

    Sem detectar, o gateway compara "id > cursor" para sempre e nunca mais envia
    passagem nenhuma — em silencio, que e o pior do bug.
    """
    estado.set_last_event_id("1", 48312)
    assert estado.detectar_reinicio_contador("1", 3) is True
    assert estado.last_event_id("1") == 0


def test_evento_maior_que_o_cursor_nao_e_reinicio(estado):
    estado.set_last_event_id("1", 100)
    assert estado.detectar_reinicio_contador("1", 101) is False
    assert estado.last_event_id("1") == 100


def test_evento_igual_ao_cursor_e_a_sentinela_nao_e_reinicio(estado):
    """O `desde_id` e inclusivo: o ultimo log processado volta no lote."""
    estado.set_last_event_id("1", 100)
    assert estado.detectar_reinicio_contador("1", 100) is False
    assert estado.last_event_id("1") == 100


def test_primeira_execucao_nao_e_reinicio(estado):
    assert estado.detectar_reinicio_contador("novo", 5) is False


def test_reinicio_e_por_equipamento(estado):
    estado.set_last_event_id("1", 500)
    estado.set_last_event_id("2", 500)
    estado.detectar_reinicio_contador("1", 2)
    assert estado.last_event_id("1") == 0
    assert estado.last_event_id("2") == 500


def test_persiste_entre_partidas(tmp_path):
    caminho = str(tmp_path / "state.json")
    primeiro = State(caminho)
    primeiro.set_last_event_id("1", 77)
    primeiro.concluir_carga_inicial("1")
    primeiro.salvar()

    segundo = State(caminho)
    assert segundo.last_event_id("1") == 77
    assert segundo.em_carga_inicial("1") is False
    assert segundo.em_carga_inicial("2") is True


def test_state_corrompido_nao_derruba_o_gateway(tmp_path):
    caminho = tmp_path / "state.json"
    caminho.write_text("{ isto nao e json", encoding="utf-8")
    estado = State(str(caminho))
    assert estado.last_event_id("1") == 0


def test_gravacao_nao_deixa_arquivo_temporario(tmp_path):
    caminho = str(tmp_path / "state.json")
    estado = State(caminho)
    estado.set_last_event_id("1", 1)
    estado.salvar()
    assert os.path.exists(caminho)
    assert not os.path.exists(caminho + ".tmp")


def test_varias_rotinas_gravando_ao_mesmo_tempo(tmp_path):
    """Seis leitores gravam o mesmo arquivo: nenhum cursor pode se perder."""
    import threading

    caminho = str(tmp_path / "state.json")
    estado = State(caminho)

    def gravar(device):
        for n in range(1, 41):
            estado.set_last_event_id(device, n)
            estado.salvar()

    threads = [threading.Thread(target=gravar, args=(str(d),)) for d in range(6)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    relido = State(caminho)
    assert [relido.last_event_id(str(d)) for d in range(6)] == [40] * 6
