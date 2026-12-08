// ════════════════════════════════════════════════════════════════════════
//  Comanda do cliente — leitura (câmera/leitor/digitação) e conferência com
//  o cadastro da loja (tab_comandas, migration 019).
//
//  Formato: PREFIXO-NÚMERO (ex.: HAM-000001). O leitor pode mandar só o
//  número ("1", "000001") ou o QR pode trazer um link com o código dentro —
//  tudo vira PREFIXO-000001 (6 dígitos, o padrão das comandas geradas).
//
//  Mesma regra do tablet (App.jsx, ao abrir pedido pela comanda): se a loja
//  tem comandas cadastradas, a comanda precisa estar no cadastro e ativa.
//  Loja sem nenhuma comanda cadastrada: aceita qualquer código no formato.
// ════════════════════════════════════════════════════════════════════════

export const FORMATO_COMANDA = /^[A-Z]{1,5}-\d{4,8}$/;
export const DIGITOS_PADRAO = 6;

const limparPrefixo = (p) => String(p || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);

/**
 * Texto lido pela câmera/leitor/digitado → código da comanda (ou "" se não achou nada usável).
 *  • "HAM-000001" / " ham-000001 " → "HAM-000001";
 *  • "https://…/comanda/HAM-000001" ou JSON com o código → "HAM-000001";
 *  • só número ("1", "000001", "990001") → "HAM-000001" / "HAM-990001" (com o prefixo da loja).
 */
export function extrairCodigoComanda(texto, prefixoLoja = "") {
  const bruto = String(texto ?? "").trim().toUpperCase();
  if (!bruto) return "";
  const achado = bruto.match(/[A-Z]{1,5}-\d{4,8}/);
  if (achado) return achado[0];
  const prefixo = limparPrefixo(prefixoLoja);
  const soNumero = bruto.replace(/\s+/g, "");
  if (prefixo && /^\d{1,8}$/.test(soNumero)) {
    return `${prefixo}-${soNumero.padStart(Math.max(DIGITOS_PADRAO, soNumero.length), "0").slice(-8)}`;
  }
  return bruto.replace(/\s+/g, "");
}

/**
 * Situação da comanda para lançar a venda.
 * @param {string} codigo já normalizado (extrairCodigoComanda)
 * @param {{ comandas?: Array<{codigo:string, lojaId?:number|string, ativo?:boolean}>, lojaId?: number|string, prefixoLoja?: string }} ctx
 * @returns {{ ok: boolean, motivo: null|"VAZIA"|"FORMATO"|"OUTRA_LOJA"|"NAO_CADASTRADA"|"INATIVA", cadastrada: boolean, semCadastro: boolean, texto: string }}
 */
export function situacaoComanda(codigo, { comandas = [], lojaId = null, prefixoLoja = "" } = {}) {
  const c = String(codigo || "").trim().toUpperCase();
  const base = { cadastrada: false, semCadastro: false };
  if (!c) return { ...base, ok: false, motivo: "VAZIA", texto: "" };
  if (!FORMATO_COMANDA.test(c)) {
    return { ...base, ok: false, motivo: "FORMATO", texto: `Código inválido. Use o código do cartão, ex.: ${limparPrefixo(prefixoLoja) || "CMD"}-000001.` };
  }
  const prefixo = limparPrefixo(prefixoLoja);
  if (prefixo && c.split("-")[0] !== prefixo) {
    return { ...base, ok: false, motivo: "OUTRA_LOJA", texto: `A comanda ${c} não é desta loja (as comandas daqui começam com ${prefixo}-).` };
  }
  const daLoja = (comandas || []).filter((x) => lojaId == null || x.lojaId == null || String(x.lojaId) === String(lojaId));
  if (!daLoja.length) return { ...base, ok: true, motivo: null, semCadastro: true, texto: "" };
  const achada = daLoja.find((x) => String(x.codigo).toUpperCase() === c);
  if (!achada) {
    return { ...base, ok: false, motivo: "NAO_CADASTRADA", texto: `A comanda ${c} não está cadastrada. Confira o cartão ou cadastre em Administrativo → Comandas.` };
  }
  if (achada.ativo === false) {
    return { ...base, ok: false, motivo: "INATIVA", cadastrada: true, texto: `A comanda ${c} está inativa. Reative em Administrativo → Comandas.` };
  }
  return { ...base, ok: true, motivo: null, cadastrada: true, texto: "" };
}

/** Faixa de números → códigos (ex.: 1 a 3 → HAM-000001, HAM-000002, HAM-000003). Máximo 1000 por vez. */
export function codigosDaFaixa(prefixoLoja, de, ate, digitos = DIGITOS_PADRAO) {
  const prefixo = limparPrefixo(prefixoLoja) || "CMD";
  const a = Math.floor(Number(de)); const b = Math.floor(Number(ate));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < a) return [];
  const fim = Math.min(b, a + 999);
  const d = Math.min(8, Math.max(4, Number(digitos) || DIGITOS_PADRAO));
  const out = [];
  for (let n = a; n <= fim; n += 1) out.push(`${prefixo}-${String(n).padStart(d, "0")}`);
  return out;
}

/**
 * Lista colada/digitada (um por linha, vírgula ou espaço) → { validos: [...únicos], invalidos: [...] }.
 * Aceita número puro (ganha o prefixo) ou código completo; código de outra loja vai para inválidos.
 */
export function interpretarListaCodigos(texto, prefixoLoja) {
  const prefixo = limparPrefixo(prefixoLoja);
  const validos = []; const invalidos = [];
  for (const parte of String(texto || "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean)) {
    const c = extrairCodigoComanda(parte, prefixo);
    if (FORMATO_COMANDA.test(c) && (!prefixo || c.startsWith(`${prefixo}-`))) {
      if (!validos.includes(c)) validos.push(c);
    } else invalidos.push(parte);
  }
  return { validos, invalidos };
}
