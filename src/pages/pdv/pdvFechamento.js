// Fechamento da conta: o que se confere antes e o que se monta para o banco, a auditoria e a tela
// de venda concluída. Só monta dados; gravar, imprimir e emitir a nota ficam em CashierPdv.jsx.
import { categoriaDaConta, formatCurrency } from "./pdvHelpers";
import { canalDaConta } from "./useCupomDoCaixa";
import { composicaoDaConta } from "../../lib/fiscal/vendaFiscal";
import { emCentavos } from "../../lib/parametrosCaixa";

const itensDe = (pedidos) => pedidos.flatMap((o) => o.items || []);

/**
 * Por que a conta não pode fechar agora, ou null. `abrirAjuste` diz qual janela abrir para corrigir.
 * Os limites são conferidos de novo porque a conta pode ter mudado depois do desconto ou acréscimo.
 * `autorizado` ({ desconto, acrescimo }): até quanto o supervisor liberou acima do limite (migration 395).
 */
export function impedimentoDoFechamento({ recebido, totalCobrar, desconto, limiteDesconto, acrescimo, limiteAcrescimo, motivo, autorizado = {} }) {
  if (!(recebido > 0) || recebido + 0.001 < totalCobrar) {
    return { erro: "Valor inválido para fechamento. Registre recebimentos que cubram o total." };
  }
  if (emCentavos(desconto) > Math.max(emCentavos(limiteDesconto), emCentavos(autorizado.desconto))) {
    return { erro: `Desconto acima do limite da empresa. Máximo nesta conta: ${formatCurrency(limiteDesconto)}.` };
  }
  if (emCentavos(acrescimo) > Math.max(emCentavos(limiteAcrescimo), emCentavos(autorizado.acrescimo))) {
    return { erro: `Acréscimo acima do limite da empresa. Máximo nesta conta: ${formatCurrency(limiteAcrescimo)}.` };
  }
  if ((desconto > 0 || acrescimo > 0) && motivo.trim().length < 3) {
    return { erro: "Informe o motivo do desconto ou do acréscimo.", abrirAjuste: desconto > 0 ? "desconto" : "acrescimo" };
  }
  if (emCentavos(totalCobrar) < 1) return { erro: "A venda não pode ficar zerada. Reduza o desconto ou remova o cupom." };
  return null;
}

/**
 * O que vai para a baixa das comandas. O servidor refaz a conta com `fechamento` e só então grava,
 * por isso os valores aqui têm de ser os mesmos mostrados ao cliente.
 */
export function montarBaixa({ conta, pedidos, pagamentos, parciais, parcelasLocais, valores, troco, motivo, cupom }) {
  const { subtotal, taxaValor, taxaRemovida, acrescimo, descontoManual, total, descontoCupom, taxaEntrega, totalCobrar } = valores;
  const canal = canalDaConta(conta);
  // Sem parcial gravado nem nome/produto, o banco recebe os próprios `detalhes`.
  const comParcelas = parciais.length || parcelasLocais.some((p) => p.pagador || p.itens);

  return {
    mesa: conta.mesa,
    total: totalCobrar,
    troco,
    // Cada pagamento é uma linha: é o que separa o rateio por forma no caixa e nos relatórios.
    detalhes: pagamentos.map(({ forma, valor }) => ({ forma, valor })),
    // Só para o comprovante (quem pagou e o quê).
    pagamentosCupom: pagamentos.map(({ forma, valor, pagador, itens, criadoEm, referencia }) => ({ forma, valor, pagador, itens, criadoEm, ...(referencia ? { referencia } : {}) })),
    comandas: [...conta.comandas],
    taxaServico: taxaValor,
    ...(taxaEntrega > 0 ? { taxaEntrega } : {}),
    acrescimo,
    descontoManual,
    ...(descontoCupom > 0 ? { desconto: descontoCupom, cupom: cupom?.codigo } : {}),
    fechamento: {
      pedidoIds: pedidos.map((o) => o.id),
      ...(parciais.length ? { parciais: parciais.map((p) => p.id) } : {}),
      ...(comParcelas ? { parcelasNovas: parcelasLocais.map(({ forma, valor, pagador, itens }) => ({ forma, valor, pagador, itens })) } : {}),
      desconto: descontoManual,
      acrescimo,
      taxaRemovida, // inclui a conta isenta por si (retirada/entrega), não só o botão
      motivo: motivo.trim() || null,
      cupomCodigo: cupom?.codigo || null,
      canal,
    },
    // Para banco que ainda consome o cupom à parte.
    ...(cupom?.id ? {
      cupomPendente: {
        cupomId: cupom.id, valorConta: total, valorDesconto: descontoCupom, mesa: conta.mesa,
        comandas: [...conta.comandas], clienteTelefone: conta.telefone || null, canal,
      },
    } : {}),
    // Base do rascunho da nota fiscal; não muda o que é cobrado.
    composicao: composicaoDaConta({ subtotal, taxaServico: taxaValor, acrescimo, descontoManual, descontoCupom, taxaEntrega }),
  };
}

/** Registro da venda para a auditoria e o relatório de fechamento do caixa. */
export function auditoriaDaVenda({ conta, info, valores, motivo, cupom, temEndereco }) {
  const { subtotal, taxaValor, taxaRemovida, acrescimo, descontoManual, descontoCupom, totalCobrar } = valores;
  const categoria = categoriaDaConta(conta);
  return {
    mesa: info.mesa,
    comandas: conta.comandas,
    total: totalCobrar,
    formas: info.detalhes.map((d) => d.forma),
    subtotal,
    canal: canalDaConta(conta),
    // Entrega sem endereço registrado é retirada.
    tipoVenda: categoria === "delivery" ? (temEndereco ? "delivery" : "retirada") : categoria,
    ...(descontoCupom > 0 ? { cupom: cupom?.codigo, descontoCupom } : {}),
    ...(descontoManual > 0 ? { descontoManual } : {}),
    ...(acrescimo > 0 ? { acrescimo } : {}),
    ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
    ...(taxaRemovida ? { taxaRemovida: true } : { taxaValor }),
  };
}

/** Dados da tela "Pagamento concluído" e dos comprovantes. */
export function dadosDaVendaConcluida({ conta, pedidos, info, valores, pontosGanhos, codigo, baixa, notaFiscal, endereco }) {
  const { subtotal, taxaValor, taxaEntrega, acrescimo, descontoManual } = valores;
  return {
    ...info,
    notaFiscal,
    subtotal,
    taxa: taxaValor,
    taxaEntrega,
    acrescimo,
    descontoManual,
    pontosGanhos,
    codigo,
    referencia: baixa?.referencia || "",
    alertasEstoque: baixa?.alertas || [],
    cliente: conta.cliente || "",
    telefone: conta.telefone || "",
    aberturaISO: conta.aberturaISO || null,
    externo: !!conta.externo,
    itens: itensDe(pedidos),
    tipoEntrega: /entreg/i.test(conta.mesa || "") ? "entrega" : "retirada",
    endereco,
  };
}
