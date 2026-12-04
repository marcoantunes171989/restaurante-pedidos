// Configurações por estabelecimento (seção 10 da V3): aba inicial da central de
// atendimento e "modo balcão" (esconde a central, amplia a grade de itens — layout
// da V2, pra lojas de venda rápida). Guardadas por aparelho/loja (mesmo padrão de
// lerConfigTaxaServico em pdvHelpers.js e lerAtalhoFuncoes em pdvFuncoes.js) — não é
// dado da venda, então localStorage, não uma tabela nova; sincronizar entre PDVs da
// mesma loja exigiria uma coluna no banco, fora do escopo desta etapa.
import { CANAIS_PDV } from "./pdvHelpers";

export const CONFIG_PDV_PADRAO = { abaInicial: "mesa", modoBalcao: false };

const IDS_VALIDOS = new Set(CANAIS_PDV.map((c) => c.id));

function chaveConfigPdv(lojaId) {
  return `pedidoPrime:pdv:config:${lojaId || "geral"}`;
}

export function lerConfigPdv(lojaId) {
  try {
    const salvo = JSON.parse(localStorage.getItem(chaveConfigPdv(lojaId)) || "{}");
    const abaInicial = IDS_VALIDOS.has(salvo.abaInicial) ? salvo.abaInicial : CONFIG_PDV_PADRAO.abaInicial;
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
  try { localStorage.setItem(chaveConfigPdv(lojaId), JSON.stringify(novo)); } catch { /* sem storage: só não persiste */ }
  return novo;
}
