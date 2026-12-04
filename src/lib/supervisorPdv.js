// Autorização de supervisor por PIN no PDV (seção 4.3/7 da V3: desconto/acréscimo
// acima do limite e cancelamento de item exigem senha de supervisor). O PIN nunca é
// comparado no navegador — só o hash fica no banco (bcrypt/pgcrypto, migration 272),
// a mesma técnica que o login por e-mail/senha já usa (migration 112). Esta função
// só embrulha a chamada RPC com validação de entrada e uma resposta normalizada.

/** PIN só numérico, de 4 a 8 dígitos — mesma regra da RPC no banco. */
export function pinValido(pin) {
  return /^[0-9]{4,8}$/.test(String(pin ?? ""));
}

/**
 * @returns {Promise<{ ok: boolean, usuario?: { id: number, nome: string }, motivo?: string }>}
 */
export async function verificarPinSupervisor(supabase, { lojaId, pin } = {}) {
  if (!supabase) return { ok: false, motivo: "Sem conexão com o banco." };
  if (lojaId == null) return { ok: false, motivo: "Loja não identificada." };
  if (!pinValido(pin)) return { ok: false, motivo: "PIN deve ter de 4 a 8 dígitos." };
  try {
    const { data, error } = await supabase.rpc("app_pdv_verificar_pin_supervisor", { p_loja_id: lojaId, p_pin: String(pin) });
    if (error) return { ok: false, motivo: "Não foi possível verificar o PIN agora." };
    if (data?.ok) return { ok: true, usuario: data.usuario };
    return { ok: false, motivo: data?.code === "INVALID_PIN" ? "PIN incorreto." : "Não foi possível verificar o PIN agora." };
  } catch {
    return { ok: false, motivo: "Não foi possível verificar o PIN agora." };
  }
}
