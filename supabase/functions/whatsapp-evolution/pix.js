// ════════════════════════════════════════════════════════════
//  Pix "copia e cola" (BR Code / EMV do Banco Central) com o VALOR do
//  pedido, a partir da chave Pix da loja. Funciona com qualquer banco,
//  sem intermediário e sem custo. A confirmação do pagamento é feita
//  pela equipe (o cliente manda o comprovante pela conversa).
// ════════════════════════════════════════════════════════════

const campo = (id, valor) => `${id}${String(valor.length).padStart(2, "0")}${valor}`;

/** Sem acento, só caracteres aceitos pelo padrão, maiúsculo, cortado no limite. */
function textoEmv(s, max) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .-]/g, "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, max);
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF) — exigido no campo 63. */
export function crc16(texto) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i += 1) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export const TIPOS_CHAVE_PIX = ["cpf", "cnpj", "telefone", "email", "aleatoria"];

/**
 * Normaliza a chave conforme o tipo: telefone vira +55DDDNUMERO, CPF/CNPJ só
 * números, e-mail e aleatória em minúsculo. "" se a chave não bater com o tipo.
 */
export function normalizarChavePix(chave, tipo) {
  const c = String(chave ?? "").trim();
  const d = c.replace(/\D/g, "");
  if (!c) return "";
  if (tipo === "cpf") return d.length === 11 ? d : "";
  if (tipo === "cnpj") return d.length === 14 ? d : "";
  if (tipo === "telefone") {
    const n = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
    return n.length === 10 || n.length === 11 ? `+55${n}` : "";
  }
  if (tipo === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? c.toLowerCase() : "";
  if (tipo === "aleatoria") return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c) ? c.toLowerCase() : "";
  return "";
}

/**
 * Gera o Pix copia e cola.
 * @param {{ chave: string, tipo: string, nome: string, cidade: string, valor: number, txid?: string }} p
 * @returns {string} código ou "" se faltar chave/valor
 */
export function gerarPixCopiaECola({ chave, tipo, nome, cidade, valor, txid }) {
  const k = normalizarChavePix(chave, tipo);
  const v = Number(valor);
  if (!k || !(v > 0)) return "";
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", k);
  const id = textoEmv(txid, 25).replace(/[^A-Z0-9]/g, "") || "***";
  const corpo = campo("00", "01")
    + campo("26", conta)
    + campo("52", "0000")
    + campo("53", "986")
    + campo("54", v.toFixed(2))
    + campo("58", "BR")
    + campo("59", textoEmv(nome, 25) || "LOJA")
    + campo("60", textoEmv(cidade, 15) || "BRASIL")
    + campo("62", campo("05", id))
    + "6304";
  return corpo + crc16(corpo);
}

/** Mensagem gentil que acompanha o código (o código vai numa mensagem separada, fácil de copiar). */
export function textoPix({ nome, valor, pedido, automatico = false }) {
  const v = Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const depois = automatico
    ? "Assim que o pagamento cair, eu te confirmo aqui mesmo, com o comprovante. 🧾"
    : "Depois, se puder, me mande o comprovante por aqui que a equipe confere rapidinho. 🙏";
  return `${nome ? `${nome}, ` : ""}aqui está o Pix do pedido *${pedido}* no valor de *${v}* 💚\n\nÉ só copiar o código da próxima mensagem e colar no app do seu banco, em *Pix copia e cola*.\n\n${depois}`;
}
