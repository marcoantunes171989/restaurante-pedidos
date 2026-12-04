// A IA aprende com cada cliente (migration 254):
//  • preferências de consumo por cliente ("gosta de bacon", "sem cebola");
//  • vocabulário da loja: apelidos que os clientes usam ("xis tudo" = X-Tudo).
// E o aviso organizado quando a loja altera os itens de um pedido.
import { MARCA_INCLUIDO } from "./juntar.js";

export const MAX_PREFERENCIAS = 20;
export const MAX_VOCABULARIO = 120;

const limpo = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const chave = (s) => limpo(s, 200).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Nada de dado sensível (LGPD): saúde, religião, política, documentos etc.
// Testado no texto SEM acento ("diabético" → "diabetico").
const SENSIVEL = /\b(alergi|intoleran|celiac|diabet|doenca|gravid|remedio|medicament|religi|igreja|partido|cpf|rg|cartao|senha)\w*/i;

/** Junta uma preferência nova na lista (sem repetir, mais recente no fim, limite). */
export function juntarPreferencia(lista, nova) {
  const p = limpo(nova, 120);
  if (p.length < 3 || SENSIVEL.test(chave(p))) return { lista: Array.isArray(lista) ? lista : [], aceita: false };
  const atual = (Array.isArray(lista) ? lista : []).filter((x) => chave(x) !== chave(p));
  return { lista: [...atual, p].slice(-MAX_PREFERENCIAS), aceita: true };
}

/** Junta um termo aprendido no vocabulário da loja (o mais novo vale). */
export function juntarTermo(vocab, termo, significado) {
  const t = limpo(termo, 60);
  const s = limpo(significado, 120);
  if (t.length < 2 || s.length < 2 || chave(t) === chave(s)) return { vocab: Array.isArray(vocab) ? vocab : [], aceito: false };
  const atual = (Array.isArray(vocab) ? vocab : []).filter((v) => chave(v?.termo) !== chave(t));
  return { vocab: [...atual, { termo: t, significado: s }].slice(-MAX_VOCABULARIO), aceito: true };
}

export function textoMemoriaCliente(prefs) {
  const l = (Array.isArray(prefs) ? prefs : []).filter(Boolean);
  return l.length ? `O que já sabemos deste cliente (aprendido em conversas anteriores): ${l.join("; ")}.` : "";
}

export function textoVocabulario(vocab) {
  const l = (Array.isArray(vocab) ? vocab : []).filter((v) => v?.termo && v?.significado);
  return l.length ? `Vocabulário dos clientes desta loja: ${l.map((v) => `"${v.termo}" = ${v.significado}`).join("; ")}.` : "";
}

/** Sugestões para o 1º contato: histórico do cliente primeiro, depois os mais pedidos da loja. */
export function textoSugestoes({ maisPedidos = [], ultimoPedido = [] } = {}) {
  const top = (Array.isArray(maisPedidos) ? maisPedidos : []).filter(Boolean).slice(0, 6);
  const ult = (Array.isArray(ultimoPedido) ? ultimoPedido : []).filter(Boolean).slice(0, 4);
  if (!top.length && !ult.length) return "";
  return [
    top.length ? `Mais pedidos da loja nos últimos 30 dias: ${top.join(", ")}.` : "",
    ult.length ? `Último pedido deste cliente: ${ult.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
}

// ── pedido alterado pela loja ────────────────────────────────
const assinaturaItem = (i) => JSON.stringify([i?.productId ?? i?.name, i?.name, (i?.selectedOptions || []).map((o) => o?.name || o).sort(), (i?.extraIngredients || []).slice().sort(), (i?.removedIngredients || []).slice().sort()]);
const rotuloItem = (i) => {
  const extras = [...(i?.selectedOptions || []).map((o) => o?.name || o), ...(i?.extraIngredients || []).map((e) => `+${e}`), ...(i?.removedIngredients || []).map((r) => `sem ${r}`)].filter(Boolean);
  return `${i?.name || "item"}${extras.length ? ` (${extras.join(", ")})` : ""}`;
};

/** O que mudou entre os itens de antes e de agora: [{tipo: "entrou"|"saiu", qtd, nome}]. */
export function diferencaItens(antes, depois) {
  const conta = (arr) => {
    const m = new Map();
    for (const i of Array.isArray(arr) ? arr : []) {
      const k = assinaturaItem(i);
      const atual = m.get(k) || { qtd: 0, item: i };
      atual.qtd += Number(i?.quantity) || 0;
      m.set(k, atual);
    }
    return m;
  };
  const a = conta(antes);
  const d = conta(depois);
  const mudancas = [];
  for (const [k, v] of d) {
    const diff = v.qtd - (a.get(k)?.qtd || 0);
    if (diff > 0) mudancas.push({ tipo: "entrou", qtd: diff, nome: rotuloItem(v.item), item: v.item });
  }
  for (const [k, v] of a) {
    const diff = v.qtd - (d.get(k)?.qtd || 0);
    if (diff > 0) mudancas.push({ tipo: "saiu", qtd: diff, nome: rotuloItem(v.item), item: v.item });
  }
  return mudancas;
}

/** Mudança feita pelo próprio WhatsApp (o cliente já foi avisado na conversa)? */
export function mudancaFeitaPeloWhatsapp(mudancas) {
  return mudancas.length > 0 && mudancas.every((m) => m.tipo === "entrou" && String(m.item?.observation || "").startsWith(MARCA_INCLUIDO));
}

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Aviso educado e organizado ao cliente sobre o que mudou no pedido. */
export function textoPedidoAlterado({ rotulo, nome, mudancas, total }) {
  const entrou = mudancas.filter((m) => m.tipo === "entrou");
  const saiu = mudancas.filter((m) => m.tipo === "saiu");
  return [
    `Oi${nome ? `, ${nome}` : ""}! 😊 Seu pedido *${rotulo}* foi atualizado pela nossa equipe:`,
    [...saiu.map((m) => `➖ ${m.qtd}x ${m.nome}`), ...entrou.map((m) => `➕ ${m.qtd}x ${m.nome}`)].join("\n"),
    `Novo total dos itens: *${brl(total)}*.`,
    "Se algo não estiver certo, é só responder aqui que a gente ajusta. 🙏",
  ].join("\n\n");
}
