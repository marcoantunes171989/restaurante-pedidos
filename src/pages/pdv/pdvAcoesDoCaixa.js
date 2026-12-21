// Ações reais do caixa, por nome. A paleta de funções (catálogo completo) e as teclas
// fixas da V3 (pdvTecladoDoCaixa.js) chamam as mesmas funções, para nunca existirem
// dois caminhos diferentes para a mesma tarefa. `c` traz o estado e os handlers da tela.
import { categoriaDaConta } from "./pdvHelpers";

const AVISO_SEM_CAIXA_ABERTO = "Nenhum caixa aberto.";
const AVISO_SEM_PRODUTO_POR_PESO = "Nenhum produto está marcado como \"Vendido por peso\" no cadastro.";

/** Abre uma janela simples pelo nome. */
const abrirJanela = (c, nome) => () => c.definirJanela(nome);

/** Janelas e buscas que só mudam o que aparece na tela. */
function acoesDeNavegacao(c) {
  return {
    incluirProduto: abrirJanela(c, "incluir"),
    consultarPreco: abrirJanela(c, "consultaPreco"),
    transferir: abrirJanela(c, "transferir"),
    separar: abrirJanela(c, "separar"),
    observacoes: abrirJanela(c, "observacoes"),
    historico: abrirJanela(c, "historico"),
    identificarCliente: abrirJanela(c, "identificar"),
    buscar: () => document.getElementById("pdv-busca-global")?.focus(),
    resumoTurno: () => c.definirTurnoVisivel(true),
    // "Voltar às mesas": mesmo caminho do atalho Alt+M.
    mesas: () => { c.definirPainelCelular("salao"); c.irParaFiltroDaLista("mesa"); },
    ajuda: () => c.definirAjudaVisivel(true),
    atalhos: () => c.definirAjudaVisivel(true),
    novaComanda: c.abrirNovaComanda,
    pesagemComanda: c.abrirPesagemComanda,
    recuperarCupom: abrirJanela(c, "recuperarCupom"),
  };
}

/** Janelas que só abrem se a conta permitir; senão avisam o motivo. */
function acoesComValidacao(c) {
  const { contaAtual, notify } = c;
  return {
    // Cancelar conta: motivo, depois PIN do supervisor, depois cancela todos os pedidos da conta.
    cancelarConta: () => {
      if (!contaAtual || contaAtual.multiPagamento) { notify("error", "Selecione a conta que quer cancelar."); return; }
      if (!c.pedidosDaConta.length) { notify("error", "Nenhum pedido em aberto nesta conta."); return; }
      if (c.pagamentosDaConta.length) { notify("error", "Esta conta tem pagamento lançado. Estorne o pagamento antes de cancelar."); return; }
      c.definirJanela("cancelarConta");
    },
    pesarPrato: () => {
      if (!c.temProdutoPorPeso) { notify("error", AVISO_SEM_PRODUTO_POR_PESO); return; }
      if (!contaAtual || contaAtual.multiPagamento) { notify("error", "Abra a comanda do cliente (leia o QR do cartão) antes de pesar o prato."); return; }
      if (c.edicaoBloqueada) { notify("error", "Esta conta já tem comprovante emitido. Abra a comanda do cliente para pesar um prato novo."); return; }
      c.definirJanela("pesar");
    },
    juntarMesas: () => {
      if (!contaAtual || contaAtual.multiPagamento || categoriaDaConta(contaAtual) !== "mesa") { notify("error", "Juntar mesas só vale para conta de mesa: abra uma mesa."); return; }
      if ((c.pagamentosPorConta[contaAtual.key] || []).length > 0) { notify("error", "Esta mesa já tem pagamento. Termine de receber ou estorne antes de juntar."); return; }
      if (c.mesasParaJuntar.length === 0) { notify("error", "Não há outras mesas ocupadas para juntar."); return; }
      c.definirJanela("juntar");
    },
  };
}

/** Desconto, acréscimo, taxa, cupom, pontos e divisão. */
function acoesDeValores(c) {
  return {
    dividir: () => { c.setPasso(1); c.definirJanela("dividir"); },
    desconto: () => c.definirAjusteAberto("desconto"),
    acrescimo: () => c.definirAjusteAberto("acrescimo"),
    alternarTaxa: () => c.patchAjuste({ taxaRemovida: !c.taxaRemovida }),
    cupom: () => {
      c.definirAjusteAberto("cupom");
      if (c.cupomDaConta) c.prevalidarCupomDigitado(c.cupomDaConta.codigo);
    },
    pontos: () => {
      c.setPasso(1);
      const formaPontos = c.formasComPontos.find((forma) => forma.pontos);
      if (formaPontos) c.selecionarForma(formaPontos);
    },
    registrarParcial: () => { c.setPasso(1); c.registrarPagamentoParcial(); },
    fecharConta: c.acionarFechar,
  };
}

/** Caixa físico: sangria e gaveta exigem caixa aberto. */
function acoesDoCaixaFisico(c) {
  const comCaixaAberto = (executar) => () => {
    if (c.caixaAberto) executar();
    else c.notify("error", AVISO_SEM_CAIXA_ABERTO);
  };
  return {
    sangria: comCaixaAberto(() => { c.recarregarMovimentosCaixa(); c.setSangriaModal(true); }),
    abrirGaveta: comCaixaAberto(() => c.abrirGaveta()),
  };
}

/** Impressões e documentos fiscais. */
function acoesFiscais(c) {
  const avisoReceberPrimeiro = (trecho) => `Receba o valor total primeiro: ${trecho} é informado no passo Fechar.`;
  return {
    cpfNaNota: () => c.irParaFecharSePago(avisoReceberPrimeiro("o CPF na nota")),
    nfe: () => c.irParaFecharSePago(avisoReceberPrimeiro("a NF-e")),
    preConta: c.imprimirPreConta,
    comprovante: c.emitirComprovanteMesa,
    cozinha: c.imprimirCuponsCozinha,
    reimprimirNfce: () => c.imprimirNotaFiscal({ documentoId: c.ultimaNota?.documentoId, numero: c.ultimaNota?.numero }),
    notasEmitidas: () => c.abrirTelaExterna("notas-fiscais"),
    // Administrador: tela completa do painel. Caixa: janela no PDV com PIN do supervisor (migration 304).
    cancelarNfce: () => (c.souAdmin ? c.abrirTelaExterna("cancelamento-nfce") : c.definirJanela("cancelarNfce")),
    cancelarNfe: () => c.abrirTelaExterna("cancelamento-nfe"),
    xmls: () => c.abrirTelaExterna("xmls-fiscais"),
  };
}

/** Todas as ações do caixa num objeto só, indexado pelo nome que o catálogo usa. */
export function montarAcoesDoCaixa(c) {
  return {
    ...acoesDeNavegacao(c),
    ...acoesComValidacao(c),
    ...acoesDeValores(c),
    ...acoesDoCaixaFisico(c),
    ...acoesFiscais(c),
  };
}
