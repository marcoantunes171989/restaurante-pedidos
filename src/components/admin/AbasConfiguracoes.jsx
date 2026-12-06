import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Barra de abas da Central de Configurações: aparece no topo de cada tela de parâmetro.
// UI/UX (06/12/2026): com 9 abas no fiscal, a barra sempre rola de lado em telas
// estreitas (celular/tablet) — e ao centralizar a aba ativa, a vizinha ficava
// com o rótulo cortado bem na borda ("Geral" virava só "al"), parecendo quebrado.
// Agora a borda tem um DEGRADÊ que disfarça o corte (afunda o texto no branco,
// como num carrossel) e, quando cabe o dedo/mouse, uma SETA pra rolar — a
// rolagem nativa (arraste/swipe) continua funcionando normalmente, a seta é
// só mais um jeito de navegar. Acima de `md` as abas quebram linha e não há
// nada disso (sem overflow, não aparecem seta nem degradê).
export default function AbasConfiguracoes({ abas = [], ativa, onAbrir, bloqueada = () => false }) {
  const atualRef = useRef(null);
  const trilhaRef = useRef(null);
  const [podeEsquerda, setPodeEsquerda] = useState(false);
  const [podeDireita, setPodeDireita] = useState(false);

  const atualizarSetas = useCallback(() => {
    const el = trilhaRef.current;
    if (!el) return;
    setPodeEsquerda(el.scrollLeft > 4);
    setPodeDireita(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  // No celular a barra rola de lado: mantém a aba aberta visível.
  useEffect(() => {
    atualRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
    const id = setTimeout(atualizarSetas, 260); // espera o scrollIntoView suave terminar
    return () => clearTimeout(id);
  }, [ativa, atualizarSetas]);

  useEffect(() => {
    atualizarSetas();
    const el = trilhaRef.current;
    if (!el) return undefined;
    el.addEventListener("scroll", atualizarSetas, { passive: true });
    window.addEventListener("resize", atualizarSetas);
    return () => { el.removeEventListener("scroll", atualizarSetas); window.removeEventListener("resize", atualizarSetas); };
  }, [atualizarSetas, abas.length]);

  const rolar = (direcao) => trilhaRef.current?.scrollBy({ left: direcao * 160, behavior: "smooth" });

  const atual = abas.find((a) => a.id === ativa);
  if (abas.length < 2 || !atual) return null;
  return (
    <nav aria-label="Configurações" className="mb-4 rounded-2xl border border-[var(--pp-border)] bg-white p-2" data-testid="abas-configuracoes">
      <div className="relative">
        {podeEsquerda && (
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 rounded-l-xl bg-gradient-to-r from-white via-white/90 to-transparent" aria-hidden="true" />
        )}
        {podeDireita && (
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 rounded-r-xl bg-gradient-to-l from-white via-white/90 to-transparent" aria-hidden="true" />
        )}
        <div ref={trilhaRef} className="scrollbar-none flex gap-1 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
          {abas.map((a) => {
            const on = a.id === ativa;
            const travada = bloqueada(a.id);
            return (
              <button key={a.id} ref={on ? atualRef : undefined} type="button" aria-current={on ? "page" : undefined} onClick={() => onAbrir(a.id)}
                title={travada ? "Disponível em outro plano" : a.ajuda} data-testid={`aba-config-${a.id}`}
                className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-semibold transition ${on ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"}`}>
                {a.rotulo}{travada ? " 🔒" : ""}
              </button>
            );
          })}
        </div>
        {podeEsquerda && (
          <button type="button" onClick={() => rolar(-1)} aria-label="Ver abas anteriores" data-testid="abas-config-seta-esquerda"
            className="absolute left-0.5 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--pp-border)] bg-white text-[var(--pp-text)] shadow-sm">
            <ChevronLeft size={15} />
          </button>
        )}
        {podeDireita && (
          <button type="button" onClick={() => rolar(1)} aria-label="Ver mais abas" data-testid="abas-config-seta-direita"
            className="absolute right-0.5 top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--pp-border)] bg-white text-[var(--pp-text)] shadow-sm">
            <ChevronRight size={15} />
          </button>
        )}
      </div>
      <p className="px-1.5 pt-1 text-[12px] text-[var(--pp-text-muted)]" data-testid="ajuda-aba-config">{atual.ajuda}</p>
    </nav>
  );
}
