import { useState } from "react";
import { Check, Loader2, Lock, PackageCheck, Send } from "lucide-react";

const ICONE_POR_FASE = { novo: Check, preparo: PackageCheck, pronto: Send };
const MEDIDAS = {
  compacto: { classes: "min-h-[36px] px-3 py-1.5 text-xs leading-tight", icone: 14 },
  cheio: { classes: "min-h-[44px] flex-1 px-4 py-1.5 text-sm leading-tight", icone: 16 },
};

/**
 * Botão da ação principal do pedido, no card e na lista. `a` é o objeto
 * { l, fn, disabled } de acaoPrincipal. Fica travado até a ação terminar,
 * para que um toque duplo não a repita.
 */
export default function OrderActionButton({ a, compact = false, variante }) {
  const [executando, setExecutando] = useState(false);
  if (!a) { return null; }
  const { classes, icone } = MEDIDAS[compact ? "compacto" : "cheio"];
  const Icone = a.disabled ? Lock : (ICONE_POR_FASE[variante] || Check);

  async function aoClicar() {
    if (executando || a.disabled || !a.fn) return;
    setExecutando(true);
    try {
      await a.fn();
    } finally {
      setExecutando(false);
    }
  }

  return (
    <button
      type="button"
      onClick={aoClicar}
      disabled={a.disabled || executando}
      className={`${a.disabled ? "border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-muted)]" : "btn-petroleo text-white"} flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 ${classes}`}
    >
      {executando ? <Loader2 aria-hidden="true" size={icone} className="shrink-0 animate-spin" /> : <Icone aria-hidden="true" size={icone} className="shrink-0" />}
      {a.l}
    </button>
  );
}
