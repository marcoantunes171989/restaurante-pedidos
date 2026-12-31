// Impressões do caixa: dados do cupom da conta, comprovante depois do pagamento, envio para as
// impressoras, conferência/retirada e cupons da cozinha. O desenho fica em pdvCuponsTermicos.js.

// Bibliotecas, hooks e componentes compartilhados
import { comandaVisivel } from "../../lib/numeroPedido.js";
import { fecharJanelaDeImpressao } from "../../lib/fiscal/imprimirNota";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";

// Módulos do PDV
import {
  abrirCupomTermico,
  escreverCupomTermico,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlConferenciaMesa,
  htmlCupomClienteSimplificado,
  imprimirPedidosProducaoPorSetor,
  montarCtxConta,
} from "./pdvCuponsTermicos";
import { itemPorPeso, numeroMesaDe } from "./pdvHelpers";

const FORMAS_PADRAO = "PIX · Dinheiro · Débito · Crédito";
// Item pesado na balança (quantidade em kg) é um volume só, como na contagem de itens dos cupons.
const volumesDe = (itens) => Math.max(1, itens.reduce((total, item) => total + (itemPorPeso(item) ? 1 : (Number(item.quantity) || 0)), 0));
const tipoDaEntrega = (entrega) => (entrega ? "entrega" : "retirada");

/** Tudo o que os cupons de 80mm mostram sobre a conta aberta. `extras` troca qualquer campo. */
export function contextoDoCupom({
  lojaInfo, conta, pedidos, products, categories, setores, currentUser, caixaAberto, mesas, formasAtivas,
  demonstrativo, pagamentos, observacao, documentoNaNota, valores, cupom, taxaPct, extras = {},
}) {
  const mesaCadastrada = mesas.find((m) => numeroMesaDe(conta?.mesa) === m.numero);
  const garcom = pedidos.find((o) => o.garcom)?.garcom || "";
  const formasAceitas = formasAtivas.map((f) => f.nome).filter(Boolean).join(" · ") || FORMAS_PADRAO;
  const financeiros = { ...financeirosDoCupom(valores, { cupom, taxaPct, formasAceitas }), ...extras.financeiros };

  return montarCtxConta({
    lojaInfo, conta, pedidos, products, categories, setores, currentUser, caixaAberto,
    pessoas: mesaCadastrada?.capacidade || extras.pessoas || 0,
    parcial: { ...demonstrativo, pagamentos },
    observacaoGeral: observacao,
    garcom,
    cpfCliente: documentoNaNota || "",
    financeiros,
    ...extras,
  });
}

/** Valores da conta como os cupons os leem (o desconto provisório e o total estimado repetem os reais). */
function financeirosDoCupom(valores, { cupom, taxaPct, formasAceitas }) {
  const { subtotal, taxaValor, taxaRemovida, acrescimo, descontoManual, descontoCupom, taxaEntrega, total, totalCobrar } = valores;
  const desconto = descontoCupom + descontoManual;
  const aPagar = totalCobrar > 0 ? totalCobrar : total;
  return {
    subtotal,
    desconto,
    descontoProvisorio: desconto,
    cupomCodigo: cupom?.codigo || "",
    acrescimo,
    taxaServico: taxaValor,
    taxaServicoPct: taxaRemovida ? 0 : taxaPct,
    taxaEstimada: taxaValor,
    taxaEntrega,
    total: aPagar,
    totalEstimado: aPagar,
    formasAceitas,
  };
}

const emNumero = (valor) => Number(valor) || 0;

/** Totais impressos do comprovante; o "desconto" soma o do cupom e o manual. */
function valoresDoComprovante(dados) {
  const { subtotal, total, cupom } = dados;
  return {
    subtotal: subtotal || 0,
    total: total || 0,
    desconto: emNumero(dados.desconto) + emNumero(dados.descontoManual),
    cupomCodigo: cupom || "",
    acrescimo: emNumero(dados.acrescimo),
    taxaServico: emNumero(dados.taxa),
    taxaEntrega: emNumero(dados.taxaEntrega),
  };
}

/** Código de rastreio (comanda ou, na falta, o número do pedido) e hora de abertura de uma entrega/retirada. */
const rastreioDoAtendimento = ({ comanda, pedidoNumero, aberturaISO }) => ({
  codigoRastreio: comanda || pedidoNumero,
  realizadoISO: aberturaISO,
});

/** Nome e telefone do cliente como saem nos cupons (vazios quando a conta não os tem). */
const identificacaoDoCliente = (dados) => ({ cliente: dados.cliente || "", telefone: dados.telefone || "" });

/**
 * Comprovante da venda concluída: retirada/entrega para pedido externo, o simplificado ou o
 * completo. Devolve o título da janela e o HTML.
 */
export function comprovanteDaVenda({ dados, variante = "completo", lojaInfo, operador, caixaId, agora = new Date() }) {
  const { codigo, externo } = dados;
  const itens = dados.itens || [];
  const detalhes = dados.detalhes || [];
  const formas = detalhes.map((detalhe) => detalhe.forma).join(" + ");
  const numeroDoPedido = codigo?.replace(/\D/g, "").slice(-6) || String(codigo || "").slice(-6);
  const base = {
    lojaInfo,
    operador,
    itens,
    mesa: dados.mesa,
    comanda: (dados.comandas || []).map(comandaVisivel).filter(Boolean).join(", "),
    pedidoNumero: numeroDoPedido,
    ...identificacaoDoCliente(dados),
    aberturaISO: dados.aberturaISO || null,
    fechamentoISO: agora.toISOString(),
    ...valoresDoComprovante(dados),
    pagamentos: dados.pagamentosCupom || detalhes,
    troco: dados.troco || 0,
    // A referência gravada no banco (396) identifica o recebimento; sem ela, o código da tela, como antes.
    pagamentoId: codigo || "",
    ...(dados.referencia ? { referencia: dados.referencia } : {}),
    caixaId: caixaId ? String(caixaId).slice(-6) : "",
    pdvId: "PDV-CAIXA",
    atendimento: externo ? "Delivery / Retirada" : "Salão",
  };

  if (externo || variante === "entrega") {
    return {
      titulo: `Retirada/Entrega · ${base.pedidoNumero}`,
      html: htmlComprovanteEntregaRetirada({
        ...base,
        tipo: tipoDaEntrega(dados.tipoEntrega === "entrega"),
        endereco: dados.endereco || "",
        ...rastreioDoAtendimento(base),
        formaPagamento: formas || "—",
        statusPagamento: "PAGO",
        conferidoPor: operador,
        volumes: volumesDe(itens),
      }),
    };
  }
  if (variante === "simplificado") {
    return { titulo: `Cupom · ${base.pedidoNumero}`, html: htmlCupomClienteSimplificado({ ...base, formaPagamento: formas, dataHora: agora }) };
  }
  return { titulo: `Pagamento · ${base.pedidoNumero}`, html: htmlComprovanteCompletoPagamento(base) };
}

/**
 * Manda o cupom para as impressoras. `janela` é a janela aberta no clique (ou uma por impressora);
 * `destinos`, na mesma ordem, são as impressoras do ACBrMonitor. Quem sai pelo ACBr tem a janela
 * fechada; o resto é escrito na janela. Sem janela nem destino, abre uma. Devolve se imprimiu.
 */
export async function enviarCupom({ titulo, html, janela = null, destinos = null }) {
  const janelas = Array.isArray(janela) ? [...janela] : [janela || null];
  const portas = Array.isArray(destinos) && destinos.length ? [...destinos] : janelas.map(() => null);
  const pares = Math.max(janelas.length, portas.length);
  // Janela e impressora andam aos pares: a lista menor é completada com vazios.
  for (let i = 0; i < pares; i += 1) {
    janelas[i] ??= null;
    portas[i] ??= null;
  }

  // Só espera quando há impressora no ACBr: sem isso, a janela abre ainda no clique (senão o navegador bloqueia).
  const peloAcbr = portas.some(Boolean)
    ? await Promise.all(portas.map(async (destino) => !!destino && !!(await imprimirViaAcbr(html, { destino })).ok))
    : portas.map(() => false);

  let imprimiu = peloAcbr.some(Boolean);
  janelas.forEach((alvo, i) => {
    if (peloAcbr[i]) fecharJanelaDeImpressao(alvo);
    else if (alvo && escreverCupomTermico(alvo, titulo, html)) imprimiu = true;
  });
  if (!janelas.some(Boolean) && !portas.some(Boolean) && (await abrirCupomTermico(titulo, html))) imprimiu = true;
  return imprimiu;
}

/** Conferência da mesa (ou retirada/entrega) e cupons da cozinha da conta aberta. */
export function impressoesDaConta({ conta, pedidos, montarContexto, operador, enderecoDoPedido, setBloqueioProdutos, notify, auditar }) {
  /** Sem conta ou sem produtos não há o que imprimir: avisa e devolve false. */
  function haProdutos(aviso) {
    const ok = !!conta && pedidos.length > 0;
    if (!ok) notify("error", aviso);
    return ok;
  }

  function cupomDeConferencia(ctx) {
    return { titulo: `Conferência · ${ctx.mesa || ctx.comanda}`, html: htmlConferenciaMesa(ctx) };
  }

  /** Conta de delivery/retirada: o comprovante sai como "aguardando pagamento", com endereço e volumes. */
  function cupomDeRetiradaOuEntrega(ctx) {
    const html = htmlComprovanteEntregaRetirada({
      ...ctx,
      tipo: tipoDaEntrega(/entreg/i.test(conta.mesa || "")),
      endereco: enderecoEmLinha(enderecoDoPedido),
      ...rastreioDoAtendimento(ctx),
      formaPagamento: "Aguardando pagamento",
      statusPagamento: "EM ABERTO",
      total: ctx.total,
      conferidoPor: operador,
      volumes: volumesDe(ctx.itens),
    });
    return { titulo: `Retirada/Entrega · #${ctx.pedidoNumero}`, html };
  }

  async function emitirComprovanteMesa() {
    if (!haProdutos("Selecione uma conta com produtos para emitir o comprovante.")) return;
    const ctx = montarContexto();
    const cupom = conta.externo ? cupomDeRetiradaOuEntrega(ctx) : cupomDeConferencia(ctx);
    if (!(await abrirCupomTermico(cupom.titulo, cupom.html))) {
      notify("error", "Permita pop-ups para imprimir o comprovante na impressora de cupom.");
      return;
    }
    // Depois do comprovante os itens impressos não mudam mais.
    setBloqueioProdutos((atual) => ({ ...atual, [conta.key]: true }));
    auditar("emitir_comprovante_mesa", "comanda", null, {
      mesa: conta.mesa,
      total: ctx.total,
      modelo: conta.externo ? "entrega_retirada" : "conferencia",
    });
    notify("success", "Comprovante emitido. Para incluir produtos, informe a comanda do cliente.");
  }

  /** Um cupom de produção por setor da cozinha. */
  async function imprimirCuponsCozinha() {
    if (!haProdutos("Selecione uma conta com produtos para imprimir a cozinha.")) return;
    const enviados = await imprimirPedidosProducaoPorSetor(montarContexto());
    if (!enviados) return notify("error", "Permita pop-ups para imprimir os cupons de produção.");
    auditar("imprimir_cozinha_setores", "comanda", null, { mesa: conta.mesa, setores: enviados });
    notify("success", enviados === 1
      ? "Cupom de produção enviado à impressora."
      : `${enviados} cupons de produção enviados (um por setor).`);
  }

  return { emitirComprovanteMesa, imprimirCuponsCozinha };
}
