import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { lerFoto } from "../../utils/foto";
import { FotoPessoa } from "./FotoPessoa";

/**
 * Foto por arquivo ou pela câmera. Nada é enviado aqui: o componente só
 * devolve a imagem reduzida (data-URI) para o formulário.
 *
 * `foto` é o que mostrar agora (data-URI nova ou a URL já gravada).
 * `onRemover` é opcional; sem ele o botão de remover não aparece.
 */
export function CampoFoto({ id, foto, nome, onFoto, onRemover, disabled = false }) {
  const [erro, setErro] = useState("");
  const [camera, setCamera] = useState(false);

  const escolher = async (e) => {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setErro("");
    try {
      onFoto(await lerFoto(arquivo));
    } catch (err) {
      setErro(err.message);
    }
  };

  const falhou = useCallback((mensagem) => {
    setErro(mensagem);
    setCamera(false);
  }, []);

  if (camera) {
    return (
      <CapturaCamera
        onCancelar={() => setCamera(false)}
        onErro={falhou}
        onFoto={(f) => {
          setErro("");
          setCamera(false);
          onFoto(f);
        }}
      />
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}>
        <FotoPessoa foto={foto || null} nome={nome} size={72} />
        <input
          id={id}
          type="file"
          accept="image/*"
          className="form-input"
          style={{ flex: "1 1 200px", minWidth: 0 }}
          onChange={escolher}
          disabled={disabled}
        />
        {navigator.mediaDevices?.getUserMedia && (
          <button type="button" className="btn btn-secondary" onClick={() => { setErro(""); setCamera(true); }} disabled={disabled}>
            <Icon name="ScanFace" size={14} /> Usar câmera
          </button>
        )}
        {foto && onRemover && (
          <button type="button" className="btn btn-ghost text-danger" onClick={onRemover} disabled={disabled}>
            <Icon name="Trash" size={13} /> Remover foto
          </button>
        )}
      </div>
      {erro && <span className="form-error">{erro}</span>}
    </div>
  );
}

function CapturaCamera({ onFoto, onCancelar, onErro }) {
  const videoRef = useRef(null);
  const [pronta, setPronta] = useState(false);

  useEffect(() => {
    let fluxo = null;
    let ativo = true;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1000 } } })
      .then((s) => {
        if (!ativo) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        fluxo = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => ativo && onErro("Não foi possível abrir a câmera. Libere o acesso no navegador ou envie um arquivo."));
    // A luz da câmera não pode ficar acesa depois que a janela fecha.
    return () => {
      ativo = false;
      fluxo?.getTracks().forEach((t) => t.stop());
    };
  }, [onErro]);

  const capturar = () => {
    const v = videoRef.current;
    const tela = document.createElement("canvas");
    tela.width = v.videoWidth;
    tela.height = v.videoHeight;
    tela.getContext("2d").drawImage(v, 0, 0);
    onFoto(tela.toDataURL("image/jpeg", 0.85));
  };

  return (
    <div>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onLoadedMetadata={() => setPronta(true)}
        style={{ width: "100%", maxWidth: 420, borderRadius: "var(--radius-md)", background: "var(--color-bg-3)" }}
      />
      <div className="flex gap-2 mt-2">
        <button type="button" className="btn btn-brand" onClick={capturar} disabled={!pronta}>
          <Icon name="ScanFace" size={14} /> Capturar
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancelar}>Voltar</button>
      </div>
    </div>
  );
}
