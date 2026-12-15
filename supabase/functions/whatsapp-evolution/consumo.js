// ════════════════════════════════════════════════════════════
//  Consumo e controle das integrações (migration 342).
//  Nada aqui pode derrubar o atendimento: falha ao registrar é ignorada e,
//  sem resposta do banco (ou sem a migration), a integração segue liberada.
//  Sem Deno/IO direto (tests/whatsapp/consumo.test.js).
// ════════════════════════════════════════════════════════════
const n = (v) => Math.max(0, Math.round(Number(v) || 0));

export function linhaDeConsumo({ lojaId = null, servico, operacao = null, modelo = null, sucesso = true, usage = null }) {
  return {
    loja_id: lojaId, servico, operacao, modelo, sucesso,
    tokens_entrada: n(usage?.input_tokens), tokens_saida: n(usage?.output_tokens),
    tokens_cache_leitura: n(usage?.cache_read_input_tokens), tokens_cache_escrita: n(usage?.cache_creation_input_tokens),
  };
}

export async function registrarConsumo(db, dados) {
  try {
    await db.from("tab_integracao_consumo").insert(linhaDeConsumo(dados));
  } catch { /* medir é secundário */ }
}

export async function integracaoLiberada(db, lojaId, servico) {
  if (lojaId == null) return true;
  try {
    const { data, error } = await db.rpc("app_integracao_liberada", { p_loja_id: lojaId, p_servico: servico });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}
