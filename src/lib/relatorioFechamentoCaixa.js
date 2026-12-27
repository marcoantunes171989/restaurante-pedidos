// ════════════════════════════════════════════════════════════════════════
//  Relatório de Fechamento de Caixa (F12) — mockup do usuário, 05/12/2026.
//  Função pura: recebe os dados brutos da sessão do caixa (movimentos,
//  auditoria, notas fiscais, o que o operador informou às cegas) e devolve
//  os números já prontos pra fita impressa (pdvCuponsTermicos.js). Nenhum
//  valor é inventado — o que o sistema não sabe separar (ex.: "pedido por
//  link" antes desta sessão) fica de fora até existir um jeito real de
//  saber, nunca um palpite.
// ════════════════════════════════════════════════════════════════════════
import { resumoDoCaixa, resumoPorFinalizadora } from "./caixaResumo";
import { somaDosItens } from "./valorDoItem.js";

const arred = (v) => Math.round((Number(v) || 0) * 100) / 100;
const soma = (lista, pega) => arred(lista.reduce((s, x) => s + (Number(pega(x)) || 0), 0));

/** Registros da loja no período do caixa. Os feitos em outro caixa ficam de fora; os sem caixa gravado continuam entrando. */
export function registrosDaSessaoDoCaixa(registros, { lojaId, desde, caixaId = null }) {
  return registros.filter((r) => r.lojaId === lojaId && r.criadoEmISO >= desde
    && (caixaId == null || r.dados?.caixaId == null || r.dados.caixaId === caixaId));
}

/** Notas do caixa: sai a nota cujos pedidos foram todos recebidos em outro PDV. */
export function notasDoCaixa(notas, { pedidos = [], caixa = null }) {
  if (caixa?.pdvId == null) return notas;
  const pdvDoPedido = new Map(pedidos.map((p) => [String(p.id), p.pdvId]));
  return notas.filter((n) => {
    const pdvs = (n.pedidosIds || []).map((id) => pdvDoPedido.get(String(id)));
    return !pdvs.length || pdvs.some((pdv) => pdv == null || pdv === caixa.pdvId);
  });
}

/**
 * Fim do período do caixa para a fita. A abertura, a auditoria, os movimentos e as notas são
 * gravados com a hora do SERVIDOR; o "agora" vem do relógio do computador. Se o computador estiver
 * atrasado, o "agora" cai antes da abertura e o filtro por período joga fora a venda e a NFC-e
 * (fita com vendas por tipo R$ 0,00 e "NFC-e emitidas 0" — HML 21/12/2026). Por isso o fim nunca
 * é anterior à abertura nem à última coisa que o servidor registrou na sessão.
 */
export function fimDoPeriodoCaixa({ abertoEmISO = null, agoraISO = new Date().toISOString(), referenciasISO = [] } = {}) {
  let maior = NaN;
  for (const iso of [abertoEmISO, agoraISO, ...referenciasISO]) {
    const t = iso ? new Date(iso).getTime() : NaN;
    if (Number.isFinite(t) && !(t <= maior)) maior = t;
  }
  return Number.isFinite(maior) ? new Date(maior).toISOString() : agoraISO;
}

/**
 * @param {object} ctx
 * @param {Array} ctx.movimentos - tab_caixa_mov da sessão (fetchMovimentosCaixa)
 * @param {number} ctx.valorAbertura - fundo de troco
 * @param {Array} ctx.formasPagamento - formas ativas da loja [{nome}]
 * @param {object} ctx.informados - {forma: valor} digitado às cegas no F12
 * @param {object|null} ctx.cedulasDinheiro - {200,100,50,20,10,5,2,moedas} se usou a contagem (ou null)
 * @param {Array} ctx.auditoriaSessao - entradas de tab_auditoria desta loja, já filtradas pro período do caixa
 * @param {Array} ctx.orders - pedidos (pra achar o valor de vendas canceladas pelo id)
 * @param {Array} ctx.notasFiscais - documentos fiscais da loja (listarDocumentosFiscais)
 * @param {string} ctx.abertoEmISO
 * @param {string} ctx.fechadoEmISO
 */
export function montarRelatorioFechamento(ctx) {
  const {
    movimentos = [], valorAbertura = 0, formasPagamento = [], informados = {}, cedulasDinheiro = null,
    auditoriaSessao = [], orders = [], notasFiscais = [], abertoEmISO, fechadoEmISO,
  } = ctx;

  const resumo = resumoDoCaixa(movimentos, valorAbertura);
  const porFinalizadora = resumoPorFinalizadora(movimentos, valorAbertura, formasPagamento);

  // ── 1. Resumo de vendas — subtotal/taxa vêm do que finalizar_pagamento audita (aditivo,
  // ver CashierPdv.jsx); sem essas entradas (sessão anterior à mudança), os totais ficam 0,
  // nunca um valor inventado por conta disso.
  const vendas = auditoriaSessao.filter((a) => a.acao === "finalizar_pagamento");
  const totalProdutos = soma(vendas, (v) => v.dados?.subtotal);
  const descontosManuais = vendas.filter((v) => (v.dados?.descontoManual || 0) > 0);
  const cuponsUsados = vendas.filter((v) => v.dados?.cupom);
  const acrescimosLancados = vendas.filter((v) => (v.dados?.acrescimo || 0) > 0);
  const taxaServicoTotal = soma(vendas, (v) => v.dados?.taxaValor);
  const itensCancelados = auditoriaSessao.filter((a) => a.acao === "excluir_produto_conta");
  const vendasCanceladasIds = auditoriaSessao.filter((a) => a.acao === "cancelar" && a.entidade === "pedido").map((a) => a.dados?.pedido).filter(Boolean);
  const vendasCanceladasValor = soma(
    orders.filter((o) => vendasCanceladasIds.includes(o.id)),
    (o) => somaDosItens(o.items),
  );

  const resumoVendas = {
    vendasFinalizadas: resumo.quantidadeDeVendas,
    ticketMedio: resumo.quantidadeDeVendas ? arred(resumo.totalVendido / resumo.quantidadeDeVendas) : 0,
    totalProdutos,
    descontosManuais: { qtd: descontosManuais.length, valor: soma(descontosManuais, (v) => v.dados?.descontoManual) },
    cupons: { qtd: cuponsUsados.length, valor: soma(cuponsUsados, (v) => v.dados?.descontoCupom) },
    acrescimos: { qtd: acrescimosLancados.length, valor: soma(acrescimosLancados, (v) => v.dados?.acrescimo) },
    taxaServico: taxaServicoTotal,
    totalLiquido: resumo.totalVendido,
    itensCancelados: { qtd: itensCancelados.length, valor: soma(itensCancelados, (v) => v.dados?.valor) },
    vendasCanceladas: { qtd: vendasCanceladasIds.length, valor: vendasCanceladasValor },
    estornos: { qtd: resumo.totalEstornado > 0 ? movimentos.filter((m) => m.tipo === "estorno").length : 0, valor: resumo.totalEstornado },
  };

  // ── 2. Vendas por tipo — tipoVenda vem de categoriaDaConta + presença de endereço (ver
  // CashierPdv.jsx); sessões antigas sem esse campo caem em "não classificado" (honesto, nunca
  // fica faltando silenciosamente nem vira um palpite de qual canal foi).
  const porTipo = { salao: 0, balcao: 0, retirada: 0, delivery: 0, naoClassificado: 0 };
  for (const v of vendas) {
    const t = v.dados?.tipoVenda;
    const total = Number(v.dados?.total) || 0;
    if (t === "mesa" || t === "comanda") porTipo.salao += total;
    else if (t === "balcao") porTipo.balcao += total;
    else if (t === "retirada") porTipo.retirada += total;
    else if (t === "delivery") porTipo.delivery += total;
    else porTipo.naoClassificado += total;
  }
  Object.keys(porTipo).forEach((k) => { porTipo[k] = arred(porTipo[k]); });

  // ── 3. Movimento de dinheiro — detalhe de suprimento/sangria com hora e descrição.
  const movsDinheiro = movimentos
    .filter((m) => m.tipo === "suprimento" || m.tipo === "sangria")
    .map((m) => ({
      horaISO: m.criadoEmISO, tipo: m.tipo, descricao: m.descricao || "", valor: Number(m.valor) || 0,
    }));
  const vendasDinheiro = arred((resumo.porForma["Dinheiro"] || 0));
  const movimentoDinheiro = {
    fundoDeTroco: arred(valorAbertura),
    vendasEmDinheiro: vendasDinheiro,
    suprimentos: { qtd: movimentos.filter((m) => m.tipo === "suprimento").length, valor: resumo.suprimentos },
    sangrias: { qtd: movimentos.filter((m) => m.tipo === "sangria").length, valor: resumo.sangrias },
    esperadoNaGaveta: resumo.esperadoEmDinheiro,
    detalhe: movsDinheiro,
  };

  // ── 4/5. Conferência por finalizadora + resultado — informado × esperado só se encontram
  // aqui, nunca na tela de conferência cega (PdvFechamentoCaixa.jsx).
  // Finalizadora que o operador não contou (só o Dinheiro é obrigatório) fica "não informada":
  // não entra no total nem na quebra — senão apareceria como falta de dinheiro que não existe.
  const conferencia = porFinalizadora.map((f) => {
    const informada = informados[f.forma] != null;
    return {
      forma: f.forma,
      esperado: f.esperado,
      informada,
      informado: informada ? informados[f.forma] : null,
      diferenca: informada ? arred(informados[f.forma] - f.esperado) : null,
    };
  });
  const conferidas = conferencia.filter((c) => c.informada);
  const esperadoNaoConferido = arred(soma(conferencia.filter((c) => !c.informada), (c) => c.esperado));
  const totalEsperado = soma(conferidas, (c) => c.esperado);
  const totalInformado = soma(conferidas, (c) => c.informado);
  const quebraCaixa = arred(totalInformado - totalEsperado);

  // Aviso de possível troca de finalizadora: duas diferenças de mesmo valor absoluto e sinal
  // oposto costumam ser o mesmo pagamento lançado na forma errada — heurística, não acusação.
  const avisosCompensacao = [];
  for (let i = 0; i < conferidas.length; i++) {
    for (let j = i + 1; j < conferidas.length; j++) {
      const a = conferidas[i], b = conferidas[j];
      if (Math.abs(a.diferenca) > 0.004 && arred(a.diferenca + b.diferenca) === 0) {
        avisosCompensacao.push(`${a.forma} ${a.diferenca < 0 ? "-" : "+"}${Math.abs(a.diferenca).toFixed(2).replace(".", ",")} e ${b.forma} ${b.diferenca < 0 ? "-" : "+"}${Math.abs(b.diferenca).toFixed(2).replace(".", ",")} se compensam: provável pagamento lançado na finalizadora errada.`);
      }
    }
  }

  // ── 6. Contagem do dinheiro — só preenche se o operador usou a contagem de cédulas na tela.
  const contagemDinheiro = cedulasDinheiro ? {
    200: Number(cedulasDinheiro[200]) || 0, 100: Number(cedulasDinheiro[100]) || 0, 50: Number(cedulasDinheiro[50]) || 0,
    20: Number(cedulasDinheiro[20]) || 0, 10: Number(cedulasDinheiro[10]) || 0, 5: Number(cedulasDinheiro[5]) || 0,
    2: Number(cedulasDinheiro[2]) || 0, moedas: Number(String(cedulasDinheiro.moedas || "0").replace(",", ".")) || 0,
  } : null;

  // ── 7. Repasses e controles — descontos/acréscimos acima do limite (exigiram PIN) por
  // supervisor, a partir de aplicar_desconto/aplicar_acrescimo com autorizadoPor preenchido.
  const acimaDoLimite = auditoriaSessao.filter((a) => (a.acao === "aplicar_desconto" || a.acao === "aplicar_acrescimo") && a.dados?.autorizadoPor);
  const porSupervisor = {};
  for (const a of acimaDoLimite) {
    const nome = a.dados.autorizadoPor;
    if (!porSupervisor[nome]) porSupervisor[nome] = { qtd: 0, valor: 0 };
    porSupervisor[nome].qtd += 1;
    porSupervisor[nome].valor = arred(porSupervisor[nome].valor + (Number(a.dados.valorNovo) || 0));
  }
  const reimpressoesPreConta = auditoriaSessao.filter((a) => a.acao === "imprimir_pre_conta").length;

  // ── Notas fiscais — exclui descartadas; contingência conta à parte (resumoFiscalDoCaixa
  // já tira as de contingência do total "normal", de propósito).
  const desde = abertoEmISO ? new Date(abertoEmISO).getTime() : 0;
  const ate = fechadoEmISO ? new Date(fechadoEmISO).getTime() : Date.now();
  const notasDoPeriodo = notasFiscais.filter((n) => { const t = new Date(n.criadoEm).getTime(); return t >= desde && t <= ate && n.status !== "descartado"; });
  const notasFiscaisResumo = {
    emitidas: notasDoPeriodo.filter((n) => n.status === "autorizado").length,
    contingencia: notasDoPeriodo.filter((n) => n.contingencia).length,
  };

  return {
    resumoVendas, porTipo, movimentoDinheiro, conferencia, totalEsperado, totalInformado, quebraCaixa, esperadoNaoConferido,
    avisosCompensacao, contagemDinheiro, repasses: { taxaServico: taxaServicoTotal, porSupervisor, reimpressoesPreConta, cancelamentosComSupervisor: itensCancelados.length },
    notasFiscaisResumo,
  };
}
