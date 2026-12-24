import { Plus, Minus, Sparkles, Clock, Star } from "lucide-react";
import { formatCurrency } from "../../App";
import { fallbackImage } from "../../lib/fallbackImage.js";

// Percentual de desconto recalculado a partir de promo.original e promo.preco;
// null quando não há promoção ou o resultado não é um número positivo.
function percentualDeDesconto(promo) {
  if (!promo || !(promo.original > 0)) return null;
  const percentual = Math.round(((promo.original - promo.preco) / promo.original) * 100);
  return Number.isFinite(percentual) && percentual > 0 ? percentual : null;
}

function ImagemDoProduto({ item, aoAbrir, indisponivel, promo, etiqueta, noCarrinho }) {
  return (
    <button
      type="button"
      onClick={() => !indisponivel && aoAbrir(item)}
      disabled={indisponivel}
      className="group relative block w-[120px] shrink-0 overflow-hidden bg-[var(--client-background-soft)] text-left disabled:cursor-not-allowed sm:w-[38%] lg:w-[40%]"
    >
      <img
        src={item.imageUrl || fallbackImage}
        alt={item.name}
        loading="lazy"
        decoding="async"
        className={`h-full min-h-[128px] w-full object-cover transition-transform duration-200 group-hover:scale-105 ${indisponivel ? "opacity-50 grayscale" : ""}`}
      />
      {etiqueta && !indisponivel && (
        <span className="absolute left-1.5 top-1.5 rounded-full bg-[var(--client-offer-soft)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--client-offer-hover)] shadow-sm sm:left-2 sm:top-2">{etiqueta}</span>
      )}
      {promo && !indisponivel && (
        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[var(--client-offer-hover)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white shadow-sm sm:bottom-2 sm:left-2">{promo.label}</span>
      )}
      {indisponivel && (
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] px-2.5 py-1 text-center text-[9px] font-semibold uppercase tracking-wider text-[var(--client-text-muted)]">Indisponível</span>
      )}
      {noCarrinho && !indisponivel && (
        <span aria-hidden="true" className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--client-primary-hover)] text-[11px] font-semibold text-[var(--client-info)] shadow-sm sm:right-2 sm:top-2">{noCarrinho.quantity}</span>
      )}
    </button>
  );
}

// Preço normal ou, com promoção, preço original riscado + percentual + economia.
function PrecoDoProduto({ item, promo }) {
  if (!promo) {
    return <p className="text-xl font-semibold leading-tight text-[var(--client-text-primary)]">{formatCurrency(item.price)}</p>;
  }
  const percentual = percentualDeDesconto(promo);
  return (
    <div>
      <div
        className="flex items-center gap-1.5"
      >
        <span
          className="text-[11px] font-semibold text-[var(--client-text-muted)] line-through"
        >{formatCurrency(promo.original)}</span>
        {percentual != null && (
          <span className="rounded-full bg-[var(--client-offer-soft)] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[var(--client-offer-hover)]">{percentual}% OFF</span>
        )}
      </div>
      <p className="text-xl font-semibold leading-tight text-[var(--client-offer-hover)]">{formatCurrency(promo.preco)}</p>
      {promo.original > promo.preco && (
        <span className="mt-1 inline-flex w-max items-center rounded-md bg-[var(--client-offer-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--client-offer-hover)]">Economize {formatCurrency(promo.original - promo.preco)}</span>
      )}
    </div>
  );
}

function AcaoDoProduto({ item, noCarrinho, indisponivel, aoAbrir, aoRemover }) {
  if (indisponivel) {
    return <div className="mt-2.5 w-full rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)] px-3 py-2.5 text-center text-xs font-semibold text-[var(--client-text-muted)]">Indisponível</div>;
  }
  if (noCarrinho) {
    return (
      <div
        className="mt-2.5 flex items-center justify-between gap-1 rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] p-1"
      >
        <button
          type="button"
          onClick={() => aoRemover(item)}
          aria-label={`Remover uma unidade de ${item.name}`}
          className="flex h-11 flex-1 items-center justify-center rounded-lg border border-[var(--client-border)] bg-[var(--client-surface)] font-semibold text-[var(--client-text-primary)] transition active:scale-95 hover:bg-[var(--client-background-soft)]"
        >
          <Minus aria-hidden="true" size={14} />
        </button>
        <span className="w-8 text-center text-sm font-semibold text-[var(--client-text-primary)]">{noCarrinho.quantity}</span>
        <button
          type="button"
          onClick={() => aoAbrir(item)}
          title="Personalizar / adicionar mais"
          aria-label={`Adicionar mais uma unidade de ${item.name}`}
          className="flex h-11 flex-1 items-center justify-center rounded-lg btn-laranja bg-[var(--client-primary-hover)] font-semibold text-[var(--client-info)] transition active:scale-95 hover:bg-[var(--client-primary)]"
        >
          <Plus aria-hidden="true" size={14} />
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => aoAbrir(item)}
      className="mt-2.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl btn-laranja bg-[var(--client-primary-hover)] px-3 text-sm font-semibold text-[var(--client-info)] transition active:scale-95 hover:bg-[var(--client-primary)]"
    >
      Adicionar{" "}
      <Plus aria-hidden="true" size={15} />
    </button>
  );
}

/**
 * Card de produto, horizontal em todas as resoluções: imagem à esquerda e
 * informações comerciais à direita (nunca imagem em cima, nem no celular). A
 * coluna direita é flex-col com preço e botão empurrados para o rodapé (mt-auto),
 * mantendo-os alinhados mesmo com nomes/descrições de tamanhos diferentes.
 * "Personalizável" só aparece quando o produto tem grupos de opções, adicionais
 * ou ingredientes cadastrados. `onAbrir` serve para "Adicionar" e para o "+"
 * quando já está no carrinho: o produto sempre passa pelo modal de
 * personalização. `promo` já vem validado pelo chamador (App.jsx,
 * promoDoProdutoTablet) como { preco, original, label }, com preco < original.
 */
export default function TabletProductCard({ item, onAbrir, onRemover, promo, etiqueta, noCarrinho, personalizavel, indisponivel }) {
  const bordaDoCard = noCarrinho
    ? "border-[var(--client-primary)] ring-2 ring-[var(--client-primary-soft)]"
    : "border-[var(--client-border)]";

  return (
    <article className={`flex overflow-hidden rounded-2xl border bg-[var(--client-surface)] shadow-[var(--client-shadow-sm)] transition-shadow hover:shadow-[var(--client-shadow-md)] ${bordaDoCard}`}>
      <ImagemDoProduto item={item} promo={promo} etiqueta={etiqueta} noCarrinho={noCarrinho} indisponivel={indisponivel} aoAbrir={onAbrir} />

      <div
        className="flex min-w-0 flex-1 flex-col p-3 sm:p-3.5"
      >
        {item.isFeatured && !indisponivel && (
          <span className="mb-1 inline-flex w-max items-center gap-1 rounded-full bg-[var(--client-primary-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--client-primary-hover)]">
            <Star aria-hidden="true" size={10} /> Mais vendido
          </span>
        )}
        <h3 title={item.name} className="pp-titulo-item line-clamp-2 text-sm font-semibold leading-tight text-[var(--client-text-primary)] sm:text-base">{item.name}</h3>
        {item.description && (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--client-text-secondary)] sm:line-clamp-3">{item.description}</p>
        )}
        {item.time && (
          <p className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-[var(--client-text-muted)]"><Clock aria-hidden="true" size={11} /> {item.time}</p>
        )}
        {personalizavel && !indisponivel && (
          <p className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-[var(--client-info)]"><Sparkles aria-hidden="true" size={11} /> Personalizável</p>
        )}

        <div
          className="mt-auto pt-2.5"
        >
          <PrecoDoProduto item={item} promo={promo} />
          <AcaoDoProduto item={item} noCarrinho={noCarrinho} indisponivel={indisponivel} aoAbrir={onAbrir} aoRemover={onRemover} />
        </div>
      </div>
    </article>
  );
}
