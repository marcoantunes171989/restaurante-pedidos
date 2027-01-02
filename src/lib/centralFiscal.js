// Central Fiscal Prime (migrations 085/086/104): listas fixas, campos das regras e descritores dos catálogos.
import { formatarDataBR } from "./formatarDataBR.js";

// Fontes oficiais da informação fiscal (seção "Fonte da informação").
export const FONTES_FISCAIS = ["Receita Federal", "CONFAZ", "SEFAZ", "Legislação estadual", "Administrador Pedido Prime", "Outra fonte oficial"];

// Opções do contexto de operação das Regras Fiscais (migration 086).
export const UFS_BR = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
export const TIPOS_OPERACAO_FISCAL = ["Venda", "Devolução", "Bonificação", "Transferência", "Entrada", "Saída"];
export const MODELOS_DOC_FISCAL = ["NF-e", "NFC-e", "Ambos"];
export const AMBITOS_FISCAIS = ["Interna", "Interestadual", "Exterior"];
export const REGIMES_FISCAIS = ["Simples Nacional", "Lucro Presumido", "Lucro Real"];
export const SEGMENTOS_FISCAIS = ["Restaurante", "Hamburgueria", "Pizzaria", "Açaí/Sorveteria", "Bar", "Espetaria", "Padaria", "Cafeteria", "Restaurante Japonês", "Outro"];

// Rótulo/estilo de cada status de regra/versão.
export const STATUS_REGRA = {
  rascunho:    { rot: "Rascunho",    cls: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.1)] text-[#012E46]" },
  publicada:   { rot: "Publicada",   cls: "border-[#15803D]/30 bg-[#15803D]/10 text-[var(--pp-success-text)]" },
  substituida: { rot: "Substituída", cls: "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]" },
  inativa:     { rot: "Inativa",     cls: "border-[#DC2626]/30 bg-[#DC2626]/10 text-[var(--pp-danger-text)]" },
};

// Campos exibidos/comparados na config fiscal da loja (ordem e rótulo).
export const CAMPOS_REGRA_CMP = [
  { k: "tipoOperacao", label: "Operação" }, { k: "modeloDocumento", label: "Documento" }, { k: "ambito", label: "Âmbito" },
  { k: "ufOrigem", label: "UF origem" }, { k: "ufDestino", label: "UF destino" },
  { k: "consumidorFinal", label: "Consumidor final", bool: true }, { k: "contribuinteIcms", label: "Contribuinte ICMS", bool: true },
  { k: "ncmCodigo", label: "NCM" }, { k: "cestCodigo", label: "CEST" }, { k: "cfopCodigo", label: "CFOP" },
  { k: "cstIcms", label: "CST ICMS" }, { k: "csosn", label: "CSOSN" },
  { k: "icmsAliquota", label: "ICMS %", pct: true }, { k: "icmsReducao", label: "Redução base %", pct: true },
  { k: "fcpAliquota", label: "FCP %", pct: true }, { k: "icmsSt", label: "ICMS ST", bool: true }, { k: "mva", label: "MVA %", pct: true },
  { k: "cstPis", label: "CST PIS" }, { k: "pisAliquota", label: "PIS %", pct: true },
  { k: "cstCofins", label: "CST COFINS" }, { k: "cofinsAliquota", label: "COFINS %", pct: true },
  { k: "ipiCst", label: "CST IPI" }, { k: "ipiAliquota", label: "IPI %", pct: true },
  { k: "ibsAliquota", label: "IBS %", pct: true }, { k: "cbsAliquota", label: "CBS %", pct: true }, { k: "impostoSeletivo", label: "Imposto Seletivo %", pct: true },
  { k: "beneficioCbenef", label: "Benefício (cBenef)" },
  { k: "vigenciaInicio", label: "Vigência início", data: true }, { k: "vigenciaFim", label: "Vigência fim", data: true },
];
export function fmtCampoRegra(c, v) {
  const val = v?.[c.k];
  if (c.bool) return val ? "Sim" : "Não";
  if (c.pct) return `${Number(val || 0).toFixed(2)}%`;
  if (c.data) return val ? formatarDataBR(val) : "—";
  return (val === "" || val == null) ? "—" : String(val);
}

// Descritores dos catálogos: rótulo, dica, campos do formulário e resumo da linha.
export const CATALOGOS_FISCAIS = {
  ncm: {
    titulo: "NCM", tile: "NCM", singular: "NCM", buscaPh: "Buscar NCM por código ou descrição...",
    sub: "Nomenclatura Comum do Mercosul — classificação fiscal do produto. Base para a regra de ICMS/IPI.",
    campos: [
      { k: "codigo", label: "Código NCM", obrig: true, ph: "Ex.: 2106.90.90" },
      { k: "unidade", label: "Unidade" },
      { k: "descricao", label: "Descrição", full: true, ph: "Descrição da classificação" },
      { k: "exTipi", label: "EX TIPI", ph: "Ex.: 01" },
      { k: "tipo", label: "Tipo/Alíquota IPI (TIPI)", ph: 'Ex.: "NT" ou 5' },
      { k: "cestSugerido", label: "CEST sugerido", ph: "Se sujeito a ST" },
    ],
    resumo: (x) => [x.descricao, x.unidade && `un. ${x.unidade}`, x.tipo && `TIPI ${x.tipo}`].filter(Boolean),
  },
  cest: {
    titulo: "CEST", tile: "CEST", singular: "CEST", buscaPh: "Buscar CEST por código, NCM ou descrição...",
    sub: "Código Especificador da Substituição Tributária — usado quando o produto está sujeito a ST.",
    campos: [
      { k: "codigo", label: "Código CEST", obrig: true, ph: "Ex.: 17.096.00" },
      { k: "ncmRef", label: "NCM associado", ph: "Ex.: 2106.90.90" },
      { k: "descricao", label: "Descrição", full: true },
      { k: "segmento", label: "Segmento", full: true, ph: "Ex.: Alimentos" },
    ],
    resumo: (x) => [x.descricao, x.ncmRef && `NCM ${x.ncmRef}`, x.segmento].filter(Boolean),
  },
  cfop: {
    titulo: "CFOP", tile: "CFOP", singular: "CFOP", buscaPh: "Buscar CFOP por código ou descrição...",
    sub: "Código Fiscal de Operações e Prestações — identifica a natureza da operação (venda, devolução, transferência…).",
    campos: [
      { k: "codigo", label: "Código CFOP", obrig: true, ph: "Ex.: 5.102" },
      { k: "tipo", label: "Tipo", tipo: "select", opcoes: ["Entrada", "Saída"] },
      { k: "descricao", label: "Descrição", full: true, ph: "Ex.: Venda de mercadoria adquirida de terceiros" },
      { k: "operacao", label: "Operação", tipo: "select", opcoes: ["Interna", "Interestadual", "Exterior"] },
      { k: "finalidade", label: "Finalidade", ph: "Ex.: Venda" },
    ],
    resumo: (x) => [x.descricao, x.tipo, x.operacao].filter(Boolean),
  },
  cstIcms: {
    titulo: "CST ICMS", tile: "CST", singular: "CST ICMS", buscaPh: "Buscar CST ICMS por código ou descrição...",
    sub: "Código de Situação Tributária do ICMS (regime normal).",
    campos: [{ k: "codigo", label: "Código", obrig: true, ph: "Ex.: 00" }, { k: "descricao", label: "Descrição", full: true }],
    resumo: (x) => [x.descricao].filter(Boolean),
  },
  csosn: {
    titulo: "CSOSN", tile: "CSOSN", singular: "CSOSN", buscaPh: "Buscar CSOSN por código ou descrição...",
    sub: "Código de Situação da Operação no Simples Nacional.",
    campos: [{ k: "codigo", label: "Código", obrig: true, ph: "Ex.: 102" }, { k: "descricao", label: "Descrição", full: true }],
    resumo: (x) => [x.descricao].filter(Boolean),
  },
  cstPis: {
    titulo: "CST PIS", tile: "PIS", singular: "CST PIS", buscaPh: "Buscar CST PIS por código ou descrição...",
    sub: "Código de Situação Tributária do PIS.",
    campos: [{ k: "codigo", label: "Código", obrig: true, ph: "Ex.: 01" }, { k: "descricao", label: "Descrição", full: true }],
    resumo: (x) => [x.descricao].filter(Boolean),
  },
  cstCofins: {
    titulo: "CST COFINS", tile: "COFINS", singular: "CST COFINS", buscaPh: "Buscar CST COFINS por código ou descrição...",
    sub: "Código de Situação Tributária da COFINS.",
    campos: [{ k: "codigo", label: "Código", obrig: true, ph: "Ex.: 01" }, { k: "descricao", label: "Descrição", full: true }],
    resumo: (x) => [x.descricao].filter(Boolean),
  },
};
