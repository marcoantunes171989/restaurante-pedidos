// Validação anterior à emissão de NFC-e (65) e NF-e (55).
//
// O sistema confere por conta própria o que a SEFAZ conferiria. Havendo erro, a nota
// nem chega a ser montada, nenhum número é consumido e a tela informa o que corrigir
// e onde, em vez de a SEFAZ rejeitar a nota depois.
//
// São funções puras, sem rede, usadas pelo caixa, pelo servidor de emissão e pelo
// Painel Fiscal. Cada problema tem o formato { codigo, msg, onde }, em que `onde`
// indica a tela de correção.

import { normalizarDocumentoFiscal, validarDocumentoFiscal, pendenciasEmitenteNfce, ufValida, codigoUf, cepValido, codigoMunicipioIbgeValido, inscricaoEstadualValida, ieSpConfere, normalizarInscricaoEstadual } from "../emitenteFiscalService.js";
import { descricaoProdutoFiscal as descricaoDoProduto } from "./nfeXml.js";
import { aplicaIbsCbsSn, pendenciasIbsCbsSn, problemasIbsCbsDosItens } from "./ibsCbsSimples.js";
import { problemaCfopNfce } from "./cfopNfce.js";
import { problemasDoIcmsNormal } from "./icmsRegimeNormal.js";
import { normalizarEntregaNfce, transporteDaEntrega, intermediadorDaEntrega } from "./entregaNfce.js";

// ─── Constantes ──────────────────────────────────────────────

const MODELO_NFE = 55;
const MODELO_NFCE = 65;
const CRT_MEI = "4";
/** CRT do Simples Nacional (1 e 2) e do MEI (4): usam CSOSN, igual ao gerador do XML. */
const CRTS_SIMPLES = ["1", CRT_MEI]; // usam CSOSN; o excesso de sublimite (CRT 2) usa CST, como o regime normal

const ONDE_EMPRESA = "Parâmetros › Dados da Empresa";
const ONDE_PRODUTO = "Parâmetros › Tributação › Produtos";
const ONDE_CERTIFICADO = "Parâmetros › Emissão › Certificado";
const ONDE_CSC = "Parâmetros › Emissão › CSC da NFC-e";
const ONDE_ENTREGA = "Parâmetros › Emissão › Entrega a domicílio";
const ONDE_IBSCBS = "Parâmetros › Emissão › IBS/CBS do Simples";
const ONDE_CAIXA = "Caixa";

const CSOSN_VALIDOS = new Set([
  "101", "102", "103",
  "201", "202", "203",
  "300", "400", "500", "900",
]);
const CST_ICMS_VALIDOS = new Set([
  "00", "10", "20", "30", "40", "41",
  "50", "51", "60", "70", "90",
]);
const CST_PIS_COFINS_VALIDOS = new Set([
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "49",
  "50", "51", "52", "53", "54", "55", "56", "60", "61", "62", "63", "64", "65", "66", "67",
  "70", "71", "72", "73", "74", "75", "98", "99",
]);

const somenteDigitos = (valor) => String(valor ?? "").replace(/\D/g, "");
const ehModelo = (modelo, esperado) => Number(modelo) === esperado;
const CFOP_QUATRO_DIGITOS = /^[1-7]\d{3}$/;

// ─── Empresa (emitente) ──────────────────────────────────────

/** Pendências que não impedem a emissão: a série da NFC-e e, sem CNPJ à mão, o próprio CNPJ/CPF. */
function pendenciasRelevantes(emitente, documento, confereDocumento) {
  return pendenciasEmitenteNfce(emitente, documento).filter((pendencia) => pendencia !== "Série NFC-e" && (confereDocumento || pendencia !== "CNPJ/CPF"));
}

/** Inscrição Estadual: formato do leiaute e, em SP, os dois dígitos verificadores (rejeição 209: IE do emitente inválida). */
function problemasDaInscricaoEstadual(emitente, acrescentar) {
  const ieInformada = String(emitente.inscricaoEstadual ?? "").trim();
  if (!ieInformada) return;
  const ie = normalizarInscricaoEstadual(ieInformada);
  if (!inscricaoEstadualValida(ie)) {
    acrescentar("IE_FORMATO", "Inscrição Estadual fora do formato aceito (2 a 14 números, ou ISENTO).");
    return;
  }
  const ehSaoPaulo = String(emitente.uf || "").toUpperCase() === "SP";
  if (ehSaoPaulo && /^\d{12}$/.test(ie) && ieSpConfere(ie) === false) {
    acrescentar("IE_DV", "A Inscrição Estadual não passa na conferência dos dígitos de SP (a SEFAZ rejeita com 'IE do emitente inválida'). Confira o número no cartão de inscrição estadual.");
  }
}

/** Endereço coerente: UF válida, IBGE de 7 dígitos começando pelo código da UF, CEP de 8 dígitos. */
function problemasDoEnderecoDaEmpresa(emitente, acrescentar) {
  if (emitente.uf && !ufValida(emitente.uf)) acrescentar("UF_INVALIDA", "UF inválida.");
  const ibge = emitente.codigoMunicipioIbge;
  if (ibge && !codigoMunicipioIbgeValido(ibge)) {
    acrescentar("IBGE_FORMATO", "Código IBGE do município deve ter 7 números.");
  } else if (ibge && ufValida(emitente.uf) && !somenteDigitos(ibge).startsWith(codigoUf(emitente.uf))) {
    acrescentar("IBGE_UF", `O código IBGE do município (${somenteDigitos(ibge)}) não pertence à UF ${String(emitente.uf).toUpperCase()}: a SEFAZ rejeita.`);
  }
  if (emitente.cep && !cepValido(emitente.cep)) acrescentar("CEP_INVALIDO", "CEP deve ter 8 números.");
}

/** Confere os dados da empresa (emitente) que a SEFAZ verifica em toda nota.
 * @param {object} emitente  cadastro fiscal, no formato de dbParaEmitente
 * @param {string} documento CNPJ da loja, quando houver (o caixa pode não tê-lo)
 * @returns {{codigo:string,msg:string,onde:string}[]} */
export function problemasDaEmpresa(
  emitente,
  documento = "",
  { confereDocumento = true } = {},
) {
  const empresa = emitente || {};
  const problemas = [];
  const acrescentar = (codigo, msg) => problemas.push({ codigo, msg, onde: ONDE_EMPRESA });

  for (const pendencia of pendenciasRelevantes(empresa, documento, confereDocumento)) {
    acrescentar(`FALTA_${pendencia}`, `Falta preencher: ${pendencia}.`);
  }

  // Dígitos verificadores do CNPJ (rejeição 207 da SEFAZ).
  const documentoDaLoja = normalizarDocumentoFiscal(documento);
  if (documentoDaLoja) {
    const resultado = validarDocumentoFiscal(documento);
    if (!resultado.valido || resultado.tipo === "cpf") {
      acrescentar("CNPJ_INVALIDO", `CNPJ da empresa inválido (${resultado.motivo}) Corrija em Dados da Empresa.`);
    }
  }

  problemasDaInscricaoEstadual(empresa, acrescentar);
  problemasDoEnderecoDaEmpresa(empresa, acrescentar);
  if (empresa.razaoSocial && String(empresa.razaoSocial).trim().length < 2) acrescentar("RAZAO_CURTA", "Razão Social muito curta (mínimo 2 letras).");
  return problemas;
}

// ─── Certificado A1 e CSC ────────────────────────────────────

function mensagemSemCsc(ambiente) {
  const nomeAmbiente = ambiente === "producao" ? "produção" : "homologação";
  return `Cadastre o CSC da NFC-e (${nomeAmbiente}): o QR Code normal (versão 3) não usa CSC, mas ele é exigido no QR Code da contingência off-line (versão 2).`;
}

/** Confere o certificado A1 e o CSC da NFC-e. `credenciais` é um resumo sem segredos, com
 * tipo, validadeFim, documentoTitular e ambiente. Só avalia o que foi informado: sem a
 * lista, nenhum problema é inventado. */
export function problemasDoCertificado({
  credenciais = null,
  documento = "",
  modelo = MODELO_NFCE,
  ambiente = "homologacao",
  agora = new Date(),
} = {}) {
  if (Array.isArray(credenciais) === false) return [];
  const problemas = [];
  const certificado = credenciais.find((c) => c.tipo === "certificado_a1");
  if (!certificado) return [{ codigo: "SEM_CERTIFICADO", msg: "Cadastre o certificado digital A1 da empresa.", onde: ONDE_CERTIFICADO }];

  if (certificado.validadeFim && new Date(certificado.validadeFim) < agora) {
    problemas.push({ codigo: "CERT_VENCIDO", msg: "O certificado digital A1 está vencido. Envie um novo.", onde: ONDE_CERTIFICADO });
  }

  // A SEFAZ compara a raiz do CNPJ (os 8 primeiros dígitos) do certificado com a do emitente
  // (rejeições 213 e 280).
  const titular = normalizarDocumentoFiscal(certificado.documentoTitular);
  const cnpjDaEmpresa = normalizarDocumentoFiscal(documento);
  const raizDoCnpj = (numero) => numero.slice(0, 8);
  if (titular && cnpjDaEmpresa && raizDoCnpj(titular) !== raizDoCnpj(cnpjDaEmpresa)) {
    problemas.push({ codigo: "CERT_OUTRO_CNPJ", msg: "O certificado digital pertence a outro CNPJ (a raiz do CNPJ do certificado não bate com a da empresa).", onde: ONDE_CERTIFICADO });
  }

  const temCscDoAmbiente = credenciais.some((c) => c.tipo === "csc" && c.ambiente === ambiente && c.cadastrado !== false);
  if (ehModelo(modelo, MODELO_NFCE) && !temCscDoAmbiente) {
    problemas.push({ codigo: "SEM_CSC", msg: mensagemSemCsc(ambiente), onde: ONDE_CSC });
  }
  return problemas;
}

// ─── MEI (CRT 4): NT 2024.001 (validações em produção desde 01/04/2025) ───
// CSOSN (rejeição 782): NFC-e só 102 e 300; NF-e 102, 300, 400 e 900.
// CFOP (rejeição 337): nas vendas do caixa, 5102 (6102 na NF-e para outro estado); a lista ampla abaixo (devolução,
// remessa, comércio exterior, imobilizado) só vale para a NF-e com CSOSN 900.

const CFOP_MEI_NFE_COM_CSOSN_900 = new Set([
  "1202", "1904", "2202", "2904", "5102", "5202", "5904", "6102", "6202", "6904",
  "1501", "1503", "1504", "1505", "1506", "1553", "2501", "2503", "2504", "2505", "2506", "2553",
  "5501", "5502", "5504", "5505", "5551", "5933", "6501", "6502", "6504", "6505", "6551", "6933",
]);

export function csosnPermitidosMei(modelo) {
  return ehModelo(modelo, MODELO_NFE) ? ["102", "300", "400", "900"] : ["102", "300"];
}

export function cfopPermitidoMei(cfop, { modelo = MODELO_NFCE, csosn = "" } = {}) {
  const codigo = String(cfop ?? "").trim();
  if (!ehModelo(modelo, MODELO_NFE)) return codigo === "5102";
  if (String(csosn).trim() === "900") return CFOP_MEI_NFE_COM_CSOSN_900.has(codigo);
  return codigo === "5102" || codigo === "6102";
}

// ─── Limites da NFC-e (Ajuste SINIEF 19/16, cláusula quarta). A UF pode reduzi-los. ───

export const NFCE_VALOR_EXIGE_IDENTIFICACAO = 10000;
export const NFCE_VALOR_VEDADO = 200000;

// ─── Itens da venda ──────────────────────────────────────────

/** Regras próprias do MEI para um item: CFOP e CSOSN por modelo. Barra ANTES de reservar número. */
function problemasMeiDoItem(item, cfop, modelo, acrescentar) {
  const sigla = ehModelo(modelo, MODELO_NFE) ? "NF-e" : "NFC-e";
  const csosn = String(item?.fiscal?.csosn ?? "").trim();
  if (CFOP_QUATRO_DIGITOS.test(cfop) && !cfopPermitidoMei(cfop, { modelo, csosn })) {
    acrescentar("CFOP_MEI", `CFOP ${cfop} não é aceito para MEI na ${sigla}: use 5102 (a SEFAZ rejeitaria com 337).`);
  }
  const aceitos = csosnPermitidosMei(modelo);
  if (CSOSN_VALIDOS.has(csosn) && !aceitos.includes(csosn)) {
    acrescentar("CSOSN_MEI", `CSOSN ${csosn} não vale para MEI na ${sigla}: use 102 (tributada sem crédito) ou outro aceito (${aceitos.join(", ")}). A SEFAZ rejeitaria com 782.`);
  }
}

/**
 * Códigos válidos na lei, mas que o emissor ainda não monta (ver nfeDaVenda.js). Barra ANTES de reservar número: sem isto,
 * a recusa só aparecia no servidor, com o número já reservado. Ao ensinar um código novo ao emissor, tirar daqui.
 */
function problemaDeCsosnNaoSuportado(fiscal) {
  const csosn = String(fiscal.csosn ?? "").trim();
  if (["201", "202", "203"].includes(csosn)) {
    return `CSOSN ${csosn} (substituição tributária cobrada na nota) ainda não é emitido pelo sistema. Se a mercadoria já veio com o imposto pago por ST, o contador deve indicar o CSOSN 500.`;
  }
  if (csosn === "900" && fiscal.icmsSt) return "CSOSN 900 com substituição tributária ainda não é emitido pelo sistema. Fale com o contador.";
  return null;
}

/** Imposto do item: CSOSN para o Simples/MEI, CST de ICMS para os demais regimes; depois PIS, COFINS e CEST. */
function problemasDeImpostoDoItem(fiscal, { simples, mei, modelo, uf }, acrescentar) {
  if (simples) {
    if (!CSOSN_VALIDOS.has(String(fiscal.csosn ?? "").trim())) {
      acrescentar("CSOSN", `CSOSN ${fiscal.csosn || "(vazio)"} inválido para empresa do Simples Nacional (aceitos: ${[...CSOSN_VALIDOS].join(", ")}).`);
    }
  } else if (!CST_ICMS_VALIDOS.has(String(fiscal.cstIcms ?? "").trim())) {
    acrescentar("CST_ICMS", `CST de ICMS "${fiscal.cstIcms || ""}" inválido.`);
  } else {
    problemasDoIcmsNormal(fiscal, { modelo, uf }).forEach((p) => acrescentar(p.codigo, p.msg));
  }
  // Crédito do Simples é para quem compra com CNPJ: a NFC-e não aceita o 101 (rejeição 383). Na NF-e continua valendo.
  if (simples && !mei && ehModelo(modelo, MODELO_NFCE) && String(fiscal.csosn ?? "").trim() === "101") {
    acrescentar("CSOSN_NFCE", "CSOSN 101 (com crédito do Simples) não é aceito na NFC-e, só na NF-e: para o cupom, use o CSOSN 102. A SEFAZ rejeitaria com 383.");
  }
  // O MEI tem regra própria, mais estreita (problemasMeiDoItem).
  const cfopErrado = simples && !mei && ehModelo(modelo, MODELO_NFCE) ? problemaCfopNfce({ cfop: fiscal.cfop, codigo: fiscal.csosn, uf }) : "";
  if (cfopErrado) acrescentar("CFOP_CSOSN", cfopErrado);
  const naoSuportado = simples ? problemaDeCsosnNaoSuportado(fiscal) : null;
  if (naoSuportado) acrescentar("ICMS_NAO_SUPORTADO", naoSuportado);
  // Regra N23-10 (rejeição 806): a fonte consultada só a confirma para o modelo 55; na NFC-e não barra.
  if (ehModelo(modelo, MODELO_NFE) && simples && String(fiscal.csosn ?? "").trim() === "500" && !somenteDigitos(fiscal.cest)) {
    acrescentar("CEST_FALTA", "CSOSN 500 (imposto já pago por substituição tributária) exige o CEST do produto na NF-e: a SEFAZ rejeitaria com 806.");
  }
  if (!CST_PIS_COFINS_VALIDOS.has(String(fiscal.cstPis ?? "").trim())) acrescentar("CST_PIS", `CST do PIS "${fiscal.cstPis || ""}" inválido ou não informado.`);
  if (!CST_PIS_COFINS_VALIDOS.has(String(fiscal.cstCofins ?? "").trim())) acrescentar("CST_COFINS", `CST da COFINS "${fiscal.cstCofins || ""}" inválido ou não informado.`);
  if (fiscal.cest && !/^\d{7}$/.test(somenteDigitos(fiscal.cest))) acrescentar("CEST", `CEST "${fiscal.cest}" inválido (7 números).`);
}

/** Confere os itens da venda: o que cada produto precisa ter para a nota sair correta.
 * @param {object[]} itens  venda.itens, com .nome, .fiscal, .valorBruto e .quantidade
 * @param {{crt?:string, modelo?:number, uf?:string}} contexto */
export function problemasDosItens(itens = [], { crt = "", modelo = MODELO_NFCE, uf = "" } = {}) {
  const problemas = [];
  const simples = CRTS_SIMPLES.includes(String(crt));
  for (const item of itens) {
    const fiscal = item?.fiscal || {};
    const nome = item?.nome || "Item";
    const acrescentar = (codigo, msg) => problemas.push({ codigo, msg: `${nome}: ${msg}`, onde: ONDE_PRODUTO, itemId: item?.produtoId ?? item?.seq });

    if (descricaoDoProduto(item?.nome) === "") acrescentar("DESCRICAO", "o nome não tem texto válido para a nota (use letras ou números).");
    if (!(Number(item?.quantidade) > 0)) acrescentar("QUANTIDADE", "quantidade deve ser maior que zero.");
    if (!(Number(item?.valorBruto) > 0)) acrescentar("VALOR", "valor deve ser maior que zero.");
    if (item?.gorjeta) continue; // tributação fixa do emissor (gorjeta.js), sem cadastro de produto
    if (!/^\d{8}$/.test(somenteDigitos(fiscal.ncm))) acrescentar("NCM", `NCM "${fiscal.ncm || ""}" inválido: precisa ter 8 números.`);

    const cfop = String(fiscal.cfop ?? "").trim();
    if (!CFOP_QUATRO_DIGITOS.test(cfop)) {
      acrescentar("CFOP", `CFOP "${cfop}" inválido (4 números).`);
    } else if (ehModelo(modelo, MODELO_NFCE) && !cfop.startsWith("5")) {
      acrescentar("CFOP_NFCE", `CFOP ${cfop} não serve para NFC-e (venda ao consumidor dentro do estado: 5.xxx).`);
    }
    if (String(crt) === CRT_MEI) problemasMeiDoItem(item, cfop, modelo, acrescentar);
    problemasDeImpostoDoItem(fiscal, { simples, mei: String(crt) === CRT_MEI, modelo, uf }, acrescentar);
  }
  return problemas;
}

// ─── Destinatário e venda ────────────────────────────────────

/** Destinatário com endereço: NF-e e NFC-e de entrega a domicílio. */
function problemasDoDestinatario(destinatario, acrescentar, { rotulo, quem }) {
  const dest = destinatario || {};
  const documento = validarDocumentoFiscal(dest.documento);
  if (!documento.valido) acrescentar("DEST_DOC", `${rotulo}: documento do ${quem} inválido (${documento.motivo})`);
  if (String(dest.nome ?? "").trim().length < 2) {
    acrescentar("DEST_NOME", `${rotulo}: informe o nome${rotulo === "NF-e" ? "/razão social" : ""} do ${quem}.`);
  }

  const ender = dest.ender || {};
  const camposDoEndereco = [["xLgr", "logradouro"], ["nro", "número"], ["xBairro", "bairro"], ["xMun", "município"]];
  for (const [campo, nomeDoCampo] of camposDoEndereco) {
    if (!String(ender[campo] ?? "").trim()) acrescentar("DEST_END", `${rotulo}: falta o ${nomeDoCampo} do ${quem}.`);
  }
  if (!ufValida(ender.UF)) acrescentar("DEST_UF", `${rotulo}: UF do ${quem} inválida.`);
  if (!cepValido(ender.CEP)) acrescentar("DEST_CEP", `${rotulo}: CEP do ${quem} deve ter 8 números.`);
  if (!codigoMunicipioIbgeValido(ender.cMun)) {
    acrescentar("DEST_IBGE", `${rotulo}: código IBGE do município do ${quem} deve ter 7 números.`);
  } else if (ufValida(ender.UF) && !somenteDigitos(ender.cMun).startsWith(codigoUf(ender.UF))) {
    acrescentar("DEST_IBGE_UF", `${rotulo}: o município do ${quem} não pertence à UF informada.`);
  }
}

/** Limites de valor da NFC-e: vedada a partir de R$ 200 mil; acima de R$ 10 mil exige identificar o consumidor. */
function problemasDeValorDaNfce(valorTotal, cpfConsumidor, acrescentar) {
  if (Number(valorTotal) >= NFCE_VALOR_VEDADO) {
    acrescentar("NFCE_VALOR_VEDADO", "NFC-e não pode ser emitida a partir de R$ 200.000,00: emita NF-e.");
  } else if (Number(valorTotal) >= NFCE_VALOR_EXIGE_IDENTIFICACAO && !String(cpfConsumidor || "").trim()) {
    acrescentar("NFCE_IDENTIFICAR", "NFC-e a partir de R$ 10.000,00 exige o CPF ou CNPJ do consumidor.");
  }
}

/** Confere os pagamentos e o destinatário.
 * @param {object} parametros { modelo, cpfConsumidor, destinatario, valorTotal, entrega } */
export function problemasDaVenda({
  modelo = MODELO_NFCE,
  cpfConsumidor = "",
  destinatario = null,
  valorTotal = 0,
  entrega = false,
} = {}) {
  const problemas = [];
  const acrescentar = (codigo, msg, onde = ONDE_CAIXA) => problemas.push({ codigo, msg, onde });
  const ehNfce = ehModelo(modelo, MODELO_NFCE);

  if (ehNfce) problemasDeValorDaNfce(valorTotal, cpfConsumidor, acrescentar);
  // O código fiscal das formas de pagamento já foi conferido na montagem da venda (venda.pendencias).
  if (ehNfce && cpfConsumidor) {
    const documento = validarDocumentoFiscal(cpfConsumidor);
    if (!documento.valido) acrescentar("CPF_CONSUMIDOR", `CPF/CNPJ do consumidor inválido (${documento.motivo})`);
  }
  if (ehNfce && entrega) problemasDoDestinatario(destinatario, acrescentar, { rotulo: "Entrega", quem: "cliente" });
  if (ehModelo(modelo, MODELO_NFE)) {
    problemasDoDestinatario(destinatario, acrescentar, { rotulo: "NF-e", quem: "destinatário" });
    const ie = String(destinatario?.ie ?? "").trim();
    if (ie && !inscricaoEstadualValida(normalizarInscricaoEstadual(ie))) {
      acrescentar("DEST_IE", "NF-e: Inscrição Estadual do destinatário fora do formato (números ou ISENTO).");
    }
  }
  return problemas;
}

// ─── Operação interestadual ──────────────────────────────────

/** As duas UFs só geram aviso quando ambas são válidas e diferentes. */
function ufsDiferentes(ufA, ufB) {
  const a = String(ufA || "").toUpperCase();
  const b = String(ufB || "").toUpperCase();
  if (!ufValida(a) || !ufValida(b) || a === b) return null;
  return { a, b };
}

/**
 * Escopo decidido pelo dono (2026-11-21): NF-e só para destinatário na UF do emitente. Precisa barrar ANTES de reservar o
 * número (e de fechar a venda): em SP número queimado não se recupera. UF ausente ou inválida é tratada por outras regras.
 * @returns {string|null} mensagem para a tela
 */
export function problemaNfeForaDaUf(ufDestinatario, ufEmitente) {
  const ufs = ufsDiferentes(ufDestinatario, ufEmitente);
  if (!ufs) return null;
  return `NF-e para ${ufs.a} (outro estado) não está habilitada: por ora a NF-e só é emitida para destinatário em ${ufs.b}. Fale com o contador antes de liberar operação interestadual.`;
}

/** NFC-e é operação interna: entrega para outro estado não pode sair em NFC-e. */
export function problemaEntregaForaDaUf(ufCliente, ufEmitente) {
  const ufs = ufsDiferentes(ufCliente, ufEmitente);
  if (!ufs) return null;
  return `Entrega em ${ufs.a} (outro estado) não pode sair em NFC-e: só há entrega dentro de ${ufs.b}.`;
}

// ─── Validação completa ──────────────────────────────────────

/** Problemas da NFC-e de entrega a domicílio: recurso ligado, mesma UF, transportador e marketplace completos. */
function problemasDaEntregaNfce({ destinatario, emitente, entregaNfce, entregaOpcoes }) {
  const problemas = [];
  if (!normalizarEntregaNfce(entregaNfce).ativo) {
    problemas.push({ codigo: "ENTREGA_DESLIGADA", msg: "A NFC-e de entrega a domicílio não está ligada para esta loja.", onde: ONDE_ENTREGA });
  }
  const foraDaUf = problemaEntregaForaDaUf(destinatario?.ender?.UF, emitente?.uf);
  if (foraDaUf) problemas.push({ codigo: "ENTREGA_FORA_UF", msg: foraDaUf, onde: ONDE_CAIXA });

  // Transportador terceiro e marketplace escolhidos na venda precisam estar completos no cadastro da loja.
  const transporte = transporteDaEntrega(entregaNfce, { documento: "", emitente: emitente || {}, quem: entregaOpcoes?.quem });
  if (transporte.erro) problemas.push({ codigo: "ENTREGA_TRANSPORTADOR", msg: transporte.erro, onde: ONDE_ENTREGA });
  const intermediador = intermediadorDaEntrega(entregaNfce, entregaOpcoes?.intermediador);
  if (intermediador?.erro) problemas.push({ codigo: "ENTREGA_MARKETPLACE", msg: intermediador.erro, onde: ONDE_ENTREGA });
  return problemas;
}

/** Remove problemas repetidos (mesmo código e mesma mensagem), mantendo a primeira ocorrência. */
function semRepetidos(problemas) {
  const vistos = new Set();
  return problemas.filter((problema) => {
    const chave = `${problema.codigo}|${problema.msg}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

/** Reúne todas as conferências e devolve { ok, problemas, texto }, sendo `texto` a mensagem
 * pronta para a tela. Sem `documento` (o caixa não conhece o CNPJ da loja; o servidor
 * confere de novo com ele) a conferência do CNPJ é ignorada. */
export function validarAntesDeEmitir({
  emitente,
  documento = "",
  confereDocumento = !!normalizarDocumentoFiscal(documento),
  modelo = MODELO_NFCE,
  ambiente = "homologacao",
  venda = null,
  destinatario = null,
  cpfConsumidor = "",
  credenciais = null,
  agora = new Date(),
  permitirInterestadual = false,
  ibsCbsSn = null,
  entrega = false,
  entregaNfce = null,
  entregaOpcoes = null,
} = {}) {
  const emEntrega = entrega === true && ehModelo(modelo, MODELO_NFCE);
  const problemasEntrega = emEntrega ? problemasDaEntregaNfce({ destinatario, emitente, entregaNfce, entregaOpcoes }) : [];

  // IBS/CBS do Simples ligado e incompleto: barra antes de reservar número.
  const ibsCbsAplica = aplicaIbsCbsSn({ config: ibsCbsSn, crt: emitente?.crt, ambiente, data: agora });
  const faltaIbsCbs = ibsCbsAplica ? pendenciasIbsCbsSn(ibsCbsSn, String(emitente?.crt), agora) : [];
  const itensIbsCbs = ibsCbsAplica && !faltaIbsCbs.length ? problemasIbsCbsDosItens(venda?.itens, ibsCbsSn, String(emitente?.crt)) : [];
  const nfeForaDaUf = ehModelo(modelo, MODELO_NFE) && !permitirInterestadual ? problemaNfeForaDaUf(destinatario?.ender?.UF, emitente?.uf) : null;

  const todos = [
    ...problemasDaEmpresa(
      emitente,
      documento,
      { confereDocumento },
    ),
    ...problemasDoCertificado({
      credenciais,
      documento,
      modelo,
      ambiente,
      agora,
    }),
    ...problemasDosItens(
      venda?.itens || [],
      { crt: emitente?.crt, modelo, uf: emitente?.uf },
    ),
    ...problemasDaVenda({
      modelo,
      cpfConsumidor,
      destinatario,
      valorTotal: venda?.totais?.vNF,
      entrega: emEntrega,
    }),
    ...(nfeForaDaUf ? [{ codigo: "DEST_FORA_UF", msg: nfeForaDaUf, onde: ONDE_CAIXA }] : []),
    ...problemasEntrega,
    ...(faltaIbsCbs.length ? [{ codigo: "IBSCBS_SN", msg: `IBS/CBS incompleto: falta ${faltaIbsCbs.join(", ")}.`, onde: ONDE_IBSCBS }] : []),
    ...itensIbsCbs.map((x) => ({ codigo: "IBSCBS_ITEM", msg: `${x.nome}: ${x.problema}`, onde: ONDE_PRODUTO })),
  ];
  const unicos = semRepetidos(todos);
  const ok = unicos.length === 0;
  return { ok, problemas: unicos, texto: textoDosProblemas(unicos) };
}

/** Texto curto e legível para a tela: no máximo 4 problemas, seguidos de onde corrigir. */
export function textoDosProblemas(
  problemas = [],
) {
  if (Boolean(problemas.length) === false) return "";
  const LIMITE_NA_TELA = 4;
  const ondes = [...new Set(problemas.map((p) => p.onde).filter(Boolean))];
  const lista = problemas.slice(0, LIMITE_NA_TELA).map((p) => p.msg).join(" ");
  const restantes = problemas.length > LIMITE_NA_TELA ? ` (e mais ${problemas.length - LIMITE_NA_TELA})` : "";
  return `${lista}${restantes} Corrigir em: ${ondes.join(" / ")}.`;
}
