// ════════════════════════════════════════════════════════════
//  Gerador do XML da NF-e (mod. 55) / NFC-e (mod. 65) — leiaute 4.00
//  Etapa E3 do emissor próprio. Puro (sem rede, sem dependências), roda no
//  navegador e no servidor. Ordem e formatos seguem o XSD oficial do
//  Pacote de Liberação 010i v1.03 (leiauteNFe_v4.00.xsd, 21/12/2026).
//
//  O gerador NÃO escolhe códigos fiscais: CSOSN/CST, CFOP, NCM, tPag,
//  cClassTrib etc. chegam prontos (regras da loja / contador). Ele só
//  formata, ordena, soma os totais e RECUSA (lança erro) o que sairia fora
//  do formato do leiaute. A assinatura digital entra na Etapa 4.
// ════════════════════════════════════════════════════════════

export const LEIAUTE = Object.freeze({
  versao: "4.00",
  pacote: "PL_010i_v1.03",
  namespace: "http://www.portalfiscal.inf.br/nfe",
});

// ── Formatação ─────────────────────────────────────────────
// Escape de TEXTO na forma canônica C14N (REC-xml-c14n-20010315): só & < >.
// Aspas ficam literais — assim o XML gerado já é o canônico que a assinatura
// (E4) resume, igual ao que a SEFAZ recalcula.
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ESC[c]);

// Teclado, Word e WhatsApp inserem caracteres "tipográficos" que o padrão da nota (Latin-1) não
// tem; cada um é trocado pelo equivalente simples. Os códigos Unicode ficam em número para
// que o arquivo não contenha caracteres invisíveis.
const intervalo = (inicio, fim) => Array.from({ length: fim - inicio + 1 }, (_, i) => inicio + i);
const paraCada = (codigos, substituto) => codigos.map((codigo) => [codigo, substituto]);

const ASPAS_DUPLAS = [0x201c, 0x201d, 0x201e, 0x201f, 0x2033, 0xab, 0xbb];
const ASPAS_SIMPLES = [0x2018, 0x2019, 0x201a, 0x201b, 0x2032, 0xb4, 0x60];
const TRACOS = [...intervalo(0x2010, 0x2015), 0x2212];
const MARCADORES_DE_LISTA = [0x2022, 0x25cf, 0x25aa, 0x2023];
const INVISIVEIS = [0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0xfe0f];

const TROCAS_DE_CARACTERE = new Map([
  ...paraCada(ASPAS_DUPLAS, '"'),
  ...paraCada(ASPAS_SIMPLES, "'"),
  ...paraCada(TRACOS, "-"),
  ...paraCada([0x2026], "..."),
  ...paraCada(MARCADORES_DE_LISTA, "-"),
  [0x2122, ""],
  [0x20ac, "EUR"],
  [0xd7, "x"],
  [0x2715, "x"],
  ...paraCada(INVISIVEIS, ""),
  // Letras que não se decompõem em base + acento
  [0x141, "L"],
  [0x142, "l"],
  [0x110, "D"],
  [0x111, "d"],
  [0x152, "OE"],
  [0x153, "oe"],
  [0x1e9e, "SS"],
]);

const CODIGO_TAB = 9;
const CODIGO_LF = 10;
const CODIGO_CR = 13;
const ULTIMO_CODIGO_LATIN1 = 0xff;

/** Caractere aceito no TString: ASCII imprimível (0x20–0x7E) ou Latin-1 acima de 0xA0 (0xA0–0xFF). */
const cabeNoTString = (codigo) => (codigo >= 0x20 && codigo <= 0x7e) || (codigo >= 0xa0 && codigo <= ULTIMO_CODIGO_LATIN1);

/**
 * Converte um texto para o formato TString do leiaute: apenas caracteres de espaço (0x20)
 * até ÿ (0xFF), sem espaços nas pontas nem repetidos e sem quebras de linha.
 * Aspas, travessões e reticências tipográficos viram os caracteres simples; letras fora
 * do Latin-1 perdem o acento (ex.: ő → o); emojis e símbolos são removidos.
 * `max` limita o tamanho ao do campo, já que o leiaute rejeita texto maior.
 */
export function textoFiscal(valor, max = 0) {
  let resultado = "";
  for (const caractere of String(valor ?? "").normalize("NFC")) {
    const codigo = caractere.codePointAt(0);
    if (TROCAS_DE_CARACTERE.has(codigo)) {
      resultado += TROCAS_DE_CARACTERE.get(codigo);
    } else if (codigo === CODIGO_TAB || codigo === CODIGO_LF || codigo === CODIGO_CR) {
      resultado += " ";
    } else if (cabeNoTString(codigo)) {
      resultado += caractere;
    } else if (codigo > ULTIMO_CODIGO_LATIN1) {
      // Tira o acento (ő → o). O que seguir fora do padrão, como emoji e símbolo, é descartado.
      for (const letraBase of caractere.normalize("NFKD")) {
        if (cabeNoTString(letraBase.codePointAt(0))) resultado += letraBase;
      }
    }
  }
  resultado = resultado.replace(/\s+/g, " ").trim();
  if (max > 0 && resultado.length > max) resultado = resultado.slice(0, max).trim();
  return resultado;
}

/** Descrição do produto (xProd), de 1 a 120 caracteres válidos na NFC-e e na NF-e; resulta em vazio se nada sobrar. */
const TAMANHO_MAXIMO_XPROD = 120;
export const XPROD_MAX = TAMANHO_MAXIMO_XPROD;
export const descricaoProdutoFiscal = (valor) => textoFiscal(valor, XPROD_MAX);

/** Número com `casas` decimais (ponto), sem notação científica. */
export function dec(v, casas = 2) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Valor numérico inválido: ${v}`);
  const f = Math.pow(10, casas);
  return (Math.round((n + Number.EPSILON) * f) / f).toFixed(casas);
}

// Valor unitário: 2 casas quando exato em centavos; senão até 10 casas.
function decUnit(v) {
  const s2 = dec(v, 2);
  if (Math.abs(Number(s2) - Number(v)) < 1e-9) return s2;
  return dec(v, 10).replace(/0+$/, "").replace(/\.$/, ".00");
}

/**
 * Data/hora no formato TDateTimeUTC (AAAA-MM-DDThh:mm:ss±hh:00) no fuso
 * informado (padrão -03:00, horário de Brasília).
 */
export function dataHoraFiscal(data, fuso = "-03:00") {
  const d = data instanceof Date ? data : new Date(data);
  if (Number.isNaN(d.getTime())) throw new Error("Data de emissão inválida.");
  const m = /^([+-])(\d{2}):00$/.exec(fuso);
  if (!m) throw new Error(`Fuso inválido: ${fuso}`);
  const offMin = (m[1] === "-" ? -1 : 1) * Number(m[2]) * 60;
  const local = new Date(d.getTime() + offMin * 60000);
  const p = (n) => String(n).padStart(2, "0");
  return `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}T${p(local.getUTCHours())}:${p(local.getUTCMinutes())}:${p(local.getUTCSeconds())}${fuso}`;
}

// ── Montagem de tags ───────────────────────────────────────
// t("x", valor) → <x>valor</x>; omitido quando valor é null/undefined/"".
// Com { texto: true } o valor passa por textoFiscal (e é cortado em `max`, se informado).
function t(nome, valor, { texto: limpar = false, max: limite = 0 } = {}) {
  if (valor === null || valor === undefined || valor === "") return "";
  const conteudo = limpar ? textoFiscal(valor, limite) : String(valor);
  if (conteudo === "") return "";
  return `<${nome}>${esc(conteudo)}</${nome}>`;
}
/** Tag de texto livre do leiaute: limpa com textoFiscal e corta em 60 posições (tamanho padrão dos campos de endereço e nome). */
const tTexto60 = (nome, valor) => t(nome, valor, { texto: true, max: TAMANHO_TEXTO_CURTO });
/**
 * Grupo de endereço (enderEmit / enderDest): mesma ordem de tags do leiaute nos dois casos.
 * CEP e telefone saem só com dígitos; país é sempre Brasil (1058).
 */
function grupoEndereco(nomeDoGrupo, endereco) {
  return g(nomeDoGrupo,
    tTexto60("xLgr", endereco.xLgr) + tTexto60("nro", endereco.nro) + tTexto60("xCpl", endereco.xCpl) +
    tTexto60("xBairro", endereco.xBairro) + t("cMun", endereco.cMun) + tTexto60("xMun", endereco.xMun) + t("UF", endereco.UF) +
    t("CEP", endereco.CEP ? somenteDig(endereco.CEP) : "") + t("cPais", CODIGO_PAIS_BRASIL) + t("xPais", "Brasil") +
    t("fone", endereco.fone ? somenteDig(endereco.fone) : ""));
}
const g = (nome, conteudo, attrs = "") => (conteudo ? `<${nome}${attrs}>${conteudo}</${nome}>` : "");
const TAMANHO_TEXTO_CURTO = 60;
const CODIGO_PAIS_BRASIL = "1058";

function exigir(cond, msg) {
  if (!cond) throw new Error(msg);
}
const somenteDig = (v) => String(v ?? "").replace(/\D/g, "");

// ── Grupos de tributos (só os suportados; os demais são recusados) ──
function grupoIcms(icms, nItem) {
  exigir(icms && icms.grupo, `Item ${nItem}: grupo de ICMS não informado.`);
  switch (icms.grupo) {
    case "ICMSSN101":
      // Tributada pelo Simples Nacional COM permissão de crédito: orig, CSOSN, pCredSN, vCredICMSSN.
      exigir(String(icms.CSOSN) === "101", `Item ${nItem}: grupo ICMSSN101 exige CSOSN 101.`);
      exigir(Number(icms.pCredSN) > 0 && Number(icms.pCredSN) < 100, `Item ${nItem}: alíquota de crédito do Simples (pCredSN) inválida para o CSOSN 101.`);
      exigir(icms.vCredICMSSN !== undefined && Number(icms.vCredICMSSN) >= 0, `Item ${nItem}: valor do crédito do Simples (vCredICMSSN) não informado para o CSOSN 101.`);
      return g("ICMSSN101", t("orig", icms.orig) + t("CSOSN", "101") + t("pCredSN", dec(icms.pCredSN, 2)) + t("vCredICMSSN", dec(icms.vCredICMSSN)));
    case "ICMSSN900": {
      // Outros (Simples Nacional): ICMS próprio destacado e/ou crédito do Simples, ambos opcionais.
      // O grupo de ST não é suportado (o ST entra no vNF e exige decisão do contador): recusa se vier.
      exigir(String(icms.CSOSN) === "900", `Item ${nItem}: grupo ICMSSN900 exige CSOSN 900.`);
      exigir(icms.vBCST === undefined && icms.vICMSST === undefined, `Item ${nItem}: ST no CSOSN 900 ainda não é suportado pelo gerador.`);
      let proprio = "";
      if (icms.vICMS !== undefined || icms.pICMS !== undefined) {
        exigir(["0", "1", "2", "3"].includes(String(icms.modBC)), `Item ${nItem}: modBC inválido para ICMSSN900.`);
        exigir(Number(icms.vBC) > 0 && Number(icms.pICMS) > 0 && Number(icms.pICMS) < 100, `Item ${nItem}: base e alíquota do ICMS próprio inválidas para ICMSSN900.`);
        proprio = t("modBC", icms.modBC) + t("vBC", dec(icms.vBC)) + (Number(icms.pRedBC) > 0 ? t("pRedBC", dec(icms.pRedBC, 2)) : "") +
          t("pICMS", dec(icms.pICMS, 2)) + t("vICMS", dec(icms.vICMS));
      }
      let credito = "";
      if (icms.pCredSN !== undefined || icms.vCredICMSSN !== undefined) {
        exigir(Number(icms.pCredSN) > 0 && Number(icms.pCredSN) < 100 && Number(icms.vCredICMSSN) >= 0, `Item ${nItem}: crédito do Simples (pCredSN/vCredICMSSN) inválido para ICMSSN900.`);
        credito = t("pCredSN", dec(icms.pCredSN, 2)) + t("vCredICMSSN", dec(icms.vCredICMSSN));
      }
      return g("ICMSSN900", t("orig", icms.orig) + t("CSOSN", "900") + proprio + credito);
    }
    case "ICMSSN102":
      exigir(["102", "103", "300", "400"].includes(String(icms.CSOSN)), `Item ${nItem}: CSOSN ${icms.CSOSN} não pertence ao grupo ICMSSN102 (leiaute).`);
      return g("ICMSSN102", t("orig", icms.orig) + t("CSOSN", icms.CSOSN));
    case "ICMSSN500":
      // ICMS cobrado antes por substituição tributária (Simples): só origem + CSOSN.
      // Os campos de ST retido (vBCSTRet, pST, vICMSSTRet…) são opcionais no XSD e
      // não são informados pelo emissor (a loja não tem esse dado no cadastro).
      exigir(String(icms.CSOSN) === "500", `Item ${nItem}: grupo ICMSSN500 exige CSOSN 500.`);
      return g("ICMSSN500", t("orig", icms.orig) + t("CSOSN", "500"));
    case "ICMS00":
      exigir(String(icms.CST) === "00", `Item ${nItem}: grupo ICMS00 exige CST 00.`);
      exigir(["0", "1", "2", "3"].includes(String(icms.modBC)), `Item ${nItem}: modBC inválido para ICMS00.`);
      return g("ICMS00", t("orig", icms.orig) + t("CST", "00") + t("modBC", icms.modBC) +
        t("vBC", dec(icms.vBC)) + t("pICMS", dec(icms.pICMS, 2)) + t("vICMS", dec(icms.vICMS)));
    case "ICMS20":
      exigir(String(icms.CST) === "20", `Item ${nItem}: grupo ICMS20 exige CST 20.`);
      exigir(Number(icms.pRedBC) > 0 && Number(icms.pICMS) > 0, `Item ${nItem}: redução de base e alíquota são obrigatórias no CST 20.`);
      return g("ICMS20", t("orig", icms.orig) + t("CST", "20") + t("modBC", icms.modBC) + t("pRedBC", dec(icms.pRedBC, 4)) +
        t("vBC", dec(icms.vBC)) + t("pICMS", dec(icms.pICMS, 2)) + t("vICMS", dec(icms.vICMS)));
    case "ICMS40":
      // Isenta (40) ou não tributada (41). O valor desonerado (GO e RJ) ainda não é informado.
      exigir(["40", "41"].includes(String(icms.CST)), `Item ${nItem}: grupo ICMS40 exige CST 40 ou 41.`);
      return g("ICMS40", t("orig", icms.orig) + t("CST", icms.CST));
    case "ICMS60":
      // ICMS cobrado antes por ST: só origem + CST (ST retido e ICMS efetivo são opcionais no XSD).
      exigir(String(icms.CST) === "60", `Item ${nItem}: grupo ICMS60 exige CST 60.`);
      return g("ICMS60", t("orig", icms.orig) + t("CST", "60"));
    case "ICMS90":
      // Outras: ICMS próprio opcional. Aqui a redução vem DEPOIS da base (no ICMS20 é antes).
      exigir(String(icms.CST) === "90", `Item ${nItem}: grupo ICMS90 exige CST 90.`);
      exigir(icms.vBCST === undefined && icms.vICMSST === undefined, `Item ${nItem}: ST no CST 90 ainda não é suportado pelo gerador.`);
      return g("ICMS90", t("orig", icms.orig) + t("CST", "90") + (icms.vICMS === undefined ? "" : t("modBC", icms.modBC) + t("vBC", dec(icms.vBC)) +
        (Number(icms.pRedBC) > 0 ? t("pRedBC", dec(icms.pRedBC, 4)) : "") + t("pICMS", dec(icms.pICMS, 2)) + t("vICMS", dec(icms.vICMS))));
    default:
      throw new Error(`Item ${nItem}: grupo de ICMS ${icms.grupo} ainda não suportado pelo gerador.`);
  }
}

function grupoPisCofins(tipo, d, nItem) {
  // tipo: "PIS" | "COFINS"
  if (d === null) return ""; // regime normal com a CBS em cobrança: sem PIS e COFINS (Q01-20/S01-20 dispensam a partir de 2027)
  exigir(d && d.grupo, `Item ${nItem}: grupo de ${tipo} não informado.`);
  const sufixo = d.grupo.replace(tipo, ""); // Aliq | NT | Outr
  const pTag = tipo === "PIS" ? "pPIS" : "pCOFINS";
  const vTag = tipo === "PIS" ? "vPIS" : "vCOFINS";
  switch (sufixo) {
    case "Aliq":
      exigir(["01", "02"].includes(String(d.CST)), `Item ${nItem}: CST ${d.CST} não pertence a ${d.grupo}.`);
      return g(tipo, g(d.grupo, t("CST", d.CST) + t("vBC", dec(d.vBC)) + t(pTag, dec(d.p, 2)) + t(vTag, dec(d.v))));
    case "NT":
      exigir(["04", "05", "06", "07", "08", "09"].includes(String(d.CST)), `Item ${nItem}: CST ${d.CST} não pertence a ${d.grupo}.`);
      return g(tipo, g(d.grupo, t("CST", d.CST)));
    case "Outr":
      exigir(/^(49|5[0-6]|6[0-7]|7[0-5]|98|99)$/.test(String(d.CST)), `Item ${nItem}: CST ${d.CST} não pertence a ${d.grupo}.`);
      return g(tipo, g(d.grupo, t("CST", d.CST) + t("vBC", dec(d.vBC ?? 0)) + t(pTag, dec(d.p ?? 0, 2)) + t(vTag, dec(d.v ?? 0))));
    default:
      throw new Error(`Item ${nItem}: grupo ${d.grupo} ainda não suportado pelo gerador.`);
  }
}

function grupoIbsCbs(x, nItem) {
  if (!x) return "";
  exigir(/^\d{3}$/.test(String(x.CST)), `Item ${nItem}: CST de IBS/CBS deve ter 3 dígitos.`);
  exigir(/^\d{6}$/.test(String(x.cClassTrib)), `Item ${nItem}: cClassTrib deve ter 6 dígitos.`);
  // Simples Nacional sem regime regular (NT 2026.005): CRT 1 leva só o gTribSN, com IBS e CBS; CRT 2, o gIBSCBS e o gTribSN só com a CBS.
  const s = x.sn;
  const grupoSn = s ? g("gTribSN",
    (s.vIBSSN === undefined ? "" : g("gIBSSN", t("pIBSSN", dec(s.pIBSSN, 4)) + t("vIBSSN", dec(s.vIBSSN)))) +
    g("gCBSSN", t("pCBSSN", dec(s.pCBSSN, 4)) + t("vCBSSN", dec(s.vCBSSN)))) : "";
  const cabeca = t("CST", x.CST) + t("cClassTrib", x.cClassTrib);
  if (x.vBC === undefined) return g("IBSCBS", cabeca + grupoSn); // sem valores: Simples (CRT 1), imunidade e não incidência
  const reducao = (efetiva) => (x.pRedAliq === undefined ? "" : g("gRed", t("pRedAliq", dec(x.pRedAliq, 4)) + t("pAliqEfet", dec(efetiva, 4))));
  const vIBS = Number(x.vIBSUF || 0) + Number(x.vIBSMun || 0);
  const corpo = t("vBC", dec(x.vBC)) +
    g("gIBSUF", t("pIBSUF", dec(x.pIBSUF, 2)) + reducao(x.pEfetIBSUF) + t("vIBSUF", dec(x.vIBSUF))) +
    g("gIBSMun", t("pIBSMun", dec(x.pIBSMun, 2)) + reducao(x.pEfetIBSMun) + t("vIBSMun", dec(x.vIBSMun))) +
    t("vIBS", dec(vIBS)) +
    g("gCBS", t("pCBS", dec(x.pCBS, 2)) + reducao(x.pEfetCBS) + t("vCBS", dec(x.vCBS)));
  return g("IBSCBS", cabeca + g("gIBSCBS", corpo) + grupoSn);
}

// ── Documento ──────────────────────────────────────────────
// Em HOMOLOGAÇÃO (tpAmb=2) a SEFAZ obriga o 1º item a ter esta descrição (rejeição 373), pois a nota é apenas de teste.
export const XPROD_HOMOLOGACAO = ["NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO", "SEM VALOR FISCAL"].join(" - ");
// Em homologação, se a nota traz CPF/CNPJ do destinatário, a SEFAZ obriga este nome (rejeição 598), na NF-e e na NFC-e.
export const XNOME_DEST_HOMOLOGACAO = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";

/**
 * @param {object} d
 * @param {string} d.chave   44 posições (o Id é "NFe"+chave)
 * @param {object} d.ide     { cUF, cNF, natOp, mod, serie, nNF, dhEmi, tpAmb, cMunFG, cDV, tpEmis?, fuso?, indPres?, idDest?, indFinal?, finNFe?, verProc? }
 * @param {object} d.emit    { CNPJ|CPF, xNome, xFant?, IE, IM?, CNAE?(somente junto com IM), CRT, ender:{ xLgr, nro, xCpl?, xBairro, cMun, xMun, UF, CEP, fone? } }
 * @param {object} [d.dest]  { CPF|CNPJ, xNome?, ender?{xLgr,nro,xCpl,xBairro,cMun,xMun,UF,CEP,fone}, indIEDest?, IE? }
 * @param {object[]} d.itens [{ cProd, cEAN?, xProd, NCM, CEST?, CFOP, uCom, qCom, vUnCom, vProd, vFrete?, vDesc?, vOutro?, cBenef?, icms, pis, cofins, ibscbs? }]
 * @param {object} [d.transp]  { modFrete?, transporta?:{ CNPJ|CPF, xNome, IE?, xEnder?, xMun?, UF? } } — sem ele, modFrete 9
 * @param {object} [d.intermediador]  { CNPJ, idCadIntTran } — junto com ide.indIntermed = "1"
 * @param {object} d.pag     { detPag:[{ tPag, vPag, indPag?, xPag?, card?:{ tpIntegra, CNPJ?, tBand?, cAut? } }], vTroco? }
 * @param {object} [d.infAdic]  { infCpl? }
 * @param {object} [d.respTec]  { CNPJ, xContato, email, fone }
 * @param {boolean} [d.valorFinal]  informa os campos de valor final (NT 2026.012); só para regime em que o preço já inclui IBS e CBS
 * @returns {{ xml: string, chave: string, totais: object, avisos: string[] }}
 */
export function montarXmlNFe(d = {}) {
  const avisos = [];
  const chave = String(d.chave ?? "");
  exigir(/^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$/.test(chave), "Chave de acesso fora do padrão do leiaute (44 posições).");
  const ide = d.ide || {};
  const mod = Number(ide.mod);
  exigir(mod === 55 || mod === 65, "Modelo deve ser 55 (NF-e) ou 65 (NFC-e).");
  exigir(/^[0-9]{8}$/.test(String(ide.cNF)), "cNF deve ter 8 dígitos.");
  exigir(/^[1-9][0-9]{0,8}$/.test(String(ide.nNF)), "Número da nota inválido.");
  exigir(/^(0|[1-9][0-9]{0,2})$/.test(String(ide.serie)), "Série inválida.");
  exigir(/^[0-9]{7}$/.test(String(ide.cMunFG)), "Código IBGE do município (cMunFG) inválido.");
  exigir([1, 2].includes(Number(ide.tpAmb)), "Ambiente (tpAmb) deve ser 1 ou 2.");
  const itens = Array.isArray(d.itens) ? d.itens : [];
  exigir(itens.length > 0 && itens.length <= 990, "A nota precisa de 1 a 990 itens.");

  // Contingência (tpEmis ≠ 1): dhCont + xJust obrigatórios (MOC 7.0 Anexo IV; XSD: xJust 15–256).
  const tpEmis = Number(ide.tpEmis ?? 1);
  exigir([1, 2, 3, 4, 5, 6, 7, 9].includes(tpEmis), "Forma de emissão (tpEmis) inválida.");
  exigir(chave[34] === String(tpEmis), "A forma de emissão (tpEmis) não bate com a chave de acesso.");
  let contingenciaIde = "";
  if (tpEmis !== 1) {
    const just = String(ide.xJust ?? "").trim();
    exigir(just.length >= 15 && just.length <= 256, "Justificativa da contingência deve ter de 15 a 256 caracteres.");
    contingenciaIde = t("dhCont", dataHoraFiscal(ide.dhCont, ide.fuso)) + t("xJust", just, { texto: true });
  }
  const ideXml = g("ide",
    t("cUF", ide.cUF) + t("cNF", ide.cNF) + t("natOp", ide.natOp, { texto: true }) + t("mod", mod) +
    t("serie", ide.serie) + t("nNF", ide.nNF) + t("dhEmi", dataHoraFiscal(ide.dhEmi, ide.fuso)) +
    t("tpNF", "1") + t("idDest", ide.idDest ?? "1") + t("cMunFG", ide.cMunFG) +
    t("tpImp", mod === 65 ? "4" : "1") + t("tpEmis", ide.tpEmis ?? "1") + t("cDV", ide.cDV ?? chave.slice(-1)) +
    t("tpAmb", ide.tpAmb) + t("finNFe", ide.finNFe ?? "1") + t("indFinal", ide.indFinal ?? "1") +
    t("indPres", ide.indPres ?? "1") + t("indIntermed", ide.indIntermed) + t("procEmi", "0") + t("verProc", ide.verProc ?? "PedidoPrime 1.0", { texto: true }) +
    contingenciaIde);

  // Emitente
  const e = d.emit || {};
  const en = e.ender || {};
  exigir(e.CNPJ || e.CPF, "Emitente sem CNPJ/CPF.");
  exigir(["1", "2", "3", "4"].includes(String(e.CRT)), "CRT do emitente inválido.");
  exigir(/^[0-9]{8}$/.test(somenteDig(en.CEP)), "CEP do emitente inválido.");
  const emitXml = g("emit",
    (e.CNPJ ? t("CNPJ", e.CNPJ) : t("CPF", e.CPF)) + tTexto60("xNome", e.xNome) + tTexto60("xFant", e.xFant) +
    grupoEndereco("enderEmit", en) +
    // No leiaute (XSD), IM e CNAE compõem um único grupo, e a SEFAZ rejeita CNAE sem IM
    // ("Element CNAE: This element is not expected"), o que já ocorreu em produção e em HML
    // com lojas que têm só o CNAE cadastrado, sem Inscrição Municipal. Por isso o CNAE
    // só é emitido quando a IM também é.
    t("IE", e.IE) +
    t("IM", e.IM) +
    (e.IM ? t("CNAE", e.CNAE) : "") +
    t("CRT", e.CRT));

  // Destinatário (opcional na NFC-e)
  let destXml = "";
  if (d.dest && (d.dest.CPF || d.dest.CNPJ)) {
    const ds = d.dest;
    // NF-e (55): nome e endereço obrigatórios (MOC 7.0 Anexo I, rejeição 726).
    if (mod === 55) exigir(ds.xNome && ds.ender, "NF-e (55) exige nome e endereço do destinatário.");
    const de = ds.ender;
    const enderDest = de ? grupoEndereco("enderDest", de) : "";
    const nomeDest = Number(ide.tpAmb) === 2 ? XNOME_DEST_HOMOLOGACAO : ds.xNome;
    destXml = g("dest", (ds.CNPJ ? t("CNPJ", ds.CNPJ) : t("CPF", somenteDig(ds.CPF))) + tTexto60("xNome", nomeDest) + enderDest +
      t("indIEDest", ds.indIEDest ?? "9") + t("IE", ds.IE ? somenteDig(ds.IE) : ""));
  } else if (mod === 55) {
    throw new Error("NF-e (55) exige destinatário.");
  }

  // Itens + totais
  const tot = { vBC: 0, vICMS: 0, vProd: 0, vFrete: 0, vDesc: 0, vOutro: 0, vPIS: 0, vCOFINS: 0, vBCIBSCBS: 0, vIBSUF: 0, vIBSMun: 0, vCBS: 0, vTotTrib: 0 };
  let temIbsCbs = false;
  // A nota com IBS/CBS leva o total do item (vItem) e da nota (vNFTot), NT 2025.002 (rejeições 1004 e 1094). O que é "por fora"
  // (gIBSCBS, a partir do início da cobrança) soma aqui; o IBS e a CBS do Simples (gTribSN) já estão no preço e não somam.
  const comTotalDoItem = itens.some((it) => it.ibscbs);
  let vNFTotC = 0;
  const final = { vProd: 0, vDesc: 0, vOutro: 0 };
  const fim = (nome, valor) => (d.valorFinal === true ? t(nome, dec(valor)) : "");
  const totSn = { tem: false, vIBSSN: 0, vCBSSN: 0 };
  let temTotTribGeral = false;
  const detXml = itens.map((it, i) => {
    const n = i + 1;
    exigir(/^[0-9]{2}$|^[0-9]{8}$/.test(String(it.NCM)), `Item ${n}: NCM inválido (8 dígitos).`);
    exigir(/^[123567][0-9]{3}$/.test(String(it.CFOP)), `Item ${n}: CFOP inválido.`);
    const temDescricao = descricaoProdutoFiscal(it.xProd) !== "";
    exigir(temDescricao, `Item ${n}: descrição vazia.`);
    const vProd = Number(it.vProd);
    exigir(vProd > 0, `Item ${n}: valor do produto deve ser maior que zero.`);
    const qCom = dec(it.qCom, 4);
    const vUn = decUnit(it.vUnCom);
    const cEAN = it.cEAN || "SEM GTIN";
    const descricao = i === 0 && Number(ide.tpAmb) === 2 ? XPROD_HOMOLOGACAO : it.xProd; // 1º item em homologação: texto oficial de teste
    const prod = t("cProd", it.cProd, { texto: true }) + t("cEAN", cEAN) + t("xProd", descricao, { texto: true, max: XPROD_MAX }) + t("NCM", it.NCM) +
      t("CEST", it.CEST) + t("cBenef", it.cBenef) + t("CFOP", it.CFOP) + t("uCom", it.uCom, { texto: true }) + t("qCom", qCom) + t("vUnCom", vUn) +
      t("vProd", dec(vProd)) + (d.valorFinal === true ? t("vUnComFinal", vUn) : "") + fim("vProdFinal", vProd) + t("cEANTrib", it.cEANTrib || cEAN) + t("uTrib", it.uTrib || it.uCom, { texto: true }) +
      t("qTrib", dec(it.qTrib ?? it.qCom, 4)) + t("vUnTrib", decUnit(it.vUnTrib ?? it.vUnCom)) +
      (Number(it.vFrete) > 0 ? t("vFrete", dec(it.vFrete)) : "") +
      (Number(it.vDesc) > 0 ? t("vDesc", dec(it.vDesc)) + fim("vDescLiq", it.vDesc) + fim("vDescFinal", it.vDesc) : "") +
      (Number(it.vOutro) > 0 ? t("vOutro", dec(it.vOutro)) + fim("vOutroLiq", it.vOutro) + fim("vOutroFinal", it.vOutro) : "") +
      t("indTot", "1") + t("cAtivSN", it.cAtivSN);
    const temTotTrib = it.vTotTrib != null && it.vTotTrib !== "";
    if (temTotTrib) exigir(Number(it.vTotTrib) >= 0, `Item ${n}: valor aproximado dos tributos inválido.`);
    const imposto = (temTotTrib ? t("vTotTrib", dec(it.vTotTrib)) : "") + g("ICMS", grupoIcms(it.icms, n)) + grupoPisCofins("PIS", it.pis, n) + grupoPisCofins("COFINS", it.cofins, n) + grupoIbsCbs(it.ibscbs, n);
    tot.vProd += vProd; tot.vFrete += Number(it.vFrete || 0); tot.vDesc += Number(it.vDesc || 0); tot.vOutro += Number(it.vOutro || 0);
    final.vProd += Math.round(vProd * 100); final.vDesc += Math.round(Number(it.vDesc || 0) * 100); final.vOutro += Math.round(Number(it.vOutro || 0) * 100);
    const vItemC = Math.round(vProd * 100) - Math.round(Number(it.vDesc || 0) * 100) + Math.round(Number(it.vFrete || 0) * 100) + Math.round(Number(it.vOutro || 0) * 100) + Math.round(Number(it.ibscbs?.porFora || 0) * 100);
    vNFTotC += vItemC;
    if (temTotTrib) { tot.vTotTrib += Number(it.vTotTrib); temTotTribGeral = true; }
    if (it.icms?.vICMS !== undefined) { // só os grupos com ICMS próprio
      tot.vBC += Number(it.icms.vBC || 0); tot.vICMS += Number(it.icms.vICMS || 0); }
    if (it.pis?.v) tot.vPIS += Number(it.pis.v);
    if (it.cofins?.v) tot.vCOFINS += Number(it.cofins.v);
    if (it.ibscbs) {
      temIbsCbs = true;
      if (it.ibscbs.sn) {
        totSn.tem = true; totSn.vIBSSN += Number(it.ibscbs.sn.vIBSSN || 0); totSn.vCBSSN += Number(it.ibscbs.sn.vCBSSN || 0);
      }
      if (it.ibscbs.vBC !== undefined) {
        tot.vBCIBSCBS += Number(it.ibscbs.vBC || 0); tot.vIBSUF += Number(it.ibscbs.vIBSUF || 0);
        tot.vIBSMun += Number(it.ibscbs.vIBSMun || 0); tot.vCBS += Number(it.ibscbs.vCBS || 0);
      }
    }
    return g("det", g("prod", prod) + g("imposto", imposto) + (comTotalDoItem ? t("vItem", dec(vItemC / 100)) : ""), ` nItem="${n}"`);
  }).join("");
  if (!temIbsCbs) avisos.push("Grupo IBS/CBS (Reforma Tributária) não informado nos itens: conferir a obrigatoriedade para o regime da loja (NT 2025.002 e NT 2026.005).");

  const vNF = Math.round((tot.vProd - tot.vDesc + tot.vFrete + tot.vOutro) * 100) / 100;
  exigir(vNF > 0, "Valor total da nota deve ser maior que zero.");
  const icmsTot = g("ICMSTot",
    t("vBC", dec(tot.vBC)) + t("vICMS", dec(tot.vICMS)) + t("vICMSDeson", "0.00") + t("vFCP", "0.00") + t("vBCST", "0.00") +
    t("vST", "0.00") + t("vFCPST", "0.00") + t("vFCPSTRet", "0.00") + t("vProd", dec(tot.vProd)) + t("vFrete", dec(tot.vFrete)) +
    t("vSeg", "0.00") + t("vDesc", dec(tot.vDesc)) + t("vII", "0.00") + t("vIPI", "0.00") + t("vIPIDevol", "0.00") +
    t("vPIS", dec(tot.vPIS)) + t("vCOFINS", dec(tot.vCOFINS)) + t("vOutro", dec(tot.vOutro)) + t("vNF", dec(vNF)) + (temTotTribGeral ? t("vTotTrib", dec(tot.vTotTrib)) : ""));
  const ibsTot = temIbsCbs ? g("IBSCBSTot",
    t("vBCIBSCBS", dec(tot.vBCIBSCBS)) +
    (tot.vIBSUF + tot.vIBSMun > 0 ? g("gIBS", g("gIBSUF", t("vDif", "0.00") + t("vDevTrib", "0.00") + t("vIBSUF", dec(tot.vIBSUF))) +
      g("gIBSMun", t("vDif", "0.00") + t("vDevTrib", "0.00") + t("vIBSMun", dec(tot.vIBSMun))) +
      t("vIBS", dec(tot.vIBSUF + tot.vIBSMun)) + t("vCredPres", "0.00") + t("vCredPresCondSus", "0.00")) : "") +
    (tot.vCBS > 0 ? g("gCBS", t("vDif", "0.00") + t("vDevTrib", "0.00") + t("vCBS", dec(tot.vCBS)) + t("vCredPres", "0.00") + t("vCredPresCondSus", "0.00")) : "") +
    (totSn.tem ? g("gTribSN", t("vIBSSN", dec(totSn.vIBSSN)) + t("vCBSSN", dec(totSn.vCBSSN))) : "")) : "";
  // Totais do valor final (W01b a W01j): antes do ICMSTot, só os que algum item informou.
  const totaisFinais = fim("vProdFinalTot", final.vProd / 100) +
    (final.vDesc > 0 ? fim("vDescLiqTot", final.vDesc / 100) + fim("vDescFinalTot", final.vDesc / 100) : "") +
    (final.vOutro > 0 ? fim("vOutroLiqTot", final.vOutro / 100) + fim("vOutroFinalTot", final.vOutro / 100) : "");
  const totalXml = g("total", totaisFinais + icmsTot + ibsTot + (comTotalDoItem ? t("vNFTot", dec(vNFTotC / 100)) : ""));

  // Pagamento
  const detPag = d.pag?.detPag || [];
  exigir(detPag.length > 0 && detPag.length <= 100, "Informe de 1 a 100 formas de pagamento.");
  let vPagTot = 0;
  const pagXml = detPag.map((p, i) => {
    exigir(/^[0-9]{2}$/.test(String(p.tPag)), `Pagamento ${i + 1}: tPag deve ter 2 dígitos (código da tabela oficial).`);
    vPagTot += Number(p.vPag);
    const card = p.card ? g("card", t("tpIntegra", p.card.tpIntegra) + t("CNPJ", p.card.CNPJ) + t("tBand", p.card.tBand) + t("cAut", p.card.cAut, { texto: true })) : "";
    return g("detPag", t("indPag", p.indPag) + t("tPag", p.tPag) + t("xPag", p.xPag, { texto: true }) + t("vPag", dec(p.vPag)) + card);
  }).join("");
  vPagTot = Math.round(vPagTot * 100) / 100;
  const cobrado = comTotalDoItem ? vNFTotC / 100 : vNF; // com vNFTot, a SEFAZ confere pagamento e troco contra ele (YA03-10, YA03-20, YA09-10)
  exigir(vPagTot >= cobrado, `Soma do pagamento (${dec(vPagTot)}) menor que o valor da nota (${dec(cobrado)}).`);
  const troco = d.pag?.vTroco != null ? Number(d.pag.vTroco) : Math.round((vPagTot - cobrado) * 100) / 100;
  const pagCompleto = g("pag", pagXml + (troco > 0 ? t("vTroco", dec(troco)) : ""));

  const infAdic = d.infAdic?.infCpl ? g("infAdic", t("infCpl", d.infAdic.infCpl, { texto: true })) : "";
  const rt = d.respTec;
  const respTec = rt ? g("infRespTec", t("CNPJ", rt.CNPJ) + t("xContato", rt.xContato, { texto: true }) + t("email", rt.email, { texto: true }) + t("fone", somenteDig(rt.fone))) : "";

  // Transporte: sem informação = "sem ocorrência" (9). Na NFC-e, outra modalidade ou transportador só na entrega (rejeições 753 e 754).
  const modFrete = String(d.transp?.modFrete ?? "9");
  const tr = d.transp?.transporta;
  const entregaDomicilio = mod === 65 && String(ide.indPres ?? "1") === "4";
  exigir(/^[012349]$/.test(modFrete), "Modalidade do frete inválida.");
  exigir(!(tot.vFrete > 0 && modFrete === "9"), "Nota com valor de frete não pode dizer que não houve transporte (modalidade 9).");
  if (mod === 65 && !entregaDomicilio) exigir(modFrete === "9" && !tr, "NFC-e sem entrega a domicílio não informa frete nem transportador.");
  if (entregaDomicilio) exigir(d.dest?.ender, "NFC-e de entrega a domicílio exige o cliente identificado com endereço.");
  const transporta = tr ? g("transporta", (tr.CNPJ ? t("CNPJ", tr.CNPJ) : t("CPF", tr.CPF)) + t("xNome", tr.xNome, { texto: true, max: 60 }) + t("IE", tr.IE) +
    t("xEnder", tr.xEnder, { texto: true, max: 60 }) + t("xMun", tr.xMun, { texto: true, max: 60 }) + t("UF", tr.UF)) : "";
  const transpXml = g("transp", t("modFrete", modFrete) + transporta);
  // Intermediador (marketplace): o indicador e o grupo andam juntos.
  const im = d.intermediador;
  exigir((String(ide.indIntermed ?? "0") === "1") === !!im, "Venda por intermediador exige o indicador 1 e o CNPJ do intermediador (os dois juntos).");
  const intermedXml = im ? g("infIntermed", t("CNPJ", im.CNPJ) + t("idCadIntTran", im.idCadIntTran, { texto: true, max: 60 })) : "";

  const infNFe = ideXml + emitXml + destXml + detXml + totalXml + transpXml + pagCompleto + intermedXml + infAdic + respTec;
  // Atributos em ordem canônica (C14N ordena por nome: Id antes de versao).
  const xml = `<NFe xmlns="${LEIAUTE.namespace}"><infNFe Id="NFe${chave}" versao="${LEIAUTE.versao}">${infNFe}</infNFe></NFe>`;
  return { xml, chave, totais: { vProd: tot.vProd, vDesc: tot.vDesc, vFrete: tot.vFrete, vOutro: tot.vOutro, vNF, vNFTot: cobrado, vPag: vPagTot, vTroco: troco }, avisos };
}
