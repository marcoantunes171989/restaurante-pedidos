// Pagamento parcial da conta (migration 324): a mesa/comanda continua aberta.
// Aqui ficam o acesso ao banco e as contas do demonstrativo "pago × em aberto"
// (usadas pela tela de pagamento parcial, pela pré-conta e pela lista de mesas).
import { PIN_BLOQUEADO } from "./supervisorPdv";
import { useCallback, useEffect, useRef, useState } from "react";
import { funcaoAusente, mensagemDeRecusaDoCaixa } from "./parametrosCaixa";
import { centavosDoItem } from "./valorDoItem";

const centavos = (v) => Math.round((Number(v) || 0) * 100);
const qtd4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
/** Sobra menor que isto é arredondamento de fração (⅓ + ⅓ + ⅓), não item em aberto. */
const QTD_MINIMA = 0.005;

const FRACOES = [[1 / 2, "½"], [1 / 3, "⅓"], [2 / 3, "⅔"], [1 / 4, "¼"], [3 / 4, "¾"]];

/** 0.5 → "½", 1.5 → "1½", 2 → "2", 0.45 → "0,45". */
export function rotuloFracao(q) {
  const n = Number(q) || 0;
  const inteiro = Math.floor(n + 0.001);
  const resto = n - inteiro;
  if (resto < QTD_MINIMA) return String(inteiro);
  const fracao = FRACOES.find(([v]) => Math.abs(v - resto) < 0.002);
  if (fracao) return `${inteiro > 0 ? inteiro : ""}${fracao[1]}`;
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

const porPeso = (it) => !!(it.porPeso || it.soldByWeight || /^kg$/i.test(it.unit || it.unidade || ""));

/** Uma linha por pedido + produto + preço (o mesmo produto lançado duas vezes soma). */
export function itensDaConta(pedidos = []) {
  const mapa = new Map();
  pedidos.forEach((o) => (o.items || []).forEach((it) => {
    const preco = Number(it.price) || 0;
    const q = Number(it.quantity) || 0;
    if (q <= 0) return;
    const key = `${o.id}|${it.name}|${centavos(preco)}`;
    const linha = mapa.get(key) || { key, pedidoId: o.id, nome: it.name, preco, qtd: 0, porPeso: porPeso(it) };
    linha.qtd = qtd4(linha.qtd + q);
    mapa.set(key, linha);
  }));
  return [...mapa.values()];
}

/** Parciais (vindos do banco) que pertencem aos pedidos desta conta. */
export function parciaisDaConta(parciais = [], pedidoIds = []) {
  const ids = new Set(pedidoIds);
  return parciais.filter((p) => (p.pedidoIds || []).some((id) => ids.has(id)));
}

/**
 * O que já foi pago (por produto) e o que ainda está em aberto.
 * `pagamentos` = parciais/parcelas da conta: { valor, itens?: [{ pedidoId, nome, preco, qtd, valor }] }.
 */
export function demonstrativoDaConta(pedidos = [], pagamentos = []) {
  const linhas = itensDaConta(pedidos).map((l) => ({ ...l, qtdPaga: 0 }));
  const pagos = new Map();
  let semItem = 0;
  pagamentos.forEach((p) => {
    const itens = Array.isArray(p.itens) ? p.itens : [];
    if (!itens.length) { semItem += centavos(p.valor); return; }
    itens.forEach((i) => {
      const chavePago = `${i.nome}|${centavos(i.preco)}`;
      const pago = pagos.get(chavePago) || { nome: i.nome, preco: Number(i.preco) || 0, qtd: 0, valor: 0, porPeso: !!i.porPeso };
      pago.qtd = qtd4(pago.qtd + (Number(i.qtd) || 0));
      pago.valor = (centavos(pago.valor) + centavos(i.valor)) / 100;
      pagos.set(chavePago, pago);
      // Abate primeiro no pedido de origem; se o item mudou de pedido (separação/junção), no mesmo produto e preço.
      let falta = Number(i.qtd) || 0;
      const mesmos = linhas.filter((l) => l.nome === i.nome && centavos(l.preco) === centavos(i.preco))
        .sort((a, b) => (b.pedidoId === i.pedidoId) - (a.pedidoId === i.pedidoId));
      for (const l of mesmos) {
        const usa = Math.min(falta, l.qtd - l.qtdPaga);
        if (usa <= 0) continue;
        l.qtdPaga = qtd4(l.qtdPaga + usa);
        falta -= usa;
      }
    });
  });
  const abertos = linhas
    .map((l) => ({ ...l, qtdAberta: qtd4(l.qtd - l.qtdPaga) }))
    .filter((l) => l.qtdAberta >= QTD_MINIMA)
    .map((l) => ({ ...l, valorAberto: centavosDoItem(l.preco, l.qtdAberta) / 100 }));
  const totalPago = pagamentos.reduce((s, p) => s + centavos(p.valor), 0) / 100;
  return { pagos: [...pagos.values()], abertos, pagoSemItem: semItem / 100, totalPago };
}

/**
 * Valor a cobrar pelos itens marcados: preço dos itens mais a parte proporcional
 * de taxa de serviço, desconto e acréscimo da conta. Marcando tudo o que está
 * aberto, cobra exatamente o restante (sem sobra de centavo).
 */
export function valorDaSelecao({ abertos = [], selecao = {}, subtotal = 0, totalSemEntrega = 0, restante = 0 }) {
  let bruto = 0;
  let tudo = abertos.length > 0;
  abertos.forEach((l) => {
    const q = Math.min(Number(selecao[l.key]) || 0, l.qtdAberta);
    bruto += centavos(l.preco) * q;
    if (l.qtdAberta - q >= QTD_MINIMA) tudo = false;
  });
  if (!(bruto > 0)) return 0;
  if (tudo) return restante;
  const fator = centavos(subtotal) > 0 ? centavos(totalSemEntrega) / centavos(subtotal) : 1;
  return Math.min(restante, Math.round(bruto * fator) / 100);
}

/** Itens marcados no formato gravado no banco (o valor é a parte de cada um no que foi cobrado). */
export function itensDaSelecao(abertos = [], selecao = {}, valorCobrado = 0) {
  const marcados = abertos
    .map((l) => ({ l, q: qtd4(Math.min(Number(selecao[l.key]) || 0, l.qtdAberta)) }))
    .filter(({ q }) => q > 0);
  const bruto = marcados.reduce((s, { l, q }) => s + centavos(l.preco) * q, 0);
  let resto = centavos(valorCobrado);
  return marcados.map(({ l, q }, i) => {
    const valor = i === marcados.length - 1 ? resto : Math.round(centavos(valorCobrado) * (centavos(l.preco) * q) / bruto);
    resto -= valor;
    return { pedidoId: l.pedidoId, nome: l.nome, preco: l.preco, qtd: q, valor: valor / 100, ...(l.porPeso ? { porPeso: true } : {}) };
  });
}

// Itens pagos numa parte de "Dividir a conta". Cada item escolhido (inteiro ou
// fração) é abatido do que ainda está em aberto, e o resultado sai no mesmo
// formato que itensDaSelecao grava.
// Formato de `escolhidos`: [{ pedidoId, nome, preco, qtd }].
export function itensDaDivisao(abertos = [], escolhidos = [], valorCobrado = 0) {
  // key da linha em aberto -> quanto dela já foi separado para esta parte.
  const separadoPorLinha = {};
  const doMesmoProduto = (escolhido) => (linha) => linha.nome === escolhido.nome && centavos(linha.preco) === centavos(escolhido.preco);

  for (const escolhido of escolhidos) {
    let aSeparar = Number(escolhido.qtd) || 0;
    // Linhas do mesmo produto e preço; as do próprio pedido vêm primeiro.
    const candidatas = abertos
      .filter(doMesmoProduto(escolhido))
      .sort((a, b) => (b.pedidoId === escolhido.pedidoId) - (a.pedidoId === escolhido.pedidoId));

    for (const linha of candidatas) {
      const jaSeparado = separadoPorLinha[linha.key] || 0;
      const usa = Math.min(aSeparar, linha.qtdAberta - jaSeparado);
      if (usa <= 0) continue;
      separadoPorLinha[linha.key] = jaSeparado + usa;
      aSeparar -= usa;
    }
  }

  return itensDaSelecao(abertos, separadoPorLinha, valorCobrado);
}

// Quanto de cada linha da tela ({ orderId, name, price, quantity }) ainda está em
// aberto. O demonstrativo soma o mesmo produto do pedido; aqui o valor pago abate
// primeiro as linhas lançadas antes. A varredura vai do fim para o começo, e por
// isso as últimas linhas só ficam em aberto quando sobra quantidade.
export function abertoPorLinha(linhas = [], abertos = []) {
  const restantePorChave = new Map(abertos.map((linha) => [linha.key, linha.qtdAberta]));
  const emAberto = new Array(linhas.length).fill(0);

  for (let posicao = linhas.length; posicao-- > 0;) {
    const linha = linhas[posicao];
    const chave = [linha.orderId, linha.name, centavos(linha.price)].join("|");
    const disponivel = restantePorChave.get(chave) || 0;
    const consumo = Math.min(Number(linha.quantity) || 0, disponivel);
    emAberto[posicao] = qtd4(consumo);
    restantePorChave.set(chave, disponivel - consumo);
  }
  return emAberto;
}

const MENSAGENS = [
  ["parcial_acima_do_saldo", (d) => `Valor acima do que falta nesta conta${d ? ` (R$ ${d.replace(".", ",")})` : ""}.`],
  ["forma_nao_aceita_parcial", () => "Convênio e pontos só no fechamento da conta."],
  ["caixa_invalido", () => "Abra o caixa para receber um pagamento parcial."],
  ["pin_bloqueado", () => PIN_BLOQUEADO],
  ["pin_invalido", () => "PIN do supervisor incorreto."],
  ["parcial_nao_encontrado", () => "Este pagamento já foi estornado ou a conta já foi fechada."],
];

function erroAmigavel(error) {
  const texto = String(error?.message || "");
  const achada = MENSAGENS.find(([c]) => texto.includes(c));
  return new Error(achada ? achada[1](String(error?.details || "").trim()) : mensagemDeRecusaDoCaixa(error) || texto || "Falha ao falar com o banco.");
}

/** null = banco sem a migration 324 (a tela esconde o pagamento parcial). */
export async function buscarParciais(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_conta_parciais", { p_loja_id: lojaId });
  if (error) { if (funcaoAusente(error)) return null; throw erroAmigavel(error); }
  return Array.isArray(data) ? data : null;
}

export async function receberParcial(supabase, p) {
  const { data, error } = await supabase.rpc("app_conta_receber_parcial", {
    p_chave: p.chave,
    p_pedido_ids: p.pedidoIds,
    p_forma: p.forma,
    p_valor: centavos(p.valor) / 100,
    p_itens: p.itens || [],
    p_pagador: p.pagador || null,
    p_caixa_id: p.caixaId ?? null,
  });
  if (error) throw erroAmigavel(error);
  return data;
}

export async function estornarParcial(supabase, { id, pin, caixaId }) {
  const { error } = await supabase.rpc("app_conta_estornar_parcial", { p_id: id, p_pin: pin, p_caixa_id: caixaId ?? null });
  if (error) throw erroAmigavel(error);
}

/**
 * Parciais abertos da loja. Relê quando os pedidos mudam e a cada 15 s, para o
 * que outro caixa recebeu aparecer aqui.
 */
export function useContaParciais(supabase, lojaId, gatilho) {
  const [estado, setEstado] = useState({ lojaId: null, lista: null });
  const pedido = useRef(0);
  const recarregar = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const lista = await buscarParciais(supabase, lojaId);
      if (n === pedido.current) setEstado({ lojaId, lista });
    } catch { /* sem conexão: mantém o que já está na tela */ }
  }, [supabase, lojaId]);
  useEffect(() => {
    const agora = setTimeout(recarregar, 0);
    const t = setInterval(() => { if (!document.hidden) recarregar(); }, 15000);
    return () => { clearTimeout(agora); clearInterval(t); };
  }, [recarregar, gatilho]);
  const atual = estado.lojaId === lojaId ? estado.lista : null;
  return { disponivel: Array.isArray(atual), parciais: atual || VAZIA, recarregar };
}
const VAZIA = [];
