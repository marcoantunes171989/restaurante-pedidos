// ════════════════════════════════════════════════════════════
//  Atalhos de teclado FIXOS do caixa — remapeáveis pela tela "Atalhos do
//  Caixa" (Parâmetros → Atalhos do caixa). Guardado por aparelho/loja (mesmo
//  padrão de lerConfigPdv em pdvConfigEstabelecimento.js e lerAtalhoFuncoes
//  em pdvFuncoes.js) — preferência de quem usa o caixa, não dado da venda,
//  então localStorage, não uma tabela nova.
//
//  TRÊS catálogos independentes, cada um com sua própria regra de "sem
//  duplicar":
//   - Fechamento da venda (ACOES_ATALHO_NOTA): tipo da nota, F2–F12, valendo
//     SÓ no passo Fechar. Ali têm prioridade sobre a ação geral da mesma tecla.
//   - F2–F12 (ACOES_ATALHO_PDV): as 11 ações preenchem as 11 teclas de
//     função por completo — não existe "tecla livre", então atribuir uma
//     tecla já usada por outra ação SEMPRE troca as duas (swap).
//   - Ctrl+<letra> (ACOES_ATALHO_CTRL): só 2 ações hoje (Estornar/Taxa),
//     num espaço de 26 letras — a maioria das teclas está livre, então
//     atribuir uma letra livre só atribui; só troca quando a letra já é a
//     da OUTRA ação deste mesmo catálogo. "K" fica reservada (sempre abre
//     a paleta de funções, Ctrl+K) e nunca pode ser escolhida.
//
//  F1 (Ajuda) e Esc (contextual) NÃO entram em nenhum dos dois: são
//  tratados por regra própria em CashierPdv.jsx (seção 6) antes de chegar
//  nas teclas fixas, e nunca podem ser reatribuídos. Alt+M/D/C/A/L também
//  ficam de fora desta etapa de remapeamento — aparecem na tela só como
//  referência (ATALHOS_FIXOS_REFERENCIA).
// ════════════════════════════════════════════════════════════

export const TECLAS_ATALHO_PDV = ["F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];

// Rótulos e ordem herdados de ATALHOS_FIXOS (pdvAtalhos.js) — a mesma fonte que
// o rodapé do caixa (PdvRodapeAtalhos) já usa, pra nunca mostrar um nome
// diferente do que aparece na tela de verdade. F1 (Ajuda) e Esc ficam de fora:
// nunca são remapeáveis (ver cabeçalho do arquivo).
export const ACOES_ATALHO_PDV = [
  { id: "buscar", label: "Localizar", descricao: "Mesa, comanda, cliente ou pedido (F2)", teclaPadrao: "F2" },
  { id: "consultarPreco", label: "Consultar preço", descricao: "Ver o preço de um produto sem incluir na conta", teclaPadrao: "F3" },
  { id: "novaVenda", label: "Nova venda", descricao: "Abrir uma venda de balcão", teclaPadrao: "F4" },
  { id: "desconto", label: "Desconto", descricao: "Aplicar desconto manual na conta", teclaPadrao: "F5" },
  { id: "acrescimo", label: "Acréscimo", descricao: "Somar um valor extra na conta", teclaPadrao: "F6" },
  { id: "cupom", label: "Cupom", descricao: "Validar e aplicar o código do cupom", teclaPadrao: "F7" },
  { id: "dividir", label: "Dividir", descricao: "Dividir a conta por pessoa, percentual ou produto", teclaPadrao: "F8" },
  { id: "pagar", label: "Pagar", descricao: "Abrir a tela de recebimento da conta", teclaPadrao: "F9" },
  { id: "preConta", label: "Pré-conta", descricao: "Conferência para o cliente, sem valor fiscal", teclaPadrao: "F10" },
  { id: "sangria", label: "Sangria / suprimento", descricao: "Retirada ou reforço de dinheiro no caixa", teclaPadrao: "F11" },
  { id: "fecharCaixa", label: "Fechar caixa", descricao: "Encerrar o turno do caixa", teclaPadrao: "F12" },
];

/** Ctrl+<letra> remapeáveis — hoje só estas duas (ver cabeçalho do arquivo). */
export const ACOES_ATALHO_CTRL = [
  { id: "estornar", label: "Estornar pagamento", descricao: "Pede o PIN do supervisor e estorna o último pagamento", teclaPadrao: "ctrl+e" },
  { id: "taxaServico", label: "Taxa de serviço", descricao: "Liga ou desliga a taxa da conta aberta", teclaPadrao: "ctrl+t" },
];

/** Tipo da nota no passo Fechar. Os ids são os do seletor (PdvNotaFiscalCampos). */
export const ACOES_ATALHO_NOTA = [
  { id: "balcao", label: "Venda Balcão", descricao: "Fecha sem nota fiscal", teclaPadrao: "F2" },
  { id: "nfce", label: "NFC-e", descricao: "Cupom fiscal do consumidor", teclaPadrao: "F3" },
  { id: "nfe", label: "NF-e", descricao: "Nota para empresa (CNPJ)", teclaPadrao: "F4" },
];

/** Letras que nunca podem virar um Ctrl+<letra> remapeado — já fazem outra coisa fixa. */
const LETRAS_CTRL_RESERVADAS = new Set(["k"]); // Ctrl+K: paleta de funções, sempre ativa

/** Combinações fixas (não remapeáveis nesta etapa) — só para mostrar no teclado visual. */
export const ATALHOS_FIXOS_REFERENCIA = [
  { tecla: "F1", label: "Ajuda" },
  { tecla: "Esc", label: "Fechar / voltar" },
  { tecla: "Alt+M", label: "Canal Mesa" },
  { tecla: "Alt+D", label: "Canal Delivery" },
  { tecla: "Alt+C", label: "Canal Comanda" },
  { tecla: "Alt+A", label: "Aba Todos (tudo em aberto)" },
  { tecla: "Alt+L", label: "Localizar cliente (foca a busca)" },
];

export function teclaAtalhoValida(tecla) {
  return TECLAS_ATALHO_PDV.includes(tecla);
}

/** "ctrl+<letra>" minúsculo, de a-z, exceto as reservadas (ver LETRAS_CTRL_RESERVADAS). */
export function teclaCtrlValida(combinacao) {
  const m = /^ctrl\+([a-z])$/.exec(String(combinacao || ""));
  return !!m && !LETRAS_CTRL_RESERVADAS.has(m[1]);
}

/** Rótulo de exibição ("Ctrl+E") a partir da combinação interna ("ctrl+e"). */
export function rotuloTeclaCtrl(combinacao) {
  const m = /^ctrl\+([a-z])$/.exec(String(combinacao || ""));
  return m ? `Ctrl+${m[1].toUpperCase()}` : combinacao;
}

function chaveAtalhosPdv(lojaId) {
  return `pedidoPrime:pdv:atalhos:${lojaId || "geral"}`;
}
function chaveAtalhosCtrl(lojaId) {
  return `pedidoPrime:pdv:atalhosCtrl:${lojaId || "geral"}`;
}

// ── Motor genérico (compartilhado pelos dois catálogos) ──────────────────
function mapaAtual(catalogo, validador, personalizados) {
  const mapa = {};
  for (const acao of catalogo) {
    mapa[acao.id] = validador(personalizados[acao.id]) ? personalizados[acao.id] : acao.teclaPadrao;
  }
  return mapa;
}
function acaoDaTeclaGenerico(catalogo, validador, tecla, personalizados) {
  const mapa = mapaAtual(catalogo, validador, personalizados);
  return Object.keys(mapa).find((id) => mapa[id] === tecla) || null;
}
function lerPersonalizadosGenerico(catalogo, validador, lojaId, chave) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chave(lojaId)) || "{}");
    const limpo = {};
    for (const acao of catalogo) {
      if (validador(salvo[acao.id])) limpo[acao.id] = salvo[acao.id];
    }
    return limpo;
  } catch {
    return {};
  }
}
function salvarPersonalizadosGenerico(lojaId, mapa, chave) {
  try { localStorage.setItem(chave(lojaId), JSON.stringify(mapa || {})); } catch { /* sem storage: só não persiste */ }
}
/**
 * Troca sempre que a tecla já pertencer a outra ação do MESMO catálogo —
 * nunca duplica. Num catálogo com teclas sobrando (como o de Ctrl), uma
 * tecla livre não troca com ninguém: só assume.
 */
function aplicarRemapeamentoGenerico(catalogo, validador, mensagemTeclaInvalida, acaoId, novaTecla, personalizados) {
  if (!catalogo.some((a) => a.id === acaoId)) {
    return { ok: false, motivo: "Ação desconhecida." };
  }
  if (!validador(novaTecla)) {
    return { ok: false, motivo: mensagemTeclaInvalida };
  }
  const mapaAtualObj = mapaAtual(catalogo, validador, personalizados);
  if (mapaAtualObj[acaoId] === novaTecla) {
    return { ok: true, mapa: { ...personalizados }, trocouCom: null };
  }
  const outraAcaoId = acaoDaTeclaGenerico(catalogo, validador, novaTecla, personalizados);
  const teclaAntiga = mapaAtualObj[acaoId];
  const novo = { ...personalizados, [acaoId]: novaTecla };
  if (outraAcaoId && outraAcaoId !== acaoId) {
    novo[outraAcaoId] = teclaAntiga;
  }
  // Remove overrides que voltaram a ser o padrão, para o storage não crescer à toa.
  for (const acao of catalogo) {
    if (novo[acao.id] === acao.teclaPadrao) delete novo[acao.id];
  }
  const outraAcao = outraAcaoId ? catalogo.find((a) => a.id === outraAcaoId) : null;
  return {
    ok: true,
    mapa: novo,
    trocouCom: outraAcao ? { acaoId: outraAcao.id, label: outraAcao.label, teclaRecebida: teclaAntiga } : null,
  };
}

// ── F2–F12 ────────────────────────────────────────────────────────────
/** Mapa { acaoId: tecla } só com overrides — ações sem entrada usam teclaPadrao. */
export function lerAtalhosPersonalizadosPdv(lojaId) {
  return lerPersonalizadosGenerico(ACOES_ATALHO_PDV, teclaAtalhoValida, lojaId, chaveAtalhosPdv);
}
export function salvarAtalhosPersonalizadosPdv(lojaId, mapa) {
  salvarPersonalizadosGenerico(lojaId, mapa, chaveAtalhosPdv);
}
/** Mapa completo { acaoId: tecla } — padrão sobrescrito pelos overrides válidos. */
export function mapaAtalhosAtual(personalizados = {}) {
  return mapaAtual(ACOES_ATALHO_PDV, teclaAtalhoValida, personalizados);
}
/** Tecla atualmente associada a uma ação (considerando overrides). */
export function teclaDaAcao(acaoId, personalizados = {}) {
  return mapaAtalhosAtual(personalizados)[acaoId] || null;
}
/** Ação (id) dona de uma tecla, no estado atual. */
export function acaoDaTecla(tecla, personalizados = {}) {
  return acaoDaTeclaGenerico(ACOES_ATALHO_PDV, teclaAtalhoValida, tecla, personalizados);
}
/**
 * Aplica a troca de `acaoId` para `novaTecla`: nunca duplica — se a tecla já
 * pertence a outra ação, as DUAS trocam de lugar (swap). Devolve o novo mapa
 * de overrides (para salvar) e um aviso quando houve troca com outra ação.
 */
export function aplicarRemapeamento(acaoId, novaTecla, personalizados = {}) {
  return aplicarRemapeamentoGenerico(ACOES_ATALHO_PDV, teclaAtalhoValida, "Escolha uma tecla de F2 a F12.", acaoId, novaTecla, personalizados);
}
/**
 * Traduz uma combinação de tecla PRESSIONADA para a tecla PADRÃO equivalente,
 * segundo os overrides — ponto único usado pelo CashierPdv para não duplicar
 * o switch de ações (ver acionarAtalhoFixo). Sem override correspondente,
 * devolve a combinação como veio.
 */
export function teclaPadraoEquivalente(combinacaoPressionada, personalizados = {}) {
  const acaoId = acaoDaTecla(combinacaoPressionada, personalizados);
  if (!acaoId) return combinacaoPressionada;
  return ACOES_ATALHO_PDV.find((a) => a.id === acaoId)?.teclaPadrao || combinacaoPressionada;
}

// ── Fechamento da venda (tipo da nota) ────────────────────────────────
function chaveAtalhosNota(lojaId) {
  return `pedidoPrime:pdv:atalhosNota:${lojaId || "geral"}`;
}
export function lerAtalhosNotaPersonalizados(lojaId) {
  return lerPersonalizadosGenerico(ACOES_ATALHO_NOTA, teclaAtalhoValida, lojaId, chaveAtalhosNota);
}
export function salvarAtalhosNotaPersonalizados(lojaId, mapa) {
  salvarPersonalizadosGenerico(lojaId, mapa, chaveAtalhosNota);
}
/**
 * Mapa { balcao, nfce, nfe } → tecla em vigor. `teclaConcluir` é a tecla de
 * "Pagar", que no passo Fechar conclui a venda e por isso nunca escolhe nota:
 * o tipo que estiver nela passa para a primeira tecla livre.
 */
export function mapaAtalhosNotaAtual(personalizados = {}, teclaConcluir = "F9") {
  const mapa = mapaAtual(ACOES_ATALHO_NOTA, teclaAtalhoValida, personalizados);
  for (const id of Object.keys(mapa)) {
    if (mapa[id] !== teclaConcluir) continue;
    mapa[id] = TECLAS_ATALHO_PDV.find((t) => t !== teclaConcluir && !Object.values(mapa).includes(t));
  }
  return mapa;
}
export function aplicarRemapeamentoNota(acaoId, novaTecla, personalizados = {}, teclaConcluir = "F9") {
  if (novaTecla === teclaConcluir) {
    return { ok: false, motivo: `${teclaConcluir} conclui a venda. Escolha outra tecla.` };
  }
  return aplicarRemapeamentoGenerico(ACOES_ATALHO_NOTA, teclaAtalhoValida, "Escolha uma tecla de F2 a F12.", acaoId, novaTecla, mapaAtalhosNotaAtual(personalizados, teclaConcluir));
}

// ── Ctrl+<letra> ──────────────────────────────────────────────────────
export function lerAtalhosCtrlPersonalizados(lojaId) {
  return lerPersonalizadosGenerico(ACOES_ATALHO_CTRL, teclaCtrlValida, lojaId, chaveAtalhosCtrl);
}
export function salvarAtalhosCtrlPersonalizados(lojaId, mapa) {
  salvarPersonalizadosGenerico(lojaId, mapa, chaveAtalhosCtrl);
}
export function mapaAtalhosCtrlAtual(personalizados = {}) {
  return mapaAtual(ACOES_ATALHO_CTRL, teclaCtrlValida, personalizados);
}
export function teclaDaAcaoCtrl(acaoId, personalizados = {}) {
  return mapaAtalhosCtrlAtual(personalizados)[acaoId] || null;
}
export function acaoDaTeclaCtrl(tecla, personalizados = {}) {
  return acaoDaTeclaGenerico(ACOES_ATALHO_CTRL, teclaCtrlValida, tecla, personalizados);
}
export function aplicarRemapeamentoCtrl(acaoId, novaTecla, personalizados = {}) {
  return aplicarRemapeamentoGenerico(ACOES_ATALHO_CTRL, teclaCtrlValida, "Escolha uma combinação Ctrl + letra (menos Ctrl+K).", acaoId, novaTecla, personalizados);
}
/**
 * Mesma ideia de teclaPadraoEquivalente, para o catálogo Ctrl+<letra> — com uma
 * diferença importante: aqui PODE sobrar tecla órfã (ao contrário de F2–F12,
 * que preenche as 11 teclas por completo). Se "ctrl+e" deixou de ser de
 * "estornar" (foi remapeado pra outra letra) e nenhuma outra ação do catálogo
 * assumiu "ctrl+e", a tecla fica sem dono: devolve null (em vez da própria
 * combinação) pra NÃO deixar o switch do CashierPdv disparar a ação antiga só
 * porque o case ainda bate com o literal "ctrl+e".
 */
export function teclaPadraoEquivalenteCtrl(combinacaoPressionada, personalizados = {}) {
  const acaoId = acaoDaTeclaCtrl(combinacaoPressionada, personalizados);
  if (acaoId) return ACOES_ATALHO_CTRL.find((a) => a.id === acaoId)?.teclaPadrao || combinacaoPressionada;
  const eraPadraoDeAlguem = ACOES_ATALHO_CTRL.some((a) => a.teclaPadrao === combinacaoPressionada);
  return eraPadraoDeAlguem ? null : combinacaoPressionada;
}
