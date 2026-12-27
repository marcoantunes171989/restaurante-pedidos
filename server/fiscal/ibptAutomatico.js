// ════════════════════════════════════════════════════════════
//  Tabela IBPT do estado, sem token (migration 413). Fonte: API pública de terceiro que republica a tabela do IBPT.
//  Não é o IBPT: por isso o banco confere tudo antes de aceitar, e o token oficial da loja tem prioridade na nota.
// ════════════════════════════════════════════════════════════
import { dataIso } from "./datasIbpt.js";

const URL_TABELA = "https://api-ibpt.seunegocionanuvem.com.br/api_ibpt_json.php";
const erro = (code) => Object.assign(new Error(code), { code });
const taxa = (v) => (/^\d{1,3}(\.\d+)?$/.test(String(v ?? "")) && Number(v) <= 100 ? Number(v) : null);

/** Resposta da API → { meta, ncm }. Só mercadorias (tipo 0) sem exceção da TIPI. Lança FORMATO_INVALIDO se algo não fechar. */
export function lerTabelaAutomatica(corpo, uf) {
  if (!corpo || String(corpo.uf).toUpperCase() !== uf || !Array.isArray(corpo.ncm)) throw erro("FORMATO_INVALIDO");
  const linhas = corpo.ncm.filter((l) => String(l?.tipo) === "0" && !Number(l.ex || 0) && /^\d{8}$/.test(String(l.codigo)));
  const p = linhas[0];
  const meta = { versao: String(p?.versao || "").trim(), fonte: String(p?.fonte || "").trim(), vigenciaInicio: dataIso(p?.vigenciainicio), vigenciaFim: dataIso(p?.vigenciafim) };
  if (!meta.versao || !meta.vigenciaInicio || !meta.vigenciaFim) throw erro("FORMATO_INVALIDO");
  const ncm = {};
  for (const l of linhas) {
    const x = { nf: taxa(l.nacionalfederal), imp: taxa(l.importadosfederal), est: taxa(l.estadual), mun: taxa(l.municipal) };
    // Duas versões misturadas ou alíquota estranha: recusa a tabela inteira.
    if (Object.values(x).includes(null) || l.versao !== p.versao || l.vigenciafim !== p.vigenciafim || String(l.uf).toUpperCase() !== uf) throw erro("FORMATO_INVALIDO");
    ncm[l.codigo] = x;
  }
  return { meta, ncm };
}

/** Baixa a tabela completa do estado. Lança INDISPONIVEL ou FORMATO_INVALIDO. */
export async function consultarTabelaDoEstado(uf, { fetchFn = fetch, timeoutMs = 20000 } = {}) {
  let corpo;
  try {
    const r = await fetchFn(`${URL_TABELA}?uf=${encodeURIComponent(uf)}`, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw erro("INDISPONIVEL");
    corpo = await r.json();
  } catch { throw erro("INDISPONIVEL"); }
  return lerTabelaAutomatica(corpo, uf);
}

/** @returns {Promise<{erro:string|null, versao?:string, vigenciaFim?:string}>} */
export async function atualizarEstado(uf, deps) {
  let t;
  try { t = await deps.consultarTabela(uf); }
  catch (e) {
    const code = e?.code === "FORMATO_INVALIDO" ? e.code : "INDISPONIVEL";
    await deps.gravarTabela({ uf, meta: {}, ncm: {}, erro: code });
    return { erro: code };
  }
  const g = await deps.gravarTabela({ uf, meta: t.meta, ncm: t.ncm, erro: null });
  return g?.ok ? { erro: null, ...t.meta } : { erro: g?.code || "GRAVACAO" };
}
