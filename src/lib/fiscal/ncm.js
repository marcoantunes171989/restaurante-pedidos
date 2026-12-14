import { soDigitos } from "../soDigitosTexto.js";

// ── Máscara + validação de NCM/CEST ─────────────────────────
// NCM = 8 dígitos (0000.00.00); CEST = 7 dígitos (00.000.00). A validação de
// existência do NCM consulta a base nacional (BrasilAPI, espelho da tabela do
// Siscomex/Receita Federal). É advisória — nunca bloqueia o salvamento.
export function mascaraNcm(v) {
  const d = soDigitos(v).slice(0, 8);
  let o = d.slice(0, 4);
  if (d.length > 4) o += "." + d.slice(4, 6);
  if (d.length > 6) o += "." + d.slice(6, 8);
  return o;
}

export function mascaraCest(v) {
  const d = soDigitos(v).slice(0, 7);
  let o = d.slice(0, 2);
  if (d.length > 2) o += "." + d.slice(2, 5);
  if (d.length > 5) o += "." + d.slice(5, 7);
  return o;
}

export async function validarNcmNacional(dig) {
  try {
    const r = await fetch(`https://brasilapi.com.br/api/ncm/v1/${dig}`);
    if (r.status === 404) return { estado: "invalido", msg: "NCM não encontrado na base nacional (Siscomex)." };
    if (!r.ok) return { estado: "erro", msg: "Não foi possível validar na base nacional agora." };
    const d = await r.json();
    return { estado: "valido", msg: d?.descricao ? `Válido — ${d.descricao}` : "NCM válido na base nacional." };
  } catch { return { estado: "erro", msg: "Sem conexão para validar na base nacional." }; }
}
