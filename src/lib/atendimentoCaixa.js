// ════════════════════════════════════════════════════════════
//  Parâmetro "Layout do caixa" por empresa (migration 417).
//  "completo" (padrão): mesas, comandas e balcão na mesma tela. "mesa": controle por mesa.
//  "comanda": controle por comanda. Banco sem a 417 (ou consulta que falha): vale "completo".
// ════════════════════════════════════════════════════════════
export const ATENDIMENTO_COMPLETO = "completo";
export const ATENDIMENTO_MESA = "mesa";
export const ATENDIMENTO_COMANDA = "comanda";

const MODOS = [ATENDIMENTO_COMPLETO, ATENDIMENTO_MESA, ATENDIMENTO_COMANDA];
const valido = (modo) => (MODOS.includes(modo) ? modo : ATENDIMENTO_COMPLETO);

/** @returns {Promise<"completo"|"mesa"|"comanda"|null>} null = banco sem a 417. */
export async function buscarAtendimentoCaixa(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_caixa_atendimento_config", { p_loja_id: lojaId });
  if (error || !data) return null;
  return valido(data.modo);
}

export async function definirAtendimentoCaixa(supabase, lojaId, modo) {
  const { data, error } = await supabase.rpc("app_caixa_atendimento_definir", { p_loja_id: lojaId, p_modo: valido(modo) });
  if (error) throw error;
  return valido(data?.modo);
}

export function mensagemAtendimentoCaixa(err) {
  const t = String(err?.message || err || "");
  if (t.includes("forbidden")) return "Somente o administrador pode alterar este parâmetro.";
  return "Não foi possível salvar. Tente novamente.";
}

// No controle por mesa o operador não informa comanda, mas todo pedido precisa de uma no banco:
// o caixa cria um código interno por abertura de mesa ("M05-7K3Q").
const CODIGO_DA_MESA = /^M\d{2,3}-[0-9A-Z]{4}$/;

export function comandaDaMesa(numero, agora = Date.now()) {
  const sufixo = Math.floor(agora / 100).toString(36).toUpperCase().slice(-4).padStart(4, "0");
  return `M${String(Number(numero) || 0).padStart(2, "0")}-${sufixo}`;
}

export const ehComandaDaMesa = (codigo) => CODIGO_DA_MESA.test(String(codigo || ""));
