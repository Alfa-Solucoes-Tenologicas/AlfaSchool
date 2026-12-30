"""Traducao leitor → backend: evento, equipamentos e tarefas."""
from agent import (mesclar_dispositivos, montar_evento, montar_ext_id, parametros_da_tarefa,
                   tem_id_do_backend)

LOCAL = {"id": "7", "nome": "local", "host": "192.168.0.10", "port": 80,
         "username": "admin", "password": "senha-do-leitor", "modelo": "x", "ativo": True}


def test_evento_vai_com_os_nomes_do_backend_e_valores_crus():
    payload = montar_evento({"id": "7"}, {"id": 42, "user_id": 1001, "time": 1789715103, "event": 7})
    assert payload.pop("raw").startswith("{")
    assert payload == {"dispositivoId": "7", "deviceLogId": 42, "deviceUserId": 1001,
                       "time": 1789715103, "event": 7}


def test_rosto_nao_reconhecido_vai_sem_pessoa():
    assert montar_evento({"id": "7"}, {"id": 9, "user_id": 0, "time": 1, "event": 3})["deviceUserId"] is None


def test_ext_id_inclui_o_epoch():
    """Depois de um format do leitor os ids reiniciam; o epoch evita colisao."""
    assert montar_ext_id("7", 1, 1700000000) != montar_ext_id("7", 1, 1800000000)


def test_backend_manda_na_lista_e_config_completa_a_senha():
    lista = mesclar_dispositivos([LOCAL], [{"id": 7, "nome": "PORTARIA", "ip": "192.168.0.10"}])
    assert len(lista) == 1
    assert lista[0]["nome"] == "PORTARIA"
    assert lista[0]["password"] == "senha-do-leitor"


def test_config_casa_pelo_ip_quando_o_id_nao_foi_preenchido():
    local = dict(LOCAL, id="ID-DO-EQUIPAMENTO-NA-TELA")
    lista = mesclar_dispositivos([local], [{"id": "uuid-1", "nome": "PORTARIA", "ip": "192.168.0.10"}])
    assert lista[0]["id"] == "uuid-1" and lista[0]["password"] == "senha-do-leitor"


def test_leitor_que_o_backend_nao_conhece_fica_de_fora():
    """Sem cadastro la, toda passagem dele seria recusada e descartada."""
    assert mesclar_dispositivos([LOCAL], []) == []
    assert tem_id_do_backend(LOCAL) is False
    assert tem_id_do_backend({"id": "0b0e0d5c-6a55-4b7e-9f3c-2f6f8c1b1a11"}) is True


def test_equipamento_do_backend_sem_ip_e_ignorado():
    assert mesclar_dispositivos([], [{"id": 99, "nome": "SEM IP"}]) == []


def test_parametros_da_tarefa():
    assert parametros_da_tarefa({"parametros": '{"action": "door"}'}) == {"action": "door"}
    assert parametros_da_tarefa({"parametros": "lixo"}) == {}
    assert parametros_da_tarefa({}) == {}
