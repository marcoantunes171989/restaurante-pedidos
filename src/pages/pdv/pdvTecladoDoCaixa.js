// Teclado do caixa: traduz cada tecla apertada na ação da tela.
// Tudo recebe um objeto `c` com o estado e os handlers da tela naquele render,
// porque o atalho precisa enxergar SEMPRE o valor atual (CPF digitado, janela
// aberta etc.). Nada aqui guarda estado próprio.
import { teclaPadraoEquivalente, teclaPadraoEquivalenteCtrl } from "../../lib/pdvAtalhosLayout";
import {
  atalhoBloqueiaPadraoDoNavegador,
  foraDeCampoDeTexto,
  resolverAtalho,
} from "./pdvAtalhos";
import { teclaAbrePaleta } from "./pdvFuncoes";
import { proximoItemEmFoco } from "./pdvPainelCaixa";

/** Filtros da lista única que as teclas Alt+letra escolhem. */
const FILTRO_POR_ALT = { "alt+m": "mesa", "alt+d": "delivery", "alt+c": "comanda", "alt+a": "todos" };

/** Há alguma janela por cima da tela que deve "engolir" os atalhos da venda? */
function haJanelaSobreATela(c) {
  return !!(c.janelaExternaAberta || c.paletaVisivel || c.ajusteAberto || c.ajudaVisivel || c.itemParaExcluir || c.janelaAtual
    || c.vendaConcluida || c.autorizacaoPendente || c.configPdvAberta
    || c.sangriaModal || c.fechamentoModal || c.fitaFechamentoModal || c.preContaPreview);
}

/** Tecla pressionada → tecla "padrão" equivalente, depois dos remapeamentos de Atalhos do Caixa. */
function combinacaoDaTecla(e, c) {
  const bloqueadaPorJanela = haJanelaSobreATela(c) && !(c.ajudaVisivel && e.key === "F1");
  const original = resolverAtalho(e, { modalAberto: bloqueadaPorJanela });
  return teclaPadraoEquivalenteCtrl(
    teclaPadraoEquivalente(original, c.atalhosPdvPersonalizados),
    c.atalhosCtrlPersonalizados,
  );
}

/** Na tela "Pagamento concluído": P imprime o comprovante principal e C o cupom simplificado. */
function atalhoDaVendaConcluida(e, c) {
  if (!c.vendaConcluida || e.ctrlKey || e.metaKey || e.altKey) return;
  const letra = String(e.key).toLowerCase();
  const externo = !!c.vendaConcluida.externo;
  if (letra === "p") {
    e.preventDefault();
    c.imprimirComprovanteAuto(c.vendaConcluida, externo ? "entrega" : "completo");
  } else if (letra === "c" && !externo) {
    e.preventDefault();
    c.imprimirComprovanteAuto(c.vendaConcluida, "simplificado");
  }
}

/** Setas, + , − e Del escolhem e alteram o item em foco da conta aberta. Devolve true se tratou. */
function tratarItemEmFoco(e, combinacao, c) {
  const { contaAtual, itensDaConta } = c;
  const podeEditar = contaAtual && !contaAtual.multiPagamento && !c.edicaoBloqueada && foraDeCampoDeTexto(e);
  if (!podeEditar) return false;
  if (combinacao === "ArrowDown" || combinacao === "ArrowUp") {
    e.preventDefault();
    if (itensDaConta.length) c.setItemFocoKey((atual) => proximoItemEmFoco(itensDaConta, atual, combinacao));
    return true;
  }
  const itemFoco = itensDaConta.find((it) => it.key === c.itemFocoKey);
  if (!itemFoco) return false;
  if (combinacao === "+" || combinacao === "-") {
    e.preventDefault();
    const passo = combinacao === "+" ? 1 : -1;
    c.alterarQtdItem(itemFoco.orderId, itemFoco.index, (Number(itemFoco.quantity) || 1) + passo);
    return true;
  }
  if (combinacao === "del") {
    e.preventDefault();
    c.pedirExclusaoItem(itemFoco.orderId, itemFoco.index);
    return true;
  }
  return false;
}

/** Trata a tecla quando uma janela fixa (ajuda, cancelar item, venda concluída...) está aberta. */
function tratarComJanelaAberta(e, combinacao, c) {
  if (c.ajudaVisivel) {
    if (combinacao === "esc") c.definirAjudaVisivel(false);
    return true;
  }
  if (c.itemParaExcluir) {
    if (combinacao === "esc") c.definirItemParaExcluir(null);
    return true;
  }
  if (c.janelaAtual || c.vendaConcluida) {
    if (combinacao === "esc") {
      c.definirJanela(null);
      c.setSucesso(null);
    } else {
      atalhoDaVendaConcluida(e, c);
    }
    return true;
  }
  return false;
}

/**
 * No passo Fechar, a tecla do tipo de nota faz o mesmo que tocar no botão e vale mais que a ação
 * geral dela (F4 não abre Nova venda por baixo). Tipo desligado na loja: o botão não responde.
 * Devolve false quando a tela não tem a escolha de nota, e a tecla segue o caminho normal.
 */
function tratarTipoDaNota(e, c) {
  if (c.passo !== 2 || !c.contaAtual || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false;
  if (haJanelaSobreATela(c)) return false;
  const tipo = Object.keys(c.atalhosNota || {}).find((id) => c.atalhosNota[id] === e.key);
  if (!tipo) return false;
  const botao = document.querySelector(`[data-testid="passo-fechar"] [data-testid="tipo-${tipo}"]`);
  if (!botao) return false;
  if (!c.vendaEmAndamento) botao.click();
  return true;
}

/**
 * Esc na conta aberta volta à tela anterior, pelo mesmo caminho do botão "Sair".
 * Com qualquer janela por cima não faz nada: o Esc é dela, e a conta não pode sair por baixo.
 */
function sairDaContaComEsc(c) {
  if (!c.contaAtual || c.passo !== 0 || haJanelaSobreATela(c)) return;
  // Diálogos fora do estado desta tela (emissão da nota, confirmações).
  if (document.querySelector('[aria-modal="true"]')) return;
  c.voltarAoMapaDeMesas();
}

/** Ouvinte único de keydown do caixa. */
export function tratarTeclaDoCaixa(e, c) {
  // Assistente de abertura / aviso "Caixa aberto" (App) por cima: o PDV não reage a tecla nenhuma.
  if (c.janelaExternaAberta) {
    if (atalhoBloqueiaPadraoDoNavegador(e.key)) e.preventDefault();
    return;
  }
  // Paleta de funções: *, Ctrl+K ou a tecla configurada. O F12 é fixo (fechar caixa) e não abre a paleta.
  if (teclaAbrePaleta(e, c.teclaDaPaleta)) {
    e.preventDefault();
    const impedida = c.paletaVisivel || c.ajudaVisivel || c.janelaAtual || c.ajusteAberto
      || c.vendaConcluida || c.itemParaExcluir || c.configPdvAberta;
    if (!impedida) c.definirPaletaVisivel(true);
    return;
  }
  // Com janela aberta a tecla não faz nada no PDV, mas o F5 não pode recarregar a página.
  const semModificador = !e.ctrlKey && !e.altKey && !e.metaKey;
  if (semModificador && atalhoBloqueiaPadraoDoNavegador(e.key)) e.preventDefault();

  const combinacao = combinacaoDaTecla(e, c);
  // F1–F12 nunca abrem menu/ajuda do navegador enquanto o PDV está em foco; Ctrl+B abriria os favoritos.
  if ((combinacao && atalhoBloqueiaPadraoDoNavegador(combinacao)) || combinacao === "ctrl+b") e.preventDefault();

  // Paleta e janelas de ajuste (desconto/acréscimo/cupom) cuidam do próprio teclado.
  if (c.paletaVisivel || c.ajusteAberto) return;
  if (combinacao === "F1") {
    c.definirAjudaVisivel((aberta) => !aberta);
    return;
  }
  if (tratarComJanelaAberta(e, combinacao, c)) return;
  if (tratarTipoDaNota(e, c)) return;

  // Esc no passo "Receber pagamento" volta ao passo anterior, mesmo com o foco fora do painel.
  if (c.passo === 1 && combinacao === "esc") {
    c.setPasso(0);
    return;
  }
  // 1–9 escolhem a forma de pagamento pela posição (fora de campo de texto).
  if (/^[1-9]$/.test(combinacao) && c.passo === 1 && c.contaAtual && foraDeCampoDeTexto(e)) {
    // Conta quitada: as formas estão fora da tela; trocar às cegas mudaria o aviso de troco.
    if (c.valorACobrar > 0 && c.restanteDaConta <= 0.001) return;
    const forma = c.formasComPontos[Number(combinacao) - 1];
    if (forma) c.selecionarForma(forma);
    return;
  }
  if (tratarItemEmFoco(e, combinacao, c)) return;
  if (combinacao === "esc") {
    // defaultPrevented: outra janela já usou este Esc. repeat: tecla segurada depois de fechar uma janela.
    if (!e.defaultPrevented && !e.repeat) sairDaContaComEsc(c);
    return;
  }
  executarAtalhoFixo(combinacao, c);
}

/** Atalhos que só rodam quando há conta aberta (mapa tecla → ação). */
const ATALHOS_COM_CONTA = {
  F9: (c) => c.acionarFechar(),
  F10: (c) => c.imprimirPreConta(),
  "ctrl+j": (c) => c.acoes.juntarMesas(),
  "ctrl+o": (c) => c.acoes.observacoes(),
};

/** Atalhos que chamam direto uma ação nomeada do catálogo. */
const ATALHOS_DE_ACAO = {
  F2: (c) => c.focarBusca(),
  F3: (c) => c.acoes.consultarPreco(),
  F5: (c) => c.acoes.desconto(),
  F6: (c) => c.acoes.acrescimo(),
  F7: (c) => c.acoes.cupom(),
  F8: (c) => c.acoes.dividir(),
  F11: (c) => c.acoes.sangria(),
  "ctrl+g": (c) => c.acoes.abrirGaveta(),
  "alt+r": (c) => c.acoes.recuperarCupom(),
  "ctrl+b": (c) => c.acoes.pesarPrato(),
};

/**
 * Teclas fixas (F2–F12 e combinações), menos F1 e Esc, que dependem da janela aberta.
 * O rodapé de atalhos também chega aqui: teclado e toque disparam sempre a mesma ação.
 */
export function executarAtalhoFixo(combinacao, c) {
  if (Object.hasOwn(ATALHOS_DE_ACAO, combinacao)) { ATALHOS_DE_ACAO[combinacao](c); return; }
  if (Object.hasOwn(ATALHOS_COM_CONTA, combinacao)) {
    if (c.contaAtual) ATALHOS_COM_CONTA[combinacao](c);
    return;
  }

  if (combinacao === "F4") {
    // Com o recebimento ou o fechamento na tela, Nova venda tiraria o caixa da conta no meio do pagamento.
    if (!(c.passo > 0 && c.contaAtual)) c.abrirNovaVendaBalcao();
    return;
  }
  if (combinacao === "F12") {
    const podeFechar = typeof c.fecharCaixa === "function" || typeof c.onAbrirFecharCaixa === "function";
    if (podeFechar) c.abrirFechamentoCaixa();
    else c.notify("error", "Fechar caixa não está disponível aqui — abra pelo painel administrativo.");
    return;
  }
  if (combinacao === "alt+l") {
    c.definirPainelCelular("salao");
    c.focarBuscaDaLista();
    return;
  }
  if (Object.hasOwn(FILTRO_POR_ALT, combinacao)) {
    c.definirPainelCelular("salao");
    c.irParaFiltroDaLista(FILTRO_POR_ALT[combinacao]);
    return;
  }
  if (combinacao === "ctrl+t") {
    if (c.contaAtual && c.taxaPct > 0) c.acoes.alternarTaxa();
    return;
  }
  if (combinacao === "ctrl+e") {
    // A tela não tem pagamento "selecionado": estorna o último lançado, sempre com PIN do supervisor.
    const ultimo = c.pagamentosDaConta[c.pagamentosDaConta.length - 1];
    if (ultimo) c.pedirEstornoPagamento(ultimo.id);
  }
}

/** Clique no rodapé de atalhos: F1 e Esc têm regra própria conforme a janela aberta. */
export function cliqueNoAtalhoDoRodape(tecla, c) {
  if (tecla === "F1") { c.definirAjudaVisivel((aberta) => !aberta); return; }
  if (tecla !== "Esc") { executarAtalhoFixo(tecla, c); return; }
  if (c.ajudaVisivel) c.definirAjudaVisivel(false);
  else if (c.itemParaExcluir) c.definirItemParaExcluir(null);
  else if (c.janelaAtual || c.vendaConcluida) { c.definirJanela(null); c.setSucesso(null); }
  else sairDaContaComEsc(c);
}
