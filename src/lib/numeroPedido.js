// ════════════════════════════════════════════════════════════
//  Número do pedido para exibir — REGRA ÚNICA de todas as telas.
//  • Pedido novo: "#27" = número da LOJA, sequencial, recomeça a cada dia
//    (migration 247; atribuído no banco com trava, sem repetir nem pular).
//  • Pedido antigo (sem número): "#" + 4 últimos dígitos do id (curto e
//    estável em qualquer tela/aparelho; nunca mostra o PED- inteiro).
//  • Telas que misturam dias (financeiro, cupons, notas): numeroPedidoDia →
//    "#27 · 11/12", porque o #27 de hoje não é o #27 de ontem.
//  Aceita o pedido do app (numero, numeroDia) ou a linha do banco (numero_dia).
// ════════════════════════════════════════════════════════════
import { ehComandaDaMesa } from "./atendimentoCaixa.js";


/** Só o número a exibir (sem "#"): "27" — ou os 4 últimos dígitos do id nos pedidos antigos. */
export function numeroPedidoDigitos(p) {
  const n = Number(p?.numero);
  if (Number.isInteger(n) && n > 0) return String(n);
  return String(p?.id ?? "").replace(/\D/g, "").slice(-4);
}

export function numeroPedido(p) {
  const d = numeroPedidoDigitos(p);
  return d ? `#${d}` : "";
}

/** "11/12": dia a que o número pertence (numero_dia; senão a data de criação). */
export function diaDoPedido(p) {
  const bruto = p?.numeroDia ?? p?.numero_dia ?? p?.createdAtISO ?? p?.criado_em ?? null;
  if (!bruto) return "";
  const s = String(bruto);
  const puro = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); // data pura (numero_dia): sem fuso
  if (puro) return `${puro[3]}/${puro[2]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/** "#27 · 11/12": para listas e relatórios que atravessam vários dias. */
export function numeroPedidoDia(p) {
  const n = numeroPedido(p);
  const dia = diaDoPedido(p);
  return n && dia ? `${n} · ${dia}` : n;
}

// ── Rótulos explícitos (mesmo texto para cliente e estabelecimento) ──────────
//   "Pedido Nº 12" · "Mesa Nº 05" · "Comanda Nº HAM-000002"
//   Canais que não são mesa (Externo · Retirada, Balcão, Delivery) ficam como estão.

/** "Pedido Nº 12" (antigos: "Pedido Nº 6282"). */
export function rotuloNumeroPedido(p) {
  const d = numeroPedidoDigitos(p);
  return d ? `Pedido Nº ${d}` : "";
}

/** "Pedido Nº 12 · 11/12" — listas que atravessam dias. */
export function rotuloNumeroPedidoDia(p) {
  const n = rotuloNumeroPedido(p);
  const dia = diaDoPedido(p);
  return n && dia ? `${n} · ${dia}` : n;
}

/**
 * Pedido externo (cardápio/WhatsApp/PDV delivery) NÃO tem comanda de verdade: o sistema gera "EXT-" + 6 últimos
 * dígitos do telefone só para agrupar os pedidos do mesmo cliente. Essa chave não é mostrada a ninguém.
 */
export function ehComandaExterna(comanda) {
  return /^EXT-/i.test(String(comanda ?? "").trim());
}

/** Comanda para exibir: vazia quando não há ou quando é chave técnica (pedido externo, código da mesa). */
export function comandaVisivel(comanda) {
  const c = String(comanda ?? "").trim();
  return !c || c === "—" || ehComandaExterna(c) || ehComandaDaMesa(c) ? "" : c;
}

/** "Comanda Nº HAM-000002"; vazio quando não há comanda (ou é pedido externo). */
export function rotuloComanda(comanda) {
  const c = comandaVisivel(comanda);
  return c ? `Comanda Nº ${c}` : "";
}

/** "Tel. ****-2216": telefone do cliente mascarado (só os 4 últimos dígitos) para a equipe. */
export function telefoneMascarado(tel) {
  const d = String(tel ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `Tel. ****-${d.slice(-4)}` : "";
}

/**
 * Como a equipe identifica o pedido pela comanda: "Comanda Nº HAM-000002" quando existe; no pedido externo
 * (sem comanda de verdade) usa o telefone mascarado do cliente; vazio se não houver nenhum dos dois.
 */
export function rotuloComandaOuContato(p) {
  const externo = !!(p?.grupoCliente ?? p?.grupo_cliente);
  return (externo ? "" : rotuloComanda(p?.command ?? p?.comanda)) || telefoneMascarado(p?.clienteTelefone ?? p?.cliente_telefone);
}

/** "Mesa 03" / "Mesa 3" → "Mesa Nº 03"; "Externo · Retirada", "Balcão"… ficam iguais. */
export function rotuloMesa(mesa) {
  const t = String(mesa ?? "").trim();
  const m = /^Mesa\s*(?:Nº\s*)?(\d+)(?!\d)(.*)$/i.exec(t);
  return m ? `Mesa Nº ${m[1]}${m[2] || ""}` : t;
}

/** Linha de identificação completa: "Pedido Nº 12 · Mesa Nº 05 · Comanda Nº HAM-000002". */
export function identificacaoPedido(p, { dia = false } = {}) {
  return [dia ? rotuloNumeroPedidoDia(p) : rotuloNumeroPedido(p), rotuloMesa(p?.table ?? p?.mesa), rotuloComandaOuContato(p)]
    .filter(Boolean).join(" · ");
}

// ── Letra do canal (usada no painel TV: "R3" = retirada, "D12" = entrega…) ──────────
export const LETRAS_CANAL = Object.freeze({ M: "Mesa", D: "Entrega", R: "Retirada", L: "No local", B: "Balcão" });

/** Letra do canal a partir do campo mesa do pedido; vazio quando não dá para saber. */
export function letraCanal(p) {
  const t = String(p?.table ?? p?.mesa ?? "");
  if (/^Mesa/i.test(t)) return "M";
  if (/entrega|delivery/i.test(t)) return "D";
  if (/retirada/i.test(t)) return "R";
  if (/consumo|no local/i.test(t)) return "L";
  if (/balc/i.test(t)) return "B";
  return "";
}

/** "R3", "D12", "M5": letra do canal + número do pedido (sem letra quando o canal é desconhecido). */
export function numeroComCanal(p) {
  const n = numeroPedidoDigitos(p);
  return n ? `${letraCanal(p)}${n}` : "";
}

/**
 * Busca de pedido pelo número: aceita "27", "#27", "Nº 27", "pedido 27", "Pedido Nº 27" e a senha com letra
 * ("R27"). Também acha pelo PED- (trecho do id), como antes.
 */
export function pedidoCombinaBusca(p, termo) {
  const bruto = String(termo ?? "").trim().toLowerCase();
  if (!bruto) return true;
  const m = /^(?:pedido\s*)?(?:n[º°o]\.?\s*)?#?([a-z])?\s*(\d+)$/i.exec(bruto);
  if (m) {
    const [, letra, digitos] = m;
    const n = numeroPedidoDigitos(p);
    const bateNumero = n !== "" && String(Number(n)) === String(Number(digitos));
    if (bateNumero && (!letra || letraCanal(p).toLowerCase() === letra.toLowerCase() || !letraCanal(p))) return true;
    // Termo no formato de número do pedido: decide só pelo número (não casa dígitos soltos do id). Trecho do PED- só com 4+ dígitos.
    if (letra || digitos.length < 4) return false;
  }
  const semHash = bruto.replace(/^#/, "");
  return String(p?.numero ?? "") === semHash || String(p?.id ?? "").toLowerCase().includes(semHash);
}

export const ORIGENS_PEDIDO = Object.freeze({
  whatsapp: { rotulo: "WhatsApp", icone: "💬" },
});

/** Pedido veio do WhatsApp? */
export function pedidoDoWhatsapp(p) {
  return p?.origem === "whatsapp";
}

/** Selo curto da origem (ou null quando é um canal de sempre). */
export function seloOrigem(p) {
  return ORIGENS_PEDIDO[p?.origem] || null;
}
