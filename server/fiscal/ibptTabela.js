// Tabela IBPT da UF da loja (somente servidor). Arquivo: server/fiscal/ibpt/<UF>.json,
// gerado por ferramentas/importar-ibpt.mjs a partir do CSV oficial do IBPT.
// Sem arquivo → null (a nota sai sem o valor aproximado dos tributos, com aviso).
import { readFileSync } from "node:fs";
import { situacaoTabelaIbpt } from "../../src/lib/fiscal/ibpt.js";

const cache = new Map();

export function tabelaIbpt(uf) {
  const u = String(uf || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(u)) return null;
  if (cache.has(u)) return cache.get(u);
  let t = null;
  try {
    const j = JSON.parse(readFileSync(new URL(`./ibpt/${u}.json`, import.meta.url), "utf8"));
    if (j && typeof j === "object" && j.ncm && typeof j.ncm === "object") t = j;
  } catch { /* sem tabela para esta UF */ }
  cache.set(u, t);
  return t;
}

/**
 * Leitor com o banco (migration 190) e reserva em arquivo. Cache curto por UF.
 * @param {(uf:string)=>Promise<{meta,ncm}|null>} doBanco  chama app_fiscal_ibpt_da_uf (service_role)
 */
export function criarLeitorTabelaIbpt(doBanco, { ttlMs = 5 * 60 * 1000, agora = () => Date.now() } = {}) {
  const cache = new Map();
  return async (uf) => {
    const u = String(uf || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(u)) return null;
    const hit = cache.get(u);
    if (hit && agora() - hit.t < ttlMs) return hit.v;
    let v = null;
    try {
      const r = await doBanco(u);
      if (r && typeof r === "object" && r.ncm && typeof r.ncm === "object") v = r;
    } catch { /* migration 190 pendente ou banco indisponível: usa o arquivo de reserva */ }
    if (!v) v = tabelaIbpt(u);
    cache.set(u, { t: agora(), v });
    return v;
  };
}

const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");

/**
 * Ordem: alíquotas da própria loja (token, migration 405), tabela automática do estado (413) e tabela importada à mão (190).
 * Só usa as duas primeiras quando cobrem TODOS os itens da venda. Nunca mistura: a nota cita uma fonte e uma versão só.
 * @param {{ daLoja:(lojaId)=>Promise<object|null>, automatica?:(lojaId,ncms)=>Promise<object|null>, daUf:(uf)=>Promise<object|null> }} leitores
 */
export function criarLeitorIbptDaLoja({ daLoja, automatica, daUf }) {
  return async (uf, { lojaId = null, ncms = [] } = {}) => {
    let loja = null;
    try { loja = lojaId == null ? null : await daLoja(lojaId); } catch { /* migration 405 pendente ou banco lento: segue com a do estado */ }
    const cobre = (t) => !!t?.ncm && ncms.every((n) => t.ncm[soDigitos(n)]);
    if (cobre(loja)) return loja;
    let auto = null;
    try { auto = lojaId == null || !automatica ? null : await automatica(lojaId, ncms.map(soDigitos)); } catch { /* migration 413 pendente */ }
    if (cobre(auto) && !auto.meta?.toleradaAte) return auto;
    const estado = await daUf(uf);
    // Automática vencida e ainda tolerada (418): uma tabela do estado válida que cubra a venda passa na frente.
    if (cobre(auto)) return cobre(estado) && situacaoTabelaIbpt(estado.meta).estado !== "vencida" ? estado : auto;
    // Estado vencido e a outra incompleta: devolve a incompleta, e o aviso diz qual NCM falta.
    const parcial = loja?.ncm ? loja : auto?.ncm ? auto : null;
    return parcial && (!estado || situacaoTabelaIbpt(estado.meta).estado === "vencida") ? parcial : estado;
  };
}
