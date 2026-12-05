// ════════════════════════════════════════════════════════════
//  Acesso ao cadastro de "Fiscal de Caixa" (migration 276) — RPCs
//  security definer; nunca lê nem envia hashes, só o necessário.
// ════════════════════════════════════════════════════════════
import { supabase } from "./supabase.js";

function dbParaAutorizador(r) {
  return {
    id: r.id,
    lojaId: r.lojaId,
    nome: r.nome,
    cargo: r.cargo,
    ativo: r.ativo,
    temPin: !!r.temPin,
    temCartao: !!r.temCartao,
    cartaoUltimos4: r.cartaoUltimos4 ?? null,
    criadoEm: r.criadoEm ?? null,
    atualizadoEm: r.atualizadoEm ?? null,
  };
}

export async function listarAutorizadoresCaixa(lojaId = null) {
  const { data, error } = await supabase.rpc("app_listar_autorizadores_caixa", { p_loja_id: lojaId ?? null });
  if (error) throw error;
  return Array.isArray(data) ? data.map(dbParaAutorizador) : [];
}

/**
 * @param {{id?, lojaId?, nome, cargo, pin?, cartaoCodigo?, ativo?}} dados
 * PIN/cartão vazios ("" ou undefined) mantêm a credencial atual (edição).
 */
export async function salvarAutorizadorCaixa(dados = {}) {
  const { data, error } = await supabase.rpc("app_autorizador_caixa_salvar", {
    p_id: dados.id ?? null,
    p_loja_id: dados.lojaId ?? null,
    p_nome: dados.nome,
    p_cargo: dados.cargo,
    p_pin: dados.pin || null,
    p_cartao_codigo: dados.cartaoCodigo || null,
    p_ativo: dados.ativo !== false,
  });
  if (error) throw error;
  return dbParaAutorizador(data);
}

export async function excluirAutorizadorCaixa(id) {
  const { error } = await supabase.rpc("app_autorizador_caixa_excluir", { p_id: id });
  if (error) throw error;
}

/** @param {{lojaId, credencial, tipo?: 'pin'|'cartao'}} args */
export async function verificarAutorizadorCaixa({ lojaId, credencial, tipo = "pin" } = {}) {
  const { data, error } = await supabase.rpc("app_pdv_verificar_autorizador_caixa", {
    p_loja_id: lojaId, p_credencial: credencial, p_tipo: tipo,
  });
  if (error) return { ok: false, code: "SERVER_ERROR" };
  return data || { ok: false, code: "SERVER_ERROR" };
}
