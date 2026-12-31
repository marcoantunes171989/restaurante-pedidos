import { useState, useRef, useEffect, useCallback } from "react";
import {
  abrirCameraFrontal,
  ALTURA_DO_VISOR_PX,
  barraDeMensagem,
  bordaDoModal,
  comandaValida,
  completarComanda,
  ESPERA_APOS_LER_COMANDA_MS,
  ESPERA_APOS_LER_LOGIN_MS,
  FONTE_DO_MODAL,
  liberarCamera,
  mensagemDeComandaDeOutraLoja,
  orientacaoParaErroDeCamera,
  prefixoDaComanda,
  qrDeLogin,
  TEXTOS,
} from "./qrscanner/leituraQR";
import {
  Cabecalho,
  DigitacaoManual,
  Mira,
  PainelDeEstado,
  Rodape,
} from "./qrscanner/PecasScanner";

// Motivo da recusa da comanda digitada à mão, ou "" quando ela pode seguir.
function recusaDaComandaDigitada(texto, prefixoLoja, lojaNome) {
  if (!comandaValida(texto)) return "Não reconhecemos esse código. Digite só o número da comanda, por exemplo 1.";
  if (prefixoDaComanda(texto) !== String(prefixoLoja).toUpperCase()) return mensagemDeComandaDeOutraLoja(texto, prefixoLoja, lojaNome);
  return "";
}

// Desenha o quadro atual do vídeo no canvas e devolve o texto do QR achado (ou null).
function lerQRDoQuadro(video, canvas, desenho, decodificar) {
  const { videoWidth: largura, videoHeight: altura } = video;
  canvas.width = largura;
  canvas.height = altura;
  desenho.drawImage(video, 0, 0, canvas.width, canvas.height);
  const pixels = desenho.getImageData(0, 0, canvas.width, canvas.height);
  const achado = decodificar(pixels.data, pixels.width, pixels.height, { inversionAttempts: "dontInvert" });
  return achado?.data ? achado.data.trim() : null;
}

// Estado e efeitos do leitor: câmera, leitura de quadros e digitação manual.
function useLeitorDeQR({ onSucesso, onCancelar, prefixoLoja, lojaNome, ehLogin, videoRef, canvasRef }) {
  const quadroRef = useRef(null);
  const streamRef = useRef(null);
  const [status, setStatus] = useState(() => "iniciando");
  const [mensagem, setMensagem] = useState(TEXTOS.iniciando);
  const [codigo, setCodigo] = useState(() => "");
  const [numeroTentativa, setNumeroTentativa] = useState(() => 0);
  const [manual, setManual] = useState("");
  const [erroManual, setErroManual] = useState("");

  // A comanda carrega o prefixo da loja antes do hífen; comanda de outra loja é recusada.
  const daLojaAtual = (c) => prefixoDaComanda(c) === String(prefixoLoja).toUpperCase();
  const avisoOutraLoja = (c) => mensagemDeComandaDeOutraLoja(c, prefixoLoja, lojaNome);

  // Interrompe a leitura e libera a câmera.
  const encerrar = useCallback(() => {
    if (quadroRef.current) {
      cancelAnimationFrame(quadroRef.current);
      quadroRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((faixa) => {
        try { faixa.stop(); } catch { /* stop() pode falhar se a faixa já foi encerrada */ }
      });
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [videoRef]);

  const fechar = useCallback(() => {
    encerrar();
    onCancelar();
  }, [encerrar, onCancelar]);

  const mostrarErro = (texto) => {
    setStatus("erro");
    setMensagem(texto);
  };

  // Confirma a comanda digitada à mão (sem câmera).
  const confirmarManual = useCallback(() => {
    const texto = completarComanda(manual, prefixoLoja);
    const recusa = recusaDaComandaDigitada(texto, prefixoLoja, lojaNome);
    if (recusa) {
      setErroManual(recusa);
      return;
    }
    setErroManual("");
    encerrar();
    onSucesso(texto);
  }, [manual, prefixoLoja, lojaNome, onSucesso, encerrar]);

  // Modo login: só aceita o QR de login e rejeita QR de comanda.
  function lerModoLogin(bruto) {
    if (qrDeLogin(bruto)) {
      setCodigo("Acesso");
      setStatus("sucesso");
      setMensagem(TEXTOS.loginLido);
      encerrar();
      setTimeout(() => onSucesso(bruto), ESPERA_APOS_LER_LOGIN_MS);
      return true;
    }
    if (comandaValida(bruto.toUpperCase())) {
      mostrarErro(TEXTOS.qrDeComandaNoLogin);
      encerrar();
      return true;
    }
    return false; // QR não reconhecido: continua tentando
  }

  function lerModoComanda(bruto) {
    const texto = bruto.toUpperCase();
    if (!comandaValida(texto)) return false;
    setCodigo(texto);
    if (!daLojaAtual(texto)) {
      mostrarErro(avisoOutraLoja(texto));
      encerrar();
      return true;
    }
    setMensagem(TEXTOS.comandaLida);
    setStatus("sucesso");
    encerrar();
    setTimeout(() => onSucesso(texto), ESPERA_APOS_LER_COMANDA_MS);
    return true;
  }

  // Reage a um QR decodificado. Devolve true quando a leitura deve parar.
  const tratarLeitura = (bruto) => (ehLogin ? lerModoLogin(bruto) : lerModoComanda(bruto));

  // Lê os quadros do vídeo com o jsQR (baixado só quando a câmera é usada).
  function comecarALer(video, canvas) {
    const desenho = canvas.getContext("2d", { willReadFrequently: true });
    let decodificar = null;
    import("jsqr")
      .then((modulo) => { decodificar = modulo.default; })
      .catch(() => mostrarErro(TEXTOS.leitorFalhou));

    function lerQuadro() {
      if (decodificar && video.readyState === video.HAVE_ENOUGH_DATA) {
        const lido = lerQRDoQuadro(video, canvas, desenho, decodificar);
        if (lido !== null && tratarLeitura(lido)) return;
      }
      quadroRef.current = requestAnimationFrame(lerQuadro);
    }

    quadroRef.current = requestAnimationFrame(lerQuadro);
  }

  // Abre a câmera (de novo a cada "Tentar novamente").
  useEffect(() => {
    let interrompido = false;

    async function abrir() {
      setMensagem(TEXTOS.solicitando);
      setStatus("iniciando");

      const { stream, erro } = await abrirCameraFrontal();

      if (interrompido) {
        liberarCamera(stream);
        return;
      }
      if (!stream) return void mostrarErro(orientacaoParaErroDeCamera(erro));

      streamRef.current = stream;

      if (!videoRef.current || !canvasRef.current) {
        liberarCamera(stream);
        return;
      }

      const elementoVideo = videoRef.current;
      elementoVideo.srcObject = stream;
      elementoVideo.onloadedmetadata = () => {
        if (interrompido) return;
        elementoVideo.play().then(() => {
          if (interrompido) return;
          setMensagem(ehLogin ? TEXTOS.apontarLogin : TEXTOS.apontarComanda);
          setStatus("lendo");
          comecarALer(elementoVideo, canvasRef.current);
        }).catch((falha) => {
          mostrarErro("Erro ao iniciar o vídeo: " + falha.message);
        });
      };
    }

    abrir();
    return () => {
      interrompido = true;
      encerrar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a câmera só reabre em nova tentativa; as funções do leitor são recriadas a cada render e reabririam a câmera
  }, [numeroTentativa]);

  return {
    status, mensagem, codigo, manual, setManual, erroManual,
    fechar, confirmarManual, tentarDeNovo: () => setNumeroTentativa((n) => n + 1),
  };
}

export function QRScannerModal({ onSucesso, onCancelar, prefixoLoja = "CMD", lojaNome = "", modo = "comanda" }) {
  const ehLogin = modo === "login";
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const leitor = useLeitorDeQR({ onSucesso, onCancelar, prefixoLoja, lojaNome, ehLogin, videoRef, canvasRef });
  const { status, mensagem } = leitor;
  const lendo = status === "lendo";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(1,46,70,0.45)] p-4" style={{ fontFamily: FONTE_DO_MODAL }}>
      <div className={`w-full max-w-sm overflow-hidden rounded-xl border transition-colors ${bordaDoModal(status)}`}>
        <Cabecalho ehLogin={ehLogin} aoFechar={leitor.fechar} />

        {/* O vídeo fica sempre no DOM para o ref funcionar. */}
        <div className="relative bg-black overflow-hidden" style={{ height: ALTURA_DO_VISOR_PX }}>
          <video
            autoPlay={true}
            className={"h-full w-full object-cover"}
            muted={true}
            playsInline={true}
            ref={videoRef}
            style={{ display: lendo ? "block" : "none" }}
          />
          {/* Canvas escondido: é nele que cada quadro é analisado */}
          <canvas className="hidden" ref={canvasRef} />

          {lendo ? (
            <Mira />
          ) : (
            <PainelDeEstado
              status={status}
              mensagem={mensagem}
              ehLogin={ehLogin}
              codigo={leitor.codigo}
              aoTentarDeNovo={leitor.tentarDeNovo}
              aoFechar={leitor.fechar}
            />
          )}
        </div>

        {/* No erro, o painel acima já mostra a mensagem inteira. */}
        {status !== "erro" && (
          <div className={`px-5 py-3 text-center text-sm font-semibold transition-all
            ${barraDeMensagem(status)}`}>
            {lendo ? mensagem : mensagem.split("\n")[0]}
          </div>
        )}

        {/* Digitação manual só no modo comanda: o login usa um payload codificado. */}
        {!ehLogin && (
          <DigitacaoManual
            valor={leitor.manual}
            erro={leitor.erroManual}
            aoDigitar={leitor.setManual}
            aoConfirmar={leitor.confirmarManual}
          />
        )}

        <Rodape ehLogin={ehLogin} prefixoLoja={prefixoLoja} lendo={lendo} />
      </div>
    </div>
  );
}
