// Pacotes externos
import {
  LayoutGrid,
  Receipt,
  Wallet,
} from "lucide-react";

// Abas na ordem em que aparecem; `dica` vira o title do botão.
const ABAS = [
  ["conta", "Conta", Receipt, "Produtos e cliente"],
  ["salao", "Mesa", LayoutGrid, "Mesas e delivery"],
  ["pagamento", "Pagar", Wallet, "Formas e valor"],
];

const BASE_ABA = "flex min-h-11 flex-wrap items-center justify-center gap-x-1.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition active:scale-[0.98]";
const ABA_ATIVA = "btn-laranja text-[#012E46]";
const ABA_INATIVA = "bg-[var(--pp-bg)] text-[var(--pp-text-body)]";

function BotaoAba({ aba: [id, rotulo, Icone, dica], ativa, total, aoEscolher }) {
  const corTotal = ativa ? "text-[#012E46]" : "text-[var(--pp-primary-text)]";
  return (
    <button
      type="button"
      onClick={() => aoEscolher?.(id)}
      aria-current={ativa ? "page" : undefined}
      title={dica}
      className={`${BASE_ABA} ${ativa ? ABA_ATIVA : ABA_INATIVA}`}
    >
      <Icone size={18} aria-hidden="true" />
      <span>{rotulo}</span>
      {total && (
        <span className={`max-w-full truncate text-[10px] font-semibold tabular-nums ${corTotal}`}>{total}</span>
      )}
    </button>
  );
}

/**
 * Navegação do celular (< md) — prioriza Conta (produtos) e Pagar. A partir
 * de md (tablet, 768px+) os dois painéis já ficam lado a lado e esta barra
 * some.
 */
export default function PdvMobileNav({ ativo = "conta", onChange, temConta = false, totalLabel = "" }) {
  // O total só aparece na aba Pagar, e só quando há conta aberta.
  const totalDaAba = (id) => (id === "pagamento" && temConta && totalLabel ? totalLabel : "");
  return (
    <nav
      aria-label="Áreas do PDV"
      className="shrink-0 border-b border-[var(--pp-border)] bg-[var(--pp-surface)] px-2 pt-1 md:hidden"
    >
      <div className="grid grid-cols-3 gap-1">
        {ABAS.map((aba) => (
          <BotaoAba key={aba[0]} aba={aba} ativa={ativo === aba[0]} total={totalDaAba(aba[0])} aoEscolher={onChange} />
        ))}
      </div>
    </nav>
  );
}
