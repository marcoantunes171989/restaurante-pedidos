// ════════════════════════════════════════════════════════════
//  IBS/CBS calculados na nota (grupo gIBSCBS) — regime normal (CRT 3) e Simples com excesso de sublimite (CRT 2).
//  Fontes: NT 2025.002 v1.61/v1.62 (UB18-10, UB28-10, UB35-10, UB37-10, UB56-20, UB67-10, VB01-10, W34-20, W60-10, YA03/YA09) e
//  NT 2026.005 (CRT 2: gCBS com alíquota zero e a CBS do Simples no gTribSN/gCBSSN; CRT 3: sem gTribSN).
//
//  • O preço do sistema é o que o cliente paga. O IBS e a CBS são "por fora": a partir do início da cobrança (01/03/2027)
//    saem de dentro desse preço, o vProd vai sem eles, e vItem/vNFTot continuam iguais ao valor cobrado. Até 28/02/2027
//    o destaque é só teste: não soma na nota.
//  • Base = valor sem IBS/CBS − ICMS − PIS − COFINS (ADCT, art. 133).
//  • O ICMS continua calculado sobre o preço cobrado, com IBS e CBS dentro (SEFAZ-SP, RC 33.083/2026). Outra UF: confirmar.
//  • O imposto sai todo do vProd: vDesc, vFrete e vOutro ficam como foram cobrados, e a impressão volta ao preço exato.
// ════════════════════════════════════════════════════════════

// Alíquotas da lei por ano de emissão. 2027: LC 214/2025, arts. 344 e 347, e Resolução do Senado 61/2026 (CBS 10,5% − 0,1).
// A CBS de 2028 ainda não foi publicada: sem número oficial, a nota não sai com alíquota presumida.
const ALIQUOTAS = Object.freeze({
  2026: { ibsUF: 0.1, ibsMun: 0, cbs: 0.9 },
  2027: { ibsUF: 0.05, ibsMun: 0.05, cbs: 10.4 },
});
export const INICIO_COBRANCA = "2027-03-01";

export const diaDeBrasilia = (data) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(data));
/** Alíquotas da data de emissão; null se o ano não tem alíquota oficial. `cobranca`: o imposto já compõe o valor da nota (e PIS/COFINS acabaram). */
export function aliquotasIbsCbs(data = new Date()) {
  const dia = diaDeBrasilia(data);
  const a = ALIQUOTAS[dia.slice(0, 4)];
  return a ? { ...a, cobranca: dia >= INICIO_COBRANCA } : null;
}

// Tabela oficial de cClassTrib (Informe Técnico 2025.002 v1.80, 23/12/2026): só os códigos sem grupo especial (crédito presumido,
// tributação regular, estorno), que pediriam dados que o sistema não tem. Os que faltam são barrados, com aviso.
const REDUCAO = {
  0: ["000001"],
  40: ["200047"],
  60: ["200030", "200031", "200032", "200033", "200034", "200035", "200036", "200038"],
  100: ["200002", "200003", "200004", "200006", "200007", "200009", "200010", "200012", "200013", "200014", "200020", "200053"],
};
// Imunidade e não incidência: a nota leva só o CST e o cClassTrib, sem valores.
const SEM_VALORES = ["410001", "410003", "410005", "410006", "410007", "410008", "410009", "410012", "410014", "410019", "410020", "410029", "410035", "410999"];

/** { reducao, comValores } do código; null se o sistema não atende. */
export function regraDoCClassTrib(codigo) {
  const c = String(codigo ?? "");
  if (SEM_VALORES.includes(c)) return { reducao: 0, comValores: false };
  const achou = Object.entries(REDUCAO).find(([, lista]) => lista.includes(c));
  return achou ? { reducao: Number(achou[0]), comValores: true } : null;
}

const casas4 = (n) => Math.round((n + Number.EPSILON) * 1e4) / 1e4;
// Centavos de uma alíquota sobre a base em centavos, em inteiros (alíquota com 4 casas) para não errar o meio centavo.
const imposto = (baseC, aliquota) => Math.floor((baseC * Math.round(aliquota * 1e4) + 500000) / 1e6);
const cent = (v) => Math.round((Number(v) || 0) * 100);

/**
 * Maior base cujo total (base + tributos) não passa do valor cobrado. Como cada tributo arredonda sozinho, às vezes falta
 * 1 a 3 centavos: vão para os tributos que arredondariam para cima na base seguinte, dentro da tolerância de 0,01 da SEFAZ.
 */
export function separarTributos(valorC, aliquotas) {
  const calc = (b) => aliquotas.map((p) => imposto(b, p));
  const total = (b) => b + calc(b).reduce((s, x) => s + x, 0);
  let base = Math.max(0, Math.floor(valorC / (1 + aliquotas.reduce((s, p) => s + p, 0) / 100)) + 2);
  while (base > 0 && total(base) > valorC) base -= 1;
  const tributos = calc(base), seguinte = calc(base + 1);
  let falta = valorC - total(base);
  tributos.forEach((x, i) => { if (falta > 0 && seguinte[i] > x) { tributos[i] += 1; falta -= 1; } });
  return { base, tributos };
}

/**
 * Item com o IBS/CBS calculado.
 * @param {object} item  item do XML com o preço cobrado ({ vProd, vDesc?, vFrete?, vOutro?, qCom, vUnCom, icms, pis, cofins })
 * @param {object} p     { crt: "2"|"3", classificacao: { cst, cClassTrib, cAtivSN }, aliquotas, pCBSSN }
 */
export function itemComIbsCbsRegular(item, { crt, classificacao: c, aliquotas: a, pCBSSN = null }) {
  const regra = regraDoCClassTrib(c.cClassTrib);
  const excesso = String(crt) === "2";
  const cobradoC = cent(item.vProd) - cent(item.vDesc) + cent(item.vFrete) + cent(item.vOutro);
  // Com a CBS em cobrança, PIS e COFINS deixaram de existir no regime normal.
  const novo = a.cobranca && !excesso ? { ...item, pis: null, cofins: null } : { ...item };
  const foraDaBaseC = cent(item.icms?.vICMS) + cent(novo.pis?.v) + cent(novo.cofins?.v);
  const ibscbs = { CST: c.cst, cClassTrib: c.cClassTrib };
  let porForaC = 0;
  if (regra.comValores) {
    const efetiva = (p) => (c.cst === "200" ? casas4(p * (1 - regra.reducao / 100)) : p);
    const cheias = [a.ibsUF, a.ibsMun, excesso ? 0 : a.cbs];
    const efetivas = cheias.map(efetiva);
    const livreC = Math.max(0, cobradoC - foraDaBaseC);
    const { base, tributos } = a.cobranca ? separarTributos(livreC, efetivas) : { base: livreC, tributos: efetivas.map((p) => imposto(livreC, p)) };
    if (a.cobranca) porForaC = tributos.reduce((s, x) => s + x, 0);
    Object.assign(ibscbs, { vBC: base / 100, pIBSUF: cheias[0], vIBSUF: tributos[0] / 100, pIBSMun: cheias[1], vIBSMun: tributos[1] / 100, pCBS: cheias[2], vCBS: tributos[2] / 100,
      ...(c.cst === "200" ? { pRedAliq: regra.reducao, pEfetIBSUF: efetivas[0], pEfetIBSMun: efetivas[1], pEfetCBS: efetivas[2] } : {}) });
  }
  ibscbs.porFora = porForaC / 100; // o que soma no vItem e no vNFTot
  // CRT 2: a CBS é a do Simples, sobre o valor cobrado (já está no preço), e vai à parte.
  if (excesso) ibscbs.sn = { pCBSSN, vCBSSN: imposto(cobradoC, pCBSSN) / 100 };
  if (porForaC > 0) {
    novo.vProd = (cent(item.vProd) - porForaC) / 100;
    novo.vUnCom = Number((novo.vProd / Number(item.qCom)).toFixed(10));
  }
  return { ...novo, vCobrado: cobradoC / 100, ...(excesso ? { cAtivSN: c.cAtivSN } : {}), ibscbs };
}
