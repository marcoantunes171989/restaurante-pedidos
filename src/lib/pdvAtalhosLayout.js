// ════════════════════════════════════════════════════════════
//  Atalhos de teclado FIXOS do caixa (F2–F12) — remapeáveis pela tela
//  "Atalhos do Caixa" (Configurações → Financeiro). Guardado por
//  aparelho/loja (mesmo padrão de lerConfigPdv em pdvConfigEstabelecimento.js
//  e lerAtalhoFuncoes em pdvFuncoes.js) — preferência de quem usa o caixa,
//  não dado da venda, então localStorage, não uma tabela nova.
//
//  F1 (Ajuda) e Esc (contextual) NÃO entram aqui: são tratados por regra
//  própria em CashierPdv.jsx (seção 6) antes de chegar nas teclas fixas, e
//  nunca podem ser reatribuídos. Ctrl+E/Ctrl+T e Alt+M/D/C/A/L também ficam
//  de fora desta 1ª etapa de remapeamento (combinações, não teclas simples
//  do teclado numérico de função) — aparecem na tela só como referência.
//
//  Como as 11 ações preenchem as 11 teclas de função (F2–F12) por completo,
//  não existe "tecla livre": atribuir uma tecla já usada por outra ação
//  TROCA as dua automaticamente (nunca duplica) — ver aplicarRemapeamento.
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

/** Combinações fixas (não remapeáveis nesta etapa) — só para mostrar no teclado visual. */
export const ATALHOS_FIXOS_REFERENCIA = [
  { tecla: "F1", label: "Ajuda" },
  { tecla: "Esc", label: "Fechar / voltar" },
  { tecla: "Ctrl+E", label: "Estornar pagamento" },
  { tecla: "Ctrl+T", label: "Taxa de serviço" },
  { tecla: "Alt+M", label: "Canal Mesa" },
  { tecla: "Alt+D", label: "Canal Delivery" },
  { tecla: "Alt+C", label: "Canal Comanda" },
  { tecla: "Alt+A", label: "Canal Em aberto" },
  { tecla: "Alt+L", label: "Canal Clientes" },
];

export function teclaAtalhoValida(tecla) {
  return TECLAS_ATALHO_PDV.includes(tecla);
}

function chaveAtalhosPdv(lojaId) {
  return `pedidoPrime:pdv:atalhos:${lojaId || "geral"}`;
}

/** Mapa { acaoId: tecla } só com overrides — ações sem entrada usam teclaPadrao. */
export function lerAtalhosPersonalizadosPdv(lojaId) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveAtalhosPdv(lojaId)) || "{}");
    const limpo = {};
    for (const acao of ACOES_ATALHO_PDV) {
      if (teclaAtalhoValida(salvo[acao.id])) limpo[acao.id] = salvo[acao.id];
    }
    return limpo;
  } catch {
    return {};
  }
}

export function salvarAtalhosPersonalizadosPdv(lojaId, mapa) {
  try { localStorage.setItem(chaveAtalhosPdv(lojaId), JSON.stringify(mapa || {})); } catch { /* sem storage: só não persiste */ }
}

/** Mapa completo { acaoId: tecla } — padrão sobrescrito pelos overrides válidos. */
export function mapaAtalhosAtual(personalizados = {}) {
  const mapa = {};
  for (const acao of ACOES_ATALHO_PDV) {
    mapa[acao.id] = teclaAtalhoValida(personalizados[acao.id]) ? personalizados[acao.id] : acao.teclaPadrao;
  }
  return mapa;
}

/** Tecla atualmente associada a uma ação (considerando overrides). */
export function teclaDaAcao(acaoId, personalizados = {}) {
  return mapaAtalhosAtual(personalizados)[acaoId] || null;
}

/** Ação (id) dona de uma tecla, no estado atual. */
export function acaoDaTecla(tecla, personalizados = {}) {
  const mapa = mapaAtalhosAtual(personalizados);
  return Object.keys(mapa).find((id) => mapa[id] === tecla) || null;
}

/**
 * Aplica a troca de `acaoId` para `novaTecla`: nunca duplica — se a tecla já
 * pertence a outra ação, as DUAS trocam de lugar (swap). Devolve o novo mapa
 * de overrides (para salvar) e um aviso quando houve troca com outra ação.
 */
export function aplicarRemapeamento(acaoId, novaTecla, personalizados = {}) {
  if (!ACOES_ATALHO_PDV.some((a) => a.id === acaoId)) {
    return { ok: false, motivo: "Ação desconhecida." };
  }
  if (!teclaAtalhoValida(novaTecla)) {
    return { ok: false, motivo: "Escolha uma tecla de F2 a F12." };
  }
  const mapaAtual = mapaAtalhosAtual(personalizados);
  if (mapaAtual[acaoId] === novaTecla) {
    return { ok: true, mapa: { ...personalizados }, trocouCom: null };
  }
  const outraAcaoId = acaoDaTecla(novaTecla, personalizados);
  const teclaAntiga = mapaAtual[acaoId];
  const novo = { ...personalizados, [acaoId]: novaTecla };
  if (outraAcaoId && outraAcaoId !== acaoId) {
    novo[outraAcaoId] = teclaAntiga;
  }
  // Remove overrides que voltaram a ser o padrão, para o storage não crescer à toa.
  for (const acao of ACOES_ATALHO_PDV) {
    if (novo[acao.id] === acao.teclaPadrao) delete novo[acao.id];
  }
  const outraAcao = outraAcaoId ? ACOES_ATALHO_PDV.find((a) => a.id === outraAcaoId) : null;
  return {
    ok: true,
    mapa: novo,
    trocouCom: outraAcao ? { acaoId: outraAcao.id, label: outraAcao.label, teclaRecebida: teclaAntiga } : null,
  };
}

/**
 * Traduz uma combinação de tecla PRESSIONADA para a tecla PADRÃO equivalente,
 * segundo os overrides — ponto único usado pelo CashierPdv para não duplicar
 * o switch de ações (ver acionarAtalhoFixo). Sem override correspondente,
 * devolve a combinação como veio (Ctrl+E, Alt+M, F1, Esc, dígitos etc. nunca
 * passam por nenhuma ação deste catálogo, então saem inalterados).
 */
export function teclaPadraoEquivalente(combinacaoPressionada, personalizados = {}) {
  const acaoId = acaoDaTecla(combinacaoPressionada, personalizados);
  if (!acaoId) return combinacaoPressionada;
  return ACOES_ATALHO_PDV.find((a) => a.id === acaoId)?.teclaPadrao || combinacaoPressionada;
}
