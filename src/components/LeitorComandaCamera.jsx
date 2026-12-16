import { useEffect, useRef, useState } from "react";
import { Camera, Keyboard, RefreshCw, ScanLine, X } from "lucide-react";
import { extrairCodigoComanda } from "../lib/comandaCadastro";

// ════════════════════════════════════════════════════════════════════════
//  Ler a comanda pela câmera — QR Code ou código de barras do cartão.
//
//  Usa @zxing/browser (lê QR e os códigos de barras comuns: Code 128, Code 39,
//  EAN, ITF…), carregado só quando a câmera abre. Começa pela câmera de trás
//  (celular/tablet); "Trocar câmera" alterna. Sem câmera ou sem permissão, o
//  mesmo quadro aceita a digitação do código.
//
//  onLido(codigo) recebe o código já normalizado (extrairCodigoComanda): quem
//  chama confere com o cadastro (situacaoComanda) e mostra o resultado.
// ════════════════════════════════════════════════════════════════════════

function mensagemDeErroCamera(err) {
  const nome = err?.name || "";
  if (typeof window !== "undefined" && window.isSecureContext === false) return "A câmera só funciona com o site em https.";
  if (nome === "NotAllowedError" || nome === "SecurityError") return "O navegador não deixou usar a câmera. Toque no cadeado ao lado do endereço e permita a câmera — ou digite o código abaixo.";
  if (nome === "NotFoundError" || nome === "OverconstrainedError") return "Nenhuma câmera encontrada neste aparelho. Digite o código abaixo.";
  if (nome === "NotReadableError") return "A câmera está sendo usada por outro programa. Feche-o e tente de novo — ou digite o código abaixo.";
  return "Não foi possível abrir a câmera. Digite o código abaixo.";
}

// continuo: não fecha depois de ler — lê vários cartões em sequência (cadastro de comandas); o mesmo código seguido é ignorado.
export default function LeitorComandaCamera({ prefixoLoja = "", titulo = "Ler comanda", onLido, onFechar, continuo = false }) {
  const videoRef = useRef(null);
  const controlesRef = useRef(null);
  const lidoRef = useRef(false);
  const [estado, setEstado] = useState("abrindo"); // abrindo | lendo | erro
  const [erro, setErro] = useState("");
  const [traseira, setTraseira] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  const [digitado, setDigitado] = useState("");
  const [lidos, setLidos] = useState([]); // modo contínuo: o que já foi lido nesta abertura
  const ultimoRef = useRef({ codigo: "", em: 0 });
  const temCamera = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!temCamera) return undefined;
    let vivo = true;
    lidoRef.current = false;
    (async () => {
      setEstado("abrindo");
      setErro("");
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (!vivo) return;
        const leitor = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120 });
        const controles = await leitor.decodeFromConstraints(
          { video: { facingMode: traseira ? "environment" : "user", width: { ideal: 1280 }, height: { ideal: 720 } } },
          videoRef.current,
          (resultado) => {
            if (!resultado || lidoRef.current) return;
            const codigo = extrairCodigoComanda(resultado.getText(), prefixoLoja);
            if (!codigo) return;
            if (continuo) {
              const agora = Date.now();
              if (ultimoRef.current.codigo === codigo && agora - ultimoRef.current.em < 2500) return; // mesmo cartão ainda na frente
              ultimoRef.current = { codigo, em: agora };
              try { navigator.vibrate?.(60); } catch { /* sem vibração */ }
              setLidos((l) => (l.includes(codigo) ? l : [codigo, ...l]));
              onLido?.(codigo);
              return;
            }
            lidoRef.current = true;
            try { navigator.vibrate?.(60); } catch { /* sem vibração */ }
            controlesRef.current?.stop();
            onLido?.(codigo);
          },
        );
        if (!vivo) { controles.stop(); return; }
        controlesRef.current = controles;
        setEstado("lendo");
      } catch (err) {
        if (!vivo) return;
        setEstado("erro");
        setErro(mensagemDeErroCamera(err));
      }
    })();
    return () => { vivo = false; controlesRef.current?.stop(); controlesRef.current = null; };
    // onLido/prefixo mudam pouco; a câmera só reabre ao trocar de câmera ou tentar de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traseira, tentativa, temCamera]);

  // Esc fecha só a câmera — fase de captura: a tela de trás (Nova venda, Pesagem, caixa) não recebe.
  useEffect(() => {
    function onKey(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onFechar?.();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onFechar]);

  function confirmarDigitado(e) {
    e?.preventDefault();
    const codigo = extrairCodigoComanda(digitado, prefixoLoja);
    if (!codigo) return;
    if (continuo) { setLidos((l) => (l.includes(codigo) ? l : [codigo, ...l])); setDigitado(""); onLido?.(codigo); return; }
    controlesRef.current?.stop();
    onLido?.(codigo);
  }

  return (
    <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} data-testid="leitor-comanda-camera" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[96dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#012E46] text-white" aria-hidden="true"><Camera size={16} /></span>
            <h2 className="text-base font-semibold text-[var(--pp-text)]">{titulo}</h2>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {temCamera && estado !== "erro" && (
            <div className="relative overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: "4 / 3" }}>
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline autoPlay data-testid="leitor-video" />
              {/* Moldura de mira: centraliza o QR ou o código de barras */}
              <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
                <div className="relative h-[55%] w-[78%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
                  <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-[#F38525]" />
                </div>
              </div>
              <p className="absolute inset-x-0 bottom-2 text-center text-xs font-semibold text-white drop-shadow" role="status" data-testid="leitor-status">
                {estado === "abrindo" ? "Abrindo a câmera…" : "Aponte para o QR ou o código de barras da comanda"}
              </p>
            </div>
          )}
          {(!temCamera || estado === "erro") && (
            <div className="rounded-2xl border border-[#F5DFA3] bg-[#FFFBEB] p-3 text-sm font-semibold text-[#012E46]" role="alert" data-testid="leitor-erro">
              {temCamera ? erro : "Este navegador não acessa a câmera. Digite o código abaixo."}
            </div>
          )}

          {temCamera && (
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setTraseira((t) => !t)} className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pp-border)] text-xs font-semibold text-[#012E46]" data-testid="leitor-trocar">
                <RefreshCw size={14} aria-hidden="true" /> Trocar câmera
              </button>
              {estado === "erro" && (
                <button type="button" onClick={() => setTentativa((n) => n + 1)} className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] text-xs font-semibold text-white">
                  <ScanLine size={14} aria-hidden="true" /> Tentar de novo
                </button>
              )}
            </div>
          )}

          {continuo && (
            <div className="mt-3" aria-live="polite" data-testid="leitor-lidos">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{lidos.length ? `${lidos.length} lida(s) — continue apontando os próximos cartões` : "Aponte um cartão por vez"}</p>
              {lidos.length > 0 && (
                <div className="mt-1 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
                  {lidos.map((c) => <span key={c} className="rounded-full bg-[#012E46] px-2 py-0.5 text-[11px] font-semibold text-white">{c}</span>)}
                </div>
              )}
            </div>
          )}

          <form onSubmit={confirmarDigitado} className="mt-4">
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]"><Keyboard size={13} aria-hidden="true" /> Ou digite o código</span>
              <span className="flex gap-2">
                <input value={digitado} onChange={(e) => setDigitado(e.target.value.toUpperCase().slice(0, 20))} data-testid="leitor-digitar"
                  placeholder={`${String(prefixoLoja || "CMD").toUpperCase()}-000001 ou só o número`} autoComplete="off" autoCapitalize="characters" enterKeyHint="done"
                  className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-[var(--pp-border)] px-3 text-base font-semibold uppercase tabular-nums outline-none focus:border-[#012E46]" />
                <button type="submit" disabled={!digitado.trim()} className="min-h-12 shrink-0 rounded-xl bg-[#012E46] px-4 text-sm font-semibold text-white disabled:opacity-45" data-testid="leitor-usar">Usar</button>
              </span>
            </label>
          </form>
          {continuo && (
            <button type="button" onClick={onFechar} className="mt-3 min-h-11 w-full rounded-xl bg-[#012E46] text-sm font-semibold text-white" data-testid="leitor-concluir">Concluir</button>
          )}
        </div>
      </div>
    </div>
  );
}
