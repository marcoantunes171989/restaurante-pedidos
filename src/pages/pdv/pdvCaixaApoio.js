// Peças da tela do caixa que não dependem de React nem do estado: anotação interna da conta,
// regras de quantidade dos itens e os dados que a divisão da conta recebe.

// Bibliotecas, hooks e componentes compartilhados
import {
  abertoPorLinha,
  itensDaDivisao,
} from "../../lib/contaParcial";

// Módulos do PDV
import {
  ehMesaBalcao,
  itemPorPeso,
} from "./pdvHelpers";
import { centavosDoItem } from "../../lib/valorDoItem.js";

// ── Anotação interna (fica só neste aparelho) ───────────────────────

const chaveDaObservacao = (lojaId, mesa) => `pedidoPrime:obsInterna:${lojaId || "geral"}:${mesa || "-"}`;

/** Anotação interna: por mesa (como sempre); no balcão, por comanda (cada cliente é uma conta). */
export const refObsConta = (conta) => (conta && ehMesaBalcao(conta.mesa) ? conta.key : conta?.mesa);

/** Sem armazenamento no aparelho (navegação privada, bloqueio), a anotação simplesmente não existe. */
function noArmazenamento(acao, seFalhar) {
  try {
    return acao();
  } catch {
    return seFalhar;
  }
}

export function lerObsInterna(lojaId, mesa) {
  return noArmazenamento(() => localStorage.getItem(chaveDaObservacao(lojaId, mesa)) || "", "");
}

/** Texto vazio apaga a anotação. */
export function salvarObsInterna(lojaId, mesa, texto) {
  noArmazenamento(() => {
    const chave = chaveDaObservacao(lojaId, mesa);
    if (texto) localStorage.setItem(chave, texto);
    else localStorage.removeItem(chave);
  }, undefined);
}

// ── Quantidade dos itens ────────────────────────────────────────────

const quantidadeDe = (item) => Number(item.quantity) || 0;

/**
 * Tirar quantidade de um item que já teve parte paga só pode ir até o que sobra depois do pago.
 * `pagos`: itens já pagos do demonstrativo ({ nome, preco, qtd }); `pedidos`: pedidos da conta.
 */
export function retiradaAtingeParteJaPaga({ alvo, novaQtd, pagos, pedidos }) {
  if (!alvo || !(novaQtd < quantidadeDe(alvo))) return false;
  const mesmoProduto = (item) => item.name === alvo.name && Number(item.price) === Number(alvo.price);
  const pago = pagos.find((p) => p.nome === alvo.name && Number(p.preco) === Number(alvo.price));
  if (!pago) return false;
  // Soma por pedido e depois entre pedidos (a mesma ordem de contas de sempre).
  const naConta = pedidos.reduce((soma, pedido) => soma + (pedido.items || []).filter(mesmoProduto).reduce((t, item) => t + quantidadeDe(item), 0), 0);
  return naConta - (quantidadeDe(alvo) - novaQtd) < pago.qtd - 0.005;
}

/**
 * Separar itens para outra mesa não pode levar o que já foi pago: o pagamento fica na conta de origem e o destino
 * cobraria de novo. `itens`: linhas marcadas; `pagamentos`: o que já entrou; `totalCom(subtotal)`: quanto a conta
 * passaria a cobrar (com taxa, desconto, acréscimo e cupom dela).
 */
export function separacaoAtingeParteJaPaga({ itens = [], pagos = [], pagamentos = [], pedidos = [], totalCom = (subtotal) => subtotal }) {
  const totalPago = pagamentos.reduce((t, p) => t + (Number(p.valor) || 0), 0);
  if (!(totalPago > 0)) return false;
  const marcados = itens.map((i) => (pedidos.find((p) => p.id === i.orderId)?.items || [])[i.index]).filter(Boolean);
  const naConta = pedidos.flatMap((pedido) => pedido.items || []);
  const produtoPago = pagos.some((pago) => {
    const mesmoProduto = (item) => item.name === pago.nome && Number(item.price) === Number(pago.preco);
    const qtd = (lista) => lista.filter(mesmoProduto).reduce((t, item) => t + quantidadeDe(item), 0);
    return qtd(marcados) > 0 && qtd(naConta) - qtd(marcados) < pago.qtd - 0.005;
  });
  if (produtoPago) return true;
  // Pagamento só por valor: o que fica na conta precisa cobrir o que já foi recebido. Cada parcela arredonda até 1 centavo.
  const valor = (lista) => lista.reduce((t, item) => t + centavosDoItem(item.price, quantidadeDe(item)), 0);
  return totalCom((valor(naConta) - valor(marcados)) / 100) < totalPago - 0.01 * pagamentos.length - 0.005;
}

/** Itens do pedido com a nova quantidade na posição `index`; zero ou menos tira o item. */
export function itensComQuantidade(itens, index, novaQtd) {
  const proximos = [...itens];
  if (novaQtd <= 0) proximos.splice(index, 1);
  else proximos[index] = { ...proximos[index], quantity: novaQtd };
  return proximos;
}

/** O peso só vem da balança: item pesado não muda de quantidade à mão (só sai da conta). */
export const quantidadeManualEmItemPesado = (item, novaQtd) => novaQtd > 0 && itemPorPeso(item);

/** Observação da venda nova vai no primeiro item, depois da que ele já tinha. */
export function itensComObservacao(itens, observacao) {
  if (!observacao || !itens[0]) return itens;
  const [primeiro, ...demais] = itens;
  return [{ ...primeiro, observation: [primeiro.observation, observacao].filter(Boolean).join(" — ") }, ...demais];
}

/** Quilos pesados numa lista de itens. */
export const totalEmKg = (itens) => itens.filter((i) => i.unidade === "kg").reduce((soma, i) => soma + (Number(i.quantity) || 0), 0);

// ── Divisão da conta ────────────────────────────────────────────────

/** Linhas que a tela de divisão mostra: o que falta pagar em cada item e o valor com a taxa de serviço. */
export function linhasDaDivisao(itens, abertos, { taxaPct, taxaRemovida }) {
  const fatorTaxa = 1 + (taxaRemovida ? 0 : taxaPct) / 100;
  return abertoPorLinha(itens, abertos).map((qtdAberta, i) => {
    const item = itens[i];
    return {
      key: item.key,
      name: item.name,
      quantity: item.quantity,
      qtdAberta,
      total: (centavosDoItem(item.price, item.quantity) / 100) * fatorTaxa,
    };
  });
}

/**
 * Parcela de pagamento criada pela divisão da conta. `escolhidos` são as linhas ({ key, divisor })
 * que esta parte vai pagar; cada uma entra com no máximo o que ainda falta pagar dela.
 */
export function parcelaDaDivisao({ forma, formaId, valor, parte, escolhidos = [], rotulo }, { itens, abertos, id }) {
  const faltaPorLinha = abertoPorLinha(itens, abertos);
  const pagos = itensDaDivisao(abertos, escolhidos.map(({ key, divisor }) => {
    const i = itens.findIndex((x) => x.key === key);
    const item = itens[i];
    // Teto = o que ainda falta desta linha; sem ele a sobra sairia do mesmo produto em outro pedido.
    const qtdDaParte = (Number(item?.quantity) || 0) / divisor;
    return { pedidoId: item?.orderId, nome: item?.name, preco: item?.price, qtd: Math.min(qtdDaParte, faltaPorLinha[i] || 0) };
  }), valor);
  return {
    id,
    forma, formaId: formaId ?? null, valor, ...(parte ? { parte } : {}),
    ...(pagos.length ? { itens: pagos } : {}), ...(rotulo ? { pagador: rotulo } : {}),
  };
}
