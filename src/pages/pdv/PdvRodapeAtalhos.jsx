import { ATALHOS_FIXOS } from "./pdvAtalhos";

/**
 * Rodapé de atalhos (seção 3.6 da especificação PDV Premium V3): F1–F12 e
 * Esc sempre visíveis e clicáveis, 48px, alvo de toque ≥44px (seção 2).
 * `desabilitada` marca teclas que a tela não pode executar agora (sem
 * conta aberta, por exemplo) — aparecem acinzentadas, mas continuam no
 * lugar: a V3 pede teclas fixas, não que apareçam/desapareçam.
 */
export default function PdvRodapeAtalhos({ onAtalho, desabilitadas = {} }) {
  return (
    <div
      role="toolbar"
      aria-label="Atalhos do PDV"
      data-testid="rodape-atalhos"
      className="flex h-12 shrink-0 items-stretch gap-1 overflow-x-auto border-t border-[var(--pp-border)] bg-[var(--pp-surface)] px-1.5"
      style={{ paddingLeft: "max(0.375rem, env(safe-area-inset-left))", paddingRight: "max(0.375rem, env(safe-area-inset-right))" }}
    >
      {ATALHOS_FIXOS.map(({ tecla, rotulo }) => {
        const desabilitada = !!desabilitadas[tecla];
        return (
          <button
            key={tecla}
            type="button"
            data-testid={`atalho-${tecla.toLowerCase()}`}
            disabled={desabilitada}
            onClick={() => onAtalho?.(tecla)}
            className="flex min-h-11 min-w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-center leading-none text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[10px] font-black tabular-nums">{tecla}</kbd>
            <span className="truncate text-[10px] font-semibold">{rotulo}</span>
          </button>
        );
      })}
    </div>
  );
}
