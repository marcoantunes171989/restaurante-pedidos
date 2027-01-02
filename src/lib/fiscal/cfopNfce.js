// CFOP × situação do ICMS na NFC-e: a SEFAZ rejeita a combinação errada (382 com CST, 386 com CSOSN).
// Fontes: regras N12-40, N12-44, N12a-40 e N12a-44 (NT 2015.002) e exceções por estado da NT 2023.003. Não vale para a NF-e.
const TRIBUTADO = ["5101", "5102", "5103", "5104", "5115", "5910"];
const JA_PAGO_POR_ST = ["5405", "5656", "5667", "5910"];
const CODIGOS_TRIBUTADO = ["00", "20", "40", "41", "90", "102", "103", "300", "400", "900"];
const CODIGOS_ST = ["60", "500"];
const EXCECOES = ["RS 90 5949", "RS 900 5949", "ES 90 5949", "ES 900 5949", "SP 900 5949", "CE 90 5405", "CE 900 5405"];

/** Mensagem do problema, ou "" se a combinação é aceita (ou se o código não é dos que a regra confere). */
export function problemaCfopNfce({ cfop, codigo, uf = "" }) {
  const c = String(cfop ?? "").trim(), cod = String(codigo ?? "").trim();
  const st = CODIGOS_ST.includes(cod);
  if (!/^5\d{3}$/.test(c) || (!st && !CODIGOS_TRIBUTADO.includes(cod))) return "";
  if ((st ? JA_PAGO_POR_ST : TRIBUTADO).includes(c) || EXCECOES.includes(`${String(uf ?? "").trim().toUpperCase()} ${cod} ${c}`)) return "";
  const csosn = cod.length === 3, nome = csosn ? "CSOSN" : "CST";
  const saida = st ? "use 5405 (imposto já pago por substituição tributária)"
    : `use 5101 (produção própria) ou 5102 (revenda)${JA_PAGO_POR_ST.includes(c) ? `; se o imposto já foi pago por substituição tributária, o correto é o ${nome} ${csosn ? "500" : "60"}` : ""}`;
  return `CFOP ${c} não combina com o ${nome} ${cod} na NFC-e: ${saida}. A SEFAZ rejeitaria com ${csosn ? "386" : "382"}.`;
}
