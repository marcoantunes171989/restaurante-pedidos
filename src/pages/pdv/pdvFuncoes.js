// ════════════════════════════════════════════════════════════
//  Catálogo de funções do PDV, mostrado na paleta. A paleta abre pela tecla *,
//  por Ctrl+K ou pelo atalho de uma tecla que o operador configura (padrão "f",
//  trocável na própria paleta).
//
//  Existe um único catálogo: cada função tem código de 2 dígitos, grupo,
//  descrição e a ação real. A tela entrega os handlers que já tem; este módulo só
//  decide o que aparece, em que ordem e quando a função está disponível.
//  São funções puras, testáveis sem montar a tela.
// ════════════════════════════════════════════════════════════

// Ordem em que os grupos aparecem na paleta.
export const GRUPOS_FUNCOES = ["Conta", "Pagamento", "Cliente e nota", "Impressão", "Fiscal", "Caixa", "Ajuda"];

/** Texto em minúsculas e sem acento, para a busca ignorar maiúscula e acentuação. */
export const normalizarBusca = (valor) => String(valor ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim();

// Motivos de bloqueio que mais de uma função usa.
const MOTIVO_ESCOLHER_CONTA = "Escolha uma conta primeiro";
const MOTIVO_SO_MESA = "Só para contas de mesa";
const MOTIVO_NADA_A_RECEBER = "Nada a receber";
const MOTIVO_SO_ADMIN = "Somente administrador";
const MOTIVO_NFE_DESLIGADA = "NF-e não habilitada nesta empresa";

/** Marca a função como dependente de uma conta aberta; `extra` pode trazer o `bloqueio` próprio dela. */
const dependeDeConta = (extra = {}) => ({ requer: "conta", ...extra });

// Cada função de grupo devolve as definições do grupo. `a` são as ações da tela e `e`
// o estado que decide a disponibilidade.

function funcoesDeConta(a, e) {
  const motivoSoMesa = e.externo ? MOTIVO_SO_MESA : null;
  return [
    {
      codigo: "01", grupo: "Conta", nome: "Incluir produto", descricao: "Escolher no cardápio e somar na conta",
      ...dependeDeConta({ bloqueio: e.contaMulti ? "Conta com vários pedidos: inclua pelo pedido" : null }),
      acao: a.incluirProduto,
    },
    { codigo: "02", grupo: "Conta", nome: "Buscar conta", descricao: "Mesa, comanda, cliente ou pedido", atalho: "F2", acao: a.buscar },
    {
      codigo: "03", grupo: "Conta", nome: "Transferir mesa", descricao: "Passar a conta para outra mesa",
      ...dependeDeConta({ bloqueio: motivoSoMesa }),
      acao: a.transferir,
    },
    {
      codigo: "04", grupo: "Conta", nome: "Separar itens", descricao: "Tirar itens para uma conta nova",
      ...dependeDeConta({ bloqueio: e.externo ? MOTIVO_SO_MESA : !e.temItensParaSeparar ? "Não há itens para separar" : null }),
      acao: a.separar,
    },
    { codigo: "05", grupo: "Conta", nome: "Observações da conta", descricao: "Anotações internas da mesa", ...dependeDeConta(), acao: a.observacoes },
    { codigo: "06", grupo: "Conta", nome: "Histórico da conta", descricao: "O que foi lançado e por quem", ...dependeDeConta(), acao: a.historico },
    { codigo: "07", grupo: "Conta", nome: "Nova comanda", descricao: "Abrir uma venda avulsa por comanda", acao: a.novaComanda },
    { codigo: "08", grupo: "Conta", nome: "Juntar mesas", descricao: "Somar duas mesas na mesma conta", atalho: "Ctrl+J", acao: a.juntarMesas },
    // 09: tela própria do balcão de comida por quilo; pesa e lança na comanda do cliente, um depois do outro.
    {
      codigo: "09", grupo: "Conta", nome: "Pesagem por comanda", descricao: "Balança + comanda do cliente (comida por quilo)",
      novo: true,
      bloqueio: e.temProdutoPorPeso === false ? "Nenhum produto vendido por peso" : null,
      acao: a.pesagemComanda,
    },
  ];
}

function funcoesDePagamento(a, e) {
  const motivoSemRestante = e.semRestante ? MOTIVO_NADA_A_RECEBER : null;
  return [
    {
      codigo: "10", grupo: "Pagamento", nome: "Dividir pagamento", descricao: "Por pessoa, percentual ou produto", atalho: "F8",
      ...dependeDeConta({ bloqueio: motivoSemRestante }),
      acao: a.dividir,
    },
    { codigo: "11", grupo: "Pagamento", nome: "Desconto", descricao: "Aplicar desconto manual na conta", atalho: "F5", ...dependeDeConta(), acao: a.desconto },
    { codigo: "12", grupo: "Pagamento", nome: "Acréscimo", descricao: "Somar um valor extra na conta", atalho: "F6", ...dependeDeConta(), acao: a.acrescimo },
    {
      codigo: "13", grupo: "Pagamento",
      nome: e.taxaRemovida ? "Taxa de serviço (aplicar)" : "Taxa de serviço (remover)",
      descricao: "Aplicar ou remover a taxa da conta",
      ...dependeDeConta({ bloqueio: e.semTaxa ? "A loja não cobra taxa de serviço" : null }),
      acao: a.alternarTaxa,
    },
    { codigo: "14", grupo: "Pagamento", nome: "Cupom de desconto", descricao: "Validar e aplicar o código do cupom", atalho: "F7", ...dependeDeConta(), acao: a.cupom },
    {
      codigo: "15", grupo: "Pagamento", nome: "Pagar com pontos", descricao: "Usar o saldo de pontos do cliente",
      ...dependeDeConta({ bloqueio: e.semPontos ? "Fidelidade desligada ou cliente sem saldo" : null }),
      acao: a.pontos,
    },
    {
      codigo: "16", grupo: "Pagamento", nome: "Registrar valor parcial", descricao: "Mesmo que lançar na tela de pagamento (F9)",
      ...dependeDeConta({ bloqueio: motivoSemRestante }),
      acao: a.registrarParcial,
    },
  ];
}

function funcoesDeClienteENota(a, e) {
  return [
    { codigo: "20", grupo: "Cliente e nota", nome: "Identificar cliente", descricao: "Cadastrar na hora e acumular pontos", ...dependeDeConta(), acao: a.identificarCliente },
    {
      codigo: "21", grupo: "Cliente e nota", nome: "CPF/CNPJ na nota", descricao: "Informar o documento na NFC-e",
      ...dependeDeConta({ bloqueio: !e.emiteNota ? "Emissão de nota fiscal desligada" : null }),
      acao: a.cpfNaNota,
    },
    {
      codigo: "22", grupo: "Cliente e nota", nome: "NF-e para empresa", descricao: "Emitir nota modelo 55 com destinatário",
      ...dependeDeConta({ bloqueio: !e.nfeDisponivel ? MOTIVO_NFE_DESLIGADA : null }),
      acao: a.nfe,
    },
  ];
}

function funcoesDeImpressao(a, e) {
  return [
    { codigo: "30", grupo: "Impressão", nome: "Pré-conta", descricao: "Conferência para o cliente, sem valor fiscal", atalho: "F10", ...dependeDeConta(), acao: a.preConta },
    { codigo: "31", grupo: "Impressão", nome: "Comprovante", descricao: "Comprovante da conta (completo ou simplificado)", ...dependeDeConta(), acao: a.comprovante },
    { codigo: "32", grupo: "Impressão", nome: "Cupom da cozinha", descricao: "Reenviar a produção por setor", ...dependeDeConta(), acao: a.cozinha },
    {
      codigo: "33", grupo: "Impressão", nome: "Reimprimir última NFC-e", descricao: "Segunda via do último cupom fiscal desta sessão",
      novo: true,
      bloqueio: !e.temUltimaNota ? "Nenhuma NFC-e emitida nesta sessão" : null,
      acao: a.reimprimirNfce,
    },
  ];
}

function funcoesFiscais(a, e) {
  const motivoSoAdmin = !e.souAdmin ? MOTIVO_SO_ADMIN : null;
  // 40, 42 e 43 abrem telas externas (/admin/... em nova aba), só para administrador
  // (ver src/lib/telasExternasFiscais.js, a mesma regra da Operação Mobile).
  return [
    { codigo: "40", grupo: "Fiscal", nome: "Notas emitidas", descricao: "Situação, reenvio e histórico das notas", bloqueio: motivoSoAdmin, acao: a.notasEmitidas },
    // 41: o caixa também cancela, com o PIN do supervisor / fiscal de caixa (migration 304), numa janela do próprio PDV.
    {
      codigo: "41", grupo: "Fiscal", nome: "Cancelar NFC-e (até 30 min)",
      descricao: e.souAdmin ? "Só aparecem as notas ainda no prazo legal" : "Notas no prazo legal · pede o PIN do supervisor",
      novo: true,
      acao: a.cancelarNfce,
    },
    { codigo: "42", grupo: "Fiscal", nome: "XMLs fiscais", descricao: "Pesquisar e baixar XML por período", novo: true, bloqueio: motivoSoAdmin, acao: a.xmls },
    {
      codigo: "43", grupo: "Fiscal", nome: "Cancelar NF-e", descricao: "Só aparecem as notas que ainda podem ser canceladas",
      novo: true,
      bloqueio: motivoSoAdmin || (!e.nfeDisponivel ? MOTIVO_NFE_DESLIGADA : null),
      acao: a.cancelarNfe,
    },
  ];
}

function funcoesDeCaixa(a) {
  return [
    { codigo: "50", grupo: "Caixa", nome: "Fechar conta", descricao: "Confirmar, emitir a NFC-e e imprimir", atalho: "F12", ...dependeDeConta(), acao: a.fecharConta },
    { codigo: "51", grupo: "Caixa", nome: "Resumo do turno", descricao: "Faturamento, formas, aberto × pago", acao: a.resumoTurno },
    { codigo: "52", grupo: "Caixa", nome: "Voltar às mesas", descricao: "Canal Mesa, de qualquer lugar da tela", atalho: "Alt+M", acao: a.mesas },
  ];
}

function funcoesDeAjuda(a) {
  return [
    { codigo: "90", grupo: "Ajuda", nome: "Central de ajuda", descricao: "Manual do PDV e PDF para imprimir", atalho: "F1", acao: a.ajuda },
    { codigo: "91", grupo: "Ajuda", nome: "Lista de atalhos", descricao: "Todas as teclas e códigos numa folha", acao: a.atalhos },
  ];
}

/** Converte a definição bruta na função que a paleta exibe, já com o bloqueio resolvido. */
function funcaoDaPaleta(definicao, e) {
  const faltaConta = definicao.requer === "conta" && !e.temConta;
  const bloqueio = faltaConta ? MOTIVO_ESCOLHER_CONTA : definicao.bloqueio || null;
  return {
    codigo: definicao.codigo,
    grupo: definicao.grupo,
    nome: definicao.nome,
    descricao: definicao.descricao,
    atalho: definicao.atalho || null,
    novo: !!definicao.novo,
    bloqueio,
    disponivel: !bloqueio,
    executar: definicao.acao,
  };
}

/**
 * Monta o catálogo. `a` traz as ações (funções que a tela já tem) e `e` o estado, com
 * as flags de disponibilidade. Uma função cuja ação não existe (a === undefined) não aparece.
 */
export function catalogoFuncoes({ a = {}, e = {} } = {}) {
  const definicoes = [
    ...funcoesDeConta(a, e),
    ...funcoesDePagamento(a, e),
    ...funcoesDeClienteENota(a, e),
    ...funcoesDeImpressao(a, e),
    ...funcoesFiscais(a, e),
    ...funcoesDeCaixa(a),
    ...funcoesDeAjuda(a),
  ];
  return definicoes
    .filter((definicao) => typeof definicao.acao === "function")
    .map((definicao) => funcaoDaPaleta(definicao, e));
}

/**
 * Filtra pelo que o operador digitou: só números casam com o início do código; texto casa
 * com o nome ou a descrição. Busca vazia devolve tudo, e a ordem dos grupos é mantida.
 */
export function filtrarFuncoes(funcoes = [], termo = "") {
  const busca = normalizarBusca(termo);
  if (!busca) return funcoes;
  if (/^\d+$/.test(busca)) return funcoes.filter((funcao) => funcao.codigo.startsWith(busca));
  return funcoes.filter((funcao) => normalizarBusca(funcao.nome).includes(busca) || normalizarBusca(funcao.descricao).includes(busca));
}

/** Função cujo código é exatamente o digitado (2 dígitos), para abrir sozinha. */
export const funcaoPorCodigo = (funcoes = [], termo = "") => {
  const digitado = String(termo ?? "").trim();
  if (!/^\d{2}$/.test(digitado)) return null;
  return funcoes.find((funcao) => funcao.codigo === digitado) || null;
};

/** Agrupa as funções na ordem de GRUPOS_FUNCOES, omitindo grupos sem itens. */
export function agruparFuncoes(funcoes = []) {
  return GRUPOS_FUNCOES
    .map((grupo) => ({ grupo, itens: funcoes.filter((funcao) => funcao.grupo === grupo) }))
    .filter((grupo) => grupo.itens.length > 0);
}

// ── Atalho configurável de abertura da paleta ──
// É uma única tecla (ex.: "f"), preferência do aparelho e do operador, não dado da venda;
// por isso fica no localStorage (como pp.vendasSemNota.v1 e pedidoPrime:taxaServico:*).
export const CHAVE_ATALHO_FUNCOES = "pp.pdv.atalhoFuncoes.v1";
export const ATALHO_FUNCOES_PADRAO = "f";

// Teclas que não podem virar o atalho: já têm função na tela (F1–F6, Esc, Enter, setas,
// Tab) ou são reservadas (F12 e Ctrl+K, sempre ativas).
const TECLAS_RESERVADAS = new Set([
  "f1", "f2", "f3", "f4", "f5", "f6", "f12",
  "escape", "enter", "tab", "arrowup", "arrowdown", "arrowleft", "arrowright",
]);

export function teclaReservada(tecla) {
  return TECLAS_RESERVADAS.has(normalizarBusca(tecla));
}

/** Uma tecla única e não reservada, já normalizada; senão null. */
const teclaValidaParaAtalho = (tecla) => {
  const normalizada = normalizarBusca(tecla);
  return normalizada && normalizada.length === 1 && !teclaReservada(normalizada) ? normalizada : null;
};

export function lerAtalhoFuncoes() {
  try {
    return teclaValidaParaAtalho(localStorage.getItem(CHAVE_ATALHO_FUNCOES) || "") || ATALHO_FUNCOES_PADRAO;
  } catch {
    return ATALHO_FUNCOES_PADRAO;
  }
}

export function salvarAtalhoFuncoes(tecla) {
  const valida = teclaValidaParaAtalho(tecla);
  if (!valida) return false;
  try {
    localStorage.setItem(CHAVE_ATALHO_FUNCOES, valida);
  } catch {
    // Sem storage disponível, o atalho só não persiste.
  }
  return true;
}

/**
 * A tecla abre a paleta? Ctrl+K sempre abre. O `*` (teclado numérico) e o atalho
 * configurável (uma tecla, ex.: "f"; null ou vazio desliga essa parte) só valem fora
 * de campo de texto, para não atrapalhar quem digita busca, observação ou valor.
 * O F12 NÃO abre mais a paleta desde a V3 (seção 6 da especificação PDV Premium): é a
 * tecla fixa de Finalizar/Fechar conta, tratada em CashierPdv por pdvAtalhos.resolverAtalho.
 */
export function teclaAbrePaleta(e, atalhoConfiguravel = null) {
  if (!e) return false;
  if (e.ctrlKey && String(e.key).toLowerCase() === "k") return true;
  const foraDeCampoDeTexto = () => {
    const tag = String(e.target?.tagName || "").toUpperCase();
    return !(tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable);
  };
  const semModificador = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === "*" && semModificador) return foraDeCampoDeTexto();
  const ehOAtalhoConfigurado = atalhoConfiguravel
    && semModificador
    && String(e.key).length === 1
    && String(e.key).toLowerCase() === normalizarBusca(atalhoConfiguravel);
  if (ehOAtalhoConfigurado) return foraDeCampoDeTexto();
  return false;
}
