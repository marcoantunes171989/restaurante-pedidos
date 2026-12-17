import { useEffect, useRef } from "react";

// Modal de confirmação reutilizável (exclusões)
// Props opcionais (todas com default = comportamento anterior, zero mudança
// para os chamadores existentes): processando/textoProcessando desabilitam os
// botões e trocam o texto de confirmar durante uma chamada em andamento (evita
// duplo clique); erro mostra um aviso dentro do modal (ex.: falha server-side
// que deve manter o modal aberto); focoInicial leva o teclado pro botão
// Cancelar ao abrir; escFecha faz ESC dispará onCancelar. Nenhum desses
// props é usado pelos ConfirmModal já existentes no app — só pelo fluxo novo
// de exclusão de cupom.
export default function ConfirmModal({ titulo, mensagem, confirmar, onConfirmar, onCancelar, perigo = true, processando = false, textoProcessando = "", erro = "", focoInicial = false, escFecha = false, tema = "escuro" }) {
  const cancelarRef = useRef(null);
  useEffect(() => {
    if (focoInicial) cancelarRef.current?.focus();
  }, [focoInicial]);
  useEffect(() => {
    if (!escFecha) return;
    const onKey = (e) => { if (e.key === "Escape" && !processando) onCancelar(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escFecha, processando, onCancelar]);
  const claro = tema === "claro";
  return (
    <div className="fixed inset-0 z-[110] !mt-0 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={processando ? undefined : onCancelar}>
      <div role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-[2rem] p-6 shadow-2xl ${claro ? "border border-[var(--pp-border)] bg-white" : "border border-white/10 bg-slate-900"}`}>
        <div className="text-center">
          <span className="text-4xl">{perigo ? "⚠️" : "❓"}</span>
          <h2 className={`mt-3 text-lg font-semibold ${claro ? "text-[var(--pp-text)]" : "font-semibold text-white"}`}>{titulo}</h2>
          <p className={`mt-2 text-sm ${claro ? "text-[var(--pp-text-body)]" : "text-slate-400"}`}>{mensagem}</p>
          {erro && <p role="alert" className={`mt-3 rounded-xl border px-3 py-2 text-xs font-semibold ${claro ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] text-[#C81E4A]" : "border-red-500/30 bg-red-500/10 text-red-300"}`}>{erro}</p>}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button ref={cancelarRef} onClick={onCancelar} disabled={processando}
            className={`rounded-2xl py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${claro ? "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]" : "border border-white/10 bg-white/[0.06] font-semibold text-slate-300 hover:bg-white/10"}`}>Cancelar</button>
          <button onClick={onConfirmar} disabled={processando}
            className={`rounded-2xl py-3 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60 ${claro ? `font-semibold ${perigo ? "bg-[#C81E4A] hover:bg-[#A8173D]" : "bg-[#012E46] hover:bg-[#0B4561]"}` : `font-semibold ${perigo ? "bg-red-500 hover:bg-red-400" : "bg-blue-500 hover:bg-blue-400"}`}`}>{processando ? (textoProcessando || confirmar) : confirmar}</button>
        </div>
      </div>
    </div>
  );
}
