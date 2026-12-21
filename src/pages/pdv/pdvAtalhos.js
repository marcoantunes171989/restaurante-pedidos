// ════════════════════════════════════════════════════════════
//  Mapa de atalhos do PDV Premium V3 (seção 6 da especificação).
//  Substitui, para F1–F12/Esc/Del/* e os Ctrl/Alt listados, a antiga
//  paleta de funções (código numérico) como forma de disparo: cada
//  tecla tem um lugar fixo e sempre visível (ver PdvRodapeAtalhos).
//  A paleta (Ctrl+K) continua disponível para o restante do catálogo
//  (pdvFuncoes.js) — não é todo item do catálogo que cabe em 12 teclas.
//  Módulo puro e testável: não lê o DOM além de normalizar o KeyboardEvent.
// ════════════════════════════════════════════════════════════

/** Teclas fixas da seção 6, na ordem do rodapé (F1→F12, depois Esc). */
export const ATALHOS_FIXOS = [
  { tecla: "F1", rotulo: "Atalhos" },
  { tecla: "F2", rotulo: "Localizar" },
  { tecla: "F3", rotulo: "Consultar preço" },
  { tecla: "F4", rotulo: "Nova venda" },
  { tecla: "F5", rotulo: "Desconto" },
  { tecla: "F6", rotulo: "Acréscimo" },
  { tecla: "F7", rotulo: "Cupom" },
  { tecla: "F8", rotulo: "Dividir" },
  { tecla: "F9", rotulo: "Pagar" },
  { tecla: "F10", rotulo: "Pré-conta" },
  { tecla: "F11", rotulo: "Sangria / suprimento" },
  { tecla: "F12", rotulo: "Fechar caixa" },
  { tecla: "Esc", rotulo: "Voltar" },
];

/** Combinações com modificador citadas na seção 6, fora do rodapé (atalhos "de mão", não botões). */
export const ATALHOS_MODIFICADOS = [
  { combinacao: "Del", rotulo: "Cancelar item (com senha)" },
  // Achado testando em homologação: * nunca alterou quantidade nenhuma — abre a paleta de
  // funções, exatamente como Ctrl+K (ver teclaAbrePaleta em pdvFuncoes.js). "Alterar
  // quantidade" de verdade é o +/− no item em foco (ver "Del"/seleção de item acima).
  { combinacao: "*", rotulo: "Abre a paleta de funções (mesmo que Ctrl+K)" },
  // Achado testando em homologação: o PDV nunca teve observação POR ITEM editável
  // (só a nota geral da conta/mesa) — ligado nela, não num recurso por item.
  { combinacao: "ctrl+o", rotulo: "Observação da conta (mesa)" },
  { combinacao: "ctrl+t", rotulo: "Liga/desliga taxa de serviço" },
  { combinacao: "ctrl+x", rotulo: "Transferir itens entre mesas/comandas" },
  { combinacao: "ctrl+j", rotulo: "Juntar mesas" },
  { combinacao: "ctrl+g", rotulo: "Abrir gaveta" },
  { combinacao: "alt+r", rotulo: "Recuperar cupom (ver e reimprimir venda fechada)" },
  { combinacao: "ctrl+e", rotulo: "Estornar pagamento (supervisor)" },
  { combinacao: "ctrl+k", rotulo: "Paleta com todas as funções" },
  { combinacao: "alt+m", rotulo: "Aba Mesas" },
  { combinacao: "alt+d", rotulo: "Aba Delivery" },
  { combinacao: "alt+c", rotulo: "Aba Comandas" },
  { combinacao: "alt+a", rotulo: "Aba Todos (tudo em aberto)" },
  { combinacao: "alt+l", rotulo: "Localizar cliente (foca a busca)" },
];

const TECLAS_F = new Set(["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"]);

/**
 * Normaliza um KeyboardEvent para a forma usada nas listas acima:
 * "F1".."F12" como estão, modificadores em minúsculo ("ctrl+t", "alt+m"),
 * "esc"/"del"/"*" para as demais. Sem modificador reconhecido → o `e.key` puro.
 */
export function combinacaoDoEvento(e) {
  if (!e) return "";
  if (TECLAS_F.has(e.key)) return e.key;
  if (e.key === "Escape") return "esc";
  if (e.key === "Delete") return "del";
  if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) return `ctrl+${e.key.toLowerCase()}`;
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.length === 1) return `alt+${e.key.toLowerCase()}`;
  return e.key;
}

/** F1–F12 nunca devem abrir o menu/ajuda do navegador, em foco no PDV. */
export function atalhoBloqueiaPadraoDoNavegador(combinacao) {
  return TECLAS_F.has(combinacao);
}

/**
 * Com um diálogo modal aberto, só Esc e Enter chegam até ele (seção 6,
 * "requisitos técnicos"): as demais teclas fixas ficam mudas para não
 * disparar duas ações ao mesmo tempo.
 */
export function atalhoPermitidoComModalAberto(combinacao) {
  return combinacao === "esc" || combinacao === "Enter" || combinacao === "enter";
}

/**
 * Evento chegou num campo de texto (input/textarea/select/contenteditable)?
 * Atalhos de letra única (ex.: a paleta antiga) não devem disparar ali —
 * as teclas fixas F1–F12 continuam valendo mesmo digitando, pois são
 * combinações que nenhum campo de texto usa.
 */
export function foraDeCampoDeTexto(e) {
  const t = String(e?.target?.tagName || "").toUpperCase();
  return !(t === "INPUT" || t === "TEXTAREA" || t === "SELECT" || e?.target?.isContentEditable);
}

/**
 * Resolve a combinação do evento para uma ação do mapa fixo, respeitando o
 * portão do modal. Devolve a combinação (para o chamador decidir o que fazer)
 * ou null quando o evento não deve ser tratado como atalho fixo.
 */
export function resolverAtalho(e, { modalAberto = false } = {}) {
  const combinacao = combinacaoDoEvento(e);
  if (!combinacao) return null;
  if (modalAberto && !atalhoPermitidoComModalAberto(combinacao)) return null;
  return combinacao;
}
