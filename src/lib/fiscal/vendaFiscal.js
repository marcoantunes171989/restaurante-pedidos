// ════════════════════════════════════════════════════════════
//  Venda → rascunho fiscal (Etapa 1 do módulo NF-e/NFC-e) — Pedido Prime
//
//  Converte UMA venda paga (pedidos da conta + pagamento do caixa) no rascunho
//  que o futuro emissor transforma em XML (mod. 65 ou 55). Puro e sem
//  dependências de rede/banco: tudo testável.
//
//  Regras de projeto:
//   - Dinheiro sempre em CENTAVOS inteiros (sem erro de ponto flutuante).
//   - Desconto (cupom + manual) vira vDesc RATEADO por item; acréscimo vira
//     vOutro rateado; a soma dos itens fecha exatamente o total.
//   - Resgate de PONTOS do programa de fidelidade (forma "Pontos" sem código fiscal) é desconto incondicional: sai dos
//     pagamentos e entra no mesmo rateio proporcional por item (vDesc), com texto em infCpl (ver nfeDaVenda). Com código
//     fiscal mapeado (ex.: tPag 19), vale como meio de pagamento.
//   - Taxa de serviço NÃO tem tratamento fixo: a loja (com o contador) escolhe
//     "outras_despesas" (entra na nota como vOutro), "item_separado" (gorjeta
//     de até 10% em item próprio, ver gorjeta.js) ou "fora_da_nota". Sem
//     escolha, a venda fica com pendência — o sistema não decide sozinho.
//   - Taxa de ENTREGA (migration 291): mesma escolha da taxa de serviço, feita pela loja com o
//     contador ("outras_despesas" ou "fora_da_nota", regras.taxaEntrega). Sem escolha, outras despesas.
//   - Códigos de meio de pagamento (tPag) NÃO estão fixos aqui: vêm do mapa
//     configurado (fonte oficial: Informe Técnico de meios de pagamento ENCAT).
//   - Nunca adivinha: produto não encontrado, nome ambíguo, forma sem código
//     ou total divergente viram PENDÊNCIA, e a venda não fica apta.
// ════════════════════════════════════════════════════════════

import { resolverFiscalProduto, pendenciasFiscais } from "../fiscalService.js";
import { centavosDoItem } from "../valorDoItem.js";
import { gorjetaNoLimite, itemDaGorjeta, fiscalDaGorjeta } from "./gorjeta.js";

// ── Dinheiro em centavos ───────────────────────────────────
export function paraCentavos(v) {
  if (v == null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, (m, i, s) => (s.includes(",") ? "" : m)).replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
export function deCentavos(c) {
  return Math.round(c) / 100;
}
function brl(c) {
  const s = (Math.abs(c) / 100).toFixed(2).replace(".", ",");
  return c < 0 ? `-${s}` : s;
}

/**
 * Rateia `totalCentavos` proporcionalmente às `bases` (centavos). A sobra de
 * arredondamento vai, um centavo por vez, para os maiores itens — a soma do
 * resultado é SEMPRE igual ao total.
 */
export function ratearCentavos(totalCentavos, bases = []) {
  const n = bases.length;
  if (!n) return [];
  const total = Math.max(0, Math.round(totalCentavos));
  const out = new Array(n).fill(0);
  if (!total) return out;
  const soma = bases.reduce((s, b) => s + Math.max(0, b), 0);
  // Ordem de recebimento da sobra: maior base primeiro (empate: ordem original).
  const ordem = bases.map((b, i) => [Math.max(0, b), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1]);
  if (!soma) { out[ordem[0]] = total; return out; }
  let usado = 0;
  for (let i = 0; i < n; i++) { out[i] = Math.floor((total * Math.max(0, bases[i])) / soma); usado += out[i]; }
  let sobra = total - usado;
  for (let k = 0; sobra > 0; k = (k + 1) % n, sobra--) out[ordem[k]] += 1;
  return out;
}

// ── Vínculo item do pedido → produto cadastrado ────────────
const normNome = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Hoje o item do pedido guarda só nome/preço/quantidade. Se o item tiver o id
 * do produto (produtoId/productId), ele vence; senão casa pelo nome dentro da
 * MESMA loja. Nome repetido não é escolhido automaticamente.
 * @returns {{ produto: object|null, via: 'id'|'nome'|'ambiguo'|'nenhum' }}
 */
export function vincularProduto(item, produtos = [], lojaId = null) {
  const daLoja = (produtos || []).filter((p) => lojaId == null || p.lojaId == null || String(p.lojaId) === String(lojaId));
  const id = item?.produtoId ?? item?.productId ?? null;
  if (id != null) {
    const p = daLoja.find((x) => String(x.id) === String(id));
    if (p) return { produto: p, via: "id" };
  }
  const alvo = normNome(item?.name ?? item?.nome);
  if (!alvo) return { produto: null, via: "nenhum" };
  const achados = daLoja.filter((p) => normNome(p.name ?? p.nome) === alvo);
  if (achados.length === 1) return { produto: achados[0], via: "nome" };
  if (achados.length > 1) return { produto: null, via: "ambiguo" };
  return { produto: null, via: "nenhum" };
}

/** A forma de pagamento é o resgate de pontos do programa de fidelidade? */
export function ehPagamentoComPontos(nome) {
  return /pontos/i.test(String(nome ?? ""));
}

// ── Pagamentos → meio de pagamento fiscal ──────────────────
/**
 * @param detalhes  [{ forma, valor }] como o caixa grava hoje.
 * @param formas    formas cadastradas da loja [{ id, nome, tipo }].
 * @param mapaMeios { [tipoOuIdDaForma]: codigoMeio } — configuração da loja.
 */
export function mapearPagamentos(detalhes = [], formas = [], mapaMeios = {}) {
  const pendencias = [];
  const pagamentos = (detalhes || []).map((d) => {
    const nome = String(d?.forma ?? "").trim() || "Pagamento";
    const valorCentavos = paraCentavos(d?.valor);
    const cad = (formas || []).find((f) => normNome(f.nome) === normNome(nome)) || null;
    let meio = null;
    if (cad) meio = mapaMeios?.[`id:${cad.id}`] ?? mapaMeios?.[cad.tipo] ?? null;
    // Pontos do programa de fidelidade SEM código fiscal = desconto incondicional (rateado nos itens, ver montarVendaFiscal).
    // Se a loja mapear "Pontos" para um código (ex.: 19), vale como meio de pagamento, como qualquer outra forma.
    const desconto = !meio && ehPagamentoComPontos(nome);
    if (!meio && !desconto) {
      pendencias.push(`Forma "${nome}" sem código de pagamento fiscal configurado.`);
    }
    return { forma: nome, formaId: cad?.id ?? null, tipo: cad?.tipo ?? null, meio, valorCentavos, ...(desconto ? { desconto: true } : {}) };
  });
  return { pagamentos, pendencias };
}

/**
 * Composição da conta fechada no caixa (o PDV calcula; a baixa passa a
 * receber). Mesma fórmula do PDV: subtotal + taxa + acréscimo − desconto
 * manual − cupom, nunca abaixo de zero. Serve direto como `ajustes` de
 * montarVendaFiscal (subtotal/total são ignorados lá).
 */
export function composicaoDaConta({ subtotal, taxaServico, acrescimo, descontoManual, descontoCupom, taxaEntrega } = {}) {
  const pos = (v) => Math.max(0, paraCentavos(v));
  const c = { subtotal: pos(subtotal), taxaServico: pos(taxaServico), acrescimo: pos(acrescimo), descontoManual: pos(descontoManual), descontoCupom: pos(descontoCupom) };
  const entregaC = pos(taxaEntrega);
  // Taxa de entrega entra depois do cupom/desconto (como no servidor — migration 291).
  const total = Math.max(0, c.subtotal + c.taxaServico + c.acrescimo - c.descontoManual - c.descontoCupom) + entregaC;
  return {
    subtotal: deCentavos(c.subtotal), taxaServico: deCentavos(c.taxaServico), acrescimo: deCentavos(c.acrescimo),
    descontoManual: deCentavos(c.descontoManual), descontoCupom: deCentavos(c.descontoCupom),
    ...(entregaC > 0 ? { taxaEntrega: deCentavos(entregaC) } : {}),
    total: deCentavos(total),
  };
}

const STATUS_FORA = new Set(["cancelled", "cancelado", "canceled"]);
const TRATAMENTOS_TAXA = new Set(["outras_despesas", "item_separado", "fora_da_nota"]);

/**
 * Pendências fiscais de um item, cada uma com o nome do produto na frente. O pendenciasFiscais() só vê o resultado
 * fiscal, não o item: sem o nome, o aviso ("Sem configuração fiscal") chegaria igual para qualquer item e ninguém
 * acharia qual é sem abrir o código.
 */
const pendenciasDoItem = (nomeDoItem, fiscal) => pendenciasFiscais(fiscal).map((pendencia) => `Item "${nomeDoItem}": ${pendencia}`);

/**
 * Monta o rascunho fiscal de uma venda paga.
 *
 * @param {object}   p
 * @param {object[]} p.pedidos    pedidos da conta (formato do app: { id, lojaId, status, items:[{name,price,quantity,produtoId?}] }).
 * @param {object[]} p.produtos   produtos da loja (com vínculo fiscal).
 * @param {object}   p.pagamento  { total, troco, detalhes:[{forma, valor}] } — o que o caixa cobrou.
 * @param {object}   [p.ajustes]  { desconto, descontoCupom, descontoManual, acrescimo, taxaServico } em reais.
 * @param {object}   [p.regras]   { taxaServico: 'outras_despesas'|'item_separado'|'fora_da_nota' } — decisão da loja/contador.
 * @param {object}   [p.convenio] { modFrete } — só na NF-e do fechamento do convênio: a taxa de entrega vai em vFrete e
 *   os valores cobrados à parte são descritos nos dados adicionais.
 * @param {object[]} [p.formas]   formas de pagamento cadastradas.
 * @param {object}   [p.mapaMeios] mapa forma → código do meio de pagamento.
 * @param {object}   [p.ctxFiscal] contexto do resolverFiscalProduto.
 */
export function montarVendaFiscal({
  pedidos = [], produtos = [], pagamento = {}, ajustes = {}, regras = {},
  formas = [], mapaMeios = {}, ctxFiscal = {}, parcial = false, convenio = null,
} = {}) {
  // parcial=true: prévia no caixa ANTES de fechar — não confere total cobrado,
  // troco nem cobertura do pagamento (ainda em digitação). A emissão real usa
  // sempre a conferência completa.
  const pendencias = [];
  const validos = (pedidos || []).filter((o) => !STATUS_FORA.has(String(o?.status ?? "").toLowerCase()));
  const lojas = [...new Set(validos.map((o) => o?.lojaId).filter((x) => x != null).map(String))];
  if (lojas.length > 1) {
    return { apto: false, erro: "A venda mistura pedidos de lojas diferentes.", pendencias: ["Pedidos de lojas diferentes."], itens: [], pagamentos: [], totais: null, pedidosIds: [] };
  }
  const lojaId = validos.find((o) => o?.lojaId != null)?.lojaId ?? null;

  // 1) Itens (valor bruto = preço × quantidade, como o app e a RPC 118 calculam).
  const itens = [];
  for (const o of validos) {
    for (const it of o?.items || []) {
      const quantidade = Number(it?.quantity ?? it?.quantidade ?? 0);
      const unitC = paraCentavos(it?.price ?? it?.valorUnitario);
      if (!(quantidade > 0)) continue;
      const brutoC = centavosDoItem(deCentavos(unitC), quantidade);
      const { produto, via } = vincularProduto(it, produtos, lojaId);
      const pend = [];
      let fiscal = null;
      if (!produto) {
        pend.push(via === "ambiguo"
          ? `Mais de um produto com o nome "${it?.name}". Vincule o item ao produto certo.`
          : `Item "${it?.name}" sem produto cadastrado na loja.`);
      } else {
        fiscal = resolverFiscalProduto(produto, ctxFiscal);
        pend.push(...pendenciasDoItem(it?.name, fiscal));
        // Prato pesado na balança (unidade "kg", 3 casas): a nota precisa sair em KG. Com o produto em UN (ou sem unidade,
        // que vira UN), a nota diria "0,642 UN" a R$ 79,90 — quantidade e preço sem sentido. Para antes de gastar número.
        if (String(it?.unidade || "").toLowerCase() === "kg" && fiscal?.unidadeComercial !== "KG") {
          pend.push(`Item "${it?.name}": vendido por peso, mas a unidade da nota no cadastro do produto é ${fiscal?.unidadeComercial || "UN (vazia)"}. Mude para KG na aba Nota fiscal do produto.`);
        }
      }
      if (brutoC <= 0) pend.push("Item com valor zero.");
      itens.push({
        seq: itens.length + 1, pedidoId: o.id,
        produtoId: produto?.id ?? null, vinculo: via,
        nome: it?.name ?? it?.nome ?? "", quantidade,
        valorUnitario: deCentavos(unitC), valorBruto: deCentavos(brutoC),
        _brutoC: brutoC, fiscal, pendencias: pend,
      });
    }
  }
  if (!itens.length) pendencias.push("Venda sem itens.");

  // 2) Pagamentos → meios; o resgate de pontos (sem código fiscal) sai dos pagamentos e vira desconto incondicional.
  const { pagamentos: pagTodos, pendencias: pendPag } = mapearPagamentos(pagamento?.detalhes, formas, mapaMeios);
  pendencias.push(...pendPag);
  const pontosC = pagTodos.filter((x) => x.desconto).reduce((sm, x) => sm + x.valorCentavos, 0);
  const pagamentos = pagTodos.filter((x) => !x.desconto);

  // 3) Ajustes da conta (o desconto dos pontos entra no MESMO rateio proporcional dos demais descontos).
  const descontoOutrosC = paraCentavos(ajustes.desconto) + paraCentavos(ajustes.descontoCupom) + paraCentavos(ajustes.descontoManual);
  const descontoC = descontoOutrosC + pontosC;
  const acrescimoC = paraCentavos(ajustes.acrescimo);
  const taxaC = paraCentavos(ajustes.taxaServico);
  const tratTaxa = regras?.taxaServico;
  if (taxaC > 0 && !TRATAMENTOS_TAXA.has(tratTaxa)) {
    pendencias.push("Taxa de serviço sem regra fiscal definida (entra na nota como outras despesas ou fica fora da nota?).");
  }
  const taxaNaNotaC = taxaC > 0 && (tratTaxa === "outras_despesas" || tratTaxa === "item_separado") ? taxaC : 0;
  // Taxa de entrega (migration 291): sem escolha da loja, entra na nota como outras despesas (entrega própria ou por conta
  // da loja, cobrada à parte, integra a base do ICMS: LC 87/1996, art. 13, § 1º, II, b). "fora_da_nota" só quando marcado.
  const entregaC = paraCentavos(ajustes.taxaEntrega);
  const entregaForaC = entregaC > 0 && regras?.taxaEntrega === "fora_da_nota" ? entregaC : 0;
  const entregaNaNotaC = entregaC > 0 ? entregaC - entregaForaC : 0;
  const taxaForaC = taxaC > 0 && tratTaxa === "fora_da_nota" ? taxaC : 0;

  const bases = itens.map((x) => x._brutoC);
  const vProdC = bases.reduce((s, b) => s + b, 0);
  // Gorjeta em item próprio: só a parte dentro dos 10%. No lote do convênio o limite já vem calculado venda a venda.
  const limiteGorjetaC = ajustes.gorjetaNoLimite != null ? paraCentavos(ajustes.gorjetaNoLimite) : gorjetaNoLimite(taxaC, vProdC - descontoC);
  const gorjetaC = tratTaxa === "item_separado" && itens.length ? Math.min(taxaNaNotaC, limiteGorjetaC) : 0;
  const freteC = convenio ? entregaNaNotaC : 0;
  if (descontoC > vProdC) {
    pendencias.push(pontosC > 0
      ? `Pontos (R$ ${brl(pontosC)}) mais os demais descontos passam do valor dos produtos (R$ ${brl(vProdC)}): cobre o excedente com outra forma de pagamento.`
      : "Desconto maior que o valor dos produtos.");
  }
  const descItens = ratearCentavos(Math.min(descontoC, vProdC), bases);
  const outroItens = ratearCentavos(acrescimoC + taxaNaNotaC - gorjetaC + entregaNaNotaC - freteC, bases);
  const freteItens = ratearCentavos(freteC, bases);
  itens.forEach((it, i) => {
    it.vDesc = deCentavos(descItens[i]);
    it.vOutro = deCentavos(outroItens[i]);
    it.valorLiquido = deCentavos(it._brutoC - descItens[i] + outroItens[i] + freteItens[i]);
    if (freteItens[i] > 0) it.vFrete = deCentavos(freteItens[i]);
    delete it._brutoC;
  });
  if (gorjetaC > 0) itens.push(itemDaGorjeta(deCentavos(gorjetaC), itens.length + 1));
  const vDescC = descItens.reduce((s, x) => s + x, 0);
  const vOutroC = outroItens.reduce((s, x) => s + x, 0);
  const vNFC = vProdC + gorjetaC - vDescC + vOutroC + freteC;
  if (pontosC > 0 && itens.length && vNFC <= 0) {
    pendencias.push("Venda paga só com pontos: a nota ficaria com valor zero. Receba ao menos uma parte em outra forma de pagamento.");
  }

  // 4) Pagamentos: confere o que o caixa cobrou (inclui os pontos) com a composição.
  const cobradoC = paraCentavos(pagamento?.total);
  const esperadoC = vNFC + pontosC + taxaForaC + (taxaC > 0 && !TRATAMENTOS_TAXA.has(tratTaxa) ? taxaC : 0) + entregaForaC;
  if (!parcial && itens.length && cobradoC !== esperadoC) {
    pendencias.push(`Total cobrado (R$ ${brl(cobradoC)}) difere da composição da venda (R$ ${brl(esperadoC)}): diferença de R$ ${brl(cobradoC - esperadoC)}.`);
  }
  // Parte não fiscal (taxa fora da nota) sai dos pagamentos, rateada.
  const pagosC = pagamentos.map((p) => p.valorCentavos);
  const foraPorPag = ratearCentavos(taxaForaC + entregaForaC, pagosC);
  pagamentos.forEach((p, i) => { p.valorCentavos -= foraPorPag[i]; p.valor = deCentavos(p.valorCentavos); });
  const vPagC = pagamentos.reduce((s, p) => s + p.valorCentavos, 0);
  const trocoCalcC = Math.max(0, vPagC - vNFC);
  if (!parcial && pagamento?.troco != null && pagamento.troco !== "" && paraCentavos(pagamento.troco) !== trocoCalcC) {
    pendencias.push(`Troco informado (R$ ${brl(paraCentavos(pagamento.troco))}) difere de pago − valor da nota (R$ ${brl(trocoCalcC)}).`);
  }
  if (!parcial && itens.length && vPagC < vNFC) pendencias.push("Pagamentos não cobrem o valor da nota.");

  const itensPend = itens.filter((it) => it.pendencias.length);
  const apto = itens.length > 0 && pendencias.length === 0 && itensPend.length === 0;
  return {
    apto, erro: null, lojaId,
    pedidosIds: validos.map((o) => o.id),
    itens,
    pagamentos: pagamentos.map((p) => ({ forma: p.forma, formaId: p.formaId, tipo: p.tipo, meio: p.meio, valor: p.valor })),
    totais: {
      vProd: deCentavos(vProdC + gorjetaC), vDesc: deCentavos(vDescC), vOutro: deCentavos(vOutroC), vDescPontos: deCentavos(pontosC),
      vNF: deCentavos(vNFC), vPag: deCentavos(vPagC), vTroco: deCentavos(trocoCalcC),
      taxaServicoForaDaNota: deCentavos(taxaForaC),
      ...(entregaForaC > 0 ? { taxaEntregaForaDaNota: deCentavos(entregaForaC) } : {}),
      ...(freteC > 0 ? { vFrete: deCentavos(freteC) } : {}),
    },
    ...(convenio ? { convenio: {
      modFrete: String(convenio.modFrete) === "0" ? "0" : "3",
      acrescimos: { gorjeta: deCentavos(gorjetaC), taxaServico: deCentavos(taxaNaNotaC - gorjetaC), acrescimo: deCentavos(acrescimoC), entrega: deCentavos(freteC) },
    } } : {}),
    pendencias,
    resumo: apto ? "Venda pronta para virar nota fiscal." : `${pendencias.length} pendência(s) da venda e ${itensPend.length} item(ns) com pendência.`,
  };
}

/**
 * U2 — "Corrigir e emitir de novo": refaz só a parte FISCAL dos itens de uma
 * venda já guardada na nota (depois que a loja corrigiu o cadastro do produto).
 * Valores, pagamentos e pedidos não mudam (o banco confere — migration 188).
 * @returns {object} a venda com fiscal/pendências novas e apto recalculado
 */
export function refazerFiscalDaVenda(venda, produtos = [], ctxFiscal = {}) {
  const itens = (venda?.itens || []).map((it) => {
    if (it.gorjeta) return { ...it, fiscal: fiscalDaGorjeta(55), pendencias: [] };
    const produto = (produtos || []).find((p) => String(p.id) === String(it.produtoId)) || null;
    const pend = [];
    let fiscal = null;
    if (!produto) pend.push(`Item "${it.nome}" sem produto cadastrado na loja.`);
    else {
      fiscal = resolverFiscalProduto(produto, ctxFiscal);
      pend.push(...pendenciasDoItem(it.nome, fiscal));
    }
    return { ...it, fiscal, pendencias: pend };
  });
  const apto = (venda?.pendencias || []).length === 0 && itens.length > 0 && itens.every((it) => it.pendencias.length === 0);
  return { ...venda, itens, apto };
}
