// O mesmo WhatsApp atende os pedidos da loja e o funil do Pedido Prime. Aqui se decide de que assunto a
// mensagem trata — regras PURAS (sem rede, sem banco). Na dúvida devolve null e a conversa segue com quem já estava.

const limpo = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();

/** Falou com a loja: por quanto tempo a conversa fica nela (renova a cada mensagem). */
export const LOJA_MS = 2 * 3600_000;

const NEGOCIO = "(?:restaurante|pizzaria|lanchonete|hamburgueria|bar|loja|estabelecimento|negocio|empresa|delivery|marmitaria|padaria|cafeteria|sorveteria|acaiteria|espetaria|pastelaria)";
const QUER = "(?:quero|queria|gostaria de|vou querer|vou|posso|da pra|da para|me ve|me manda|manda|preciso)";

// ── venda: fala do Pedido Prime ──
const VENDA = [
  /\bpedido prime\b/, /\b(apresentacao|reuniao|demonstracao)\b/, /\bmarco antonio\b/,
  /\b(conhecer|contratar|assinar|comprar|testar|sobre) (o |esse |este |um |seu )?sistema\b/,
  /\b(preco|valor|quanto (custa|fica|e|sai)) (d?o |desse |deste )?sistema\b/,
];
const INTERESSE = /\b(conhecer|contratar|comprar|assinar|testar|quanto custa|preco|valor|informac\w+|saber (mais|sobre)|interesse|interessad[oa]|demonstracao|apresentacao|como funciona)\b/;
const SISTEMA_PARA = new RegExp(`\\bsistema\\b.{0,40}\\b(?:para|pra|pro|no|na)\\b.{0,12}\\b${NEGOCIO}\\b`);

// ── loja: quer pedir ou fala do pedido que fez ──
const FALA_DO_NEGOCIO = new RegExp(`\\b(sistema|software|programa|aplicativo|clientes?|cardapio digital|garcom|garcons|(meu|minha|nosso|nossa|aqui no|aqui na) ${NEGOCIO})\\b`);
const LOJA = [
  /^(quero |queria )?(ver |o |a |um |qual (e )?o |me manda o |manda o )*(cardapio|menu)( de hoje| por favor| pf| ai)?$/,
  /\b(manda|mandar|envia|enviar|passa|passar|ver|olhar) (ai )?(o |seu )?(cardapio|menu)\b/,
  new RegExp(`\\b${QUER} (?:fazer |anotar |deixar )?(?:um |meu |o meu |outro )pedido\\b`),
  /^(fazer (um )?pedido|pedir|pedido)$/, /\b(quero|queria|gostaria de|posso|vou) pedir\b(?! (uma? )?(apresentacao|reuniao|demonstracao|informac\w+|orcamento|ajuda|desculpa))/,
  new RegExp(`\\b${QUER} (?:um|uma|uns|umas|dois|duas|tres|\\d+) (?:\\w+ ){0,3}(?:lanches?|burgu?ers?|hamburgu?er\\w*|pizzas?|x-?\\w+|refri\\w*|coca\\w*|combos?|batatas?|porc\\w+|sucos?|cervejas?|acai|marmit\\w+|esfih\\w+|pasteis|pastel|milk ?shakes?|agua)\\b`),
  /\bmeu (pedido|lanche)\b/, /\b(cade|onde esta) (o |a )?(meu|minha|entregador|motoboy)\b/,
  /\b(voces?|vcs?) (entregam|fazem entrega|estao abertos|tao abertos)\b/, /\bqual (e )?a taxa de entrega\b/,
];

/** "venda", "loja" ou null (não dá para saber só por esta mensagem). */
export function assuntoDaMensagem(texto) {
  const t = limpo(texto);
  if (!t) return null;
  if (VENDA.some((re) => re.test(t)) || SISTEMA_PARA.test(t)) return "venda";
  if (!FALA_DO_NEGOCIO.test(t) && LOJA.some((re) => re.test(t))) return "loja";
  return null;
}

/** Cliente da loja que perguntou do Pedido Prime sem usar o link: só com interesse claro. */
export function querConhecerSistema(texto) {
  const t = limpo(texto);
  return (/\bpedido prime\b/.test(t) && INTERESSE.test(t)) || (SISTEMA_PARA.test(t) && /\b(quero|queria|preciso|procur\w+|busc\w+|tem|vende\w*|quanto|interesse|conhecer)\b/.test(t));
}

const ms = (v) => (v ? new Date(v).getTime() : 0);
export const estaNaLoja = (lead, agora = new Date()) => ms(lead?.perfil?.loja_ate) > agora.getTime();

/**
 * Pessoa do funil: esta mensagem é da loja? `pedidoEm` = quando fez o último pedido (ou null).
 * Pedido feito durante a demonstração não conta: é teste do sistema, e a conversa volta para o funil.
 */
export function ehDaLoja({ lead, texto, pedidoEm = null, agora = new Date() }) {
  const assunto = assuntoDaMensagem(texto);
  if (assunto) return assunto === "loja";
  if (estaNaLoja(lead, agora)) return true;
  const noFunil = Math.max(ms(lead?.contatado_em), ms(lead?.ultima_resposta_em), ms(lead?.apresentado_em), ms(lead?.perfil?.retorno_em), ms(lead?.perfil?.demo_ate));
  return ms(pedidoEm) > noFunil;
}
