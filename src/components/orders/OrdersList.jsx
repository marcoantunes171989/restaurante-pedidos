import { rotuloComandaOuContato, rotuloMesa } from "../../lib/numeroPedido";
import OrderActionButton from "./OrderActionButton.jsx";
import OrderActionsMenu from "./OrderActionsMenu";
import OrderOriginBadge from "./OrderOriginBadge";
import OrderStatusBadge from "./OrderStatusBadge";
import OrdersEmptyState from "./OrdersEmptyState";

// Cabeçalho da tabela: [título, classes]. "Setor" só aparece a partir de 1024px.
const CLASSE_PADRAO_DO_CABECALHO = "px-3 pb-2";
const CABECALHOS = [
  ["Pedido"], ["Cliente"], ["Origem"], ["Status"], ["Tempo"],
  ["Setor", "hidden px-3 pb-2 lg:table-cell"],
  ["Ação", "px-3 pb-2 text-right"],
];

// "Mesa 4 · CMD-0001": a mesa (sem o complemento) junto da comanda ou do contato.
function descreverLocal(pedido) {
  const [mesa] = String(pedido.table || "").split(" · ");
  return [rotuloMesa(mesa || pedido.table), rotuloComandaOuContato(pedido)].filter(Boolean).join(" · ");
}

function LinhaDoPedido({
  o, deriveVariant, acaoPrincipal, origemDe, haTxt, numeroPedido, setoresPresentes, metaSetor, itensDoSetor,
  context = "orders", podeCancelar = false, onCancelar, onImprimir,
}) {
  const variante = deriveVariant(o);
  const setores = setoresPresentes(o);
  return (
    <tr className="rounded-xl bg-[var(--pp-surface)] shadow-[0_1px_2px_rgba(43,35,32,0.04)]">
      <td
        className="rounded-l-xl px-3 py-3 align-top"
      >
        <p className="font-semibold text-[var(--pp-text)]">Pedido Nº {numeroPedido[o.id] ?? "—"}</p>
        <p className="text-xs text-[var(--pp-text-muted)]">{descreverLocal(o)}</p>
      </td>
      <td
        className="px-3 py-3 align-top font-semibold text-[var(--pp-text)]"
      >{o.customer || "Cliente"}</td>
      <td className="px-3 py-3 align-top"><OrderOriginBadge origem={origemDe(o)} /></td>
      <td
        className="px-3 py-3 align-top"
      ><OrderStatusBadge variante={variante} /></td>
      <td
        className="px-3 py-3 align-top tabular-nums text-[var(--pp-text-body)]"
      >{haTxt(o) || "—"}</td>
      <td
        className="hidden px-3 py-3 align-top text-[var(--pp-text-body)] lg:table-cell"
      >{setores.join(", ") || "—"}</td>
      <td
        className="rounded-r-xl px-3 py-3 text-right align-top"
      >
        <div className="flex justify-end gap-2">
          <OrderActionButton
            a={acaoPrincipal(o)}
            variante={variante}
            compact
          />
          <OrderActionsMenu
            order={o}
            variante={variante}
            context={context}
            setoresNoPedido={setores}
            origemDe={origemDe}
            haTxt={haTxt}
            numeroPedido={numeroPedido}
            itensDoSetor={itensDoSetor}
            metaSetor={metaSetor}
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

function TabelaDePedidos({ pedidos, acoes }) {
  return (
    <div
      className="hidden overflow-x-auto md:block"
    >
      <table
        className="w-full min-w-[680px] border-separate border-spacing-y-2 text-sm"
      >
        <thead>
          <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
            {CABECALHOS.map(([titulo, classes = CLASSE_PADRAO_DO_CABECALHO]) => <th key={titulo} className={classes}>{titulo}</th>)}
          </tr>
        </thead>
        <tbody>
          {pedidos.map((pedido) => <LinhaDoPedido key={pedido.id} o={pedido} {...acoes} />)}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pedidos em lista (tema claro): tabela a partir de 768px e, abaixo disso, os
 * mesmos cards do Kanban. Dados e ações são os mesmos das colunas.
 */
export default function OrdersList({ pedidos = [], vazioTitulo, vazioDescricao, ...acoes }) {
  if (!pedidos.length) {
    return <OrdersEmptyState titulo={vazioTitulo} descricao={vazioDescricao} variante="lista" />;
  }
  const { deriveVariant, renderCard } = acoes;
  return (
    <>
      <div
        className="flex flex-col gap-3 md:hidden"
      >
        {pedidos.map((pedido) => renderCard(pedido, deriveVariant(pedido)))}
      </div>
      <TabelaDePedidos pedidos={pedidos} acoes={acoes} />
    </>
  );
}
