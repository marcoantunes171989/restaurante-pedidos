import { useEffect, useRef } from "react";
import { CircleQuestionMark, TriangleAlert } from "lucide-react";

// Visual de cada tema do modal: "escuro" (padrão histórico) e "claro".
const TEMAS = {
  escuro: {
    caixa: "border border-white/10 bg-slate-900",
    titulo: "font-semibold text-white",
    mensagem: "text-slate-400",
    erro: "border-red-500/30 bg-red-500/10 text-red-300",
    cancelar: "border border-white/10 bg-white/[0.06] font-semibold text-slate-300 hover:bg-white/10",
    confirmarPerigo: "font-semibold bg-red-500 hover:bg-red-400",
    confirmarNormal: "font-semibold bg-blue-500 hover:bg-blue-400",
  },
  claro: {
    caixa: "border border-[var(--pp-border)] bg-white",
    titulo: "text-[var(--pp-text)]",
    mensagem: "text-[var(--pp-text-body)]",
    erro: "border-[rgba(220,38,38,0.3)] bg-[rgba(220,38,38,0.06)] text-[var(--pp-danger-text)]",
    cancelar: "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]",
    confirmarPerigo: "font-semibold bg-[var(--pp-danger)] hover:bg-[#A8173D]",
    confirmarNormal: "font-semibold bg-[#012E46] hover:bg-[#0B4561]",
  },
};

/**
 * Modal de confirmação reutilizável (exclusões). Os props opcionais têm
 * default igual ao comportamento antigo, sem mudar os chamadores existentes:
 *  - processando / textoProcessando: desabilitam os botões e trocam o texto de
 *    confirmar durante uma chamada em andamento (evita clique duplo);
 *  - erro: aviso dentro do modal (ex.: falha do servidor que mantém o modal aberto);
 *  - focoInicial: leva o teclado ao botão Cancelar ao abrir;
 *  - escFecha: a tecla ESC dispara onCancelar.
 * Só o fluxo novo de exclusão de cupom usa esses props.
 */
export default function ConfirmModal({
  titulo, mensagem, confirmar, onConfirmar, onCancelar,
  perigo = true, processando = false, textoProcessando = "", erro = "",
  focoInicial = false, escFecha = false, tema = "escuro", textoCancelar = "Cancelar",
}) {
  const cancelarRef = useRef(null);
  useEffect(function focarNoCancelar() {
    if (!focoInicial) return;
    cancelarRef.current?.focus();
  }, [focoInicial]);

  useEffect(() => {
    if (!escFecha) return;
    const aoTeclar = (e) => { if (e.key === "Escape" && !processando) onCancelar(); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [escFecha, processando, onCancelar]);

  const estilo = TEMAS[tema === "claro" ? "claro" : "escuro"];
  const classeConfirmar = perigo ? estilo.confirmarPerigo : estilo.confirmarNormal;
  const textoDoAviso = (
    <div className="text-center">
      {perigo
        ? <TriangleAlert aria-hidden="true" size={36} className="mx-auto text-[var(--pp-danger)]" />
        : <CircleQuestionMark aria-hidden="true" size={36} className="mx-auto text-[var(--pp-petroleo)]" />}
      <h2 className={`mt-3 text-lg font-semibold ${estilo.titulo}`}>{titulo}</h2>
      <p className={`mt-2 text-sm ${estilo.mensagem}`}>{mensagem}</p>
      {erro && <p role="alert" className={`mt-3 rounded-xl border px-3 py-2 text-xs font-semibold ${estilo.erro}`}>{erro}</p>}
    </div>
  );
  return (
    <div className="fixed inset-0 z-[110] !mt-0 flex items-center justify-center bg-[rgba(1,46,70,0.45)] p-4" onClick={processando ? undefined : onCancelar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-xl p-6 ${estilo.caixa}`}>
        {textoDoAviso}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            ref={cancelarRef}
            onClick={onCancelar}
            disabled={processando}
            className={`min-h-11 rounded-xl px-2 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${estilo.cancelar}`}
          >
            {textoCancelar}
          </button>
          <button
            onClick={onConfirmar}
            disabled={processando}
            className={`min-h-11 rounded-xl px-2 py-3 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60 ${classeConfirmar}`}
          >
            {processando ? (textoProcessando || confirmar) : confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
