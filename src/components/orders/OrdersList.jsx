import { rotuloComandaOuContato, rotuloMesa } from "../../lib/numeroPedido";
import OrderActionButton from "./OrderActionButton";
import OrderActionsMenu from "./OrderActionsMenu";
import OrderOriginBadge from "./OrderOriginBadge";
import OrderStatusBadge from "./OrderStatusBadge";
import OrdersEmptyState from "./OrdersEmptyState";

// Colunas da tabela: [título, classes]. "Setor" só aparece a partir de 1024px.
const CLASSE_COLUNA_PADRAO = "px-3 pb-2";
const COLUNAS_DA_TABELA = [
  ["Pedido"], ["Cliente"], ["Origem"], ["Status"], ["Tempo"],
  ["Setor", "hidden px-3 pb-2 lg:table-cell"],
  ["Ação", "px-3 pb-2 text-right"],
];

function LinhaDoPedido({
  o, deriveVariant, acaoPrincipal, origemDe, haTxt, numeroPedido, setoresPresentes, metaSetor, itensDoSetor,
  context = "orders", podeCancelar = false, onCancelar, onImprimir,
}) {
  const variante = deriveVariant(o);
  const setores = setoresPresentes(o);
  const [mesa] = String(o.table || "").split(" · ");
  const localDoPedido = [rotuloMesa(mesa || o.table), rotuloComandaOuContato(o)].filter(Boolean).join(" · ");
  return (
    <tr className="rounded-xl bg-[var(--pp-surface)] shadow-[0_1px_2px_rgba(43,35,32,0.04)]">
      <td className="rounded-l-xl px-3 py-3 align-top">
        <p className="font-semibold text-[var(--pp-text)]">Pedido Nº {numeroPedido[o.id] ?? "—"}</p>
        <p className="text-xs text-[var(--pp-text-muted)]">{localDoPedido}</p>
      </td>
      <td className="px-3 py-3 align-top font-semibold text-[var(--pp-text)]">{o.customer || "Cliente"}</td>
      <td className="px-3 py-3 align-top"><OrderOriginBadge origem={origemDe(o)} /></td>
      <td className="px-3 py-3 align-top"><OrderStatusBadge variante={variante} /></td>
      <td className="px-3 py-3 align-top tabular-nums text-[var(--pp-text-body)]">{haTxt(o) || "—"}</td>
      <td className="hidden px-3 py-3 align-top text-[var(--pp-text-body)] lg:table-cell">{setores.join(", ") || "—"}</td>
      <td className="rounded-r-xl px-3 py-3 text-right align-top">
        <div className="flex justify-end gap-2">
          <OrderActionButton a={acaoPrincipal(o)} variante={variante} compact />
          <OrderActionsMenu
            order={o}
            variante={variante}
            context={context}
            setoresNoPedido={setores}
            origemDe={origemDe}
            haTxt={haTxt}
            numeroPedido={numeroPedido}
            metaSetor={metaSetor}
            itensDoSetor={itensDoSetor}
            podeCancelar={podeCancelar}
            onCancelar={onCancelar}
            onImprimir={onImprimir}
            compact
          />
        </div>
      </td>
    </tr>
  );
}

/**
 * Pedidos em lista (tema claro): tabela a partir de 768px e, abaixo disso, os
 * mesmos cards do Kanban. Dados e ações são os mesmos das colunas.
 */
export default function OrdersList({ pedidos = [], vazioTitulo, vazioDescricao, ...acoes }) {
  if (pedidos.length === 0) {
    return <OrdersEmptyState variante="lista" titulo={vazioTitulo} descricao={vazioDescricao} />;
  }
  const { deriveVariant, renderCard } = acoes;
  return (
    <>
      <div className="flex flex-col gap-3 md:hidden">
        {pedidos.map((pedido) => renderCard(pedido, deriveVariant(pedido)))}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[680px] border-separate border-spacing-y-2 text-sm">
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
              {COLUNAS_DA_TABELA.map(([titulo, classes = CLASSE_COLUNA_PADRAO]) => (
                <th key={titulo} className={classes}>{titulo}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pedidos.map((pedido) => <LinhaDoPedido key={pedido.id} o={pedido} {...acoes} />)}
          </tbody>
        </table>
      </div>
    </>
  );
}
