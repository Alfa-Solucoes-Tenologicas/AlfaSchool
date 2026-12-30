"""Prepara a foto do jeito que o leitor Control iD aceita (regras do AlfaControl).

A foto do cadastro vem de celular: deitada, com transparencia, grande demais. O
leitor recebe sempre um JPEG 240x320 sem distorcao. Quando ele responde que o
rosto esta longe, manda junto onde o achou; recortamos ali e tentamos de novo,
em vez de devolver o problema para a secretaria.
"""
import io
from typing import Any, Dict

from PIL import Image, ImageOps

LARGURA, ALTURA = 240, 320
# O recorte sai de uma copia maior: ampliar a de 240x320 borraria o rosto e o
# leitor recusaria por falta de nitidez.
FATOR = 4


def abrir(binario: bytes) -> Image.Image:
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(binario)))
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        fundo = Image.new("RGB", img.size, (255, 255, 255))
        fundo.paste(img, mask=img.split()[-1])
        return fundo
    return img.convert("RGB")


def _encaixar(img: Image.Image, largura: int, altura: int) -> Image.Image:
    escala = min(largura / img.width, altura / img.height)
    novo = img.resize((max(1, int(img.width * escala)), max(1, int(img.height * escala))),
                      Image.Resampling.LANCZOS)
    tela = Image.new("RGB", (largura, altura), (255, 255, 255))
    tela.paste(novo, ((largura - novo.width) // 2, (altura - novo.height) // 2))
    return tela


def _jpeg(img: Image.Image) -> bytes:
    saida = io.BytesIO()
    img.save(saida, format="JPEG", quality=90)
    return saida.getvalue()


def ajustar(img: Image.Image) -> bytes:
    return _jpeg(_encaixar(img, LARGURA, ALTURA))


def aproximar(img: Image.Image, scores: Dict[str, Any]) -> bytes:
    """Recorta em volta do rosto que o leitor encontrou na imagem 240x320."""
    bw = max(1, scores["bounds_width"])
    bh = max(1, scores.get("bounds_height") or bw)
    if "bounds_x" in scores and "bounds_y" in scores:
        cx = scores["bounds_x"] + bw / 2
        cy = scores["bounds_y"] + bh / 2
    else:
        cx = LARGURA / 2 + scores.get("horizontal_center_offset", 0)
        cy = ALTURA / 2 + scores.get("vertical_center_offset", 0)

    # Rosto com metade da altura e ao menos 36% da largura (o leitor pede 35%).
    zoom = max(ALTURA * 0.50 / bh, LARGURA * 0.36 / bw, 1.0)
    cw, ch = LARGURA / zoom, ALTURA / zoom
    topo = max(0.0, min(cy - bh / 2 - ch * 0.20, ALTURA - ch))
    esquerda = max(0.0, min(cx - cw / 2, LARGURA - cw))

    grande = _encaixar(img, LARGURA * FATOR, ALTURA * FATOR)
    caixa = tuple(int(v * FATOR) for v in (esquerda, topo, esquerda + cw, topo + ch))
    return _jpeg(grande.crop(caixa).resize((LARGURA, ALTURA), Image.Resampling.LANCZOS))
