// Contas do "Resumo do turno" do caixa: o que está em aberto, o que já entrou e por qual forma.
import { resumoDosPedidos } from "../../lib/parametrosCaixa";
import { ehPedidoExterno } from "./pdvHelpers";

const somar = (lista, valorDe) => lista.reduce((soma, x) => soma + (Number(valorDe(x)) || 0), 0);
const media = (lista) => (lista.length ? somar(lista, (v) => v.total) / lista.length : 0);
const percentual = (parte, todo) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);
const quando = (o) => new Date(o.updatedAtISO || o.createdAtISO || 0);

/** "PIX + Dinheiro" → as duas; sem forma registrada, "Não informado". */
function formasDoPedido(o) {
  const formas = String(o.pagamentoForma || "").split("+").map((s) => s.trim()).filter(Boolean);
  return formas.length ? formas : ["Não informado"];
}

/** Total por forma de pagamento; pedido pago em várias formas é dividido em partes iguais. */
function totaisPorForma(vendas, base) {
  const formas = new Map();
  for (const { pedido, total } of vendas) {
    const nomes = formasDoPedido(pedido);
    for (const nome of nomes) {
      const atual = formas.get(nome) || { nome, valor: 0, qtd: 0 };
      formas.set(nome, { nome, valor: atual.valor + total / nomes.length, qtd: atual.qtd + 1 });
    }
  }
  return [...formas.values()]
    .map((f) => ({ ...f, pct: percentual(f.valor, base) }))
    .sort((a, b) => b.valor - a.valor);
}

export function analisarTurno({
  contasAbertas = [], pagosHoje = [], taxaPct = 0,
  mesasDisponiveis = 0, mesasOcupadas = 0, totalMesas = 0, faturamentoDia = 0,
} = {}) {
  const contas = contasAbertas || [];
  const pagos = pagosHoje || [];
  const vendas = pagos.map((pedido) => ({ pedido, total: resumoDosPedidos([pedido], taxaPct).total, externo: ehPedidoExterno(pedido) }));
  const mesa = vendas.filter((v) => !v.externo);
  const delivery = vendas.filter((v) => v.externo);
  const fatMesa = somar(mesa, (v) => v.total);
  const fatDelivery = somar(delivery, (v) => v.total);
  return {
    contasMesa: contas.filter((c) => !c.externo),
    contasDelivery: contas.filter((c) => c.externo),
    totalAberto: somar(contas, (c) => c.total),
    qtdAberto: contas.length,
    qtdPagos: pagos.length,
    fatMesa,
    fatDelivery,
    ticketMesa: media(mesa),
    ticketDelivery: media(delivery),
    maiorVenda: vendas.reduce((maior, v) => Math.max(maior, v.total), 0),
    porForma: totaisPorForma(vendas, faturamentoDia > 0 ? faturamentoDia : fatMesa + fatDelivery),
    ocupacaoPct: percentual(mesasOcupadas, totalMesas > 0 ? totalMesas : mesasDisponiveis + mesasOcupadas),
    // Mais recentes primeiro.
    pagosOrdenados: [...pagos].sort((a, b) => quando(b) - quando(a)),
  };
}
