import { useState } from "react";
import { Check, Loader2, Lock, PackageCheck, Send } from "lucide-react";

const ICONE_DA_FASE = { novo: Check, preparo: PackageCheck, pronto: Send };
const TAMANHO = {
  compacto: { classes: "min-h-[36px] px-3 text-xs", icone: 14 },
  cheio: { classes: "min-h-[44px] flex-1 px-4 text-sm", icone: 16 },
};

/**
 * Botão de ação principal do pedido, no card e na lista. `a` é o objeto { l, fn, disabled } de
 * acaoPrincipal. Fica travado enquanto a ação não termina, para um toque duplo não repetir.
 */
export default function OrderActionButton({ a, variante, compact = false }) {
  const [enviando, setEnviando] = useState(false);
  if (!a) return null;
  const { classes, icone } = TAMANHO[compact ? "compacto" : "cheio"];
  const Icone = a.disabled ? Lock : (ICONE_DA_FASE[variante] || Check);

  async function executar() {
    if (enviando || a.disabled || !a.fn) return;
    setEnviando(true);
    try {
      await a.fn();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <button
      type="button"
      onClick={executar}
      disabled={a.disabled || enviando}
      className={`btn-laranja flex items-center justify-center gap-2 rounded-xl font-semibold text-[#012E46] transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[var(--pp-bg)] disabled:text-[var(--pp-text-muted)] disabled:active:scale-100 ${classes}`}
    >
      {enviando ? <Loader2 aria-hidden="true" size={icone} className="animate-spin" /> : <Icone aria-hidden="true" size={icone} />}
      {a.l}
    </button>
  );
}
