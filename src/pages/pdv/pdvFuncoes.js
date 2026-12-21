// Catálogo das funções do PDV exibido na paleta de comandos.
// A paleta abre com *, Ctrl+K ou com uma tecla única escolhida pelo operador
// (padrão "f", editável na própria paleta).
//
// Há um só catálogo. Cada função tem código de 2 dígitos, grupo, descrição e a
// ação real. A tela fornece os handlers; este módulo apenas decide o que
// aparece, em que sequência e se está disponível. Tudo é função pura e pode
// ser testado sem montar componente.

// Sequência dos grupos na paleta.
export const GRUPOS_FUNCOES = [
  "Conta",
  "Pagamento",
  "Cliente e nota",
  "Impressão",
  "Fiscal",
  "Caixa",
  "Ajuda",
];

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
    {
      codigo: "02", grupo: "Conta", nome: "Buscar conta",
      descricao: "Mesa, comanda, cliente ou pedido", atalho: "F2", acao: a.buscar,
    },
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
    {
      codigo: "34", grupo: "Impressão", nome: "Recuperar cupom", descricao: "Ver na tela e reimprimir o cupom de uma venda já fechada",
      atalho: "Alt+R", novo: true, acao: a.recuperarCupom,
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
      // Sem o parâmetro "Exigir PIN de supervisor" (migration 357) o caixa cancela sem PIN; pinExigido ausente = exige (comportamento antigo).
      descricao: e.souAdmin ? "Só aparecem as notas ainda no prazo legal" : (e.pinExigido === false ? "Só aparecem as notas ainda no prazo legal" : "Notas no prazo legal · pede o PIN do supervisor"),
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
    {
      codigo: "51", grupo: "Caixa", nome: "Resumo do turno",
      descricao: "Faturamento, formas, aberto × pago", acao: a.resumoTurno,
    },
    { codigo: "52", grupo: "Caixa", nome: "Voltar às mesas", descricao: "Canal Mesa, de qualquer lugar da tela", atalho: "Alt+M", acao: a.mesas },
  ];
}

function funcoesDeAjuda(a) {
  return [
    {
      codigo: "90", grupo: "Ajuda", nome: "Central de ajuda",
      descricao: "Manual do PDV e PDF para imprimir", atalho: "F1", acao: a.ajuda,
    },
    {
      codigo: "91", grupo: "Ajuda", nome: "Lista de atalhos",
      descricao: "Todas as teclas e códigos numa folha", acao: a.atalhos,
    },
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

const textoDaFuncaoContem = (funcao, busca) => (
  normalizarBusca(funcao.nome).includes(busca) || normalizarBusca(funcao.descricao).includes(busca)
);

// Filtra o catálogo pelo que foi digitado: número compara com o início do código e qualquer
// outro texto procura no nome ou na descrição. Sem busca, devolve tudo na ordem dos grupos.
function filtrarFuncoes(funcoes = [], termo = "") {
  const busca = normalizarBusca(termo);
  if (!busca) return funcoes;
  if (/^\d+$/.test(busca)) return funcoes.filter((funcao) => funcao.codigo.startsWith(busca));
  return funcoes.filter((funcao) => textoDaFuncaoContem(funcao, busca));
}

/** Localiza a função cujo código é exatamente o par de dígitos digitado (assim ela abre sem Enter). */
const funcaoPorCodigo = (funcoes = [], termo = "") => {
  const codigoDigitado = String(termo ?? "").trim();
  if (!/^\d{2}$/.test(codigoDigitado)) return null;
  return funcoes.find((funcao) => funcao.codigo === codigoDigitado) || null;
};

/** Separa por grupo seguindo GRUPOS_FUNCOES; grupo vazio some. */
function agruparFuncoes(funcoes = []) {
  return GRUPOS_FUNCOES
    .map((grupo) => ({ grupo, itens: funcoes.filter((funcao) => funcao.grupo === grupo) }))
    .filter((bloco) => bloco.itens.length > 0);
}

// ── Tecla de atalho que abre a paleta ──
// Uma tecla só (ex.: "f"). É preferência do aparelho e do operador, não faz
// parte da venda, então vive no localStorage (como pp.vendasSemNota.v1 e
// pedidoPrime:taxaServico:*).
const CHAVE_ATALHO_FUNCOES = "pp.pdv.atalhoFuncoes.v1";
const ATALHO_FUNCOES_PADRAO = "f";

// Teclas proibidas como atalho: já têm uso na tela (F1 a F6, Esc, Enter, setas e
// Tab) ou são reservadas (F12 e Ctrl+K, sempre ativas).
const TECLAS_DE_FUNCAO_RESERVADAS = ["f1", "f2", "f3", "f4", "f5", "f6", "f12"];
const TECLAS_DE_NAVEGACAO_RESERVADAS = ["escape", "enter", "tab", "arrowup", "arrowdown", "arrowleft", "arrowright"];
const TECLAS_RESERVADAS = new Set([...TECLAS_DE_FUNCAO_RESERVADAS, ...TECLAS_DE_NAVEGACAO_RESERVADAS]);

/** A tecla (sem acento e em minúsculas) já tem outro papel na tela? */
function teclaReservada(tecla) {
  const chave = normalizarBusca(tecla);
  return TECLAS_RESERVADAS.has(chave);
}

/** Devolve a tecla normalizada se for um único caractere livre; do contrário, null. */
const teclaValidaParaAtalho = (tecla) => {
  const normalizada = normalizarBusca(tecla);
  const aceita = normalizada.length === 1 && !teclaReservada(normalizada);
  return aceita ? normalizada : null;
};

/** Atalho salvo neste aparelho; volta ao padrão se não houver, se for inválido ou se o storage falhar. */
function lerAtalhoFuncoes() {
  const salvo = (() => {
    try {
      return localStorage.getItem(CHAVE_ATALHO_FUNCOES) || "";
    } catch {
      // Storage inacessível: segue o padrão.
      return "";
    }
  })();
  return teclaValidaParaAtalho(salvo) || ATALHO_FUNCOES_PADRAO;
}

/** Guarda o novo atalho e devolve true; tecla recusada devolve false. Falha de storage não interrompe. */
function salvarAtalhoFuncoes(tecla) {
  const aceita = teclaValidaParaAtalho(tecla);
  if (aceita === null) return false;
  try {
    localStorage.setItem(CHAVE_ATALHO_FUNCOES, aceita);
  } catch {
    // Sem storage, o atalho dura só até recarregar a página.
  }
  return true;
}

/** O foco está num campo onde o operador digita (busca, observação, valor)? */
const estaDigitandoEmCampo = (alvo) => {
  const tag = String(alvo?.tagName || "").toUpperCase();
  return ["INPUT", "TEXTAREA", "SELECT"].includes(tag) || Boolean(alvo?.isContentEditable);
};

// O evento de teclado deve abrir a paleta? Ctrl+K abre sempre. O `*` (teclado
// numérico) e o atalho configurável (uma tecla, ex.: "f"; null ou vazio
// desativa) só contam fora de campos de texto, para não atrapalhar quem digita
// busca, observação ou valor. O F12 não abre mais a paleta desde a V3 (seção 6
// da especificação PDV Premium): é a tecla fixa de Fechar conta, resolvida em
// CashierPdv por pdvAtalhos.resolverAtalho.
function teclaAbrePaleta(e, atalhoConfiguravel = null) {
  if (!e) return false;
  if (e.ctrlKey && String(e.key).toLowerCase() === "k") { return true; }
  const foraDeCampoDeTexto = () => !estaDigitandoEmCampo(e.target);
  const semModificador = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === "*" && semModificador) return foraDeCampoDeTexto();
  const teclaDigitada = String(e.key);
  const eOAtalhoConfigurado = atalhoConfiguravel
    && semModificador
    && teclaDigitada.length === 1
    && teclaDigitada.toLowerCase() === normalizarBusca(atalhoConfiguravel);
  return eOAtalhoConfigurado ? foraDeCampoDeTexto() : false;
}

export {
  ATALHO_FUNCOES_PADRAO,
  CHAVE_ATALHO_FUNCOES,
  agruparFuncoes,
  filtrarFuncoes,
  funcaoPorCodigo,
  lerAtalhoFuncoes,
  salvarAtalhoFuncoes,
  teclaAbrePaleta,
  teclaReservada,
};
