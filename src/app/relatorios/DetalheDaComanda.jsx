// Janela de detalhe de uma comanda/atendimento do relatório de permanência:
// indicadores, linha do tempo, resumo, produtos, financeiro, auditoria,
// histórico do cliente e insights. Compara a comanda com as médias do período.
import { CalendarDays, ChartColumn, Check, ChevronRight, CircleDollarSign, CreditCard, Flag, MessageCircle, Package, Target, Timer, TrendingUp } from "lucide-react";
import { PrimeButton } from "../../components/Prime.jsx";
import { useState } from "react";
import PainelDetalhe from "../../components/ModalCentral.jsx";
import { LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { rotuloComanda } from "../../lib/numeroPedido.js";
import { orderTotal } from "../pedidoUtil";
import { custoDoPedido } from "./cupomAnalise.js";
import { statusMap } from "../statusPedido";
import { BadgeEstoque } from "./emblemas.jsx";
import { TimelineVenda } from "./cupomVisual.jsx";
import { minutosEntreISO } from "./tempoEContato.js";

const TITULO_DA_SECAO = "mb-2 text-xs font-semibold uppercase tracking-widest text-[#64748B]";
const CAIXA_DE_LISTA = "divide-y divide-[#F1F5F9] rounded-xl border border-[var(--pp-border)]";
const LINHA_FINANCEIRA = "flex items-center justify-between px-3.5 py-2 text-sm";

function Secao({ titulo, children }) {
  return <div><p className={TITULO_DA_SECAO}>{titulo}</p>{children}</div>;
}

// Cartão pequeno [rótulo, valor] das grades de auditoria e histórico.
function CartaoDeFato({ rotulo, valor }) {
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-[#F8FAFC] p-2.5">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#64748B]">{rotulo}</p>
      <p className="mt-0.5 pp-cabe text-xs font-semibold text-[#0D1B2A]">{valor}</p>
    </div>
  );
}

const GradeDeFatos = ({ fatos }) => (
  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
    {fatos.map(([r, v]) => <CartaoDeFato key={r} rotulo={r} valor={v} />)}
  </div>
);

const rotuloDoStatus = (status) => statusMap[status]?.label || status;

export function ItemComandaDetalheE({ item }) {
  const [aberto, setAberto] = useState(false);
  const temDetalhe = item.removedIngredients?.length > 0 || item.extraIngredients?.length > 0 || !!item.observation;
  const chip = (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusMap[item.statusPedido]?.chip || "border-slate-200 bg-slate-100 text-slate-600"}`}>{rotuloDoStatus(item.statusPedido)}</span>
  );
  const seta = temDetalhe && <ChevronRight className={`mr-1 inline h-3.5 w-3.5 align-[-2px] transition ${aberto ? "rotate-90" : ""}`} aria-hidden="true" />;
  return (
    <div className="rounded-xl border border-[var(--pp-border)]">
      <button type="button" onClick={() => temDetalhe && setAberto((v) => !v)}
        className={`grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-2 px-3 py-2.5 text-left text-xs sm:grid-cols-[1fr_60px_70px_80px_90px] ${temDetalhe ? "cursor-pointer hover:bg-[#F8FAFC]" : "cursor-default"}`}>
        <span className="pp-cabe font-semibold text-[#0D1B2A]">{seta}{item.name}</span>
        <span className="hidden text-right text-[#64748B] sm:block">{item.quantity}x</span>
        <span className="hidden text-right text-[#64748B] sm:block">{formatCurrency(item.price)}</span>
        <span className="text-right font-semibold text-[#0D1B2A]">{formatCurrency(item.price * item.quantity)}</span>
        <span className="hidden justify-self-end sm:block">{chip}</span>
      </button>
      <p className="px-3 pb-2 text-xs text-[#94A3B8] sm:hidden">{item.quantity}x · un. {formatCurrency(item.price)} · {rotuloDoStatus(item.statusPedido)}</p>
      {aberto && temDetalhe && (
        <div className="space-y-0.5 border-t border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
          {item.removedIngredients?.length > 0 && <p>Ingredientes removidos: {item.removedIngredients.join(", ")}</p>}
          {item.extraIngredients?.length > 0 && <p>Adicionais: {item.extraIngredients.join(", ")}</p>}
          {item.observation && <p>Observações: {item.observation}</p>}
        </div>
      )}
    </div>
  );
}

// Selos que só aparecem quando o dado real sustenta a conclusão.
function indicadoresDaComanda({ c, variacaoPct, mediaTicketGeral, mediaItensGeral, mediaPreparoGeral, historicoCliente, pedidos }) {
  const selos = [];
  if (variacaoPct != null && variacaoPct > 0) selos.push({ texto: "Permanência acima da média", cor: LARANJA });
  if (mediaTicketGeral > 0 && c.ticketMedio > mediaTicketGeral * 1.5) selos.push({ texto: "Ticket alto", cor: "#10B981" });
  if (historicoCliente && historicoCliente.totalPedidos >= 10) selos.push({ texto: "Cliente frequente", cor: "#8B5CF6" });
  const preparos = pedidos.filter((o) => o.preparoEmISO && o.prontoEmISO).map((o) => minutosEntreISO(o.preparoEmISO, o.prontoEmISO));
  const mediaPreparo = preparos.length ? preparos.reduce((s, v) => s + v, 0) / preparos.length : null;
  if (mediaPreparo != null && mediaPreparoGeral > 0 && mediaPreparo > mediaPreparoGeral * 1.3) selos.push({ texto: "Tempo de preparo elevado", cor: "#DC2626" });
  if (mediaItensGeral > 0 && c.itens > mediaItensGeral * 1.5) selos.push({ texto: "Comanda longa", cor: PETROLEO });
  return selos;
}

// Comparações com valores já calculados no período.
function insightsDaComanda({ c, variacaoPct, mediaTempoAtePagamentoGeral, mediaTicketGeral, historicoCliente, horarioReferencia }) {
  const frases = [];
  if (variacaoPct != null && variacaoPct > 20) frases.push(`Tempo acima da média do período (+${variacaoPct.toFixed(0)}%).`);
  if (c.tempoAtePagamento != null && mediaTempoAtePagamentoGeral > 0 && c.tempoAtePagamento > mediaTempoAtePagamentoGeral * 1.3) frases.push("Fluxo lento no fechamento — tempo entre o pedido pronto e o pagamento acima da média.");
  if (historicoCliente && historicoCliente.totalPedidos > 1) frases.push(`Cliente recorrente — ${historicoCliente.totalPedidos} pedido(s) no histórico.`);
  if (mediaTicketGeral > 0 && c.ticketMedio > mediaTicketGeral * 1.3) frases.push("Ticket superior à média do período.");
  if (horarioReferencia && c.horaIni === horarioReferencia.hora) frases.push(`Maior permanência do período costuma ocorrer às ${String(c.horaIni).padStart(2, "0")}h — mesmo horário desta comanda.`);
  return frases;
}

export function ModalDetalheComanda({
  comanda, mediaGeralMinutos, mediaTicketGeral = 0, mediaItensGeral = 0, mediaPreparoGeral = null,
  mediaTempoAtePagamentoGeral = null, horarioReferencia = null, custoPorNome = {}, historicoCliente = null,
  onFechar, onVerCupom, onImprimirCompartilhar,
}) {
  if (!comanda) return null;
  const c = comanda;
  const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR");
  const variacaoPct = mediaGeralMinutos > 0 ? ((c.minutos - mediaGeralMinutos) / mediaGeralMinutos) * 100 : null;
  const pedidosOrdenados = [...c.pedidos].sort((a, b) => new Date(a.createdAtISO) - new Date(b.createdAtISO));
  const ultimoPedido = pedidosOrdenados[pedidosOrdenados.length - 1];
  const prontos = pedidosOrdenados.map((o) => o.prontoEmISO).filter(Boolean);
  const preparos = pedidosOrdenados.map((o) => o.preparoEmISO).filter(Boolean);
  // Linha do tempo da comanda inteira, montada como se fosse um único pedido.
  const pedidoDaLinhaDoTempo = {
    status: ultimoPedido.status, paymentStatus: "paid",
    createdAtISO: c.inicio, preparoEmISO: preparos[0] || null, prontoEmISO: prontos[prontos.length - 1] || null, updatedAtISO: c.fim,
  };
  // Só os itens com custo conhecido entram no lucro e na margem, como no Dashboard.
  const custos = c.pedidos.map((o) => custoDoPedido(o, custoPorNome));
  const vendidoComCusto = custos.reduce((s, x) => s + x.vendido, 0);
  const temCusto = vendidoComCusto > 0;
  const custoCompleto = custos.every((x) => x.completo);
  const lucroEstimado = temCusto ? vendidoComCusto - custos.reduce((s, x) => s + x.custo, 0) : null;
  const margemPct = temCusto ? (lucroEstimado / vendidoComCusto) * 100 : null;
  const subtotal = c.pedidos.reduce((s, o) => s + orderTotal(o), 0);

  const resumo = [
    [CalendarDays, "Abertura", dataHora(c.inicio), "Início do atendimento"],
    [Flag, "Fechamento", dataHora(c.fim), "Encerramento / pagamento"],
    [Timer, "Permanência", formatarDuracaoMin(c.minutos), "Tempo total na mesa"],
    [CircleDollarSign, "Valor total", formatCurrency(c.valor), "Total cobrado"],
    [Target, "Ticket médio", formatCurrency(c.ticketMedio), "Por pedido da comanda"],
    [Package, "Qtde itens", `${c.itens}`, "Itens consumidos"],
    [CreditCard, "Forma de pagamento", c.formaPagamento || "Não informado", "Registrada no pedido"],
    [ChartColumn, "Comparação com a média", variacaoPct != null ? `${variacaoPct >= 0 ? "+" : ""}${variacaoPct.toFixed(0)}%` : "—", "Frente à média do período"],
    [TrendingUp, "Lucro estimado", lucroEstimado != null ? `${formatCurrency(lucroEstimado)} · ${margemPct.toFixed(0)}%` : "—", temCusto ? (custoCompleto ? "Preço − custo do produto" : "Só dos itens com custo") : "Nenhum produto com custo cadastrado"],
  ];
  const selos = indicadoresDaComanda({ c, variacaoPct, mediaTicketGeral, mediaItensGeral, mediaPreparoGeral, historicoCliente, pedidos: pedidosOrdenados });
  const insights = insightsDaComanda({ c, variacaoPct, mediaTempoAtePagamentoGeral, mediaTicketGeral, historicoCliente, horarioReferencia });
  const itens = c.pedidos.flatMap((o) => o.items.map((it, i) => ({ ...it, statusPedido: o.status, chave: `${o.id}-${i}` })));
  const linhasFinanceiras = [
    ["Subtotal", formatCurrency(subtotal)], ["Desconto", "—"], ["Acréscimos", "—"],
    ["Taxa de serviço", formatCurrency(c.valor - subtotal)], ["Taxa de entrega", "—"],
  ];
  const corDoLucro = lucroEstimado == null ? "text-[#94A3B8]" : lucroEstimado >= 0 ? "text-[var(--pp-success)]" : "text-[var(--pp-danger)]";
  const auditoria = [
    ["Criado por", "—"], ["Alterado por", "—"], ["Cancelado por", "—"],
    ["Reimpresso por", "—"], ["Última alteração", dataHora(c.fim)], ["Qtde. reimpressões", "—"],
  ];

  return (
    <PainelDetalhe aberto={!!comanda} ariaLabel={`Detalhe da comanda ${c.comanda}`} onFechar={onFechar} colunas={2} tamanho="xl"
      titulo={rotuloComanda(c.comanda)} badges={<BadgeEstoque status={c.status} />}
      subtitulo={`${c.mesa || "Balcão"} · ${c.canal} · ${rotuloDoStatus(ultimoPedido.status)}`}
      statsLinha={<>
        <span className="text-[#64748B]">Permanência: <b className="text-[#0D1B2A]">{formatarDuracaoMin(c.minutos)}</b></span>
        <span className="text-[#64748B]">Valor total: <b className="text-[#0D1B2A]">{formatCurrency(c.valor)}</b></span>
      </>}
      acoes={<>
        <PrimeButton onClick={() => onVerCupom?.(ultimoPedido)} title="Ver o cupom do pedido mais recente desta comanda" variante="ghost" compacto>Ver cupom</PrimeButton>
        <PrimeButton onClick={() => onImprimirCompartilhar?.(ultimoPedido)} title="Imprimir o cupom do pedido mais recente" variante="ghost" compacto>Imprimir</PrimeButton>
        <PrimeButton onClick={() => onImprimirCompartilhar?.(ultimoPedido)} title="Compartilhar o cupom por WhatsApp" variante="ghost" compacto><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />Compartilhar</PrimeButton>
      </>}>
      {c.pedidos.length > 1 && <p className="-mt-3 text-xs text-[#94A3B8]">Esta comanda agrupa {c.pedidos.length} pedidos — as ações acima usam o cupom do pedido mais recente ({ultimoPedido.id}), pois não existe um cupom único por comanda no modelo de dados.</p>}
      {selos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selos.map((ind, i) => (
            <span key={i} className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: `${ind.cor}1A`, color: PETROLEO }}><Check className="mr-1 inline h-3.5 w-3.5 align-[-2px]" style={{ color: ind.cor }} aria-hidden="true" />{ind.texto}</span>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-[var(--pp-border)] p-4">
        <p className={TITULO_DA_SECAO.replace("mb-2", "mb-3")}>Linha do tempo</p>
        <TimelineVenda pedido={pedidoDaLinhaDoTempo} />
      </div>

      <Secao titulo="Resumo">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {resumo.map(([Icone, titulo, valor, desc]) => (
            <div key={titulo} className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
              <Icone className="h-4 w-4 text-[#012E46]" aria-hidden="true" />
              <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-[#64748B]">{titulo}</p>
              <p className="mt-0.5 pp-cabe text-sm font-semibold text-[#0D1B2A]" title={valor}>{valor}</p>
              <p className="mt-0.5 pp-cabe text-xs text-[#94A3B8]" title={desc}>{desc}</p>
            </div>
          ))}
        </div>
      </Secao>

      <Secao titulo="Produtos da comanda">
        <div className="hidden grid-cols-[1fr_60px_70px_80px_90px] gap-2 px-3 pb-1 text-xs font-semibold uppercase tracking-widest text-[#94A3B8] sm:grid">
          <span>Produto</span><span className="text-right">Qtd.</span><span className="text-right">Unitário</span><span className="text-right">Total</span><span className="justify-self-end">Status</span>
        </div>
        <div className="space-y-1.5">
          {itens.map((it) => <ItemComandaDetalheE key={it.chave} item={it} />)}
        </div>
      </Secao>

      <Secao titulo="Resumo financeiro">
        <div className={CAIXA_DE_LISTA}>
          {linhasFinanceiras.map(([r, v]) => (
            <div key={r} className={LINHA_FINANCEIRA}>
              <span className="text-[#64748B]">{r}</span><span className="font-semibold text-[#334155]">{v}</span>
            </div>
          ))}
          <div className="flex items-center justify-between bg-[#F8FAFC] px-3.5 py-2.5">
            <span className="text-sm font-semibold text-[#0D1B2A]">Total</span><span className="text-base font-semibold text-[#0D1B2A]">{formatCurrency(c.valor)}</span>
          </div>
          <div className={LINHA_FINANCEIRA}>
            <span className="text-[#64748B]">Lucro estimado</span>
            <span className={`font-semibold ${corDoLucro}`}>{lucroEstimado != null ? formatCurrency(lucroEstimado) : "—"}</span>
          </div>
          <div className={LINHA_FINANCEIRA}>
            <span className="text-[#64748B]">Margem</span>
            <span className="font-semibold text-[#334155]">{margemPct != null ? `${margemPct.toFixed(0)}%` : "—"}</span>
          </div>
        </div>
      </Secao>

      <Secao titulo="Auditoria">
        <GradeDeFatos fatos={auditoria} />
        <p className="mt-1.5 text-xs text-[#94A3B8]">Não há coluna de operador/reimpressões por pedido no banco hoje — campos exibidos como "—" não foram inventados.</p>
      </Secao>

      {historicoCliente && (
        <Secao titulo={`Histórico do cliente · ${historicoCliente.nome}`}>
          <GradeDeFatos fatos={[
            ["Total de pedidos", `${historicoCliente.totalPedidos}`], ["Total gasto", formatCurrency(historicoCliente.totalGasto)],
            ["Ticket médio", formatCurrency(historicoCliente.ticketMedio)], ["Frequência", `${historicoCliente.frequenciaMensal.toFixed(1)}/mês`],
            ["Última visita", historicoCliente.ultimaVisita ? new Date(historicoCliente.ultimaVisita).toLocaleDateString("pt-BR") : "—"],
            ["Produto favorito", historicoCliente.produtoFavorito || "—"],
          ]} />
        </Secao>
      )}

      {insights.length > 0 && (
        <Secao titulo="Insights">
          <div className="space-y-1.5">
            {insights.map((txt, i) => (
              <p key={i} className="rounded-xl bg-[#8B5CF6]/10 px-3 py-2 text-xs font-semibold text-[#8B5CF6]">{txt}</p>
            ))}
          </div>
        </Secao>
      )}
    </PainelDetalhe>
  );
}
