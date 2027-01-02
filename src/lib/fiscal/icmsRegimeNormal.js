// ════════════════════════════════════════════════════════════
//  ICMS por CST — regime normal (CRT 3) e Simples com excesso de sublimite (CRT 2).
//  Uma regra só para a conferência antes da emissão e para a montagem da nota.
//
//  Atendidos: 00, 20, 40, 41, 60 e 90. A substituição tributária cobrada na própria nota (10, 30, 70 e 90 com ST), a
//  suspensão (50) e o diferimento (51) continuam barrados: os primeiros mudam o valor cobrado do cliente; os outros não
//  ocorrem na venda ao consumidor (e a NFC-e não aceita 50 nem 51).
//  Fontes: leiaute PL_010i; rejeições 382 (CFOP × CST na NFC-e), 806 (CEST), 928/930/931 (cBenef) e 934 (desoneração, GO e RJ);
//  em SP, Decreto 69.981/2025 e Portaria SRE 70/2025 (cBenef desde 06/04/2026).
// ════════════════════════════════════════════════════════════
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const CST_ICMS_ATENDIDOS = ["00", "20", "40", "41", "60", "90"];
const COM_BENEFICIO = ["20", "40", "41"]; // sem cBenef, SP rejeita (930)
const SEM_BENEFICIO = ["00", "60"]; // com cBenef, rejeita (928): o código não vai para a nota

// Regime especial de SP para fornecimento de alimentação (Decreto 51.597/2007, 4% sobre a receita bruta): RC 34.045/2026 manda
// usar CST 90 com este código, sem destacar o ICMS, e com a expressão abaixo nas informações complementares.
export const CBENEF_REGIME_ALIMENTACAO_SP = "SP040100";
export const TEXTO_REGIME_ALIMENTACAO_SP = "ICMS RECOLHIDO NOS TERMOS DO DECRETO 51.597/2007. ESTE DOCUMENTO NAO TRANSFERE CREDITO DO ICMS.";
const FIM_REGIME_ALIMENTACAO_SP = "2026-12-31"; // última vigência publicada até 02/01/2027

const CFOP_NFCE_TRIBUTADO = ["5101", "5102", "5103", "5104", "5115", "5910"];
const CFOP_NFCE_ST = ["5405", "5656", "5667", "5910"];
const CFOP_NFCE_EXCECAO = ["RS 90 5949", "ES 90 5949", "CE 90 5405"];

const texto = (v) => String(v ?? "").trim();
const numero = (v) => Number(v || 0);
/** Código de benefício como vai no XML: sem espaços e em maiúsculas. */
export const codigoBeneficio = (v) => texto(v).replace(/\s+/g, "").toUpperCase();
const beneficioValido = (codigo, uf) => (uf === "SP" ? /^SP\d{6}$/ : /^[!-ÿ]{8}$|^[!-ÿ]{10}$/).test(codigo);

/** Problemas do ICMS de um item: [{ codigo, msg }]. Sem `uf`, não confere o que depende do estado. */
export function problemasDoIcmsNormal(fiscal = {}, { modelo = 65, uf = "" } = {}) {
  const cst = texto(fiscal.cstIcms);
  const problemas = [];
  const erro = (codigo, msg) => problemas.push({ codigo, msg });
  if (!CST_ICMS_ATENDIDOS.includes(cst)) {
    erro("ICMS_NAO_SUPORTADO", ["10", "30", "70"].includes(cst)
      ? `CST de ICMS ${cst} (substituição tributária cobrada na própria nota) ainda não é emitido pelo sistema. Se a mercadoria já veio com o imposto pago por ST, o contador deve indicar o CST 60.`
      : `CST de ICMS ${cst || "(vazio)"} ainda não é emitido pelo sistema (aceitos: ${CST_ICMS_ATENDIDOS.join(", ")}). Fale com o contador.`);
    return problemas;
  }
  const estado = texto(uf).toUpperCase();
  const aliquota = numero(fiscal.icmsAliquota), reducao = numero(fiscal.icmsReducao);
  const beneficio = codigoBeneficio(fiscal.beneficioCbenef);
  const cfop = texto(fiscal.cfop);

  if (Number(modelo) === 65 && /^5\d{3}$/.test(cfop)) {
    const aceitos = cst === "60" ? CFOP_NFCE_ST : CFOP_NFCE_TRIBUTADO;
    if (!aceitos.includes(cfop) && !CFOP_NFCE_EXCECAO.includes(`${estado} ${cst} ${cfop}`)) {
      erro("CFOP_CST", `CFOP ${cfop} não combina com o CST ${cst} na NFC-e: use ${cst === "60" ? "5405" : "5101 (produção própria) ou 5102 (revenda)"}. A SEFAZ rejeitaria com 382.`);
    }
  }
  if (cst === "20" && !(aliquota > 0 && aliquota < 100)) erro("ICMS_ALIQUOTA", "CST 20 (redução de base) exige a alíquota de ICMS na regra fiscal.");
  if (cst === "20" && !(reducao > 0 && reducao < 100)) erro("ICMS_REDUCAO", "CST 20 exige o percentual de redução da base (acima de 0 e abaixo de 100) na regra fiscal.");
  if (cst === "90" && fiscal.icmsSt) erro("ICMS_NAO_SUPORTADO", "CST 90 com substituição tributária ainda não é emitido pelo sistema. Fale com o contador.");
  if (cst === "90" && (aliquota < 0 || aliquota >= 100 || reducao < 0 || reducao >= 100)) erro("ICMS_ALIQUOTA", "CST 90 com alíquota ou redução de base fora de 0 a 100%.");
  if (cst === "60" && Number(modelo) === 55 && !texto(fiscal.cest)) erro("CEST_FALTA", "CST 60 (imposto já pago por substituição tributária) exige o CEST do produto na NF-e: a SEFAZ rejeitaria com 806.");

  if (!SEM_BENEFICIO.includes(cst)) {
    if (!beneficio && estado === "SP" && COM_BENEFICIO.includes(cst)) {
      erro("CBENEF_FALTA", `CST ${cst} em São Paulo exige o código do benefício fiscal (cBenef) na regra fiscal: a SEFAZ rejeitaria com 930. Peça o código ao contador.`);
    } else if (beneficio && !beneficioValido(beneficio, estado)) {
      erro("CBENEF", `código do benefício fiscal (cBenef) "${beneficio}" fora do formato${estado === "SP" ? ": em São Paulo é SP seguido de 6 números" : " (8 ou 10 caracteres)"}.`);
    }
    if (cst === "90" && beneficio === CBENEF_REGIME_ALIMENTACAO_SP && aliquota > 0) {
      erro("ICMS_REGIME_SP", `o regime especial de alimentação de SP (${CBENEF_REGIME_ALIMENTACAO_SP}) não permite destacar o ICMS na nota: deixe a alíquota de ICMS da regra em zero.`);
    }
    if (["GO", "RJ"].includes(estado) && (cst !== "90" || reducao > 0)) {
      erro("ICMS_DESONERADO", `CST ${cst} em ${estado} exige o valor do ICMS desonerado, que o sistema ainda não calcula (rejeição 934). Fale com o suporte.`);
    }
  }
  return problemas;
}

/**
 * Grupo de ICMS do item para o XML. Chamar só depois de problemasDoIcmsNormal sem problemas.
 * @returns {{ icms: object, cBenef?: string, avisos: string[], complemento?: string }}
 */
export function icmsDoRegimeNormal(fiscal, { valor, orig, uf = "", dia = "" }) {
  const CST = texto(fiscal.cstIcms);
  const pICMS = numero(fiscal.icmsAliquota), pRedBC = numero(fiscal.icmsReducao);
  const beneficio = codigoBeneficio(fiscal.beneficioCbenef);
  const base = { orig, CST };
  const avisos = [];
  // modBC 3 = "Valor da Operação" (documentação do XSD).
  const proprio = (reducao) => { const vBC = r2(valor * (1 - reducao / 100)); return { modBC: "3", vBC, ...(reducao > 0 ? { pRedBC: reducao } : {}), pICMS, vICMS: r2(vBC * pICMS / 100) }; };
  if (pICMS > 0 && numero(fiscal.fcpAliquota) > 0 && ["00", "20", "90"].includes(CST)) avisos.push("Fundo de Combate à Pobreza (FCP) informado na regra não é destacado na nota: conferir com o contador.");
  if (SEM_BENEFICIO.includes(CST)) {
    if (beneficio) avisos.push(`Código de benefício fiscal (cBenef) não enviado em item com CST ${CST}: esse CST não leva benefício (a SEFAZ rejeitaria com 928).`);
    if (CST === "00") return { icms: { grupo: "ICMS00", ...base, ...proprio(0) }, avisos };
    avisos.push("CST 60 (ICMS cobrado antes por ST): o XML sai só com origem e CST, sem os campos de ST retido nem de ICMS efetivo (exigidos só por alguns estados). Conferir com o contador e na homologação.");
    return { icms: { grupo: "ICMS60", ...base }, avisos };
  }
  const extra = { ...(beneficio ? { cBenef: beneficio } : {}), avisos };
  if (CST === "20") return { icms: { grupo: "ICMS20", ...base, ...proprio(pRedBC) }, ...extra };
  if (CST !== "90") return { icms: { grupo: "ICMS40", ...base }, ...extra };
  if (beneficio === CBENEF_REGIME_ALIMENTACAO_SP) {
    if (dia > FIM_REGIME_ALIMENTACAO_SP) avisos.push("Regime especial de alimentação de SP (Decreto 51.597/2007): a última vigência publicada que conhecemos terminou em 31/12/2026. Confirme a prorrogação com o contador antes de emitir.");
    return { icms: { grupo: "ICMS90", ...base }, ...extra, complemento: TEXTO_REGIME_ALIMENTACAO_SP };
  }
  if (!beneficio && texto(uf).toUpperCase() === "SP") avisos.push("CST 90 sem código de benefício fiscal (cBenef): se houver benefício, SP exige o código. Conferir com o contador.");
  return { icms: { grupo: "ICMS90", ...base, ...(pICMS > 0 ? proprio(pRedBC) : {}) }, ...extra };
}
