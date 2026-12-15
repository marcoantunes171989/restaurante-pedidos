// ════════════════════════════════════════════════════════════
//  Quem atende cada UF, por documento (usado pelo servidor e pela tela).
//  Fontes oficiais (conferidas em 15/12/2026):
//  - NF-e: portal nacional da NF-e (Web Services / Disponibilidade); o mesmo
//    levantamento de server/fiscal/sefaz/enderecos.json (o teste confere).
//  - NFC-e: enderecos.json (o teste confere).
//  - CT-e: portal do CT-e, Relação de Serviços Web, incluindo quem usa
//    SVC-SP e SVC-RS na contingência.
// ════════════════════════════════════════════════════════════

export const UFS_SEFAZ = Object.freeze([
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
]);

export const DOCUMENTOS = Object.freeze([
  { id: "nfce", nome: "NFC-e", descricao: "Nota do consumidor (venda no balcão)" },
  { id: "nfe", nome: "NF-e", descricao: "Nota fiscal eletrônica" },
  { id: "cte", nome: "CT-e", descricao: "Conhecimento de transporte" },
]);

const PROPRIO = {
  nfe: ["AM", "BA", "GO", "MG", "MS", "MT", "PE", "PR", "RS", "SP"],
  nfce: ["AM", "GO", "MG", "MS", "MT", "PR", "RS", "SP"],
  cte: ["MG", "MS", "MT", "PR", "RS", "SP"],
};
const CTE_SVSP = ["AP", "PE", "RR"];
const NFE_SVC_RS = ["AM", "BA", "GO", "MA", "MS", "MT", "PE", "PR"];
const CTE_SVC_RS = ["AP", "PE", "RR", "MT", "MS", "SP"];

/** Autorizador da UF: a própria sigla, ou SVRS / SVAN / SVSP. */
export function autorizadorDe(documento, uf) {
  if (!UFS_SEFAZ.includes(uf) || !PROPRIO[documento]) return null;
  if (PROPRIO[documento].includes(uf)) return uf;
  if (documento === "nfe" && uf === "MA") return "SVAN";
  if (documento === "cte" && CTE_SVSP.includes(uf)) return "SVSP";
  return "SVRS";
}

/** UFs atendidas por um autorizador. */
export const ufsDoAutorizador = (documento, autorizador) => UFS_SEFAZ.filter((uf) => autorizadorDe(documento, uf) === autorizador);

/** Autorizadores existentes para o documento. */
export const autorizadoresDe = (documento) => [...new Set(UFS_SEFAZ.map((uf) => autorizadorDe(documento, uf)))];

/** Serviço de contingência da UF. NFC-e não tem SVC: a contingência é off-line no próprio emissor. */
export function contingenciaDe(documento, uf) {
  if (documento === "nfe") return NFE_SVC_RS.includes(uf) ? "SVC-RS" : "SVC-AN";
  if (documento === "cte") return CTE_SVC_RS.includes(uf) ? "SVC-RS" : "SVC-SP";
  return null;
}
