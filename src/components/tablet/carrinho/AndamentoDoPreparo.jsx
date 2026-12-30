import { Check, ChevronRight } from "lucide-react";
import { CLASSE_FAIXA_POR_TOM, FASES_DO_PREPARO } from "./estiloCarrinho";

// Faixa minimizada no topo, quando há itens no carrinho e um pedido ativo na mesa.
export function FaixaDoAndamento({ orderStage, statusConta, tomConta, aoAbrir }) {
  const status = statusConta || FASES_DO_PREPARO[orderStage];
  const classeDoTom = CLASSE_FAIXA_POR_TOM[tomConta] || CLASSE_FAIXA_POR_TOM.info;
  return (
    <button
      type="button"
      onClick={aoAbrir}
      aria-label={`Acompanhar pedido — ${status}`}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border min-h-11 px-3 py-2 text-left transition active:scale-[0.99] hover:brightness-95 ${classeDoTom}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="flex shrink-0 gap-0.5">
          {FASES_DO_PREPARO.map((_, i) => (
            <span key={i} className={`h-1.5 w-3.5 rounded-full bg-current ${i <= orderStage ? "" : "opacity-25"}`} />
          ))}
        </span>
        <span className="pp-cabe text-xs font-semibold">{status}</span>
      </span>
      <ChevronRight aria-hidden="true" size={15} className="shrink-0" />
    </button>
  );
}

// "Entregue" é o fim: aparece concluída, e não como etapa em andamento.
const ULTIMA_FASE = FASES_DO_PREPARO.length - 1;
const faseFeita = (posicao, faseAtual) => posicao < faseAtual || (posicao === faseAtual && posicao === ULTIMA_FASE);

function classesDaFase(posicao, faseAtual) {
  if (posicao === faseAtual && posicao !== ULTIMA_FASE) {
    return {
      marcador: "bg-[var(--pp-destaque)] text-[var(--client-info)] ring-4 ring-[var(--client-primary-soft)]",
      texto: "text-[var(--client-primary-hover)]",
    };
  }
  if (faseFeita(posicao, faseAtual)) {
    return { marcador: "bg-[var(--client-success)] text-white", texto: "text-[var(--client-text-primary)]" };
  }
  return { marcador: "bg-[var(--client-background-soft)] text-[var(--client-text-muted)]", texto: "text-[var(--client-text-muted)]" };
}

function FaseDoPreparo({ nome, posicao, faseAtual }) {
  const { marcador, texto } = classesDaFase(posicao, faseAtual);
  const feita = faseFeita(posicao, faseAtual);
  return (
    <li className="flex items-stretch gap-3">
      <div className="flex flex-col items-center">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${marcador}`}>
          {feita ? <Check aria-hidden="true" size={14} /> : posicao + 1}
        </span>
        {posicao < FASES_DO_PREPARO.length - 1 && (
          <span className={`w-0.5 flex-1 ${feita ? "bg-[var(--client-success)]" : "bg-[var(--client-border)]"}`} />
        )}
      </div>
      <span className={`pb-5 pt-1.5 text-sm font-semibold ${texto}`}>
        {nome}
        {posicao === faseAtual && !feita && <span className="ml-1.5 rounded-full bg-[var(--client-primary-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--client-primary-hover)]">agora</span>}
      </span>
    </li>
  );
}

// Carrinho vazio com pedido ativo: o espaço vira o acompanhamento completo do
// preparo. justify-start evita cortar a 1ª etapa em telas curtas.
export function LinhaDoTempoDoPreparo({ orderStage, aoAbrir }) {
  return (
    <div className="flex h-full flex-col items-center justify-start gap-3 px-2 py-4">
      <div className="text-center">
        <p className="text-base font-semibold text-[var(--client-text-primary)]">Acompanhe seu pedido</p>
        <p className="mt-0.5 text-xs text-[var(--client-text-muted)]">O preparo avança em tempo real aqui.</p>
      </div>
      <ol className="w-full max-w-[240px]">
        {FASES_DO_PREPARO.map((nome, i) => (
          <FaseDoPreparo key={nome} nome={nome} posicao={i} faseAtual={orderStage} />
        ))}
      </ol>
      <button type="button" onClick={aoAbrir} className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-[var(--client-border)] px-4 text-sm font-semibold text-[var(--client-primary-hover)] hover:bg-[var(--client-background-soft)]">
        Ver detalhes do pedido <ChevronRight aria-hidden="true" size={13} />
      </button>
      <p className="max-w-[240px] text-center text-xs text-[var(--client-text-muted)]">Quer pedir mais? Toque num produto do cardápio para adicionar.</p>
    </div>
  );
}
