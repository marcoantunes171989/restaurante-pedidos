// ════════════════════════════════════════════════════════════
//  Tributos aproximados (IBPT) por estabelecimento, pela API oficial "De Olho no Imposto" (migration 405)
//  e, para quem não tem token, a tabela do estado (migration 413, em ibptAutomatico.js).
//  Roda pela /api/fiscal-emitir (o projeto está no limite de funções da Vercel):
//   { acao: "ibpt_conectar", lojaId, token } → testa o token na API e só então guarda no cofre
//   { acao: "ibpt_atualizar", lojaId }       → consulta agora todos os NCM em uso
//   { acao: "ibpt_desconectar", lojaId }
//   { acao: "fiscal_ibpt_rotina" }           → agendador do banco (mesmo segredo do Monitor SEFAZ)
//  O token vai na URL porque a API do IBPT só aceita assim: a URL nunca entra em log nem em mensagem de erro.
// ════════════════════════════════════════════════════════════

import { atualizarEstado } from "./ibptAutomatico.js";
import { dataIso } from "./datasIbpt.js";

export { dataIso };

const URL_API = "https://apidoni.ibpt.org.br/api/v1/produtos";
const NCM_TESTE = "21069090"; // loja ainda sem NCM cadastrado
const EM_PARALELO = 4;
const FALHAS_SEGUIDAS = 4; // API fora do ar: não insiste NCM por NCM

const MENSAGENS = {
  FORBIDDEN: "Você não tem permissão para configurar a nota fiscal desta loja.",
  LOJA_INVALIDA: "Loja inválida.",
  TOKEN_INVALIDO: "Cole o token completo, como aparece no site De Olho no Imposto.",
  TOKEN_RECUSADO: "O IBPT recusou o token: ele é inválido, venceu ou é de outro CNPJ.",
  SEM_TOKEN: "Esta loja ainda não está conectada ao IBPT.",
  INTEGRACAO_DESLIGADA: "A integração com a tabela IBPT está em Não nesta loja.",
  SEM_CADASTRO: "Preencha o CNPJ e o estado da loja no cadastro fiscal antes de conectar.",
  SEM_ESTADO: "Preencha o estado da loja no cadastro fiscal.",
  TABELA_RECUSADA: "A tabela recebida não passou na conferência e não foi usada. A anterior continua valendo.",
  INDISPONIVEL: "O IBPT não respondeu agora. Tente de novo em alguns minutos.",
  MIGRACAO_PENDENTE: "O banco ainda não tem a migration 405 (IBPT por estabelecimento).",
};
const falha = (code, status = 400) => ({ status, corpo: { ok: false, code, erro: MENSAGENS[code] || "Não foi possível concluir. Tente novamente." } });
const limparDocumento = (v) => String(v ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
const CNPJ_RE = /^[0-9A-Z]{12}\d{2}$/;
const erro = (code) => Object.assign(new Error(code), { code });

/** Resposta da API → linha do banco. Nulo quando o NCM não tem alíquota ou a resposta não é confiável. */
export function lerRespostaIbpt(resposta, ncm) {
  const r = Array.isArray(resposta) ? resposta[0] : resposta;
  if (!r || typeof r !== "object" || String(r.Codigo ?? "").replace(/\D/g, "").padStart(8, "0") !== ncm) return null;
  const [nf, imp, est, mun] = [r.Nacional, r.Importado, r.Estadual, r.Municipal];
  if (![nf, imp, est, mun].every((n) => typeof n === "number" && n >= 0 && n <= 100)) return null;
  const vigenciaInicio = dataIso(r.VigenciaInicio), vigenciaFim = dataIso(r.VigenciaFim), versao = String(r.Versao || "").trim();
  if (!vigenciaInicio || !vigenciaFim || !versao) return null;
  return { ncm, nf, imp, est, mun, versao, chave: String(r.Chave || "").trim(), fonte: String(r.Fonte || "").trim(), vigenciaInicio, vigenciaFim };
}

/** @returns {Promise<object|null>} linha do NCM; nulo = IBPT não tem alíquota. Lança TOKEN_RECUSADO ou INDISPONIVEL. */
export async function consultarNcm({ token, documento, uf, ncm }, { fetchFn = fetch, timeoutMs = 8000 } = {}) {
  const q = new URLSearchParams({ token, cnpj: documento, codigo: ncm, uf, ex: "0", codigoInterno: ncm, descricao: `NCM ${ncm}`, unidadeMedida: "UN", valor: "1", gtin: "SEM GTIN" });
  let resp, corpo;
  try {
    resp = await fetchFn(`${URL_API}?${q}`, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    corpo = await resp.json().catch(() => null);
  } catch { throw erro("INDISPONIVEL"); }
  if (resp.status === 401 || resp.status === 403) throw erro("TOKEN_RECUSADO");
  if (resp.status === 404) return null;
  if (!resp.ok || !corpo) throw erro("INDISPONIVEL");
  return lerRespostaIbpt(corpo, ncm);
}

/** Consulta os NCM em pequenos grupos. Para no token recusado, na API fora do ar e no fim do prazo. */
export async function consultarVarios(acesso, ncms, { consultar = consultarNcm, prazo = Infinity, agora = Date.now } = {}) {
  const itens = [], sem = [];
  let falhas = 0;
  for (let i = 0; i < ncms.length; i += EM_PARALELO) {
    if (agora() > prazo) return { itens, sem, erro: "INDISPONIVEL" };
    const grupo = ncms.slice(i, i + EM_PARALELO);
    const r = await Promise.allSettled(grupo.map((ncm) => consultar({ ...acesso, ncm })));
    let boas = 0;
    r.forEach((x, k) => { if (x.status === "fulfilled") { boas += 1; if (x.value) itens.push(x.value); else sem.push(grupo[k]); } });
    if (r.some((x) => x.reason?.code === "TOKEN_RECUSADO")) return { itens, sem, erro: "TOKEN_RECUSADO" };
    falhas = boas ? falhas + (grupo.length - boas) : falhas + grupo.length;
    if (!boas && falhas >= Math.min(FALHAS_SEGUIDAS, ncms.length)) return { itens, sem, erro: "INDISPONIVEL" };
  }
  return { itens, sem, erro: falhas ? "INDISPONIVEL" : null };
}

async function atualizarLoja(lojaId, deps, { forcar = false, prazo } = {}) {
  const p = await deps.paraAtualizar(lojaId, forcar);
  if (!p?.ok) return { erro: p?.code || "SEM_TOKEN" };
  const documento = limparDocumento(p.documento);
  if (!CNPJ_RE.test(documento) || !/^[A-Z]{2}$/.test(p.uf || "")) {
    await deps.gravar({ lojaId, uf: "", itens: [], erro: "SEM_CADASTRO", sem: [] });
    return { erro: "SEM_CADASTRO" };
  }
  const r = await consultarVarios({ token: p.token, documento, uf: p.uf }, p.ncms || [], { consultar: deps.consultar, prazo });
  const g = await deps.gravar({ lojaId, uf: p.uf, itens: r.itens, erro: r.erro, sem: r.sem });
  if (!g?.ok) return { erro: g?.code || "GRAVACAO" };
  return { erro: r.erro, atualizados: r.itens.length, sem: r.sem };
}

/** Loja sem token próprio: atualiza a tabela do estado dela (migration 413). */
async function atualizarPeloEstado(lojaId, deps) {
  const s = await deps.situacaoDoEstado(lojaId);
  if (!/^[A-Z]{2}$/.test(s?.uf || "")) return falha("SEM_ESTADO");
  if (!s.recente) {
    const r = await atualizarEstado(s.uf, deps);
    if (r.erro) return falha(r.erro === "INDISPONIVEL" ? r.erro : "TABELA_RECUSADA");
  }
  const n = s.recente ? s : await deps.situacaoDoEstado(lojaId);
  return { status: 200, corpo: { ok: true, automatica: true, uf: n.uf, versao: n.versao, vigenciaFim: n.vigenciaFim, vencida: !!n.vencida, ...(n.toleradaAte ? { toleradaAte: n.toleradaAte } : {}) } };
}

/**
 * @param {object} deps { podeConfigurar(lojaId), loja(lojaId)→{documento,uf}, salvarToken(lojaId,token), removerToken(lojaId), paraAtualizar(lojaId,forcar),
 *                        gravar({lojaId,uf,itens,erro,sem}), lojasPendentes(limite), consultar(p),
 *                        estadosPendentes(limite), situacaoDoEstado(lojaId), consultarTabela(uf), gravarTabela({uf,meta,ncm,erro}) }
 * @returns {Promise<{status:number, corpo:object}>}
 */
export async function processarIbpt(body, deps, { agendado = false, agora = Date.now } = {}) {
  try {
    if (body?.acao === "fiscal_ibpt_rotina") {
      if (!agendado) return falha("FORBIDDEN", 403);
      const prazo = agora() + 40000; // a função tem tempo limitado: o resto fica para a próxima hora
      const lojas = await deps.lojasPendentes(25);
      let ok = 0, comErro = 0;
      for (const id of lojas || []) {
        if (agora() > prazo) break;
        // Uma loja com problema não impede as outras.
        const r = await atualizarLoja(id, deps, { prazo }).catch(() => ({ erro: "GRAVACAO" }));
        if (r.erro) comErro += 1; else ok += 1;
      }
      // Depois das lojas com token, as tabelas dos estados (413). Sem a migration, a parte das lojas continua valendo.
      const estados = await Promise.resolve(deps.estadosPendentes(27)).catch(() => []);
      let estadosOk = 0;
      for (const uf of estados || []) {
        if (agora() > prazo - 15000) break;
        const r = await atualizarEstado(uf, deps).catch(() => ({ erro: "GRAVACAO" }));
        if (!r.erro) estadosOk += 1;
      }
      return { status: 200, corpo: { ok: true, lojas: lojas?.length || 0, atualizadas: ok, comErro, estados: estados?.length || 0, estadosOk } };
    }
    const lojaId = Number(body?.lojaId);
    if (!Number.isSafeInteger(lojaId) || lojaId <= 0) return falha("LOJA_INVALIDA");
    if (!(await deps.podeConfigurar(lojaId))) return falha("FORBIDDEN", 403);
    if (body.acao === "ibpt_desconectar") { await deps.removerToken(lojaId); return { status: 200, corpo: { ok: true } }; }
    if (body.acao === "ibpt_conectar") {
      const token = String(body.token || "").trim();
      if (token.length < 8 || token.length > 400 || /\s/.test(token)) return falha("TOKEN_INVALIDO");
      const loja = await deps.loja(lojaId);
      const documento = limparDocumento(loja.documento), uf = String(loja.uf || "").trim().toUpperCase();
      if (!CNPJ_RE.test(documento) || !/^[A-Z]{2}$/.test(uf)) return falha("SEM_CADASTRO");
      await deps.consultar({ token, documento, uf, ncm: NCM_TESTE }); // recusado ou fora do ar: não guarda
      const s = await deps.salvarToken(lojaId, token);
      if (!s?.ok) return falha(s?.code);
    }
    const r = await atualizarLoja(lojaId, deps, { forcar: true, prazo: agora() + 40000 });
    if (r.erro === "SEM_TOKEN" && body.acao === "ibpt_atualizar") return await atualizarPeloEstado(lojaId, deps);
    if (r.erro) return falha(r.erro);
    return { status: 200, corpo: { ok: true, atualizados: r.atualizados, sem: r.sem } };
  } catch (e) {
    if (["TOKEN_RECUSADO", "INDISPONIVEL"].includes(e?.code)) return falha(e.code);
    if (/HTTP 404$/.test(String(e?.message))) return falha("MIGRACAO_PENDENTE", 503);
    console.error("[fiscal-ibpt] falha", String(e?.name || "Erro")); // sem mensagem: poderia levar a URL com o token
    return falha("", 500);
  }
}
