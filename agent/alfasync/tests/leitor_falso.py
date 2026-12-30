"""Leitor Control iD de mentira, por HTTP, conforme a documentacao oficial.

Serve aos testes e a homologacao com varios leitores sem equipamento. Reproduz as
armadilhas que custaram caro: 400 em cadastro repetido, foto recusada com HTTP
200, porta com SecBox que responde OK a `door` sem abrir, limit antes da ordem.

Avulso: python leitor_falso.py 9101 9102 ... (controle em /_teste, ver Leitor.ajustar)
"""
import calendar
import io
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from PIL import Image


class Leitor:
    def __init__(self, porta=0, senha="admin"):
        self.senha = senha
        self.lock = threading.RLock()
        self.sessoes = 0
        self.valida = None
        self.formatar()
        self.sec_boxs = []
        self.relogio = None
        self.aberturas = []          # so o que de fato moveu a fechadura
        self.mudo = False
        self.recusar_porta = False
        self.atraso_usuario = 0      # quantas fotos dizem "User does not exist"
        self.fotos_recebidas = []
        leitor = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def do_POST(self):
                corpo = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                url = urlparse(self.path)
                if leitor.mudo and url.path != "/_teste":
                    self.close_connection = True
                    self.connection.close()
                    return
                with leitor.lock:
                    status, resposta = leitor.responder(url.path, parse_qs(url.query), corpo)
                dados = json.dumps(resposta).encode() if resposta is not None else b""
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(dados)))
                self.end_headers()
                self.wfile.write(dados)

            do_GET = do_POST

        self.servidor = ThreadingHTTPServer(("0.0.0.0", porta), Handler)
        self.servidor.daemon_threads = True
        self.porta = self.servidor.server_address[1]
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()

    def formatar(self):
        self.users, self.grupos, self.rostos, self.logs = {}, set(), {}, []

    def passar(self, user_id, evento=7, quando=None):
        """`time` e o relogio de parede empacotado como UTC, como no firmware."""
        if quando is None:
            quando = calendar.timegm(time.gmtime(time.time() - 3 * 3600))
        with self.lock:
            self.logs.append({"id": len(self.logs) + 1, "user_id": user_id, "time": quando,
                              "event": evento, "device_id": 1})

    def ajustar(self, d):
        for chave in ("mudo", "senha", "sec_boxs", "recusar_porta", "atraso_usuario"):
            if chave in d:
                setattr(self, chave, d[chave])
        if d.get("formatar"):
            self.formatar()
        if "senha" in d:
            self.valida = None
        if "gravar_direto" in d:
            self.users[d["gravar_direto"]] = {"id": d["gravar_direto"], "name": "x", "registration": ""}
        for p in d.get("passar", []):
            self.passar(**p)
        return {"users": list(self.users.values()), "grupos": sorted(self.grupos),
                "rostos": sorted(self.rostos), "aberturas": self.aberturas,
                "relogio": self.relogio, "logs": len(self.logs)}

    def responder(self, rota, query, corpo):
        if rota == "/_teste":
            return 200, self.ajustar(json.loads(corpo or b"{}"))
        if rota == "/login.fcgi":
            d = json.loads(corpo)
            if d.get("password") != self.senha:
                return 401, {"error": "Invalid login"}
            self.sessoes += 1
            self.valida = f"s{self.sessoes}"
            return 200, {"session": self.valida}
        if not rota.endswith(".fcgi"):
            return 200, {}
        if query.get("session", [None])[0] != self.valida:
            return 401, {"error": "Invalid session"}
        if rota == "/user_set_image.fcgi":
            return self._foto(int(query["user_id"][0]), corpo)
        d = json.loads(corpo or b"{}")
        return getattr(self, rota[1:-5])(d)

    def load_objects(self, d):
        linhas = {"users": list(self.users.values()), "access_logs": self.logs,
                  "sec_boxs": self.sec_boxs}.get(d["object"])
        if linhas is None:
            return 400, {"error": "Unknown object"}
        filtro = (d.get("where") or {}).get(d["object"], {}).get("id")
        if isinstance(filtro, dict):
            linhas = [x for x in linhas if x["id"] > filtro[">"]]
        inicio = d.get("offset", 0)
        return 200, {d["object"]: linhas[inicio:inicio + d["limit"]] if "limit" in d else linhas}

    def create_objects(self, d):
        for v in d["values"]:
            if d["object"] == "users":
                if v["id"] in self.users:
                    return 400, {"error": "UNIQUE constraint failed: users.id"}
                self.users[v["id"]] = v
            else:
                par = (v["user_id"], v["group_id"])
                if par in self.grupos:
                    return 400, {"error": "UNIQUE constraint failed: user_groups"}
                self.grupos.add(par)
        return 200, {"ids": [1]}

    def modify_objects(self, d):
        alvo = self.users.get(d["where"]["users"]["id"])
        if alvo:
            alvo.update(d["values"])
        return 200, {"changes": int(bool(alvo))}

    def destroy_objects(self, d):
        w = d["where"][d["object"]]
        if d["object"] == "users":
            return 200, {"changes": int(self.users.pop(w["id"], None) is not None)}
        antes = len(self.grupos)
        self.grupos = {g for g in self.grupos if g[0] != w["user_id"]}
        return 200, {"changes": antes - len(self.grupos)}

    def user_destroy_image(self, d):
        self.rostos.pop(d["user_id"], None)
        return 200, None

    def set_system_time(self, d):
        self.relogio = d
        return 200, None

    def execute_actions(self, d):
        a = d["actions"][0]
        if self.recusar_porta:
            return 200, {"actions": [{"action": a["action"], "status": "denied"}]}
        ativa = any(s.get("enabled") for s in self.sec_boxs)
        if a["action"] == "sec_box" or (a["action"] == "door" and not ativa) or a["action"] == "catra":
            self.aberturas.append(a)
        return 200, None

    def _foto(self, uid, jpeg):
        self.fotos_recebidas.append(jpeg)
        if uid not in self.users:
            return 400, {"error": "User does not exist"}
        if self.atraso_usuario > 0:
            self.atraso_usuario -= 1
            return 400, {"error": "User does not exist"}
        img = Image.open(io.BytesIO(jpeg))
        if img.size != (240, 320) or img.mode != "RGB":
            return 400, {"error": f"tamanho {img.size}"}
        # "Rosto" = mancha preta. Sem mancha: nao detectado; estreita: distante.
        caixa = img.convert("L").point(lambda v: 255 if v < 60 else 0).getbbox()
        if caixa is None:
            return 200, {"user_id": uid, "success": False,
                         "errors": [{"code": 2, "message": "Face not detected"}]}
        x0, y0, x1, y1 = caixa
        if x1 - x0 < 60:
            return 200, {"user_id": uid, "success": False,
                         "scores": {"bounds_width": x1 - x0},
                         "errors": [{"code": 5, "message": "Face too distant"}]}
        self.rostos[uid] = len(jpeg)
        return 200, {"user_id": uid, "success": True, "scores": {"bounds_width": x1 - x0}}


def foto(largura_rosto=300, tamanho=(600, 800), modo="RGB", formato="JPEG", exif=None):
    img = Image.new(modo, tamanho, (255, 255, 255, 255)[:len(modo)])
    if largura_rosto:
        w, h = tamanho
        lado = largura_rosto // 2
        img.paste((0, 0, 0, 255)[:len(modo)],
                  (w // 2 - lado, h // 2 - lado, w // 2 + lado, h // 2 + lado))
    saida = io.BytesIO()
    img.save(saida, format=formato, **({"exif": exif} if exif else {}))
    return saida.getvalue()


if __name__ == "__main__":
    for p in sys.argv[1:]:
        Leitor(int(p))
        print("leitor falso na porta", p, flush=True)
    threading.Event().wait()
