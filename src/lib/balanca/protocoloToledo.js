// ════════════════════════════════════════════════════════════════════════
//  Balança Toledo Prix (só visor, ligada no PC) — protocolo de leitura do peso.
//
//  Como a balança conversa com o computador (protocolo Toledo de fábrica,
//  usado pela Prix 3 Fit e pela linha Prix ligada por cabo serial/USB):
//    1. O computador manda 1 byte ENQ (0x05) pedindo o peso.
//    2. A balança responde STX (0x02) + peso + ETX (0x03).
//       • peso estável: 5 dígitos em gramas → "01250" = 1,250 kg
//         (algumas versões mandam 6 dígitos; aceitamos 5 ou 6);
//       • "IIIII" → peso instável (o prato ainda está balançando);
//       • "NNNNN" → peso negativo (tirou algo da balança depois de zerar);
//       • "SSSSS" → sobrecarga (passou da capacidade).
//
//  Este módulo é PURO (sem porta, sem tela): só monta o pedido, entende a
//  resposta e calcula o valor. Quem fala com a porta é conexaoBalanca.js.
//
//  Regra de venda por peso (Inmetro): o peso vem SEMPRE da balança — o
//  sistema não deixa digitar o peso, só lê. O valor é peso líquido × preço
//  por kg, arredondado no centavo (o mesmo arredondamento da nota fiscal).
// ════════════════════════════════════════════════════════════════════════

export const ENQ = "\x05";
export const STX = "\x02";
export const ETX = "\x03";

/** Velocidades que a Prix aceita na porta (a de fábrica é 2400). */
export const VELOCIDADES_TOLEDO = [2400, 4800, 9600];
export const VELOCIDADE_PADRAO = 2400;

/** Motivos de leitura recusada, com o texto que o operador vê. */
export const MOTIVOS_PESO = {
  INSTAVEL: "O peso ainda está mexendo. Deixe o prato parado na balança.",
  NEGATIVO: "A balança está com peso negativo. Tire tudo do prato e zere a balança.",
  SOBRECARGA: "Passou do limite da balança. Tire o excesso e pese de novo.",
  ZERO: "Não há nada na balança. Coloque o prato e pese de novo.",
  ABAIXO_DA_TARA: "O peso é menor que o do prato vazio (tara). Confira a tara nas configurações da balança.",
  INVALIDA: "A balança respondeu algo que o sistema não entendeu. Confira o cabo e a velocidade da porta.",
  SEM_RESPOSTA: "A balança não respondeu. Confira se ela está ligada e com o cabo no computador.",
};

/**
 * Entende uma resposta da balança.
 * Aceita o texto com ou sem STX/ETX (o QZ Tray já entrega sem os delimitadores).
 * @returns {{ ok: true, pesoKg: number } | { ok: false, motivo: keyof MOTIVOS_PESO }}
 */
export function interpretarRespostaToledo(resposta) {
  const bruto = String(resposta ?? "");
  // Pega só o último quadro completo (se vieram dois seguidos, vale o mais novo).
  const quadros = bruto.split(STX).map((q) => q.split(ETX)[0]).filter((q) => q.trim() !== "");
  const corpo = (quadros.length ? quadros[quadros.length - 1] : bruto).replace(/[\r\n\s]/g, "");
  if (!corpo) return { ok: false, motivo: "SEM_RESPOSTA" };
  if (/^I+$/i.test(corpo)) return { ok: false, motivo: "INSTAVEL" };
  if (/^N+$/i.test(corpo)) return { ok: false, motivo: "NEGATIVO" };
  if (/^S+$/i.test(corpo)) return { ok: false, motivo: "SOBRECARGA" };
  if (!/^\d{5,6}$/.test(corpo)) return { ok: false, motivo: "INVALIDA" };
  const gramas = Number(corpo);
  return { ok: true, pesoKg: gramas / 1000 };
}

/** Arredonda para 3 casas (gramas) sem o erro de vírgula do JavaScript. */
export function arredondarKg(kg) {
  return Math.round((Number(kg) || 0) * 1000) / 1000;
}

/**
 * Valor do prato: peso líquido (peso − tara) × preço por kg, no centavo.
 * @returns {{ ok: true, pesoBrutoKg, taraKg, pesoLiquidoKg, precoKg, total } | { ok: false, motivo }}
 */
export function calcularPrato({ pesoBrutoKg, taraKg = 0, precoKg }) {
  const bruto = arredondarKg(pesoBrutoKg);
  const tara = Math.max(0, arredondarKg(taraKg));
  if (!(bruto > 0)) return { ok: false, motivo: "ZERO" };
  const liquido = arredondarKg(bruto - tara);
  if (!(liquido > 0)) return { ok: false, motivo: "ABAIXO_DA_TARA" };
  const preco = Math.round((Number(precoKg) || 0) * 100) / 100;
  const total = Math.round(liquido * preco * 100) / 100;
  return { ok: true, pesoBrutoKg: bruto, taraKg: tara, pesoLiquidoKg: liquido, precoKg: preco, total };
}

/** "0,642 kg" — peso para mostrar na tela e no cupom. */
export function formatarKg(kg) {
  return `${arredondarKg(kg).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;
}
