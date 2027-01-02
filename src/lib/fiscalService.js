// ════════════════════════════════════════════════════════════
//  Camada de serviço fiscal — Central Fiscal Prime (Fase 6)
//
//  Resolve a configuração fiscal EFETIVA de um produto, centralizando a
//  lógica tributária em um único lugar (fora dos componentes React) para
//  ser consumida pelo futuro emissor de NF-e/NFC-e.
//
//  Ordem de prioridade das fontes (a primeira que existir vence):
//    1. config-loja   — produto vinculado a uma configuração fiscal da loja
//                       (loja_fiscal_regra, Fase 5). É a fonte preferida.
//    2. cadastros     — vínculos por FK do produto: NCM → Regra de ICMS,
//                       CFOP, PIS, COFINS, IPI, CEST (Fases 1–2).
//    3. produto-jsonb — campos fiscais legados no JSONB do produto (079).
//    4. indefinido    — nada configurado.
//
//  Puro e sem dependências (testável). Não emite nota: apenas RESOLVE os
//  parâmetros válidos no momento — o emissor decide o resto.
// ════════════════════════════════════════════════════════════

// Forma normalizada devolvida pelo resolvedor (todos os campos presentes).
const BASE_FISCAL = {
  ncm: "", cest: "", cfop: "", cstIcms: "", csosn: "",
  icmsAliquota: 0, icmsReducao: 0, fcpAliquota: 0, icmsSt: false, mva: 0,
  cstPis: "", pisAliquota: 0, cstCofins: "", cofinsAliquota: 0,
  ipiCst: "", ipiAliquota: 0, ibsAliquota: 0, cbsAliquota: 0, impostoSeletivo: 0,
  beneficioCbenef: "",
  origemMercadoria: "", // origem da mercadoria (0 a 8); vazio = padrão 0 (nacional) com aviso
  creditoSnAliquota: 0, // alíquota de crédito do Simples Nacional (CSOSN 101/900); 0 = não informada
  unidadeComercial: "", unidadeTributavel: "", // sigla (UN, KG, L, PC…); vazio = padrão UN com aviso
};

// "KG - Quilograma" → "KG"; só aceita sigla de 1 a 6 letras (leiaute: uCom/uTrib 1–6 caracteres).
const siglaUnidade = (v) => { const c = soCodigo(v).toUpperCase(); return /^[A-Z]{1,6}$/.test(c) ? c : ""; };

const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const str = (v) => (v == null ? "" : String(v));
// "00 - Tributada" → "00"; mantém já-limpos.
const soCodigo = (v) => str(v).trim().split(/\s|-/)[0] || "";

function porId(lista, id) {
  if (id == null || !Array.isArray(lista)) return null;
  return lista.find((x) => String(x.id) === String(id)) || null;
}

// Fonte 1 — configuração fiscal da loja (loja_fiscal_regra).
function daConfigLoja(cfg) {
  return {
    ...BASE_FISCAL,
    ncm: str(cfg.ncmCodigo), cest: str(cfg.cestCodigo), cfop: str(cfg.cfopCodigo),
    cstIcms: str(cfg.cstIcms), csosn: str(cfg.csosn),
    icmsAliquota: num(cfg.icmsAliquota), icmsReducao: num(cfg.icmsReducao), fcpAliquota: num(cfg.fcpAliquota),
    icmsSt: !!cfg.icmsSt, mva: num(cfg.mva),
    cstPis: str(cfg.cstPis), pisAliquota: num(cfg.pisAliquota),
    cstCofins: str(cfg.cstCofins), cofinsAliquota: num(cfg.cofinsAliquota),
    ipiCst: str(cfg.ipiCst), ipiAliquota: num(cfg.ipiAliquota),
    ibsAliquota: num(cfg.ibsAliquota), cbsAliquota: num(cfg.cbsAliquota), impostoSeletivo: num(cfg.impostoSeletivo),
    beneficioCbenef: str(cfg.beneficioCbenef),
    origemMercadoria: str(cfg.origemMercadoria), creditoSnAliquota: num(cfg.creditoSnAliquota),
  };
}

// Fonte 2 — vínculos por FK (NCM→ICMS, CFOP, PIS, COFINS, IPI, CEST).
function dosCadastros(produto, ctx) {
  const ncm = porId(ctx.fiscalNcm, produto.ncmId);
  const icms = ncm ? porId(ctx.fiscalIcms, ncm.icmsId) : null;
  const cfop = porId(ctx.fiscalCfop, produto.cfopId);
  const pis = porId(ctx.fiscalPis, produto.pisId);
  const cofins = porId(ctx.fiscalCofins, produto.cofinsId);
  const ipi = porId(ctx.fiscalIpi, produto.ipiId);
  const cest = porId(ctx.fiscalCest, produto.cestId);
  return {
    ...BASE_FISCAL,
    ncm: str(ncm?.codigo), cest: str(cest?.codigo || ncm?.cest),
    cfop: str(cfop?.codigo),
    cstIcms: soCodigo(icms?.cst), csosn: soCodigo(icms?.csosn),
    icmsAliquota: num(icms?.aliquota), icmsReducao: num(icms?.reducaoBase), fcpAliquota: num(icms?.fcp),
    icmsSt: !!icms?.icmsSt, mva: num(icms?.mva),
    cstPis: soCodigo(pis?.cst), pisAliquota: num(pis?.aliquota),
    cstCofins: soCodigo(cofins?.cst), cofinsAliquota: num(cofins?.aliquota),
    ipiCst: soCodigo(ipi?.cst), ipiAliquota: num(ipi?.aliquota),
  };
}

// A tela do produto tem um campo só ("CST / CSOSN ICMS") e grava os dois em `cstIcms`. CSOSN tem 3 números e CST tem 2:
// é pelo tamanho que se sabe qual foi escolhido. Sem isso, o CSOSN informado virava CST e a nota do Simples era barrada.
const ehCsosn = (codigo) => /^\d{3}$/.test(codigo);

// Fonte 3 — JSONB fiscal legado do produto.
function doJsonb(fis) {
  const situacaoIcms = soCodigo(fis.cst || fis.cstIcms);
  return {
    ...BASE_FISCAL,
    ncm: str(fis.ncm), cest: str(fis.cest), cfop: str(fis.cfop),
    cstIcms: ehCsosn(situacaoIcms) ? "" : situacaoIcms,
    csosn: soCodigo(fis.csosn) || (ehCsosn(situacaoIcms) ? situacaoIcms : ""),
    icmsAliquota: num(fis.aliquotaIcms ?? fis.icms), icmsReducao: num(fis.reducaoBase),
    fcpAliquota: num(fis.fcp), icmsSt: !!fis.icmsSt, mva: num(fis.mva),
    cstPis: soCodigo(fis.cstPis), pisAliquota: num(fis.aliquotaPis ?? fis.pis),
    cstCofins: soCodigo(fis.cstCofins), cofinsAliquota: num(fis.aliquotaCofins ?? fis.cofins),
    ipiCst: soCodigo(fis.cstIpi), ipiAliquota: num(fis.aliquotaIpi ?? fis.ipi),
    beneficioCbenef: str(fis.cBenef || fis.beneficio),
    origemMercadoria: soCodigo(fis.origemMercadoria ?? fis.origem ?? fis.orig),
    unidadeComercial: siglaUnidade(fis.unidadeComercial), unidadeTributavel: siglaUnidade(fis.unidadeTributavel),
    creditoSnAliquota: num(fis.creditoSnAliquota),
  };
}

// NCM / CFOP / CEST do próprio produto: vínculos por cadastro (FK) e, na falta, o JSONB legado.
function identificacaoDoProduto(produto, ctx) {
  const cad = dosCadastros(produto, ctx);
  const fis = produto.fiscal && typeof produto.fiscal === "object" ? doJsonb(produto.fiscal) : BASE_FISCAL;
  return { ncm: cad.ncm || fis.ncm, cfop: cad.cfop || fis.cfop, cest: cad.cest || fis.cest };
}

/**
 * Prioridade do dado individual: com ela ligada, NCM, CFOP e CEST válidos do PRODUTO valem sobre os da regra da loja.
 * Ligada em 27/12/2026 com a aprovação do dono, depois de conferida a lista de impactoPrioridadeDoProduto. A tributação
 * (CST/CSOSN e alíquotas) continua só da regra, para não misturar combinações de impostos.
 */
export const PRIORIDADE_DO_PRODUTO_ATIVA = true;

const digitos = (v) => str(v).replace(/\D/g, "");
const TAMANHO_DA_IDENTIFICACAO = { ncm: 8, cfop: 4, cest: 7 };
const identificacaoValida = (campo, valor) => digitos(valor).length === TAMANHO_DA_IDENTIFICACAO[campo];

/** Junta a identificação da regra com a do produto e diz quais campos vieram do produto. */
function combinarIdentificacao(daRegra, doProduto, produtoPrimeiro) {
  const final = {};
  const completados = [];
  const individuais = [];
  for (const campo of Object.keys(TAMANHO_DA_IDENTIFICACAO)) {
    const regra = daRegra[campo];
    const produto = doProduto[campo];
    if (!regra) {
      final[campo] = produto;
      if (produto) completados.push(campo);
    } else if (produtoPrimeiro && identificacaoValida(campo, produto) && digitos(produto) !== digitos(regra)) {
      final[campo] = produto;
      individuais.push(campo);
    } else {
      final[campo] = regra;
    }
  }
  return { final, completados, individuais };
}

// true quando o objeto de cadastros/JSONB tem ao menos um dado fiscal útil.
function temAlgumDado(f) {
  return !!(f.ncm || f.cfop || f.cstIcms || f.csosn || f.cstPis || f.cstCofins ||
    f.icmsAliquota || f.pisAliquota || f.cofinsAliquota || f.ipiAliquota);
}

/**
 * Resolve a configuração fiscal efetiva de um produto.
 *
 * @param {object} produto  Produto (com lojaFiscalRegraId, ncmId, cfopId…, fiscal JSONB).
 * @param {object} ctx      Cadastros disponíveis: { lojaFiscalRegras, fiscalNcm,
 *                          fiscalIcms, fiscalCfop, fiscalPis, fiscalCofins,
 *                          fiscalIpi, fiscalCest }.
 * @returns {object}        BASE_FISCAL + { fonte, origem }.
 *                          fonte ∈ 'config-loja' | 'cadastros' | 'produto-jsonb' | 'indefinido'.
 */
export function resolverFiscalProduto(produto, ctx = {}) {
  if (!produto || typeof produto !== "object") {
    return { ...BASE_FISCAL, fonte: "indefinido", origem: null };
  }

  // Origem da mercadoria (0 a 8) é característica do PRODUTO: se o cadastro do produto a informa,
  // vale em qualquer fonte (regra da loja, cadastros ou JSONB); senão cai na da regra, se houver.
  const fisProd = produto.fiscal && typeof produto.fiscal === "object" ? produto.fiscal : null;
  const origemProd = fisProd ? soCodigo(fisProd.origemMercadoria ?? fisProd.origem ?? fisProd.orig) : "";
  // Unidade comercial/tributável também são do produto (cadastro: UN, KG, L, PC…).
  const uComProd = fisProd ? siglaUnidade(fisProd.unidadeComercial) : "";
  const uTribProd = fisProd ? siglaUnidade(fisProd.unidadeTributavel) : "";
  const creditoProd = fisProd ? num(fisProd.creditoSnAliquota) : 0;
  // CST e cClassTrib de IBS/CBS informados no produto (quando no formato) valem sobre o padrão da loja (Simples, NT 2026.005).
  const cstIbsProd = fisProd ? soCodigo(fisProd.cstIbsCbs) : "";
  const classProd = fisProd ? soCodigo(fisProd.cClassTrib) : "";
  const ativProd = fisProd ? soCodigo(fisProd.cAtivSN) : "";
  // Código do benefício de ICMS: o da regra vale; sem ele, completa com o do produto.
  const cBenefProd = fisProd ? str(fisProd.cBenef || fisProd.beneficio) : "";
  const comOrigem = (r) => ({
    ...r,
    ...(!r.beneficioCbenef && cBenefProd ? { beneficioCbenef: cBenefProd } : {}),
    ...(/^\d{3}$/.test(cstIbsProd) ? { cstIbsCbs: cstIbsProd } : {}),
    ...(/^\d{6}$/.test(classProd) ? { cClassTrib: classProd } : {}),
    ...(/^\d{2}$/.test(ativProd) ? { cAtivSN: ativProd } : {}),
    ...(creditoProd > 0 ? { creditoSnAliquota: creditoProd } : {}),
    ...(/^[0-8]$/.test(origemProd) ? { origemMercadoria: origemProd } : {}),
    ...(uComProd ? { unidadeComercial: uComProd } : {}),
    ...(uTribProd ? { unidadeTributavel: uTribProd } : {}),
  });

  // 1) Configuração fiscal da loja (Fase 5) — fonte preferida.
  const cfg = porId(ctx.lojaFiscalRegras, produto.lojaFiscalRegraId);
  if (cfg) {
    const daRegra = daConfigLoja(cfg);
    // A regra da loja NÃO apaga o que o cadastro do produto informa: sem NCM, CFOP ou CEST na regra, completa com o do
    // produto (cadastro, "Atualização em lote" ou dados do produto). Com a prioridade do produto ligada, o valor válido
    // dele também vence o da regra. Os campos de tributação (CST/CSOSN, alíquotas) continuam só da regra.
    const produtoPrimeiro = ctx.prioridadeDoProduto ?? PRIORIDADE_DO_PRODUTO_ATIVA;
    const { final, completados, individuais } = combinarIdentificacao(daRegra, identificacaoDoProduto(produto, ctx), produtoPrimeiro);
    return comOrigem({ ...daRegra, ...final, fonte: "config-loja", origem: { id: cfg.id, nome: cfg.regraNome || null, versao: cfg.versaoImportada ?? null, customizada: !!cfg.customizada, ...(completados.length ? { completadoPeloProduto: completados } : {}), ...(individuais.length ? { individualDoProduto: individuais } : {}) } });
  }

  // 2) Vínculos por FK (NCM→ICMS, CFOP, PIS, COFINS, IPI, CEST).
  const cad = dosCadastros(produto, ctx);
  if (temAlgumDado(cad)) {
    return comOrigem({ ...cad, fonte: "cadastros", origem: { ncmId: produto.ncmId ?? null, cfopId: produto.cfopId ?? null } });
  }

  // 3) JSONB fiscal legado.
  const fis = produto.fiscal;
  if (fis && typeof fis === "object") {
    const j = doJsonb(fis);
    if (temAlgumDado(j)) return comOrigem({ ...j, fonte: "produto-jsonb", origem: null });
  }

  // 4) Nada configurado.
  return { ...BASE_FISCAL, fonte: "indefinido", origem: null };
}

/**
 * Produtos cuja nota mudaria ao ligar a prioridade do produto: { id, nome, mudancas: [{ campo, naNotaHoje, passariaA }] }.
 * Só compara; não altera nada.
 */
export function impactoPrioridadeDoProduto(produtos = [], ctx = {}) {
  const lista = [];
  for (const produto of produtos) {
    const hoje = resolverFiscalProduto(produto, { ...ctx, prioridadeDoProduto: false });
    const depois = resolverFiscalProduto(produto, { ...ctx, prioridadeDoProduto: true });
    const mudancas = (depois.origem?.individualDoProduto || []).map((campo) => ({ campo, naNotaHoje: hoje[campo], passariaA: depois[campo] }));
    if (mudancas.length) lista.push({ id: produto.id, nome: produto.name ?? produto.nome ?? "", mudancas });
  }
  return lista;
}

// Rótulo amigável da fonte (para UI/prévia).
export function rotuloFonteFiscal(fonte) {
  switch (fonte) {
    case "config-loja": return "Configuração da loja";
    case "cadastros": return "Cadastros fiscais (NCM/CFOP…)";
    case "produto-jsonb": return "Dados fiscais do produto";
    default: return "Não configurado";
  }
}

// Pendências que impediriam uma emissão de NF-e/NFC-e (checagem mínima).
export function pendenciasFiscais(resolvido) {
  const p = [];
  if (!resolvido || resolvido.fonte === "indefinido") return ["Sem configuração fiscal"];
  if (!resolvido.ncm) p.push("NCM ausente");
  if (!resolvido.cfop) p.push("CFOP ausente");
  if (!resolvido.cstIcms && !resolvido.csosn) p.push("CST/CSOSN de ICMS ausente");
  // CSOSN 101 exige o "Crédito do Simples (%)" do produto (acima de 0 e até 5%): o emissor recusa a nota sem ele.
  // Avisar aqui evita gastar um número de nota para só então receber a recusa.
  if (String(resolvido.csosn || "").trim() === "101") {
    const cred = Number(resolvido.creditoSnAliquota || 0);
    if (!(cred > 0 && cred <= 5)) p.push('CSOSN 101 exige a alíquota de crédito do Simples Nacional no campo "Crédito do Simples (%)" do produto (de 0,01 a 5%)');
  }
  return p;
}

export { BASE_FISCAL };
