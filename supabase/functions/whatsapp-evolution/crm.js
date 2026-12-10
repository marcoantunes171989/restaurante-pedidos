// CRM do WhatsApp — validação pura do que o painel grava (testável, sem rede).
// Usada pela ação "crm_salvar" da Edge Function e espelhada em src/lib/crmWhatsapp.js.

export const ETAPAS_MANUAIS = ["novo", "interessado", "frio", "primeira_compra", "recorrente", "vip", "inativo", "perdido"];
export const ORIGENS_CONTATO = ["instagram", "indicacao", "cardapio", "google", "balcao", "evento", "outro"];

/** Telefone do CRM = DDD + número (sem 55). Null se inválido. */
export function chaveTelefone(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

function limparTags(tags) {
  const vistos = new Set();
  const out = [];
  for (const t of Array.isArray(tags) ? tags : []) {
    const tag = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    const k = tag.toLowerCase();
    if (!tag || vistos.has(k)) continue;
    vistos.add(k);
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Valida o pedido de gravação. Só entram no resultado os campos enviados
 * (atualização parcial). Retorna { erro } ou { telefone, campos }.
 */
export function validarAnotacaoCrm(body = {}) {
  const telefone = chaveTelefone(body.telefone);
  if (!telefone) return { erro: "Telefone inválido: informe DDD + número." };
  const campos = {};
  if ("etapa_manual" in body) {
    const e = body.etapa_manual;
    if (e !== null && e !== "" && !ETAPAS_MANUAIS.includes(e)) return { erro: "Etapa inválida." };
    campos.etapa_manual = e || null;
  }
  if ("tags" in body) campos.tags = limparTags(body.tags);
  if ("observacao" in body) campos.observacao = String(body.observacao ?? "").trim().slice(0, 1000) || null;
  if ("proximo_contato_em" in body) {
    if (!body.proximo_contato_em) campos.proximo_contato_em = null;
    else {
      const d = new Date(body.proximo_contato_em);
      if (Number.isNaN(d.getTime())) return { erro: "Data do próximo contato inválida." };
      campos.proximo_contato_em = d.toISOString();
    }
  }
  if ("nao_contatar" in body) campos.nao_contatar = body.nao_contatar === true;
  if ("origem_aquisicao" in body) {
    const o = String(body.origem_aquisicao ?? "").trim().toLowerCase();
    if (o && !ORIGENS_CONTATO.includes(o)) return { erro: "Origem inválida." };
    campos.origem_aquisicao = o || null;
  }
  if (Object.keys(campos).length === 0) return { erro: "Nada para salvar." };
  return { telefone, campos };
}
