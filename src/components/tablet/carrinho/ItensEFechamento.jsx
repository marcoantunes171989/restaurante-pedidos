import { Minus, Plus, Receipt, RefreshCcw, ShoppingCart, X } from "lucide-react";
import { formatCurrency } from "../../../App";
import { textoDoPercentual } from "../../../lib/parametrosCaixa";

export function CarrinhoSemItens() {
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center"
    >
      <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--client-background-soft)] text-[var(--client-text-muted)]">
        <ShoppingCart size={24} />
      </span>
      <p className="text-base font-semibold text-[var(--client-text-primary)]">Seu pedido começa aqui</p>
      <p
        className="max-w-[240px] text-sm text-[var(--client-text-secondary)]"
      >Toque em Adicionar no produto que você quer.</p>
    </div>
  );
}

function BotoesDeQuantidade({ item, addToCart, removeFromCart }) {
  return (
    <div
      className="flex items-center shrink-0 gap-1 rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)] p-0.5"
    >
      <button
        type="button"
        onClick={() => removeFromCart(item)}
        aria-label={`Remover uma unidade de ${item.name}`}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--client-text-primary)] transition hover:bg-[var(--client-surface)]"
      >
        <Minus aria-hidden="true" size={16} />
      </button>
      <span className="w-6 text-center text-sm font-semibold text-[var(--client-text-primary)]">{item.quantity}</span>
      <button
        type="button"
        onClick={() => addToCart(item)}
        aria-label={`Adicionar mais uma unidade de ${item.name}`}
        className="flex h-11 w-11 items-center justify-center rounded-lg btn-petroleo text-white transition"
      >
        <Plus aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

function BotaoSairDoCombo({ item, onRemover }) {
  return (
    <button
      type="button"
      onClick={() => onRemover(item)}
      title="Sair do combo"
      aria-label={`Remover ${item.name} do combo`}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--client-error-border)] bg-[var(--client-error-soft)] text-xs font-semibold text-[var(--client-error-text)] transition hover:brightness-95"
    >
      <X
        aria-hidden="true"
        size={13}
      />
    </button>
  );
}

export function LinhaDoCarrinho({ item, addToCart, removeFromCart, onRemoverComboItem }) {
  const borda = item.comboId ? "border-[var(--client-success-border)]" : "border-[var(--client-border)]";
  const escolhas = item.selectedOptions || [];
  return (
    <div className={`rounded-xl border bg-[var(--client-surface)] p-3 ${borda}`}>
      <div
        className="flex items-center justify-between gap-2"
      >
        <p
          className="text-sm font-semibold leading-tight text-[var(--client-text-primary)]"
        >{item.name}</p>
        {item.comboId
          ? <BotaoSairDoCombo item={item} onRemover={onRemoverComboItem} />
          : <BotoesDeQuantidade item={item} addToCart={addToCart} removeFromCart={removeFromCart} />}
      </div>
      {item.comboId && <p className="mt-0.5 text-xs font-semibold text-[var(--client-success)]">Combo: {item.comboNome}</p>}
      <p className="mt-0.5 text-xs text-[var(--client-text-muted)]">
        {formatCurrency(item.price)} cada • <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(item.price * item.quantity)}</span>
      </p>
      {escolhas.length > 0 && <p className="mt-1 text-xs text-[var(--client-text-secondary)]">{item.selectedOptions.map((o) => o.nome).join(", ")}</p>}
      {item.removedIngredients.length > 0 && (
        <p className="mt-1 text-xs text-[var(--client-error)]">Sem: {item.removedIngredients.join(", ")}</p>
      )}
      {item.extraIngredients.length > 0 && (
        <p className="mt-1 text-xs text-[var(--client-text-secondary)]">Adicionais: {item.extraIngredients.join(", ")}</p>
      )}
      {item.observation && (
        <p className="mt-1 text-xs italic text-[var(--client-text-muted)]">"{item.observation}"</p>
      )}
    </div>
  );
}

function LinhaDeValor({ rotulo, valor, classe = "text-[var(--client-text-secondary)]", classeValor = "font-semibold text-[var(--client-text-primary)]" }) {
  return (
    <div className={`flex justify-between ${classe}`}>
      <span>{rotulo}</span>
      <span className={classeValor}>{valor}</span>
    </div>
  );
}

export function ResumoDeValores({ subtotal, taxaPercentual, serviceFee, economiaCart, total }) {
  return (
    <div
      className="space-y-1 text-sm"
    >
      <LinhaDeValor rotulo="Subtotal" valor={formatCurrency(subtotal)} />
      {taxaPercentual > 0 && (
        <LinhaDeValor rotulo={`Taxa de serviço (${textoDoPercentual(taxaPercentual)}%)`} valor={formatCurrency(serviceFee)} />
      )}
      {economiaCart > 0 && (
        <LinhaDeValor rotulo="Economia (promoções)" valor={`− ${formatCurrency(economiaCart)}`} classe="text-[var(--client-success)]" classeValor="font-semibold" />
      )}
      <div
        className="!mt-2 h-px bg-[var(--client-border)]"
      />
      <div className="flex items-center justify-between">
        <span className="text-base font-semibold text-[var(--client-text-primary)]">Total</span>
        <span className="text-xl font-semibold text-[var(--client-text-primary)]">{formatCurrency(total)}</span>
      </div>
    </div>
  );
}

export function AvisoDoCarrinho({ message }) {
  const ehErro = message.type === "error";
  const classeCor = ehErro
    ? "border-[var(--client-error-border)] bg-[var(--client-error-soft)] text-[var(--client-error-text)]"
    : "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success-text)]";
  return (
    <div role={ehErro ? "alert" : "status"} className={`rounded-xl border p-3 text-xs font-semibold ${classeCor}`}>
      {message.text}
    </div>
  );
}

export function BotaoDeConta({ podeFecharConta, contaSolicitada, onFecharConta, principal = false }) {
  let dica = "Disponível quando os pedidos forem entregues";
  if (podeFecharConta) dica = contaSolicitada ? "Reenviar a conta ao caixa" : "Solicitar fechamento ao caixa";
  let classeCor = contaSolicitada
    ? "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)] hover:brightness-95"
    : "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] hover:bg-[var(--client-background-soft)]";
  // Tudo entregue e nada novo no pedido: fechar a conta é o próximo passo.
  if (principal && podeFecharConta && !contaSolicitada) classeCor = "btn-petroleo border-transparent text-white";
  return (
    <button
      type="button"
      onClick={onFecharConta}
      disabled={!podeFecharConta}
      title={dica}
      className={`flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${classeCor}`}
    >
      {contaSolicitada
        ? <><RefreshCcw aria-hidden="true" size={16} /> Reenviar conta ao caixa</>
        : <><Receipt aria-hidden="true" size={16} /> Fechar conta da mesa</>}
    </button>
  );
}
