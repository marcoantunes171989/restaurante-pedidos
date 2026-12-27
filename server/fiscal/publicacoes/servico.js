// ════════════════════════════════════════════════════════════
//  Central de atualizações fiscais: leitura das fontes oficiais (só servidor), pela /api/fiscal-emitir
//  (o projeto está no limite de funções da Vercel).
//   { acao: "fiscal_publicacoes_ler" } → agendador do banco (mesmo segredo do Monitor SEFAZ) ou administrador geral.
//  Só encontra e guarda a publicação como "A revisar". Não interpreta, não avisa ninguém e não muda regra fiscal.
// ════════════════════════════════════════════════════════════

import { lerPortalNfe, chavePacote, lerNotasSvrs, lerAvisosSvrs, lerAtosCgibs, lerNcmSiscomex } from "./leitores.js";

const NFE = "https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=";
const PACOTES = "https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=BMPFMBoln3w=";
const SVRS = "https://dfe-portal.svrs.rs.gov.br/Nfe/Documentos";
const AVISOS = "https://dfe-portal.svrs.rs.gov.br/Nfe/Avisos";
const ATOS = "https://www.cgibs.gov.br/atos-conjuntos";
const NCM = "https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO";
const ATOS_TECNICOS = "https://www.cgibs.gov.br/atos-tecnicos-conjuntos";

// `reserva`: a SEFAZ RS repete as notas técnicas; só entra se o portal nacional falhar.
export const FONTES = Object.freeze([
  { id: "nfe", url: NFE, ler: (h) => lerPortalNfe(h, NFE), reserva: { url: SVRS, ler: (h) => lerNotasSvrs(h, SVRS) } },
  { id: "nfe-pacotes", url: PACOTES, ler: (h) => lerPortalNfe(h, PACOTES, chavePacote) },
  { id: "svrs-avisos", url: AVISOS, ler: (h) => lerAvisosSvrs(h, AVISOS) },
  { id: "cgibs-atos", url: ATOS, ler: (h) => lerAtosCgibs(h, ATOS, "ato") },
  { id: "cgibs-tecnicos", url: ATOS_TECNICOS, ler: (h) => lerAtosCgibs(h, ATOS_TECNICOS, "tecnico") },
]);

async function lerPagina(pagina, baixar) {
  try {
    const itens = pagina.ler(await baixar(pagina.url));
    return itens.length ? { itens } : { erro: "Página em formato não reconhecido." };
  } catch (e) {
    return { erro: String(e?.message || "falha").slice(0, 160) };
  }
}

async function lerFonte(fonte, { baixar, gravar }) {
  let r = await lerPagina(fonte, baixar);
  if (r.erro && fonte.reserva) {
    const b = await lerPagina(fonte.reserva, baixar);
    if (!b.erro) r = b;
  }
  const g = await gravar({ p_fonte: fonte.id, p_itens: r.itens || [], p_erro: r.erro || null });
  if (!g?.ok) throw new Error(g?.code || "GRAVACAO");
  return { fonte: fonte.id, ok: !r.erro, encontradas: r.itens?.length || 0, novas: g.novas || 0 };
}

// Tabela oficial de NCM (migration 388). Falha aqui não derruba a leitura das publicações.
async function lerNcm({ baixar, gravarNcm }) {
  let itens = [], erro = null;
  try { itens = lerNcmSiscomex(await baixar(NCM, { aceita: "application/json", limite: 8 * 1024 * 1024, timeoutMs: 25000 })); } catch (e) { erro = String(e?.message || "falha").slice(0, 160); }
  try {
    const g = await gravarNcm({ p_itens: itens, p_erro: erro }); // a falha também fica registrada
    return { ok: !erro && g?.gravados > 0, codigos: itens.length };
  } catch { return { ok: false, codigos: 0 }; }
}

/** @returns {Promise<{status:number, corpo:object}>} */
export async function processarPublicacoes(deps, { agendado = false } = {}) {
  try {
    if (!agendado && !(await deps.superAdmin())) return { status: 403, corpo: { ok: false, code: "FORBIDDEN", erro: "Só o administrador geral pode verificar as fontes." } };
    const [ncm, ...fontes] = await Promise.all([deps.gravarNcm ? lerNcm(deps) : null, ...FONTES.map((f) => lerFonte(f, deps))]);
    return { status: 200, corpo: { ok: true, novas: fontes.reduce((s, f) => s + f.novas, 0), fontes, ncm } };
  } catch (e) {
    console.error("[fiscal-publicacoes] falha", String(e?.message || "").slice(0, 200));
    if (/HTTP 404$/.test(String(e?.message))) return { status: 503, corpo: { ok: false, code: "MIGRACAO_PENDENTE", erro: "O banco ainda não tem a migration 386 (Atualizações fiscais)." } };
    return { status: 500, corpo: { ok: false, erro: "Não foi possível verificar as fontes agora. Tente novamente." } };
  }
}
