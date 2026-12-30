"""Estado local do gateway (state.json), por equipamento.

Guarda ate onde ja lemos o historico de cada leitor: sem isso, um reinicio do
gateway reimportaria todo o access_logs do equipamento. O que falta gravar ou
tirar de cada leitor NAO mora aqui: quem sabe e o backend, leitor por leitor.

O arquivo e gravado de forma atomica (tmp + os.replace): queda de energia no meio
da gravacao nao pode deixar um state.json truncado, que faria o gateway comecar
do zero.
"""
import json
import logging
import os
import threading
from typing import Any, Dict

logger = logging.getLogger(__name__)


class State:
    def __init__(self, caminho: str):
        self.caminho = caminho
        self._lock = threading.RLock()
        self._dados: Dict[str, Any] = {"devices": {}}
        self._carregar()

    # ─── persistencia ─────────────────────────────────────────────────────────

    def _carregar(self) -> None:
        if not os.path.exists(self.caminho):
            return
        try:
            with open(self.caminho, "r", encoding="utf-8") as fh:
                dados = json.load(fh)
            if isinstance(dados, dict):
                self._dados["devices"] = dados.get("devices") or {}
        except Exception as e:
            # State corrompido nao pode impedir o gateway de subir: sem ele o
            # leitor e reimportado, o que e chato, mas nao perde passagem nenhuma
            # (o backend deduplica pelo par dispositivo + id do log).
            logger.warning(f"state.json ilegivel ({e}) — comecando com estado vazio.")

    def salvar(self) -> None:
        # Um por vez: ha uma rotina por leitor e todas gravam o mesmo arquivo.
        with self._lock:
            self._gravar(json.dumps(self._dados, ensure_ascii=False, indent=2))

    def _gravar(self, copia: str) -> None:
        try:
            pasta = os.path.dirname(os.path.abspath(self.caminho))
            if pasta:
                os.makedirs(pasta, exist_ok=True)
            temporario = self.caminho + ".tmp"
            with open(temporario, "w", encoding="utf-8") as fh:
                fh.write(copia)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(temporario, self.caminho)   # atomico no POSIX e no Windows
        except Exception as e:
            logger.warning(f"Falha ao gravar {self.caminho}: {e}")

    def _device(self, device_id: str) -> Dict[str, Any]:
        with self._lock:
            devices = self._dados.setdefault("devices", {})
            return devices.setdefault(str(device_id), {"last_event_id": 0, "carga_inicial": True})

    # ─── cursor de eventos ────────────────────────────────────────────────────

    def last_event_id(self, device_id: str) -> int:
        return int(self._device(device_id).get("last_event_id", 0) or 0)

    def set_last_event_id(self, device_id: str, event_id: int) -> None:
        with self._lock:
            self._device(device_id)["last_event_id"] = int(event_id)

    def detectar_reinicio_contador(self, device_id: str, event_id: int) -> bool:
        """BUG CLASSICO: o contador de eventos do leitor reinicia.

        Quando o equipamento e formatado, tem o historico limpo ou troca de
        firmware, `access_logs.id` volta a contar do 1. O cursor guardado aqui
        continua em, digamos, 48.312 — e a partir dai TODO evento novo chega com
        id menor que o cursor. O gateway que so aceita "id > cursor" simplesmente
        para de enviar passagem, para sempre, em silencio: o leitor funciona, o
        log nao acusa erro, e ninguem descobre ate alguem reclamar que a lista de
        presenca esta vazia ha uma semana.

        A regra aqui: id MENOR que o ultimo visto = o historico foi limpo. Zera o
        cursor e reimporta. Reenvio nao e problema — o ext_id leva o epoch do
        acesso junto do id do log, entao a fila nao colide, e o backend deduplica.

        Devolve True quando detectou e zerou.
        """
        atual = self.last_event_id(device_id)
        if atual > 0 and int(event_id) < atual:
            logger.warning(
                f"Equipamento {device_id}: contador de eventos reiniciado "
                f"(chegou id {event_id}, cursor estava em {atual}). "
                "O historico do leitor foi limpo — reimportando do inicio."
            )
            self.set_last_event_id(device_id, 0)
            self.salvar()
            return True
        return False

    def em_carga_inicial(self, device_id: str) -> bool:
        """True ate alcancar o presente num leitor que nunca lemos antes."""
        return bool(self._device(device_id).get("carga_inicial", False))

    def concluir_carga_inicial(self, device_id: str) -> None:
        with self._lock:
            self._device(device_id)["carga_inicial"] = False
