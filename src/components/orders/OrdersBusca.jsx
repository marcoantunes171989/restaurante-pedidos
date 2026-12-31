import { Search, X } from "lucide-react";
import { ehBuscaPorNumero, normalizarBusca } from "../../lib/buscaPedido";

// Atalhos de um toque: cada chip acrescenta (ou tira) a palavra na busca. Vários chips = todos precisam casar.
// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export const CHIPS_BUSCA = [
  { rotulo: "Externo", termo: "externo" },
  { rotulo: "Interno", termo: "interno" },
  { rotulo: "WhatsApp", termo: "whatsapp" },
  { rotulo: "Pix", termo: "pix" },
  { rotulo: "Cartão", termo: "cartao" },
  { rotulo: "Dinheiro", termo: "dinheiro" },
  { rotulo: "Pago", termo: "pago" },
  { rotulo: "Em aberto", termo: "em aberto" },
];

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const regexDoTermo = (termo) => new RegExp(`(^| )${escapar(termo)}( |$)`);

/** O chip está ligado? (a palavra aparece inteira na busca) */
// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export function chipAtivo(valor, termo) {
  return regexDoTermo(termo).test(normalizarBusca(valor));
}

/** Liga/desliga o chip no texto da busca. Se a busca é um número de pedido, o chip substitui o número. */
// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export function alternarChip(valor, termo) {
  const atual = normalizarBusca(valor);
  if (chipAtivo(valor, termo)) return atual.replace(regexDoTermo(termo), " ").replace(/\s+/g, " ").trim();
  if (!atual || ehBuscaPorNumero(valor)) return termo;
  return `${atual} ${termo}`;
}

/**
 * Campo de busca das centrais de pedidos (Pedidos, Cozinha, Bar, quadro da cozinha). A regra de busca é a mesma em todo o sistema:
 * lib/buscaPedido.js (número, tipo externo/interno/whatsapp, pagamento, cliente, telefone, itens, valor…).
 */
export default function OrdersBusca({ valor, onChange, className = "mb-4", chips = true, placeholder = "Buscar por Pedido Nº, externo, interno, whatsapp, pix, cliente, item…" }) {
  return (
    <div className={className}>
      <label className="relative block">
        <span className="sr-only">Buscar pedido</span>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input
          type="search" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label="Buscar pedido"
          className="min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-10 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]"
        />
        {valor && (
          <button type="button" onClick={() => onChange("")} aria-label="Limpar busca"
            className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </label>
      {chips && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Atalhos de busca">
          {CHIPS_BUSCA.map((c) => {
            const ativo = chipAtivo(valor, c.termo);
            return (
              <button key={c.termo} type="button" aria-pressed={ativo} onClick={() => onChange(alternarChip(valor, c.termo))}
                className={`min-h-[32px] rounded-full px-3 text-[12px] font-semibold transition ${ativo ? "bg-[#012E46] text-white" : "bg-white text-[#012E46] ring-1 ring-[#012E46]/20 hover:bg-[#012E46]/5"}`}>
                {c.rotulo}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
