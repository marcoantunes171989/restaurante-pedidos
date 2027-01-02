// Manutenção fiscal de uma nota (NFC-e ou NF-e) que ainda não foi autorizada.
//
// O módulo responde a três perguntas:
//   1. quais campos do XML podem ser editados (celulasDaNota);
//   2. como cada tipo de campo é normalizado e validado (REGRAS_POR_TIPO);
//   3. como a alteração é aplicada aos dados da nota (aplicarAlteracoes).
//
// A tela trabalha com as células editáveis. O servidor nunca confia no que vem do
// navegador: reaplica e revalida cada alteração com as mesmas funções.
//
// Ficam bloqueados os campos que mudariam a venda ou a chave de acesso: identificação
// (modelo, série, número, chave, ambiente, datas), CNPJ do emitente, UF e município,
// quantidades, valores, descontos, totais e valores dos pagamentos. A correção desses
// é feita no pedido ou na venda.

import {
  textoFiscal,
  descricaoProdutoFiscal,
} from "./nfeXml.js";
import {
  grupoPisCofinsPorCst,
} from "./nfeDaVenda.js";
import { problemaCfopNfce } from "./cfopNfce.js";
import { csosnPermitidosMei, cfopPermitidoMei } from "./validacaoPreEmissao.js";
import {
  validarDocumentoFiscal,
  normalizarDocumentoFiscal,
  inscricaoEstadualValida,
  normalizarInscricaoEstadual,
  cepValido,
} from "../emitenteFiscalService.js";

// ─── Quando a nota aceita manutenção ─────────────────────────

/**
 * Situações que permitem manutenção: a SEFAZ ainda não autorizou a nota.
 * Uma nota "enviada" talvez já tenha sido autorizada, então ela fica de fora e
 * deve ser consultada antes.
 */
export const STATUS_MANUTENCAO = [
  "reservado",
  "rejeitado",
  "erro",
];

const TIPO_EMISSAO_NORMAL = 1;

export function podeManutencao(documento) {
  if (!documento) {
    return false;
  }
  const statusPermitido = STATUS_MANUTENCAO.includes(documento.status);
  const tipoEmissao = Number(documento.tpEmis ?? documento.tp_emis ?? TIPO_EMISSAO_NORMAL);
  const emissaoNormal = tipoEmissao === TIPO_EMISSAO_NORMAL;
  return statusPermitido && emissaoNormal && !documento.contingenciaNumero;
}

// ─── Constantes e utilitários de texto ───────────────────────

const MODELO_NFCE = 65;
const CRT_REGIME_NORMAL = "3";
const CRT_MEI = "4";
/** CSOSN do grupo ICMSSN102: só origem + CSOSN, sem cálculo de imposto. */
const CSOSN_SEM_CALCULO = ["102", "103", "300", "400"];
const CSOSN_ST_ANTERIOR = "500";

const somenteDigitos = (valor) => String(valor ?? "").replace(/\D/g, "");
const textoSimples = (valor) => String(valor ?? "").trim();
const semErro = () => "";

/** CSOSN que podem ser trocados no editor (sem mudar o cálculo); o MEI tem lista própria por modelo. */
function csosnEditaveis(crt, modelo) {
  const todos = [...CSOSN_SEM_CALCULO, CSOSN_ST_ANTERIOR];
  if (String(crt) !== CRT_MEI) return todos;
  const permitidosMei = csosnPermitidosMei(modelo);
  return todos.filter((codigo) => permitidosMei.includes(codigo));
}

// ─── Regras de cada tipo de campo ────────────────────────────
// Cada tipo tem normalizar(valor) → valor limpo  e  validar(valor, contexto) → mensagem de erro ("" = ok).

const regraTexto = (maximo) => ({ normalizar: (v) => textoFiscal(v, maximo), validar: semErro });

const regraTextoObrigatorio = (maximo, rotulo) => ({
  normalizar: (v) => textoFiscal(v, maximo),
  validar: (v) => (v.length < 1 ? `${rotulo}: obrigatório.` : ""),
});

/** Campo só de dígitos (limitado a `limite`), vazio ou aprovado pelo teste informado. */
const regraDigitosOpcional = (limite, regex, mensagem) => ({
  normalizar: (v) => somenteDigitos(v).slice(0, limite),
  validar: (v) => (v === "" || regex(v) ? "" : mensagem),
});

function validarCfop(valor, contexto) {
  if (!/^[1-7]\d{3}$/.test(valor)) return "CFOP precisa ter 4 números.";
  if (contexto.modelo === MODELO_NFCE && !valor.startsWith("5")) return "NFC-e só aceita CFOP 5.xxx (venda dentro do estado).";
  if (contexto.crt === CRT_MEI && !cfopPermitidoMei(valor, { modelo: contexto.modelo })) {
    return "MEI: use o CFOP 5102 (a SEFAZ rejeita os demais com 337).";
  }
  return "";
}

function validarCsosn(valor, contexto) {
  const permitidos = csosnEditaveis(contexto.crt, contexto.modelo);
  if (permitidos.includes(valor)) return "";
  return `CSOSN permitido aqui: ${permitidos.join(", ")} (os demais mudam o cálculo do imposto: faça pelo cadastro do produto).`;
}

function validarDocumentoDestinatario(valor) {
  const resultado = validarDocumentoFiscal(valor);
  return resultado.valido ? "" : resultado.motivo;
}

const REGRAS_POR_TIPO = {
  texto60: regraTexto(60),
  texto60Obrig: regraTextoObrigatorio(60, "Campo"),
  xProd: {
    normalizar: (v) => descricaoProdutoFiscal(v),
    validar: (v) => (v ? "" : "Descrição vazia: use letras ou números."),
  },
  natOp: {
    normalizar: (v) => textoFiscal(v, 60),
    validar: (v) => (v.length >= 1 ? "" : "Natureza da operação obrigatória."),
  },
  ncm: { normalizar: somenteDigitos, validar: (v) => (/^\d{8}$/.test(v) ? "" : "NCM precisa ter 8 números.") },
  cest: { normalizar: somenteDigitos, validar: (v) => (v === "" || /^\d{7}$/.test(v) ? "" : "CEST precisa ter 7 números (ou ficar vazio).") },
  cfop: { normalizar: somenteDigitos, validar: validarCfop },
  unidade: {
    normalizar: (v) => textoFiscal(v, 6).toUpperCase().replace(/[^A-Z]/g, ""),
    validar: (v) => (/^[A-Z]{1,6}$/.test(v) ? "" : "Unidade: 1 a 6 letras (ex.: UN, KG)."),
  },
  orig: { normalizar: textoSimples, validar: (v) => (/^[0-8]$/.test(v) ? "" : "Origem: um número de 0 a 8.") },
  csosn: { normalizar: textoSimples, validar: validarCsosn },
  cstPisCofins: { normalizar: textoSimples, validar: (v) => (grupoPisCofinsPorCst(v) ? "" : "CST inválido.") },
  tPag: { normalizar: textoSimples, validar: (v) => (/^[0-9]{2}$/.test(v) ? "" : "Código de pagamento: 2 números (ex.: 01, 03, 17).") },
  xPag: regraTexto(60),
  infCpl: regraTexto(2000),
  ie: {
    normalizar: (v) => (textoSimples(v) === "" ? "" : normalizarInscricaoEstadual(v)),
    validar: (v) => (v === "" || inscricaoEstadualValida(v) ? "" : "IE: 2 a 14 números ou ISENTO."),
  },
  cep: regraDigitosOpcional(8, cepValido, "CEP precisa ter 8 números."),
  fone: regraDigitosOpcional(14, (v) => /^\d{6,14}$/.test(v), "Telefone: 6 a 14 números."),
  docDest: { normalizar: (v) => normalizarDocumentoFiscal(v), validar: validarDocumentoDestinatario },
  indIE: {
    normalizar: textoSimples,
    validar: (v) => (["1", "2", "9"].includes(v) ? "" : "Indicador de IE: 1 (contribuinte), 2 (isento) ou 9 (não contribuinte)."),
  },
};

// ─── Montagem das células da tela ────────────────────────────

/** Célula que o usuário pode editar. */
function celulaEditavel(caminho, secao, grupo, rotulo, tipo, valor, extra = {}) {
  return { caminho, secao, grupo, rotulo, tipo, valor: valor ?? "", editavel: true, ...extra };
}

/** Célula apenas informativa (travada). */
function celulaTravada(caminho, secao, grupo, rotulo, valor, extra = {}) {
  return { caminho, secao, grupo, rotulo, tipo: "fixo", valor: valor ?? "", editavel: false, ...extra };
}

function celulasIdentificacao(dados) {
  const secao = "Identificação";
  const ide = dados.ide || {};
  return [
    celulaTravada("ide.mod", secao, "Nota", "Modelo", ide.mod),
    celulaTravada("ide.serie", secao, "Nota", "Série", ide.serie),
    celulaTravada("ide.nNF", secao, "Nota", "Número", ide.nNF),
    celulaTravada("chave", secao, "Nota", "Chave de acesso", dados.chave),
    celulaTravada("ide.tpAmb", secao, "Nota", "Ambiente (1 produção, 2 homologação)", ide.tpAmb),
    celulaTravada("ide.dhEmi", secao, "Nota", "Data/hora de emissão (renovada no reenvio)", ide.dhEmi),
    celulaEditavel("ide.natOp", secao, "Nota", "Natureza da operação", "natOp", ide.natOp),
  ];
}

function celulasEmitente(dados) {
  const secao = "Emitente";
  const emit = dados.emit || {};
  const ender = emit.ender || {};
  return [
    celulaTravada("emit.CNPJ", secao, "Empresa", "CNPJ", emit.CNPJ),
    celulaEditavel("emit.xNome", secao, "Empresa", "Razão social", "texto60Obrig", emit.xNome),
    celulaEditavel("emit.xFant", secao, "Empresa", "Nome fantasia", "texto60", emit.xFant),
    celulaEditavel("emit.IE", secao, "Empresa", "Inscrição Estadual", "ie", emit.IE),
    celulaTravada("emit.CRT", secao, "Empresa", "Regime (CRT)", emit.CRT),
    celulaEditavel("emit.ender.xLgr", secao, "Endereço", "Logradouro", "texto60Obrig", ender.xLgr),
    celulaEditavel("emit.ender.nro", secao, "Endereço", "Número", "texto60Obrig", ender.nro),
    celulaEditavel("emit.ender.xCpl", secao, "Endereço", "Complemento", "texto60", ender.xCpl),
    celulaEditavel("emit.ender.xBairro", secao, "Endereço", "Bairro", "texto60Obrig", ender.xBairro),
    celulaTravada("emit.ender.xMun", secao, "Endereço", "Município", ender.xMun),
    celulaTravada("emit.ender.UF", secao, "Endereço", "UF", ender.UF),
    celulaEditavel("emit.ender.CEP", secao, "Endereço", "CEP", "cep", ender.CEP),
    celulaEditavel("emit.ender.fone", secao, "Endereço", "Telefone", "fone", ender.fone),
  ];
}

function celulasEnderecoDestinatario(ender) {
  const secao = "Destinatário";
  return [
    celulaEditavel("dest.ender.xLgr", secao, "Endereço", "Logradouro", "texto60Obrig", ender.xLgr),
    celulaEditavel("dest.ender.nro", secao, "Endereço", "Número", "texto60Obrig", ender.nro),
    celulaEditavel("dest.ender.xCpl", secao, "Endereço", "Complemento", "texto60", ender.xCpl),
    celulaEditavel("dest.ender.xBairro", secao, "Endereço", "Bairro", "texto60Obrig", ender.xBairro),
    celulaTravada("dest.ender.xMun", secao, "Endereço", "Município", ender.xMun),
    celulaTravada("dest.ender.UF", secao, "Endereço", "UF", ender.UF),
    celulaEditavel("dest.ender.CEP", secao, "Endereço", "CEP", "cep", ender.CEP),
    celulaEditavel("dest.ender.fone", secao, "Endereço", "Telefone", "fone", ender.fone),
  ];
}

function celulasDestinatario(dados) {
  const dest = dados.dest;
  if (!dest) return [];
  const secao = "Destinatário";
  const ehPessoaJuridica = Boolean(dest.CNPJ);
  const celulas = [
    celulaEditavel(ehPessoaJuridica ? "dest.CNPJ" : "dest.CPF", secao, "Cliente", ehPessoaJuridica ? "CNPJ" : "CPF", "docDest", dest.CNPJ || dest.CPF),
    celulaEditavel("dest.xNome", secao, "Cliente", "Nome / razão social", "texto60", dest.xNome),
    celulaEditavel("dest.indIEDest", secao, "Cliente", "Indicador de IE", "indIE", dest.indIEDest),
    celulaEditavel("dest.IE", secao, "Cliente", "Inscrição Estadual", "ie", dest.IE),
  ];
  if (dest.ender) celulas.push(...celulasEnderecoDestinatario(dest.ender));
  return celulas;
}

/** O CSOSN do item só é editável fora do regime normal e nos grupos ICMSSN102/ICMSSN500. */
function csosnDoItemEhEditavel(dados, icms) {
  if (["2", CRT_REGIME_NORMAL].includes(String(dados.emit?.CRT))) return false; // CRT 2 e 3 usam CST
  return icms.grupo === "ICMSSN102" || icms.grupo === "ICMSSN500";
}

function celulaCsosnDoItem(dados, indice, grupo, icms) {
  const base = `itens.${indice}.icms`;
  if (csosnDoItemEhEditavel(dados, icms)) {
    return celulaEditavel(`${base}.CSOSN`, "Itens", grupo, "CSOSN", "csosn", icms.CSOSN, { opcoes: csosnEditaveis(dados.emit?.CRT, dados.ide?.mod) });
  }
  const temCsosn = icms.CSOSN !== undefined;
  return celulaTravada(`${base}.${temCsosn ? "CSOSN" : "CST"}`, "Itens", grupo, temCsosn ? "CSOSN" : "CST ICMS", icms.CSOSN ?? icms.CST);
}

/** CST de PIS/COFINS: editável quando existe no item, senão aparece vazio e travado. */
function celulaCstDoItem(caminho, grupo, rotulo, cst) {
  return cst !== undefined
    ? celulaEditavel(caminho, "Itens", grupo, rotulo, "cstPisCofins", cst)
    : celulaTravada(caminho, "Itens", grupo, rotulo, "");
}

function celulasDoItem(dados, item, indice) {
  const secao = "Itens";
  const grupo = `Item ${indice + 1}`;
  const prefixo = `itens.${indice}`;
  const icms = item.icms || {};
  return [
    celulaTravada(`${prefixo}.cProd`, secao, grupo, "Código", item.cProd),
    celulaEditavel(`${prefixo}.xProd`, secao, grupo, "Descrição", "xProd", item.xProd),
    celulaEditavel(`${prefixo}.NCM`, secao, grupo, "NCM", "ncm", item.NCM),
    celulaEditavel(`${prefixo}.CEST`, secao, grupo, "CEST", "cest", item.CEST),
    celulaEditavel(`${prefixo}.CFOP`, secao, grupo, "CFOP", "cfop", item.CFOP),
    celulaEditavel(`${prefixo}.uCom`, secao, grupo, "Unidade", "unidade", item.uCom),
    celulaTravada(`${prefixo}.qCom`, secao, grupo, "Quantidade", item.qCom),
    celulaTravada(`${prefixo}.vUnCom`, secao, grupo, "Valor unitário", item.vUnCom),
    celulaTravada(`${prefixo}.vProd`, secao, grupo, "Valor do item", item.vProd),
    icms.orig !== undefined
      ? celulaEditavel(`${prefixo}.icms.orig`, secao, grupo, "Origem", "orig", icms.orig)
      : celulaTravada(`${prefixo}.icms.orig`, secao, grupo, "Origem", ""),
    celulaCsosnDoItem(dados, indice, grupo, icms),
    // Regime normal com a CBS em cobrança: a nota não leva PIS nem COFINS.
    ...(item.pis === null ? [] : [celulaCstDoItem(`${prefixo}.pis.CST`, grupo, "CST PIS", item.pis?.CST)]),
    ...(item.cofins === null ? [] : [celulaCstDoItem(`${prefixo}.cofins.CST`, grupo, "CST COFINS", item.cofins?.CST)]),
  ];
}

function celulasPagamentos(dados) {
  const secao = "Pagamentos";
  const celulas = [];
  (dados.pag?.detPag || []).forEach((pagamento, j) => {
    const grupo = `Pagamento ${j + 1}`;
    celulas.push(
      celulaEditavel(`pag.detPag.${j}.tPag`, secao, grupo, "Forma (tPag)", "tPag", pagamento.tPag),
      celulaEditavel(`pag.detPag.${j}.xPag`, secao, grupo, "Descrição (xPag)", "xPag", pagamento.xPag),
      celulaTravada(`pag.detPag.${j}.vPag`, secao, grupo, "Valor pago", pagamento.vPag),
    );
  });
  return celulas;
}

function celulaInformacoesAdicionais(dados) {
  return celulaEditavel("infAdic.infCpl", "Informações adicionais", "Complemento", "Informações complementares (infCpl)", "infCpl", dados.infAdic?.infCpl);
}

/** Devolve todas as células da nota, editáveis ou bloqueadas, na ordem em que a tela as exibe.
 * @returns {{caminho:string, secao:string, grupo:string, rotulo:string, tipo:string, valor:string, editavel:boolean, opcoes?:string[], motivo?:string}[]} */
export function celulasDaNota(
  dados,
) {
  const nota = dados || {};
  return [
    ...celulasIdentificacao(nota),
    ...celulasEmitente(nota),
    ...celulasDestinatario(nota),
    ...(nota.itens || []).flatMap((item, indice) => celulasDoItem(nota, item, indice)),
    ...celulasPagamentos(nota),
    celulaInformacoesAdicionais(nota),
  ];
}

// ─── Leitura/gravação por caminho ("emit.ender.xLgr") ────────

function lerPorCaminho(objeto, caminho) {
  return caminho.split(".").reduce((atual, chave) => (atual == null ? undefined : atual[chave]), objeto);
}

function gravarPorCaminho(objeto, caminho, valor) {
  const chaves = caminho.split(".");
  const ultima = chaves.pop();
  let atual = objeto;
  for (const chave of chaves) {
    if (atual[chave] == null) atual[chave] = {};
    atual = atual[chave];
  }
  atual[ultima] = valor;
}

// ─── Aplicação das alterações ────────────────────────────────

const CAMINHO_ITEM_COM_REGRA_PROPRIA = /^itens\.(\d+)\.(icms\.CSOSN|pis\.CST|cofins\.CST)$/;
const CAMINHO_UNIDADE_DO_ITEM = /\.uCom$/;

/** Trocar o CSOSN muda o grupo do ICMS do item (500 = ST anterior; os demais = sem cálculo). */
function aplicarCsosn(nota, indiceItem, valor) {
  const item = nota.itens[indiceItem];
  item.icms = { grupo: valor === CSOSN_ST_ANTERIOR ? "ICMSSN500" : "ICMSSN102", orig: item.icms.orig, CSOSN: valor };
}

/** Trocar o CST de PIS/COFINS só vale dentro do mesmo grupo de cálculo; devolve a mensagem de erro, se houver. */
function aplicarCstPisCofins(nota, indiceItem, campo, valor, antes, celula) {
  if (grupoPisCofinsPorCst(valor) !== grupoPisCofinsPorCst(antes)) {
    return `${celula.grupo} › ${celula.rotulo}: trocar ${antes} por ${valor} muda o grupo de cálculo; só vale dentro do mesmo grupo (faça pelo cadastro do produto).`;
  }
  const item = nota.itens[indiceItem];
  item[campo] = { ...item[campo], CST: valor };
  return "";
}

/** A unidade tributável acompanha a comercial quando ambas eram iguais (ou a tributável não existia). */
function aplicarUnidadeComercial(nota, caminho, valor) {
  const item = nota.itens[Number(caminho.split(".")[1])];
  const tributavelAcompanha = !item.uTrib || item.uTrib === item.uCom;
  item.uCom = valor;
  if (tributavelAcompanha) item.uTrib = valor;
}

/** Grava um valor já validado na célula da nota, escolhendo o tratamento do tipo de campo.
 * @returns {string|undefined} mensagem de erro, quando a regra de CST rejeita o valor */
function gravarAlteracao(nota, celula, valor, antes) {
  const itemComRegraPropria = CAMINHO_ITEM_COM_REGRA_PROPRIA.exec(celula.caminho);
  if (itemComRegraPropria && itemComRegraPropria[2] === "icms.CSOSN") {
    aplicarCsosn(nota, Number(itemComRegraPropria[1]), valor);
    return undefined;
  }
  if (itemComRegraPropria) {
    const campo = itemComRegraPropria[2].split(".")[0];
    return aplicarCstPisCofins(nota, Number(itemComRegraPropria[1]), campo, valor, antes, celula);
  }
  if (celula.tipo === "docDest") {
    gravarPorCaminho(nota, celula.caminho, valor);
    return undefined;
  }
  if (celula.caminho.startsWith("itens.") && CAMINHO_UNIDADE_DO_ITEM.test(celula.caminho)) {
    aplicarUnidadeComercial(nota, celula.caminho, valor);
    return undefined;
  }
  gravarPorCaminho(nota, celula.caminho, valor === "" ? undefined : valor);
  return undefined;
}

/** Aplica as alterações pedidas sobre uma cópia dos dados. Só aceita células editáveis e
 * normaliza e valida cada valor.
 * @param {object} dados        dados atuais da nota (não são alterados: a função trabalha numa cópia)
 * @param {{caminho:string, valor:any}[]} alteracoes  lista de células a alterar, com o novo valor
 * @returns {{ dados:object, aplicadas:{caminho:string,rotulo:string,de:string,para:string}[], erros:string[], errosPorCaminho:Record<string,string> }} */
export function aplicarAlteracoes(
  dados,
  alteracoes = [],
) {
  const nota = JSON.parse(JSON.stringify(dados || {}));
  const modelo = Number(nota.ide?.mod);
  const contexto = { modelo, crt: String(nota.emit?.CRT ?? "") };
  const celulasPorCaminho = new Map(celulasDaNota(nota).map((celula) => [celula.caminho, celula]));
  const aplicadas = [];
  const erros = [];
  const errosPorCaminho = {};

  // A tela mostra junto da célula a mensagem curta, sem o prefixo "Grupo › Rótulo: ".
  const registrarErro = (celula, texto) => {
    erros.push(texto);
    if (celula) errosPorCaminho[celula.caminho] = texto.replace(/^.*? › .*?: /, "");
  };

  for (const alteracao of Array.isArray(alteracoes) ? alteracoes : []) {
    const celula = celulasPorCaminho.get(String(alteracao?.caminho));
    if (!celula) {
      registrarErro(null, `Campo desconhecido: ${String(alteracao?.caminho).slice(0, 60)}.`);
      continue;
    }
    if (!celula.editavel) {
      registrarErro(celula, `${celula.grupo} › ${celula.rotulo}: este campo não pode ser alterado aqui (altere pelo pedido/cadastro).`);
      continue;
    }

    const regra = REGRAS_POR_TIPO[celula.tipo];
    const valor = regra.normalizar(alteracao.valor);
    const mensagem = regra.validar(valor, contexto);
    if (mensagem) {
      registrarErro(celula, `${celula.grupo} › ${celula.rotulo}: ${mensagem}`);
      continue;
    }

    const antes = String(lerPorCaminho(nota, celula.caminho) ?? "");
    if (antes === valor) continue;

    const erroCst = gravarAlteracao(nota, celula, valor, antes);
    if (erroCst) {
      registrarErro(celula, erroCst);
      continue;
    }
    aplicadas.push({ caminho: celula.caminho, rotulo: `${celula.grupo} › ${celula.rotulo}`, de: antes, para: valor });
  }

  // CFOP e CSOSN são conferidos juntos só no fim: quem corrige os dois pode mudar um de cada vez.
  const mexeuNoImposto = (i) => [`itens.${i}.icms.CSOSN`, `itens.${i}.CFOP`].map((c) => celulasPorCaminho.get(c)).find((c) => c && aplicadas.some((a) => a.caminho === c.caminho));
  if (modelo === MODELO_NFCE) (nota.itens || []).forEach((item, i) => {
    const celula = item.gorjeta ? null : mexeuNoImposto(i);
    const problema = celula && problemaCfopNfce({ cfop: item.CFOP, codigo: item.icms?.CSOSN ?? item.icms?.CST, uf: nota.emit?.ender?.UF });
    if (problema) registrarErro(celula, `${celula.grupo} › ${celula.rotulo}: ${problema}`);
  });
  return { dados: nota, aplicadas, erros, errosPorCaminho };
}

/** Lista o que mudou nas células editáveis entre dois conjuntos de dados (a tela exibe "antes → depois"). */
export function diferencas(
  antes,
  depois,
) {
  const celulasAntes = new Map(celulasDaNota(antes).map((celula) => [celula.caminho, celula]));
  const mudancas = [];
  for (const celula of celulasDaNota(depois)) {
    const anterior = celulasAntes.get(celula.caminho);
    if (anterior && String(anterior.valor) !== String(celula.valor)) {
      mudancas.push({ caminho: celula.caminho, rotulo: `${celula.grupo} › ${celula.rotulo}`, de: String(anterior.valor), para: String(celula.valor) });
    }
  }
  return mudancas;
}
