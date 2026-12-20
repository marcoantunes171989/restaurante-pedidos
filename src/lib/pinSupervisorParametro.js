// ════════════════════════════════════════════════════════════
//  Parâmetro "Exigir PIN de supervisor" por empresa (migration 357).
//  Desmarcado (padrão): ações sensíveis do caixa não pedem PIN. Marcado: pedem, e a empresa
//  precisa ter supervisor com PIN cadastrado. O servidor aplica a regra; aqui só leitura/gravação.
// ════════════════════════════════════════════════════════════

/** @returns {Promise<{exigir: boolean, temSupervisor: boolean}|null>} null = banco sem a 357 (vale o comportamento antigo: exige PIN). */
export async function buscarConfigPinSupervisor(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_pin_supervisor_config", { p_loja_id: lojaId });
  if (error || !data) return null;
  return { exigir: data.exigir === true, temSupervisor: data.temSupervisor === true };
}

export async function definirExigirPinSupervisor(supabase, lojaId, exigir) {
  const { data, error } = await supabase.rpc("app_pin_supervisor_definir", { p_loja_id: lojaId, p_exigir: !!exigir });
  if (error) throw error;
  return data?.exigir === true;
}

export function mensagemPinSupervisor(err) {
  const t = String(err?.message || err || "");
  if (t.includes("sem_supervisor_cadastrado")) return "Cadastre antes um supervisor com PIN (Financeiro › Fiscal de Caixa ou usuário administrador com PIN).";
  if (t.includes("forbidden")) return "Somente o administrador pode alterar este parâmetro.";
  return "Não foi possível salvar. Tente novamente.";
}
