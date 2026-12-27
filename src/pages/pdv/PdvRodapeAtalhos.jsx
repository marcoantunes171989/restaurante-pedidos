import { ATALHOS_FIXOS } from "./pdvAtalhos";

/**
 * Rodapé de atalhos (seção 3.6 da especificação PDV Premium V3): F1–F12 e
 * Esc sempre visíveis e clicáveis, 48px, alvo de toque ≥44px (seção 2).
 * `desabilitada` marca teclas que a tela não pode executar agora (sem
 * conta aberta, por exemplo) — aparecem acinzentadas, mas continuam no
 * lugar: a V3 pede teclas fixas, não que apareçam/desapareçam.
 * Tablet em pé (768 a 1023px): uma fileira até 9 teclas; com mais, duas, para nenhum nome ser cortado.
 * A partir de 1024px as 13 dividem a largura por igual (nome longo quebra em
 * duas linhas). No celular, continua rolando de lado.
 */
// `ocultas`: teclas cuja ação já tem botão em outro lugar da tela (continuam valendo no teclado).
export default function PdvRodapeAtalhos({ onAtalho, desabilitadas = {}, ocultas = [] }) {
  const teclas = ATALHOS_FIXOS.filter(({ tecla }) => !ocultas.includes(tecla));
  return (
    <div
      role="toolbar"
      aria-label="Atalhos do PDV"
      data-testid="rodape-atalhos"
      className={`hidden min-h-12 md:flex shrink-0 items-stretch gap-1 overflow-x-auto border-t border-[var(--pp-border)] bg-white py-1 px-1.5 md:max-lg:grid ${teclas.length <= 9 ? "md:max-lg:auto-cols-fr md:max-lg:grid-flow-col" : "md:max-lg:grid-cols-7"} md:gap-0.5 md:overflow-x-hidden lg:gap-0`}
      style={{ paddingLeft: "max(0.375rem, env(safe-area-inset-left))", paddingRight: "max(0.375rem, env(safe-area-inset-right))" }}
    >
      {teclas.map(({ tecla, rotulo }) => {
        const desabilitada = !!desabilitadas[tecla];
        return (
          <button
            key={tecla}
            type="button"
            data-testid={`atalho-${tecla.toLowerCase()}`}
            disabled={desabilitada}
            onClick={() => onAtalho?.(tecla)}
            className="flex min-h-11 min-w-[64px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--pp-border)] bg-white px-1.5 md:min-w-0 md:shrink md:flex-1 md:basis-0 md:px-0.5 lg:px-0 text-center leading-none text-[#012E46] outline-none hover:border-[#012E46]/40 hover:bg-[#F7F9FA] focus-visible:ring-2 focus-visible:ring-[#012E46]/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <kbd className="rounded bg-[#EEF4F7] px-1 text-[10px] font-semibold tabular-nums">{tecla}</kbd>
            <span className="max-w-full truncate text-[10px] font-semibold md:overflow-visible md:whitespace-normal md:leading-[1.2] lg:max-xl:tracking-tight">{rotulo}</span>
          </button>
        );
      })}
    </div>
  );
}
