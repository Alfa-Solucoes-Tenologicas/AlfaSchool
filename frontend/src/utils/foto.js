const LADO_MAX = 1000;

/**
 * Lê a foto escolhida e devolve um JPEG de no máximo 1000px, em data-URI.
 *
 * A foto do celular tem 4 a 12 MB; em base64 ela passava do limite do servidor
 * e o cadastro inteiro falhava com um erro que não falava de foto.
 */
export async function lerFoto(arquivo) {
  if (!arquivo?.type?.startsWith("image/")) {
    throw new Error("Escolha um arquivo de imagem (JPG ou PNG).");
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new Error("Não foi possível abrir esta imagem. Use JPG ou PNG."));
      i.src = url;
    });
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement("canvas");
    tela.width = Math.round(img.naturalWidth * escala);
    tela.height = Math.round(img.naturalHeight * escala);
    const ctx = tela.getContext("2d");
    // PNG transparente viraria fundo preto em JPEG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    return tela.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
