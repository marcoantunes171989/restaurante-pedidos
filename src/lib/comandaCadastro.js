// ════════════════════════════════════════════════════════════════════════
//  Comanda do cliente — leitura (câmera/leitor/digitação) e conferência com
//  o cadastro da loja (tab_comandas, migration 019).
//
//  Formato: PREFIXO-NÚMERO (ex.: HAM-000001). O leitor pode mandar só o
//  número ("1", "000001") ou o QR pode trazer um link com o código dentro —
//  tudo vira PREFIXO-000001 (6 dígitos, o padrão das comandas geradas).
//
//  REGRA DO NÚMERO: o que vale é o NÚMERO da comanda, sem contar zeros à esquerda —
//  "2", "02", "0002", "000002" e "HAM-2" são a MESMA comanda (HAM-000002). O número tem
//  no máximo 4 dígitos (1 a 9999); acima disso o código é recusado. Para achar a comanda
//  no cadastro compara-se prefixo + número, nunca o texto (cadastro com "HAM-0002" ou
//  "HAM-000002" é a mesma comanda).
//
//  Mesma regra do tablet (App.jsx, ao abrir pedido pela comanda): se a loja
//  tem comandas cadastradas, a comanda precisa estar no cadastro e ativa.
//  Loja sem nenhuma comanda cadastrada: aceita qualquer código no formato.
// ════════════════════════════════════════════════════════════════════════

export const FORMATO_COMANDA = /^[A-Z]{1,5}-\d{1,8}$/;
export const DIGITOS_PADRAO = 6;
/** Máximo de dígitos do número da comanda (sem contar zeros à esquerda): 1 a 9999. */
export const MAX_DIGITOS_COMANDA = 4;
export const MAX_NUMERO_COMANDA = 10 ** MAX_DIGITOS_COMANDA - 1;

const limparPrefixo = (p) => String(p || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);

/**
 * Dígitos → número da comanda, sem zeros à esquerda. null se não for 1..9999
 * ("000002" → 2 · "0" → null · "12345" → null).
 */
export function numeroDosDigitos(digitos) {
  const s = String(digitos ?? "").replace(/^0+/, "");
  if (!/^\d{1,4}$/.test(s)) return null;
  return Number(s);
}

/** "HAM-000002" / "HAM-2" / "2" / "000002" → 2 (ou null se não for número de comanda válido). */
export function numeroDaComanda(texto) {
  const s = String(texto ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const m = s.match(/^(?:[A-Z]{1,5}-)?(\d{1,8})$/);
  return m ? numeroDosDigitos(m[1]) : null;
}

/** Chave para comparar comandas: prefixo + número, ignorando zeros à esquerda ("HAM-0002" = "HAM-000002"). */
export function chaveComanda(codigo) {
  const s = String(codigo ?? "").trim().toUpperCase();
  const m = s.match(/^([A-Z]{1,5})-(\d{1,8})$/);
  const n = m ? numeroDosDigitos(m[2]) : null;
  return n == null ? "" : `${m[1]}-${n}`;
}

/** Código no padrão de 6 dígitos: ("HAM", 2) → "HAM-000002". */
export function codigoPadrao(prefixo, numero) {
  return `${limparPrefixo(prefixo) || "CMD"}-${String(numero).padStart(DIGITOS_PADRAO, "0")}`;
}

/**
 * Texto lido pela câmera/leitor/digitado → código da comanda (ou "" se não achou nada usável).
 *  • "HAM-000001" / " ham-000001 " → "HAM-000001";
 *  • "https://…/comanda/HAM-000001" ou JSON com o código → "HAM-000001";
 *  • só número ("1", "02", "000002") → "HAM-000001" / "HAM-000002" (com o prefixo da loja);
 *  • número com mais de 4 dígitos (sem contar zeros à esquerda) NÃO é completado: volta como veio
 *    e a conferência (situacaoComanda) recusa.
 */
export function extrairCodigoComanda(texto, prefixoLoja = "") {
  const bruto = String(texto ?? "").trim().toUpperCase();
  if (!bruto) return "";
  const semEspaco = bruto.replace(/\s+/g, "");
  // Código completo digitado ("ham-2", "HAM-0002"): vira o padrão de 6 dígitos.
  const completo = semEspaco.match(/^([A-Z]{1,5})-(\d{1,8})$/);
  if (completo) {
    const n = numeroDosDigitos(completo[2]);
    return n != null ? codigoPadrao(completo[1], n) : semEspaco;
  }
  // Dentro de um link/JSON do QR: só aceita o código inteiro (4+ dígitos), para não pegar "te-2" de um endereço.
  const achado = bruto.match(/[A-Z]{1,5}-\d{4,8}/);
  if (achado) {
    const [pre, dig] = achado[0].split("-");
    const n = numeroDosDigitos(dig);
    return n != null ? codigoPadrao(pre, n) : achado[0];
  }
  const prefixo = limparPrefixo(prefixoLoja);
  if (prefixo && /^\d{1,8}$/.test(semEspaco)) {
    const n = numeroDosDigitos(semEspaco);
    return n != null ? codigoPadrao(prefixo, n) : semEspaco;
  }
  return semEspaco;
}

/**
 * Situação da comanda para lançar a venda.
 * @param {string} codigo já normalizado (extrairCodigoComanda)
 * @param {{ comandas?: Array<{codigo:string, lojaId?:number|string, ativo?:boolean}>, lojaId?: number|string, prefixoLoja?: string }} ctx
 * @returns {{ ok: boolean, motivo: null|"VAZIA"|"FORMATO"|"OUTRA_LOJA"|"NAO_CADASTRADA"|"INATIVA", cadastrada: boolean, semCadastro: boolean, texto: string, codigo: string }}
 *   `codigo` é o código a usar na venda: o do CADASTRO quando a comanda existe (mesmo que o texto
 *   tenha outro padrão de zeros), senão o próprio código recebido.
 */
export function situacaoComanda(codigo, { comandas = [], lojaId = null, prefixoLoja = "" } = {}) {
  const c = String(codigo || "").trim().toUpperCase();
  const base = { cadastrada: false, semCadastro: false, codigo: c };
  if (!c) return { ...base, ok: false, motivo: "VAZIA", texto: "" };
  if (!FORMATO_COMANDA.test(c) || chaveComanda(c) === "") {
    return { ...base, ok: false, motivo: "FORMATO", texto: `Comanda inválida. Digite o número do cartão (até ${MAX_DIGITOS_COMANDA} dígitos), ex.: 2 ou ${limparPrefixo(prefixoLoja) || "CMD"}-000002.` };
  }
  const prefixo = limparPrefixo(prefixoLoja);
  if (prefixo && c.split("-")[0] !== prefixo) {
    return { ...base, ok: false, motivo: "OUTRA_LOJA", texto: `A comanda ${c} não é desta loja (as comandas daqui começam com ${prefixo}-).` };
  }
  const daLoja = (comandas || []).filter((x) => lojaId == null || x.lojaId == null || String(x.lojaId) === String(lojaId));
  if (!daLoja.length) return { ...base, ok: true, motivo: null, semCadastro: true, texto: "" };
  const chave = chaveComanda(c);
  const achada = daLoja.find((x) => chaveComanda(x.codigo) === chave);
  if (!achada) {
    return { ...base, ok: false, motivo: "NAO_CADASTRADA", texto: `A comanda ${c} não está cadastrada. Confira o cartão ou cadastre em Administrativo → Comandas.` };
  }
  if (achada.ativo === false) {
    return { ...base, ok: false, motivo: "INATIVA", cadastrada: true, codigo: String(achada.codigo).toUpperCase(), texto: `A comanda ${c} está inativa. Reative em Administrativo → Comandas.` };
  }
  return { ...base, ok: true, motivo: null, cadastrada: true, codigo: String(achada.codigo).toUpperCase(), texto: "" };
}

/** Faixa de números → códigos (ex.: 1 a 3 → HAM-000001, HAM-000002, HAM-000003). Máximo 1000 por vez; números de 1 a 9999. */
export function codigosDaFaixa(prefixoLoja, de, ate, digitos = DIGITOS_PADRAO) {
  const prefixo = limparPrefixo(prefixoLoja) || "CMD";
  const a = Math.floor(Number(de)); const b = Math.floor(Number(ate));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 1 || b < a || a > MAX_NUMERO_COMANDA) return [];
  const fim = Math.min(b, a + 999, MAX_NUMERO_COMANDA);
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
    if (FORMATO_COMANDA.test(c) && chaveComanda(c) !== "" && (!prefixo || c.startsWith(`${prefixo}-`))) {
      if (!validos.some((v) => chaveComanda(v) === chaveComanda(c))) validos.push(c);
    } else invalidos.push(parte);
  }
  return { validos, invalidos };
}
