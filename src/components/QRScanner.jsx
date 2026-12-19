import { useEffect, useRef, useState, useCallback } from "react";

// ── Validações de código lido ─────────────────────────────────
// Comanda: 1 a 5 letras + hífen + 4 a 8 números (ex.: CMD-000001).
const PADRAO_COMANDA = /^[A-Z]{1,5}-\d{4,8}$/;
// PPLOGIN2 = login por usuário (só o usuário, sem senha); PPLOGIN1 = formato antigo.
const PREFIXOS_QR_LOGIN = ["PPLOGIN2:", "PPLOGIN1:"];

const validarComanda = (codigo) => PADRAO_COMANDA.test(String(codigo || "").trim().toUpperCase());

const ehLoginQR = (texto) => {
  const limpo = String(texto || "").trim();
  return PREFIXOS_QR_LOGIN.some((prefixo) => limpo.startsWith(prefixo));
};

// ── Constantes ────────────────────────────────────────────────
const ATRASO_SUCESSO_COMANDA_MS = 900;
const ATRASO_SUCESSO_LOGIN_MS = 700;
const ALTURA_VISOR_PX = 280;
const FONTE_MODAL = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";

// Ordem de tentativa: câmera frontal exata, frontal preferida, qualquer uma.
const RESTRICOES_DE_CAMERA = [
  { video: { facingMode: { exact: "user" } } },
  { video: { facingMode: "user" } },
  { video: true },
];

const MSG = {
  iniciando: "Iniciando câmera...",
  solicitando: "Solicitando acesso à câmera...",
  leitorFalhou: "Não foi possível iniciar o leitor. Confira a conexão e tente de novo.",
  loginLido: "QR de login lido com sucesso!",
  comandaLida: "Comanda lida com sucesso!",
  qrDeComandaNoLogin: "Este é um QR de comanda de pedido — não serve para login. Use o QR de login gerado em Usuário × Acesso.",
  apontarLogin: "Aponte a câmera para o seu QR Code de login",
  apontarComanda: "Aponte a câmera para o QR Code da comanda",
  permissaoNegada: "Permissão de câmera negada.\n\nClique no ícone de câmera na barra de endereços e permita o acesso.",
  semCamera: "Nenhuma câmera encontrada neste dispositivo.",
  cameraEmUso: "A câmera está sendo usada por outro aplicativo.\n\nFeche outros programas que usem a câmera e tente novamente.",
};

/** Traduz o erro do getUserMedia em uma orientação para o operador. */
function mensagemDeErroDaCamera(erro) {
  const nome = erro?.name;
  if (nome === "NotAllowedError" || nome === "PermissionDeniedError") return MSG.permissaoNegada;
  if (nome === "NotFoundError") return MSG.semCamera;
  if (nome === "NotReadableError" || erro?.message?.includes("Could not start")) return MSG.cameraEmUso;
  return `Não foi possível acessar a câmera.\n\n${erro?.message || "Erro desconhecido"}`;
}

// Tenta cada restrição até uma funcionar; devolve o stream ou o último erro.
async function abrirCamera() {
  let ultimoErro = null;
  for (const restricoes of RESTRICOES_DE_CAMERA) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(restricoes);
      return { stream, erro: null };
    } catch (err) {
      ultimoErro = err;
    }
  }
  return { stream: null, erro: ultimoErro };
}

const pararFaixas = (stream) => stream?.getTracks().forEach((faixa) => faixa.stop());

// ── Peças visuais ─────────────────────────────────────────────
const CLASSE_BORDA_POR_STATUS = {
  sucesso: "border-emerald-500/40 bg-emerald-500/5",
  erro: "border-red-500/40 bg-red-500/5",
};
const CLASSE_BORDA_PADRAO = "border-gold-400/20 bg-black";

const CLASSE_BARRA_POR_STATUS = {
  sucesso: "text-emerald-300 bg-emerald-500/10",
  erro: "text-red-300 bg-red-500/10",
  lendo: "text-gold-300 bg-gold-400/5",
};
const CLASSE_BARRA_PADRAO = "text-slate-400";

const CANTOS_DA_MIRA = [
  "absolute left-0 top-0 h-7 w-7 border-l-4 border-t-4 border-gold-400 rounded-tl-xl",
  "absolute right-0 top-0 h-7 w-7 border-r-4 border-t-4 border-gold-400 rounded-tr-xl",
  "absolute left-0 bottom-0 h-7 w-7 border-l-4 border-b-4 border-gold-400 rounded-bl-xl",
  "absolute right-0 bottom-0 h-7 w-7 border-r-4 border-b-4 border-gold-400 rounded-br-xl",
];

function CabecalhoDoScanner({ ehLogin, aoFechar }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-gold-400/15 px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold-400/30 bg-gold-400/10 text-gold-300">
          {ehLogin ? "🔐" : "📷"}
        </span>
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-white">
            {ehLogin ? "Entrar com QR Code" : "Escanear Comanda"}
          </h2>
          <p className="text-xs text-slate-400">
            {ehLogin ? "Aponte para o seu QR Code de login" : "Aponte para o QR Code impresso na comanda"}
          </p>
        </div>
      </div>
      <button
        onClick={aoFechar}
        className="shrink-0 rounded-2xl bg-red-500/15 border border-red-400/30 px-4 py-2.5 text-sm font-semibold text-red-300 hover:bg-red-500/30 transition active:scale-95"
      >
        ✕ Cancelar
      </button>
    </div>
  );
}

function MiraDeLeitura() {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div className="relative h-48 w-48">
        {CANTOS_DA_MIRA.map((classe) => (
          <div key={classe} className={classe} />
        ))}
        <div
          className="absolute left-3 right-3 h-0.5 bg-gold-400/80 shadow shadow-gold-500 rounded-full"
          style={{ animation: "scanLine 2s ease-in-out infinite" }}
        />
      </div>
      <style>{`
                @keyframes scanLine {
                  0%, 100% { top: 15%; }
                  50% { top: 85%; }
                }
              `}</style>
    </div>
  );
}

function PainelDeEstado({ status, mensagem, ehLogin, codigo, aoTentarDeNovo, aoFechar }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-slate-950/90">
      {status === "iniciando" && (
        <>
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-gold-400/30 border-t-gold-400" />
          <p className="text-sm text-slate-300">{mensagem}</p>
        </>
      )}
      {status === "sucesso" && (
        <>
          <span className="text-6xl">✅</span>
          <p className="text-lg font-semibold text-emerald-400">{ehLogin ? "QR de login lido!" : "Comanda lida!"}</p>
          {!ehLogin && <p className="font-mono text-2xl font-semibold text-white tracking-widest">{codigo}</p>}
          <p className="text-xs text-slate-400">{ehLogin ? "Entrando no sistema..." : "Enviando pedido para a cozinha..."}</p>
        </>
      )}
      {status === "erro" && (
        <>
          <span className="text-5xl">⚠️</span>
          <p className="text-sm text-red-300 leading-6 whitespace-pre-line">{mensagem}</p>
          <div className="flex gap-2 mt-1">
            <button
              onClick={aoTentarDeNovo}
              className="rounded-2xl bg-gold-400/15 border border-gold-400/40 px-4 py-2 text-xs font-semibold text-gold-200 hover:bg-gold-400/25 transition"
            >
              🔄 Tentar novamente
            </button>
            <button
              onClick={aoFechar}
              className="rounded-2xl bg-red-500/20 border border-red-400/30 px-4 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30 transition"
            >
              ✕ Fechar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function EntradaManual({ prefixoLoja, manual, erro, aoDigitar, aoConfirmar }) {
  return (
    <div className="border-t border-gold-400/15 px-5 py-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">Ou digite a comanda</p>
      <div className="flex gap-2">
        <input
          value={manual}
          onChange={(e) => aoDigitar(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") aoConfirmar(); }}
          placeholder={`Ex.: ${prefixoLoja}-000001`}
          className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 font-mono text-sm font-semibold tracking-widest text-white outline-none focus:border-gold-400/60 placeholder:text-slate-600"
        />
        <button
          onClick={aoConfirmar}
          className="font-display shrink-0 rounded-2xl bg-gold-400 px-5 py-3 text-sm font-semibold text-blue-950 hover:bg-gold-300 transition active:scale-95"
        >
          Confirmar
        </button>
      </div>
      {erro && <p className="mt-2 text-xs font-semibold text-red-300">{erro}</p>}
    </div>
  );
}

function RodapeDoScanner({ ehLogin, prefixoLoja, lendo }) {
  return (
    <div className="border-t border-gold-400/15 px-5 py-3 flex items-center justify-between">
      <p className="text-xs text-slate-500">
        {ehLogin
          ? <>Leia o <span className="font-semibold text-slate-300">QR de login</span> (gerado em Usuário × Acesso)</>
          : <>Padrão aceito: <span className="font-mono font-semibold text-slate-300">{prefixoLoja}-000001</span></>}
      </p>
      {lendo && (
        <span className="flex items-center gap-1.5 text-xs text-emerald-400">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          Câmera ativa
        </span>
      )}
    </div>
  );
}

// ── Modal principal ───────────────────────────────────────────
export function QRScannerModal({ onSucesso, onCancelar, prefixoLoja = "CMD", lojaNome = "", modo = "comanda" }) {
  const ehLogin = modo === "login";

  // A comanda carrega o prefixo da loja antes do hífen; comanda de outra loja é recusada.
  const prefixoDe = (c) => String(c || "").trim().toUpperCase().split("-")[0];
  const pertenceALoja = (c) => prefixoDe(c) === String(prefixoLoja).toUpperCase();
  const msgDivergencia = (c) =>
    `Comanda inválida! Esta comanda (${prefixoDe(c)}) não pertence à ${lojaNome || "loja atual"} (${prefixoLoja}). Verifique a comanda do estabelecimento atual.`;

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const [status, setStatus] = useState("iniciando");
  const [mensagem, setMensagem] = useState(MSG.iniciando);
  const [codigo, setCodigo] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [manual, setManual] = useState("");
  const [erroManual, setErroManual] = useState("");

  // Interrompe a leitura e libera a câmera.
  const pararTudo = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((faixa) => {
        try { faixa.stop(); } catch { /* stop() pode falhar se a faixa já foi encerrada */ }
      });
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const fechar = useCallback(() => {
    pararTudo();
    onCancelar();
  }, [pararTudo, onCancelar]);

  // Confirma a comanda digitada à mão (sem câmera).
  const confirmarManual = useCallback(() => {
    const texto = String(manual || "").trim().toUpperCase();
    if (!validarComanda(texto)) {
      setErroManual("Formato inválido. Use o padrão LOJA-000001 (ex.: " + prefixoLoja + "-000001).");
      return;
    }
    if (!pertenceALoja(texto)) {
      setErroManual(msgDivergencia(texto));
      return;
    }
    setErroManual("");
    pararTudo();
    onSucesso(texto);
  }, [manual, prefixoLoja, lojaNome, onSucesso]);

  const registrarErro = (texto) => {
    setStatus("erro");
    setMensagem(texto);
  };

  // Reage a um QR decodificado. Devolve true quando a leitura deve parar.
  function tratarLeitura(bruto) {
    if (ehLogin) {
      // Modo login: só aceita o QR de login e rejeita QR de comanda.
      if (ehLoginQR(bruto)) {
        setCodigo("Acesso");
        setStatus("sucesso");
        setMensagem(MSG.loginLido);
        pararTudo();
        setTimeout(() => onSucesso(bruto), ATRASO_SUCESSO_LOGIN_MS);
        return true;
      }
      if (validarComanda(bruto.toUpperCase())) {
        registrarErro(MSG.qrDeComandaNoLogin);
        pararTudo();
        return true;
      }
      return false; // QR não reconhecido: continua tentando
    }

    const texto = bruto.toUpperCase();
    if (!validarComanda(texto)) return false;
    setCodigo(texto);
    if (!pertenceALoja(texto)) {
      registrarErro(msgDivergencia(texto));
      pararTudo();
      return true;
    }
    setStatus("sucesso");
    setMensagem(MSG.comandaLida);
    pararTudo();
    setTimeout(() => onSucesso(texto), ATRASO_SUCESSO_COMANDA_MS);
    return true;
  }

  // Lê os quadros do vídeo com o jsQR (baixado só quando a câmera é usada).
  function iniciarLeitura(video, canvas) {
    const contexto = canvas.getContext("2d", { willReadFrequently: true });
    let jsQR = null;
    import("jsqr")
      .then((modulo) => { jsQR = modulo.default; })
      .catch(() => registrarErro(MSG.leitorFalhou));

    function quadro() {
      if (jsQR && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        contexto.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imagem = contexto.getImageData(0, 0, canvas.width, canvas.height);
        const resultado = jsQR(imagem.data, imagem.width, imagem.height, { inversionAttempts: "dontInvert" });
        if (resultado?.data && tratarLeitura(resultado.data.trim())) return;
      }
      rafRef.current = requestAnimationFrame(quadro);
    }

    rafRef.current = requestAnimationFrame(quadro);
  }

  // Abre a câmera (de novo a cada "Tentar novamente").
  useEffect(() => {
    let cancelado = false;

    async function iniciar() {
      setStatus("iniciando");
      setMensagem(MSG.solicitando);

      const { stream, erro } = await abrirCamera();

      if (cancelado) {
        pararFaixas(stream);
        return;
      }
      if (!stream) {
        registrarErro(mensagemDeErroDaCamera(erro));
        return;
      }

      streamRef.current = stream;

      if (!videoRef.current || !canvasRef.current) {
        pararFaixas(stream);
        return;
      }

      videoRef.current.srcObject = stream;
      videoRef.current.onloadedmetadata = () => {
        if (cancelado) return;
        videoRef.current.play().then(() => {
          if (cancelado) return;
          setStatus("lendo");
          setMensagem(ehLogin ? MSG.apontarLogin : MSG.apontarComanda);
          iniciarLeitura(videoRef.current, canvasRef.current);
        }).catch((err) => {
          registrarErro("Erro ao iniciar o vídeo: " + err.message);
        });
      };
    }

    iniciar();
    return () => {
      cancelado = true;
      pararTudo();
    };
  }, [tentativa]);

  const lendo = status === "lendo";
  const classeBorda = CLASSE_BORDA_POR_STATUS[status] || CLASSE_BORDA_PADRAO;
  const classeBarra = CLASSE_BARRA_POR_STATUS[status] || CLASSE_BARRA_PADRAO;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4" style={{ fontFamily: FONTE_MODAL }}>
      <div className={`w-full max-w-sm rounded-[2rem] border shadow-2xl overflow-hidden transition-colors ${classeBorda}`}>
        <CabecalhoDoScanner ehLogin={ehLogin} aoFechar={fechar} />

        {/* O vídeo fica sempre no DOM para o ref funcionar. */}
        <div className="relative bg-black overflow-hidden" style={{ height: ALTURA_VISOR_PX }}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover"
            style={{ display: lendo ? "block" : "none" }}
          />
          {/* Canvas oculto onde os quadros são processados */}
          <canvas ref={canvasRef} className="hidden" />

          {lendo ? (
            <MiraDeLeitura />
          ) : (
            <PainelDeEstado
              status={status}
              mensagem={mensagem}
              ehLogin={ehLogin}
              codigo={codigo}
              aoTentarDeNovo={() => setTentativa((n) => n + 1)}
              aoFechar={fechar}
            />
          )}
        </div>

        <div className={`px-5 py-3 text-center text-sm font-semibold transition-all
          ${classeBarra}`}>
          {lendo ? "🔍 " + mensagem : mensagem.split("\n")[0]}
        </div>

        {/* Digitação manual só no modo comanda: o login usa um payload codificado. */}
        {!ehLogin && (
          <EntradaManual
            prefixoLoja={prefixoLoja}
            manual={manual}
            erro={erroManual}
            aoDigitar={setManual}
            aoConfirmar={confirmarManual}
          />
        )}

        <RodapeDoScanner ehLogin={ehLogin} prefixoLoja={prefixoLoja} lendo={lendo} />
      </div>
    </div>
  );
}
