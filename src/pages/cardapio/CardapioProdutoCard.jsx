import { formatCurrency, fallbackImage } from "../../App";
import { CkIconCoracao, CkIconEstrela, CkIconRelogio } from "../../components/cardapio/CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Card de produto da grade do Cardápio Externo — layout em cartão
//  (imagem no topo + conteúdo), com o laranja da marca como cor
//  dominante do botão de adicionar (ver skill botao-laranja-degrade:
//  fundo laranja sólido, texto/ícone petróleo, nunca branco).
// ════════════════════════════════════════════════════════════
export default function CardapioProdutoCard({ item, promo, favorito, onAbrir }) {
  const indisponivel = item.disponivel === false;
  const abrir = () => { if (!indisponivel) onAbrir(); };
  const destaque = promo || (item.isFeatured && !indisponivel);

  return (
    <article className={`flex h-full flex-col overflow-hidden rounded-2xl border bg-[var(--client-surface)] shadow-[var(--client-shadow-sm)] transition ${destaque ? "border-[var(--client-offer-border)]" : "border-[var(--client-border)]"}`}>
      {/* Imagem — alvo de toque que abre a personalização. O "+" é um botão
          IRMÃO (não aninhado), sobreposto ao canto: cada um com seu próprio
          aria-label, sem <button> dentro de <button>. */}
      <div className="relative shrink-0">
        <button type="button" onClick={abrir} disabled={indisponivel}
          aria-label={indisponivel ? `${item.name} — indisponível` : `Ver ${item.name}`}
          className="relative block w-full transition active:scale-[0.98] disabled:cursor-not-allowed">
          <span
            className="relative block aspect-[4/3] w-full overflow-hidden bg-[var(--client-surface-secondary)]"
            style={{
              backgroundImage: `url(${JSON.stringify(String(item.imageUrl || fallbackImage))})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          >
            <img
              src={item.imageUrl || fallbackImage}
              alt={item.name}
              loading="lazy"
              decoding="async"
              onError={(e) => {
                if (e.currentTarget.src !== fallbackImage) {
                  e.currentTarget.src = fallbackImage;
                  const box = e.currentTarget.parentElement;
                  if (box) {
                    box.style.backgroundImage = `url(${JSON.stringify(fallbackImage)})`;
                  }
                }
              }}
              className={`pp-img-fill block h-full w-full object-cover ${indisponivel ? "grayscale opacity-50" : ""}`}
            />
          </span>
          {promo && !indisponivel && <span className="absolute left-2 top-2 rounded-full bg-[var(--client-offer-hover)] px-2 py-0.5 text-[10px] font-bold text-white shadow-[var(--client-shadow-sm)]">{promo.label}</span>}
          {item.isFeatured && !promo && !indisponivel && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[var(--client-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--client-info)] shadow-[var(--client-shadow-sm)]">
              <CkIconEstrela width={10} height={10} /> {item.featuredLabel || "Mais vendido"}
            </span>
          )}
          {indisponivel && (
            <span className="absolute inset-0 flex items-center justify-center bg-white/55">
              <span className="rounded-full border border-[var(--client-border)] bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--client-text-secondary)]">Indisponível</span>
            </span>
          )}
          {favorito && !indisponivel && (
            <span aria-label="Favorito" title="Favorito" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--client-primary-hover)] shadow-[var(--client-shadow-sm)]">
              <CkIconCoracao width={14} height={14} />
            </span>
          )}
        </button>
        {/* Botão de adicionar — laranja sólido, sobreposto ao canto da imagem
            (ação primária sempre no laranja da marca, texto/ícone petróleo). */}
        {!indisponivel && (
          <button type="button" onClick={abrir} aria-label={`Adicionar ${item.name}`}
            className="absolute bottom-0 right-2 flex h-9 w-9 translate-y-1/2 items-center justify-center rounded-full bg-[var(--client-primary)] text-[var(--client-info)] shadow-[0_2px_8px_rgba(243,133,37,0.45)] ring-4 ring-[var(--client-surface)] transition active:scale-90">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          </button>
        )}
      </div>

      {/* Conteúdo — nome/descrição/tempo e, embaixo, o preço. */}
      <button type="button" onClick={abrir} disabled={indisponivel}
        aria-label={indisponivel ? `${item.name} — indisponível` : `Ver ${item.name}`}
        className="flex flex-1 flex-col px-3 pb-3 pt-3.5 text-left transition disabled:cursor-not-allowed">
        <h3 className="line-clamp-2 text-[13.5px] font-bold leading-[1.2] text-[var(--client-info)]">{item.name}</h3>
        {item.description && <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-[var(--client-text-secondary)]">{item.description}</p>}
        {item.time && (
          <p className="mt-1 inline-flex items-center gap-1 text-[9.5px] font-semibold leading-3 text-[var(--client-text-muted)]">
            <CkIconRelogio width={11} height={11} /> {item.time}
          </p>
        )}
        <div className="mt-auto flex items-center gap-2 pt-2 leading-none">
          {promo
            ? <span className="flex flex-col gap-0.5 leading-none">
                <span className="text-[10.5px] font-semibold text-[var(--client-text-muted)] line-through">{formatCurrency(promo.original)}</span>
                <span className="text-[14px] font-bold text-[var(--client-offer-hover)]">{formatCurrency(promo.preco)}</span>
                <span className="mt-0.5 inline-flex w-max items-center rounded-md bg-[var(--client-offer-soft)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--client-offer-hover)]">Economize {formatCurrency(promo.original - promo.preco)}</span>
              </span>
            : <span className="text-[14px] font-bold leading-4 text-[var(--client-info)]">{formatCurrency(item.price)}</span>}
        </div>
      </button>
    </article>
  );
}
