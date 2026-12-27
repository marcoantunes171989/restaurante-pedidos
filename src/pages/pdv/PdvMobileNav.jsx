// Pacotes externos
import {
  LayoutGrid,
  Receipt,
  Wallet,
} from "lucide-react";

// Abas na ordem em que aparecem; `dica` vira o title do botão.
const ABAS_DA_NAVEGACAO = [
  ["conta", "Conta", Receipt, "Produtos e cliente"],
  ["salao", "Mesa", LayoutGrid, "Mesas e delivery"],
  ["pagamento", "Pagar", Wallet, "Formas e valor"],
];

const BASE_ABA = "flex min-h-11 flex-wrap items-center justify-center gap-x-1.5 rounded-lg px-1 py-1 text-xs font-semibold transition active:scale-[0.98]";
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
        <span className={`max-w-full truncate text-xs font-semibold tabular-nums ${corTotal}`}>{total}</span>
      )}
    </button>
  );
}

// Barra de abas do celular (abaixo de md) que alterna entre Conta, Mesa e Pagar.
// Do tablet (768px) em diante os painéis ficam lado a lado e a barra desaparece.
export default function PdvMobileNav({ ativo = "conta", onChange, temConta = false, totalLabel = "" }) {
  // Só a aba Pagar mostra o total, e apenas com uma conta aberta.
  const totalDaAba = (id) => (id === "pagamento" && temConta ? totalLabel : "");
  return (
    <nav
      aria-label="Áreas do PDV"
      className="shrink-0 border-b border-[var(--pp-border)] bg-white px-2 py-1.5 md:hidden"
    >
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F7F9FA] p-1">
        {ABAS_DA_NAVEGACAO.map((aba) => (
          <BotaoAba key={aba[0]} aba={aba} ativa={ativo === aba[0]} total={totalDaAba(aba[0])} aoEscolher={onChange} />
        ))}
      </div>
    </nav>
  );
}
