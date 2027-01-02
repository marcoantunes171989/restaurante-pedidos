// Tabelas e leituras de apoio do pdvHelpers: o que é dado fixo (cores, rótulos, palavras-chave)
// mora aqui, e o pdvHelpers fica só com as regras que usam esses dados.
// Este módulo não importa o pdvHelpers (evita dependência circular).

/** JSON guardado no aparelho sob a chave; sem nada, ilegível ou sem acesso ao armazenamento, devolve {}. */
export function lerObjetoSalvo(chave) {
  try {
    return JSON.parse(localStorage.getItem(chave) || "{}");
  } catch {
    return {};
  }
}

// ── Mesa no salão ────────────────────────────────────────────

const LARANJA = "bg-[#F38525]";
const PETROLEO = "text-[#012E46]";

/** Cada mesa tem 5 classes: bolinha, borda, cartão, texto e chip — nessa ordem. */
function pinturaDaMesa(rotulo, rotuloCurto, [dot, border, card, texto, chip]) {
  return { label: rotulo, curto: rotuloCurto, dot, border, card, texto, chip };
}

// Verde livre, laranja em consumo, amarelo aguardando pagamento, petróleo com borda laranja
// chamando garçom e laranja claro no pagamento parcial.
export const PINTURA_DAS_MESAS = {
  livre: pinturaDaMesa("Disponível", "Disponível", ["bg-[var(--pp-success)]", "border-[#BFE3CB]", "bg-[#F2FBF5]", "text-[var(--pp-success)]", "bg-[#DFF3E6] text-[var(--pp-success-text)]"]),
  ocupada: pinturaDaMesa("Ocupada", "Ocupada", [LARANJA, "border-[#F7D9BB]", "bg-[#FFF7EF]", PETROLEO, "bg-[#FCE8D4] text-[#012E46]"]),
  pendente: pinturaDaMesa("Aguardando pagamento", "Conta pedida", [LARANJA, "border-[#F5DFA3]", "bg-[#FFFBEB]", PETROLEO, "bg-[#FBEFC4] text-[#012E46]"]),
  chamando: pinturaDaMesa("Chamando garçom", "Chamando", [LARANJA, "border-2 border-[#F38525]", "bg-[#012E46]", "text-white", "bg-[#F38525] text-[#012E46]"]),
  parcial: pinturaDaMesa("Pagamento parcial", "Pago em parte", [LARANJA, "border-[#F38525]", "bg-[#FFEFE0]", PETROLEO, "bg-[#FDE7D3] text-[var(--pp-laranja)]"]),
};

// ── Status do pedido ─────────────────────────────────────────

function aparenciaDoStatus(rotulo, fundo, cor = "#012E46") {
  return { label: rotulo, chip: `bg-[${fundo}] text-[${cor}]` };
}

// O Tailwind só gera classes escritas por extenso, então elas ficam listadas aqui:
// bg-[#E0F0F4] bg-[#FCE8D4] bg-[#DFF3E6] bg-[#EDF0F4] bg-[#FBE3E9] text-[#012E46] text-[var(--pp-success)] text-[#52606D] text-[#A3183A].
export const APARENCIA_POR_STATUS = {
  received: aparenciaDoStatus("Recebido", "#E0F0F4"),
  preparing: aparenciaDoStatus("Em preparo", "#FCE8D4"),
  ready: aparenciaDoStatus("Pronto", "#DFF3E6", "#166534"),
  delivered: aparenciaDoStatus("Entregue", "#EDF0F4", "#52606D"),
  cancelled: aparenciaDoStatus("Cancelado", "#FBE3E9", "#A3183A"),
};
export const APARENCIA_SEM_STATUS = aparenciaDoStatus("Em aberto", "#EDF0F4", "#52606D");

/** Etapas do andamento, da primeira à última; o cancelado fica de fora. */
export const ETAPAS_DO_ANDAMENTO = ["received", "preparing", "ready", "delivered"];

// ── Forma de pagamento ───────────────────────────────────────

const LIMITE_ROTULO_FORMA = 16;

// [estilo, palavras do nome cadastrado, rótulo curto]. A ordem importa: vale a primeira que casar.
const FORMAS_CONHECIDAS = [
  { estilo: "pontos", palavras: ["ponto"] },
  { estilo: "pix", palavras: ["pix"], curto: "PIX" },
  { estilo: "dinheiro", palavras: ["dinheiro", "espécie", "especie"], curto: "Dinheiro" },
  { estilo: "credito", palavras: ["créd", "cred"], curto: "Crédito" },
  { estilo: "debito", palavras: ["déb", "deb"], curto: "Débito" },
  { estilo: "voucher", palavras: ["voucher", "vale", "ticket"] },
];

const nomeContemUmaDas = (nomeEmMinusculas) => (forma) => forma.palavras.some((palavra) => nomeEmMinusculas.includes(palavra));

/** Estilo (ícone) da forma, deduzido do nome cadastrado; "outro" quando nenhuma palavra casa. */
export function estiloDoNomeDaForma(nome) {
  const forma = FORMAS_CONHECIDAS.find(nomeContemUmaDas((nome || "").toLowerCase()));
  return forma ? forma.estilo : "outro";
}

/** Rótulo curto das formas conhecidas ("Cartão de Crédito" → "Crédito"); sem rótulo curto, null. */
export function rotuloCurtoDaFormaConhecida(nomeCompleto) {
  const forma = FORMAS_CONHECIDAS.find((f) => f.curto && nomeContemUmaDas(nomeCompleto.toLowerCase())(f));
  return forma ? forma.curto : null;
}

/** Nome livre da loja sem o "Cartão de", cortado no limite do botão. */
export function rotuloLivreDaForma(nomeCompleto) {
  const semCartao = nomeCompleto.replace(/^cart(ã|a)o\s+(de\s+)?/i, "");
  if (semCartao.length <= LIMITE_ROTULO_FORMA) return semCartao;
  return `${semCartao.slice(0, LIMITE_ROTULO_FORMA - 1)}…`;
}
