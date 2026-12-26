// Configurações por estabelecimento (seção 10 da V3): aba inicial da central de
// atendimento e "modo balcão" (esconde a central, amplia a grade de itens — layout
// da V2, pra lojas de venda rápida). Guardadas por aparelho/loja (mesmo padrão de
// lerConfigTaxaServico em pdvHelpers.js e lerAtalhoFuncoes em pdvFuncoes.js) — não é
// dado da venda, então localStorage, não uma tabela nova; sincronizar entre PDVs da
// mesma loja exigiria uma coluna no banco, fora do escopo desta etapa.
import { CANAIS_PDV } from "./pdvHelpers";

// "aberto" é o "Todos" da lista: é o padrão, o mesmo que o caixa já abria antes de a opção valer.
export const CONFIG_PDV_PADRAO = { abaInicial: "aberto", modoBalcao: false };

/** Opções oferecidas na configuração: as abas que a lista de contas realmente tem. */
export const ABAS_INICIAIS = [
  { id: "aberto", label: "Todos" },
  { id: "mesa", label: "Mesas" },
  { id: "comanda", label: "Comandas" },
  { id: "balcao", label: "Balcão" },
  { id: "delivery", label: "Delivery" },
];

// Ids antigos (CANAIS_PDV) continuam aceitos: o que não tem aba própria abre em "Todos".
const IDS_VALIDOS = new Set([...CANAIS_PDV.map((c) => c.id), ...ABAS_INICIAIS.map((a) => a.id)]);
const COM_ABA_PROPRIA = new Set(["mesa", "comanda", "balcao", "delivery"]);

/** Filtro da lista de contas para a aba inicial gravada. */
export const filtroDaAbaInicial = (abaInicial) => (COM_ABA_PROPRIA.has(abaInicial) ? abaInicial : "todos");

// Até a versão 1 o "mesa" era gravado sem ninguém ter escolhido: a aba só vale se salva na versão atual.
const VERSAO_ABA = 2;

function chaveConfigPdv(lojaId) {
  return `pedidoPrime:pdv:config:${lojaId || "geral"}`;
}

export function lerConfigPdv(lojaId) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveConfigPdv(lojaId)) || "{}");
    const abaInicial = salvo.versaoAba === VERSAO_ABA && IDS_VALIDOS.has(salvo.abaInicial) ? salvo.abaInicial : CONFIG_PDV_PADRAO.abaInicial;
    return { abaInicial, modoBalcao: !!salvo.modoBalcao };
  } catch {
    return { ...CONFIG_PDV_PADRAO };
  }
}

export function salvarConfigPdv(lojaId, patch) {
  const atual = lerConfigPdv(lojaId);
  const novo = { ...atual, ...patch };
  if (!IDS_VALIDOS.has(novo.abaInicial)) novo.abaInicial = CONFIG_PDV_PADRAO.abaInicial;
  novo.modoBalcao = !!novo.modoBalcao;
  try { localStorage.setItem(chaveConfigPdv(lojaId), JSON.stringify({ ...novo, versaoAba: VERSAO_ABA })); } catch { /* sem storage: só não persiste */ }
  return novo;
}
