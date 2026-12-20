import { useEffect, useRef, useState } from "react";
import { Ban } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";

// ════════════════════════════════════════════════════════════════════════
//  Cancelar conta (comanda) pelo caixa — passo 1: o motivo.
//  Passo 2 é o PIN do supervisor (PdvSenhaSupervisor), o mesmo do cancelar item;
//  só depois o caixa cancela os pedidos da conta. Nada é cancelado aqui.
// ════════════════════════════════════════════════════════════════════════

const MOTIVOS = ["Desistência do cliente", "Erro no lançamento", "Comanda aberta por engano", "Teste"];

export default function PdvCancelarConta({ titulo = "", total = 0, qtdPedidos = 1, exigePin = true, onContinuar, onFechar }) {
  const [motivo, setMotivo] = useState("");
  const [outro, setOutro] = useState("");
  const ref = useRef(null);
  const final = motivo === "Outro" ? outro.trim() : motivo;

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onFechar?.(); }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onFechar]);

  return (
    <div className="fixed inset-0 z-[125] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label="Cancelar conta" data-testid="modal-cancelar-conta" onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl border border-[var(--pp-border)] bg-white p-4 shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}>
        <div className="flex items-center gap-2">
          <Ban size={18} aria-hidden="true" className="text-[var(--pp-danger)]" />
          <h2 className="text-base font-semibold text-[var(--pp-text)]">Cancelar conta</h2>
        </div>
        <p className="mt-0.5 text-[13px] text-[var(--pp-text-body)]">
          <b className="font-semibold text-[var(--pp-text)]">{titulo}</b> · {qtdPedidos > 1 ? `${qtdPedidos} pedidos · ` : ""}{formatCurrency(total)}
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">Todos os itens saem da venda e o cancelamento fica registrado.</p>

        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Motivo</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {[...MOTIVOS, "Outro"].map((m) => (
            <button key={m} type="button" onClick={() => { setMotivo(m); if (m === "Outro") setTimeout(() => ref.current?.focus(), 0); }}
              aria-pressed={motivo === m}
              className={`min-h-9 rounded-full border px-3 text-[12px] font-semibold transition ${motivo === m ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
              {m}
            </button>
          ))}
        </div>
        {motivo === "Outro" && (
          <input ref={ref} value={outro} onChange={(e) => setOutro(e.target.value.slice(0, 120))} placeholder="Escreva o motivo"
            data-testid="motivo-outro"
            className="mt-2 min-h-10 w-full rounded-lg border border-[var(--pp-border)] px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]" />
        )}

        <div className="mt-3 flex gap-2">
          <button type="button" onClick={onFechar} className="min-h-11 flex-1 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text)]">Voltar</button>
          <button type="button" disabled={!final} onClick={() => onContinuar?.(final)} data-testid="continuar-cancelar-conta"
            className="min-h-11 flex-[2] rounded-xl bg-[var(--pp-danger)] text-sm font-semibold text-white disabled:opacity-40">
            {exigePin ? "Continuar — PIN do supervisor" : "Cancelar conta"}
          </button>
        </div>
      </div>
    </div>
  );
}
