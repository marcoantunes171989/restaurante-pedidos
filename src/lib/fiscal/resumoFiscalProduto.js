// Aba fiscal do produto: o que falta, o que sai na nota (com a origem de cada dado) e o histórico em linguagem simples. Funções puras.
import { resolverFiscalProduto, pendenciasFiscais, impactoPrioridadeDoProduto } from "../fiscalService.js";
import { problemasDosItens } from "./validacaoPreEmissao.js";

const DO_PRODUTO = "Deste produto";
const DA_REGRA = "Da regra da loja";
const DO_CADASTRO = "Do cadastro fiscal";

function origemDoCampo(resolvido, campo) {
  if (resolvido.fonte === "cadastros") return DO_CADASTRO;
  if (resolvido.fonte !== "config-loja") return DO_PRODUTO;
  const { completadoPeloProduto = [], individualDoProduto = [] } = resolvido.origem || {};
  return completadoPeloProduto.includes(campo) || individualDoProduto.includes(campo) ? DO_PRODUTO : DA_REGRA;
}

/**
 * @param {object} rascunho  produto como está no formulário (ncmId, cfopId…, fiscal, lojaFiscalRegraId)
 * @param {object} ctx       cadastros e regras (o mesmo contexto do caixa)
 * @param {string} crt       regime da loja; sem ele, só a checagem mínima
 * @param {string} uf        estado da loja; sem ele, não confere o que depende do estado (ex.: cBenef em SP)
 */
export function resumoFiscalProduto(rascunho, ctx = {}, crt = "", uf = "") {
  const r = resolverFiscalProduto(rascunho, ctx);
  const nome = rascunho?.name || "Produto";
  const faltas = pendenciasFiscais(r);
  const regras = r.fonte === "indefinido" || !crt ? []
    : problemasDosItens([{ nome, quantidade: 1, valorBruto: 1, fiscal: r, produtoId: rascunho?.id }], { crt, modelo: 65, uf })
      .filter((p) => p.codigo !== "DESCRICAO").map((p) => p.msg.replace(`${nome}: `, ""));
  const linha = (campo, rotulo, ajuda, valor, vazio = "Falta preencher", falta = !valor) => ({ campo, rotulo, ajuda, valor: valor || vazio, falta, origem: valor ? origemDoCampo(r, campo) : "" });
  const icms = r.csosn || r.cstIcms;
  return {
    pronto: faltas.length === 0 && regras.length === 0,
    semRegra: r.fonte === "indefinido",
    // A checagem completa já cobre a mínima (NCM, CFOP, CST): não repete a mesma falta com outras palavras.
    problemas: regras.length ? regras : faltas,
    linhas: [
      linha("ncm", "NCM", "Classificação fiscal do produto", r.ncm),
      linha("cest", "CEST", "Só para itens com substituição tributária", r.cest, "Não informado", false),
      linha("cfop", "CFOP", "Tipo de operação", r.cfop),
      linha("icms", r.csosn ? "ICMS (CSOSN)" : "ICMS", "Situação do imposto estadual", icms),
      linha("pisCofins", "PIS e COFINS", "Contribuições federais", r.cstPis && r.cstCofins ? `${r.cstPis} e ${r.cstCofins}` : ""),
    ],
    // Dado próprio do produto que hoje não vai para a nota porque a regra da loja tem outro valor.
    semUso: impactoPrioridadeDoProduto([rascunho], ctx).flatMap((x) => x.mudancas)
      .filter((m) => r[m.campo] === m.naNotaHoje).map((m) => ({ campo: m.campo.toUpperCase(), doProduto: m.passariaA, naNota: m.naNotaHoje })),
  };
}

const ROTULO_COLUNA = { ncm_id: "NCM vinculado", cfop_id: "CFOP", pis_id: "PIS", cofins_id: "COFINS", ipi_id: "IPI", cest_id: "CEST", loja_fiscal_regra_id: "Parâmetro fiscal" };
const ROTULO_FISCAL = {
  ncm: "NCM", cest: "CEST", cfop: "CFOP", origem: "Origem", unidadeComercial: "Vendido por", unidadeTributavel: "Unidade tributável", cstIcms: "CST/CSOSN do ICMS",
  creditoSnAliquota: "Crédito do Simples (%)", cstPis: "CST do PIS", cstCofins: "CST da COFINS", cstIbsCbs: "CST de IBS/CBS", cClassTrib: "cClassTrib", cAtivSN: "Atividade no Simples", gtin: "Código de barras",
};
const vazio = (v) => v == null || v === "";

/** Mudanças de um registro do histórico (migration 385): [{ rotulo, de, para }]. `nomeDoVinculo(coluna, id)` traduz os ids. */
export function mudancasDoHistorico(registro, nomeDoVinculo = (_coluna, id) => `#${id}`) {
  const lista = [];
  const antes = registro?.antes || {};
  const depois = registro?.depois || {};
  for (const coluna of Object.keys(antes)) {
    if (coluna === "fiscal") {
      const a = antes.fiscal || {}, d = depois.fiscal || {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
        if (String(a[k] ?? "") !== String(d[k] ?? "")) lista.push({ rotulo: ROTULO_FISCAL[k] || k, de: vazio(a[k]) ? "vazio" : String(a[k]), para: vazio(d[k]) ? "vazio" : String(d[k]) });
      }
    } else {
      const texto = (id) => (vazio(id) ? "vazio" : nomeDoVinculo(coluna, id));
      lista.push({ rotulo: ROTULO_COLUNA[coluna] || coluna, de: texto(antes[coluna]), para: texto(depois[coluna]) });
    }
  }
  return lista;
}
