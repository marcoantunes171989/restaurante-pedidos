// Central de atualizações fiscais (migration 386): regra "afeta você" e chamadas do banco e da API.
import { chamarApiFiscal } from "./fiscalApi.js";

export const REGIMES = [["1", "Simples Nacional"], ["2", "Simples com excesso de sublimite"], ["3", "Regime normal"], ["4", "MEI"]];
export const MODELOS = [["nfce", "NFC-e"], ["nfe", "NF-e"]];
export const NOME_FONTE = {
  nfe: "Portal Nacional da NF-e", "svrs-avisos": "Avisos da SEFAZ RS", "cgibs-atos": "Atos conjuntos da Receita e do Comitê Gestor do IBS",
  "cgibs-tecnicos": "Atos técnicos da Receita e do Comitê Gestor do IBS",
};
export const nomeFonte = (id) => NOME_FONTE[id] || id;

/**
 * A publicação aprovada afeta esta loja? Sem o regime (ou sem o estado, quando a regra é de alguns estados) não dá para dizer.
 * @returns {"afeta"|"nao_afeta"|"sem_cadastro"}
 */
export function afetaLoja(pub, loja) {
  const crt = String(loja?.crt || "");
  const ufs = pub?.ufs || [];
  if (!crt || (ufs.length > 0 && !loja?.uf)) return "sem_cadastro";
  const documento = (pub?.modelos || []).some((m) => loja?.[m] === true);
  return documento && (pub?.regimes || []).includes(crt) && (ufs.length === 0 || ufs.includes(loja.uf)) ? "afeta" : "nao_afeta";
}

/** Fontes com falha na última leitura, ou sem leitura boa há mais de 48 h: a tela avisa, em vez de parecer que não há novidade. */
export function fontesSemLeitura(leituras, agora = new Date()) {
  const limite = new Date(agora).getTime() - 48 * 3600 * 1000;
  return (leituras || []).filter((l) => l.comErro || !l.sucessoEm || new Date(l.sucessoEm).getTime() < limite).map((l) => nomeFonte(l.fonte));
}

/** O que falta para aprovar (mesma conferência do banco). */
export function pendenciasRevisao(r) {
  const p = [];
  if (String(r?.resumo || "").trim().length < 10) p.push("o resumo em linguagem simples");
  if (!r?.regimes?.length) p.push("os regimes afetados");
  if (!r?.modelos?.length) p.push("os documentos afetados");
  return p;
}

/** "SP, rj" → ["SP","RJ"]; devolve null se algum trecho não for uma sigla. */
export function lerUfs(texto) {
  const partes = String(texto || "").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  return partes.every((u) => /^[A-Z]{2}$/.test(u)) ? [...new Set(partes)] : null;
}

const ERROS = {
  FORBIDDEN: "Você não tem permissão para ver as atualizações fiscais desta empresa.", REVISAO_INCOMPLETA: "Para aprovar, preencha o resumo, os regimes e os documentos.",
  ENTRADA_INVALIDA: "Confira os campos da revisão.", NAO_ENCONTRADO: "Esta publicação não está mais disponível. Atualize a tela.",
};
async function rpc(supabase, nome, params) {
  const { data, error } = await supabase.rpc(nome, params);
  if (error) throw new Error(error.code === "PGRST202" ? "Este recurso ainda não está instalado no banco (migration 386)." : "Não foi possível falar com o banco. Tente novamente.");
  if (data?.ok !== true) throw new Error(ERROS[data?.code] || "Não foi possível concluir. Tente novamente.");
  return data;
}
export const buscarPublicacoes = (supabase, lojaId) => rpc(supabase, "app_fiscal_publicacoes", { p_loja_id: lojaId });
export const revisarPublicacao = (supabase, id, dados) => rpc(supabase, "app_fiscal_publicacao_revisar", { p_id: id, p_dados: dados });
export const marcarCiente = (supabase, lojaId, id) => rpc(supabase, "app_fiscal_publicacao_ciente", { p_loja_id: lojaId, p_id: id });
export const verificarFontes = (supabase) => chamarApiFiscal(supabase, "/api/fiscal-emitir", { acao: "fiscal_publicacoes_ler" });
