// ════════════════════════════════════════════════════════════
//  Funções do PDV (paleta aberta pela tecla *, F12, Ctrl+K ou o atalho
//  configurável de 1 tecla — padrão "f", trocável na própria paleta).
//  Catálogo ÚNICO: cada função tem um código de 2 dígitos, um grupo, o que faz e a ação real. A tela monta o catálogo com os handlers que
//  já existem; esta lista só decide o que aparece, em que ordem e quando está disponível. Funções puras: testáveis sem tela.
// ════════════════════════════════════════════════════════════

export const GRUPOS_FUNCOES = ["Conta", "Pagamento", "Cliente e nota", "Impressão", "Fiscal", "Caixa", "Ajuda"];

/** Minúsculo e sem acento: a busca não depende de maiúscula nem de acento. */
export const normalizarBusca = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Monta o catálogo. `a` = ações (funções que a tela já tem); `e` = estado (flags para disponibilidade).
 * Uma função sem ação (a === undefined) simplesmente não aparece.
 */
export function catalogoFuncoes({ a = {}, e = {} } = {}) {
  const conta = (extra = {}) => ({ requer: "conta", ...extra });
  const defs = [
    { codigo: "01", grupo: "Conta", nome: "Incluir produto", descricao: "Escolher no cardápio e somar na conta", ...conta({ bloqueio: e.contaMulti ? "Conta com vários pedidos: inclua pelo pedido" : null }), acao: a.incluirProduto },
    { codigo: "02", grupo: "Conta", nome: "Buscar conta", descricao: "Mesa, comanda, cliente ou pedido", atalho: "F2", acao: a.buscar },
    { codigo: "03", grupo: "Conta", nome: "Transferir mesa", descricao: "Passar a conta para outra mesa", ...conta({ bloqueio: e.externo ? "Só para contas de mesa" : null }), acao: a.transferir },
    { codigo: "04", grupo: "Conta", nome: "Separar itens", descricao: "Tirar itens para uma conta nova", ...conta({ bloqueio: e.externo ? "Só para contas de mesa" : !e.temItensParaSeparar ? "Não há itens para separar" : null }), acao: a.separar },
    { codigo: "05", grupo: "Conta", nome: "Observações da conta", descricao: "Anotações internas da mesa", ...conta(), acao: a.observacoes },
    { codigo: "06", grupo: "Conta", nome: "Histórico da conta", descricao: "O que foi lançado e por quem", ...conta(), acao: a.historico },
    { codigo: "07", grupo: "Conta", nome: "Nova comanda", descricao: "Abrir uma venda avulsa por comanda", acao: a.novaComanda },
    { codigo: "08", grupo: "Conta", nome: "Juntar mesas", descricao: "Somar duas mesas na mesma conta", atalho: "Ctrl+J", acao: a.juntarMesas },
    // 09: tela própria do balcão de comida por quilo — pesa e lança na comanda do cliente, um cliente atrás do outro.
    { codigo: "09", grupo: "Conta", nome: "Pesagem por comanda", descricao: "Balança + comanda do cliente (comida por quilo)", novo: true, bloqueio: e.temProdutoPorPeso === false ? "Nenhum produto vendido por peso" : null, acao: a.pesagemComanda },

    { codigo: "10", grupo: "Pagamento", nome: "Dividir pagamento", descricao: "Por pessoa, percentual ou produto", atalho: "F8", ...conta({ bloqueio: e.semRestante ? "Nada a receber" : null }), acao: a.dividir },
    { codigo: "11", grupo: "Pagamento", nome: "Desconto", descricao: "Aplicar desconto manual na conta", atalho: "F5", ...conta(), acao: a.desconto },
    { codigo: "12", grupo: "Pagamento", nome: "Acréscimo", descricao: "Somar um valor extra na conta", atalho: "F6", ...conta(), acao: a.acrescimo },
    { codigo: "13", grupo: "Pagamento", nome: e.taxaRemovida ? "Taxa de serviço (aplicar)" : "Taxa de serviço (remover)", descricao: "Aplicar ou remover a taxa da conta", ...conta({ bloqueio: e.semTaxa ? "A loja não cobra taxa de serviço" : null }), acao: a.alternarTaxa },
    { codigo: "14", grupo: "Pagamento", nome: "Cupom de desconto", descricao: "Validar e aplicar o código do cupom", atalho: "F7", ...conta(), acao: a.cupom },
    { codigo: "15", grupo: "Pagamento", nome: "Pagar com pontos", descricao: "Usar o saldo de pontos do cliente", ...conta({ bloqueio: e.semPontos ? "Fidelidade desligada ou cliente sem saldo" : null }), acao: a.pontos },
    { codigo: "16", grupo: "Pagamento", nome: "Registrar valor parcial", descricao: "Mesmo que lançar na tela de pagamento (F9)", ...conta({ bloqueio: e.semRestante ? "Nada a receber" : null }), acao: a.registrarParcial },

    { codigo: "20", grupo: "Cliente e nota", nome: "Identificar cliente", descricao: "Cadastrar na hora e acumular pontos", ...conta(), acao: a.identificarCliente },
    { codigo: "21", grupo: "Cliente e nota", nome: "CPF/CNPJ na nota", descricao: "Informar o documento na NFC-e", ...conta({ bloqueio: !e.emiteNota ? "Emissão de nota fiscal desligada" : null }), acao: a.cpfNaNota },
    { codigo: "22", grupo: "Cliente e nota", nome: "NF-e para empresa", descricao: "Emitir nota modelo 55 com destinatário", ...conta({ bloqueio: !e.nfeDisponivel ? "NF-e não habilitada nesta empresa" : null }), acao: a.nfe },

    { codigo: "30", grupo: "Impressão", nome: "Pré-conta", descricao: "Conferência para o cliente, sem valor fiscal", atalho: "F10", ...conta(), acao: a.preConta },
    { codigo: "31", grupo: "Impressão", nome: "Comprovante", descricao: "Comprovante da conta (completo ou simplificado)", ...conta(), acao: a.comprovante },
    { codigo: "32", grupo: "Impressão", nome: "Cupom da cozinha", descricao: "Reenviar a produção por setor", ...conta(), acao: a.cozinha },
    { codigo: "33", grupo: "Impressão", nome: "Reimprimir última NFC-e", descricao: "Segunda via do último cupom fiscal desta sessão", novo: true, bloqueio: !e.temUltimaNota ? "Nenhuma NFC-e emitida nesta sessão" : null, acao: a.reimprimirNfce },

    // 40-43: telas externas (abrem /admin/... em nova aba) — só administrador
    // (ver src/lib/telasExternasFiscais.js, mesma regra na Operação Mobile).
    { codigo: "40", grupo: "Fiscal", nome: "Notas emitidas", descricao: "Situação, reenvio e histórico das notas", bloqueio: !e.souAdmin ? "Somente administrador" : null, acao: a.notasEmitidas },
    // 41: o caixa também cancela, com o PIN do supervisor / fiscal de caixa (migration 304) — janela no próprio PDV.
    { codigo: "41", grupo: "Fiscal", nome: "Cancelar NFC-e (até 30 min)", descricao: e.souAdmin ? "Só aparecem as notas ainda no prazo legal" : "Notas no prazo legal · pede o PIN do supervisor", novo: true, acao: a.cancelarNfce },
    { codigo: "42", grupo: "Fiscal", nome: "XMLs fiscais", descricao: "Pesquisar e baixar XML por período", novo: true, bloqueio: !e.souAdmin ? "Somente administrador" : null, acao: a.xmls },
    { codigo: "43", grupo: "Fiscal", nome: "Cancelar NF-e", descricao: "Só aparecem as notas que ainda podem ser canceladas", novo: true, bloqueio: !e.souAdmin ? "Somente administrador" : (!e.nfeDisponivel ? "NF-e não habilitada nesta empresa" : null), acao: a.cancelarNfe },

    { codigo: "50", grupo: "Caixa", nome: "Fechar conta", descricao: "Confirmar, emitir a NFC-e e imprimir", atalho: "F12", ...conta(), acao: a.fecharConta },
    { codigo: "51", grupo: "Caixa", nome: "Resumo do turno", descricao: "Faturamento, formas, aberto × pago", acao: a.resumoTurno },
    { codigo: "52", grupo: "Caixa", nome: "Voltar às mesas", descricao: "Canal Mesa, de qualquer lugar da tela", atalho: "Alt+M", acao: a.mesas },

    { codigo: "90", grupo: "Ajuda", nome: "Central de ajuda", descricao: "Manual do PDV e PDF para imprimir", atalho: "F1", acao: a.ajuda },
    { codigo: "91", grupo: "Ajuda", nome: "Lista de atalhos", descricao: "Todas as teclas e códigos numa folha", acao: a.atalhos },
  ];
  return defs
    .filter((d) => typeof d.acao === "function")
    .map((d) => {
      const semConta = d.requer === "conta" && !e.temConta;
      const bloqueio = semConta ? "Escolha uma conta primeiro" : d.bloqueio || null;
      return { codigo: d.codigo, grupo: d.grupo, nome: d.nome, descricao: d.descricao, atalho: d.atalho || null, novo: !!d.novo, bloqueio, disponivel: !bloqueio, executar: d.acao };
    });
}

/**
 * Filtra pelo que o operador digitou: código (começa com), nome ou descrição. Vazio devolve tudo.
 * A ordem do catálogo (grupos) é mantida.
 */
export function filtrarFuncoes(funcoes = [], termo = "") {
  const q = normalizarBusca(termo);
  if (!q) return funcoes;
  if (/^\d+$/.test(q)) return funcoes.filter((f) => f.codigo.startsWith(q));
  return funcoes.filter((f) => normalizarBusca(f.nome).includes(q) || normalizarBusca(f.descricao).includes(q));
}

/** Função cujo código é exatamente o digitado (2 dígitos), para abrir sozinha. */
export const funcaoPorCodigo = (funcoes = [], termo = "") => {
  const q = String(termo ?? "").trim();
  return /^\d{2}$/.test(q) ? funcoes.find((f) => f.codigo === q) || null : null;
};

/** Agrupa mantendo a ordem de GRUPOS_FUNCOES. */
export function agruparFuncoes(funcoes = []) {
  return GRUPOS_FUNCOES.map((g) => ({ grupo: g, itens: funcoes.filter((f) => f.grupo === g) })).filter((g) => g.itens.length > 0);
}

/**
 * Atalho configurável de abertura da paleta (tecla única, ex.: "f"): preferência do
 * terminal/operador, guardada no aparelho — não é dado da venda, então localStorage
 * (mesmo padrão de pp.vendasSemNota.v1 e pedidoPrime:taxaServico:*).
 */
export const CHAVE_ATALHO_FUNCOES = "pp.pdv.atalhoFuncoes.v1";
export const ATALHO_FUNCOES_PADRAO = "f";
// Teclas que nunca podem virar o atalho configurável: já fazem outra coisa na tela
// (F1–F6, Esc, Enter, setas, Tab) ou são as reservadas (F12/Ctrl+K, sempre ativas).
const TECLAS_RESERVADAS = new Set([
  "f1", "f2", "f3", "f4", "f5", "f6", "f12",
  "escape", "enter", "tab", "arrowup", "arrowdown", "arrowleft", "arrowright",
]);

export function teclaReservada(tecla) {
  return TECLAS_RESERVADAS.has(normalizarBusca(tecla));
}

export function lerAtalhoFuncoes() {
  try {
    const v = normalizarBusca(localStorage.getItem(CHAVE_ATALHO_FUNCOES) || "");
    return v && v.length === 1 && !teclaReservada(v) ? v : ATALHO_FUNCOES_PADRAO;
  } catch {
    return ATALHO_FUNCOES_PADRAO;
  }
}

export function salvarAtalhoFuncoes(tecla) {
  const v = normalizarBusca(tecla);
  if (!v || v.length !== 1 || teclaReservada(v)) return false;
  try { localStorage.setItem(CHAVE_ATALHO_FUNCOES, v); } catch { /* sem storage: só não persiste */ }
  return true;
}

/**
 * A tecla abre a paleta? `*` (teclado numérico), Ctrl+K — sempre — e o atalho configurável
 * (1 tecla, ex.: "f"; `null`/vazio desliga essa parte). O `*` e o atalho configurável só
 * valem fora de campo de texto, pra não atrapalhar quem digita (busca, observações, valores).
 * F12 NÃO abre mais a paleta desde a V3 (seção 6 da especificação PDV Premium): é a tecla
 * fixa "Finalizar"/"Fechar conta", tratada em CashierPdv via pdvAtalhos.resolverAtalho.
 */
export function teclaAbrePaleta(e, atalhoConfiguravel = null) {
  if (!e) return false;
  if (e.ctrlKey && String(e.key).toLowerCase() === "k") return true;
  const foraDeCampoDeTexto = () => {
    const t = String(e.target?.tagName || "").toUpperCase();
    return !(t === "INPUT" || t === "TEXTAREA" || t === "SELECT" || e.target?.isContentEditable);
  };
  if (e.key === "*" && !e.ctrlKey && !e.metaKey && !e.altKey) return foraDeCampoDeTexto();
  if (
    atalhoConfiguravel
    && !e.ctrlKey && !e.metaKey && !e.altKey
    && String(e.key).length === 1
    && String(e.key).toLowerCase() === normalizarBusca(atalhoConfiguravel)
  ) {
    return foraDeCampoDeTexto();
  }
  return false;
}
