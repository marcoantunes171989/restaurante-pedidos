// Peças compartilhadas da tela Entregadores: botão (+), linha de uma entrega
// que expande para os produtos e o resumo de produtos agrupados.
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatarMinutos } from "../../../lib/entregadoresApi";
import { formatarQuantidade, hora, itensDoPedido, numeroDoPedido, produtosAgrupados, temposDaEntrega, valorDaEntrega } from "../../../lib/relatorios/analiseEntregas.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";
import TrajetoEntrega from "./TrajetoEntrega.jsx";

const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");

/** Botão redondo (+)/(−) que abre e fecha uma linha. Petróleo, como as ações do admin. */
export function BotaoExpandir({ aberto, onClick, rotulo, controla }) {
  const Icone = aberto ? Minus : Plus;
  return (
    <button type="button" onClick={onClick} aria-expanded={aberto} aria-controls={controla} aria-label={`${aberto ? "Fechar" : "Abrir"} ${rotulo}`}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525] ${aberto ? "border-[#012E46] bg-[#012E46] text-white" : "border-[#012E46]/30 bg-white text-[#012E46] hover:border-[#012E46]"}`}>
      <Icone className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** Lista de produtos de uma entrega (ou de várias, já somados). */
export function ListaProdutos({ itens = [], id }) {
  if (!itens.length) return <p id={id} className="text-xs text-[#667085]">Sem itens neste pedido.</p>;
  return (
    <ul id={id} className="divide-y divide-[#EEF2F4] rounded-xl border border-[var(--pp-border)] bg-white">
      {itens.map((it, i) => (
        <li key={`${it.nome}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2 text-[13px]">
          <span className="min-w-0">
            <span className="font-semibold text-[#012E46] tabular-nums">{formatarQuantidade(it.quantidade)}x</span>{" "}
            <span className="text-[#1F2933]">{it.nome}</span>
            {it.obs && <span className="block text-[11px] text-[#667085]">{it.obs}</span>}
          </span>
          <span className="shrink-0 tabular-nums text-[#475467]">{formatCurrency(it.valor)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Produtos somados de um conjunto de entregas, como chips ("3x X-Burger"). */
export function ProdutosAgrupados({ entregas = [], maximo = 12 }) {
  const lista = produtosAgrupados(entregas);
  if (!lista.length) return null;
  const visiveis = lista.slice(0, maximo);
  return (
    <div>
      <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#667085]">Produtos entregues (somados)</p>
      <ul className="flex flex-wrap gap-1.5">
        {visiveis.map((p) => (
          <li key={p.nome} className="rounded-full border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[12px] text-[#344054]">
            <span className="font-semibold text-[#012E46] tabular-nums">{formatarQuantidade(p.quantidade)}x</span> {p.nome}
          </li>
        ))}
        {lista.length > maximo && <li className="px-1 py-1 text-[12px] text-[#667085]">+{lista.length - maximo} outro(s)</li>}
      </ul>
    </div>
  );
}

/**
 * Uma entrega: número, cliente, horários e valor. O (+) abre os produtos.
 * `emRota` mostra há quanto tempo está na rua; senão mostra rota e confirmação.
 */
export function LinhaEntrega({ pedido, emRota = false, agora = new Date(), mostrarData = false }) {
  const [aberto, setAberto] = useState(false);
  const t = temposDaEntrega(pedido, agora);
  const idProdutos = `produtos-${pedido.id}`;
  const atrasado = emRota && t.emRotaHa != null && t.emRotaHa >= 45;
  const confirmada = !!pedido.entregueClienteEmISO;
  return (
    <li className="py-2" data-testid="linha-entrega">
      <div className="flex items-center gap-3">
        <BotaoExpandir aberto={aberto} onClick={() => setAberto((v) => !v)} rotulo={`produtos do pedido ${numeroDoPedido(pedido)}`} controla={idProdutos} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] font-semibold text-[#1F2933]">
            Pedido #{numeroDoPedido(pedido)}
            <span className="font-normal text-[#667085]">{pedido.customer || "Cliente"}</span>
          </p>
          <p className="text-[11px] text-[#667085]">
            {mostrarData && `${dataCurta(pedido.saiuEntregaEmISO)} · `}Saiu {hora(pedido.saiuEntregaEmISO)}
            {emRota
              ? <> · <span className={atrasado ? "font-semibold text-[var(--pp-warning-text)]" : ""}>na rua há {formatarMinutos(t.emRotaHa)}</span></>
              : confirmada ? ` · entregue ${hora(pedido.entregueClienteEmISO)} · rota ${formatarMinutos(t.rota)}` : " · sem confirmação do código"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold tabular-nums text-[#012E46]">{formatCurrency(valorDaEntrega(pedido))}</p>
          <p className={`text-[11px] ${pedido.paymentStatus === "paid" ? "text-[#1F7A3D]" : "text-[#667085]"}`}>{pedido.paymentStatus === "paid" ? "Pago" : `Cobrar${pedido.pagamentoForma ? `: ${pedido.pagamentoForma}` : " na entrega"}`}</p>
        </div>
      </div>
      {aberto && (
        <div className="mt-2 space-y-2 pl-12">
          <ListaProdutos id={idProdutos} itens={itensDoPedido(pedido)} />
          {/* Entrega do histórico: o caminho percorrido e onde o código foi confirmado (migration 308). */}
          {!emRota && <TrajetoEntrega pedidoId={pedido.id} />}
        </div>
      )}
    </li>
  );
}
