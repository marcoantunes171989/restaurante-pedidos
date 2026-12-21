// ════════════════════════════════════════════════════════════
//  Parâmetro "Impressão do comprovante de compra" por empresa (migration 362).
//  "perguntar" (padrão): o PDV pergunta se imprime e, no Sim, mostra a prévia. "direta": imprime sem perguntar.
//  Banco sem a 362 (ou consulta que falha): vale "perguntar", o comportamento de sempre.
// ════════════════════════════════════════════════════════════
export const MODO_PERGUNTAR = "perguntar";
export const MODO_DIRETA = "direta";

const valido = (modo) => (modo === MODO_DIRETA ? MODO_DIRETA : MODO_PERGUNTAR);

/** @returns {Promise<"perguntar"|"direta"|null>} null = banco sem a 362. */
export async function buscarModoComprovante(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_comprovante_impressao_config", { p_loja_id: lojaId });
  if (error || !data) return null;
  return valido(data.modo);
}

export async function definirModoComprovante(supabase, lojaId, modo) {
  const { data, error } = await supabase.rpc("app_comprovante_impressao_definir", { p_loja_id: lojaId, p_modo: valido(modo) });
  if (error) throw error;
  return valido(data?.modo);
}

export function mensagemModoComprovante(err) {
  const t = String(err?.message || err || "");
  if (t.includes("forbidden")) return "Somente o administrador pode alterar este parâmetro.";
  return "Não foi possível salvar. Tente novamente.";
}
