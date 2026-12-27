// Autorização de supervisor por PIN no PDV (seção 4.3/7 da V3: desconto/acréscimo
// acima do limite e cancelamento de item exigem senha de supervisor). O PIN nunca é
// comparado no navegador — só o hash fica no banco (bcrypt/pgcrypto, migration 272),
// a mesma técnica que o login por e-mail/senha já usa (migration 112). Esta função
// só embrulha a chamada RPC com validação de entrada e uma resposta normalizada.
//
// Duas fontes de PIN, nessa ordem — a primeira que confirmar já basta:
//   1) tab_usuarios.pin_supervisor_hash (migration 272, cadastrado manualmente no banco);
//   2) tab_autorizadores_caixa (migration 276, tela "Fiscal de Caixa" — Financeiro).
// Nenhuma das duas é preferida por padrão nem desativa a outra; aceitar as duas
// evita obrigar quem já tinha PIN pela 272 a recadastrar na tela nova.

/** PIN só numérico, de 4 a 8 dígitos — mesma regra da RPC no banco. */
export function pinValido(pin) {
  return /^[0-9]{4,8}$/.test(String(pin ?? ""));
}

/** Recusa da migration 378: PINs errados demais neste login. */
export const PIN_BLOQUEADO = "Muitas tentativas de PIN. Aguarde 15 minutos e tente de novo.";

const RECUSAS_DA_AUTORIZACAO = {
  TOO_MANY_ATTEMPTS: PIN_BLOQUEADO,
  NO_SUPERVISOR: "Nenhum supervisor ou fiscal de caixa com PIN cadastrado. Cadastre em Financeiro › Fiscal de Caixa ou mude o parâmetro para Não.",
  FORBIDDEN: "Seu usuário não tem permissão de caixa nesta empresa.",
};

/**
 * Desconto ou acréscimo acima do limite (migration 395): o banco confere o PIN e grava quem autorizou, quanto e para
 * quais pedidos. É essa autorização que libera a venda no fechamento. Banco sem a 395: { ok: true, ausente: true }.
 */
export async function autorizarAjuste(supabase, { pedidoIds, tipo, valor, motivo, pin }) {
  const { data, error } = await supabase.rpc("app_ajuste_autorizar", {
    p_pedido_ids: pedidoIds, p_tipo: tipo, p_valor: valor, p_motivo: motivo, p_pin: pin || null,
  });
  if (error?.code === "PGRST202" || error?.code === "42883") return { ok: true, ausente: true };
  if (error) return { ok: false, motivo: "Não foi possível registrar a autorização. Tente de novo." };
  if (!data?.ok) return { ok: false, motivo: RECUSAS_DA_AUTORIZACAO[data?.code] || "PIN incorreto." };
  return { ok: true, autorizadoPor: data.autorizadoPor };
}

/**
 * @returns {Promise<{ ok: boolean, usuario?: { id: number, nome: string, cargo?: string }, motivo?: string }>}
 */
export async function verificarPinSupervisor(supabase, { lojaId, pin } = {}) {
  if (!supabase) return { ok: false, motivo: "Sem conexão com o banco." };
  if (lojaId == null) return { ok: false, motivo: "Loja não identificada." };
  if (!pinValido(pin)) return { ok: false, motivo: "PIN deve ter de 4 a 8 dígitos." };

  let credencialInvalida = false;

  try {
    const { data, error } = await supabase.rpc("app_pdv_verificar_pin_supervisor", { p_loja_id: lojaId, p_pin: String(pin) });
    if (!error && data?.ok) return { ok: true, usuario: data.usuario };
    if (!error && data?.code === "TOO_MANY_ATTEMPTS") return { ok: false, motivo: PIN_BLOQUEADO };
    if (!error && data?.code === "INVALID_PIN") credencialInvalida = true;
  } catch { /* segue para o cadastro da tela "Fiscal de Caixa" */ }

  try {
    const { data, error } = await supabase.rpc("app_pdv_verificar_autorizador_caixa", { p_loja_id: lojaId, p_credencial: String(pin), p_tipo: "pin" });
    if (!error && data?.ok) return { ok: true, usuario: data.autorizador };
    if (!error && data?.code === "TOO_MANY_ATTEMPTS") return { ok: false, motivo: PIN_BLOQUEADO };
    if (!error && (data?.code === "INVALID_CREDENTIAL" || data?.code === "INVALID_INPUT")) credencialInvalida = true;
  } catch { /* nenhuma das duas fontes confirmou o PIN */ }

  if (!credencialInvalida) {
    // Parâmetro "PIN obrigatório = Sim" sem ninguém cadastrado para liberar: orientar em vez de erro genérico.
    try {
      const { data } = await supabase.rpc("app_pin_supervisor_config", { p_loja_id: lojaId });
      if (data?.exigir === true && data?.temSupervisor === false) {
        return { ok: false, motivo: "Nenhum supervisor ou fiscal de caixa com PIN cadastrado. Cadastre em Financeiro › Fiscal de Caixa ou mude o parâmetro para Não." };
      }
    } catch { /* segue com a mensagem genérica */ }
  }
  return { ok: false, motivo: credencialInvalida ? "PIN incorreto." : "Não foi possível verificar o PIN agora." };
}
