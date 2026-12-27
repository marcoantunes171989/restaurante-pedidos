// O mesmo celular com e sem o 9: o WhatsApp entrega 31 9699-2216 para quem pediu com 31 99699-2216.
// Regra igual à de app_pp_formas_do_celular (migration 384).

/**
 * Formas do número (DDD + número, sem 55). Só celular tem duas: com 8 dígitos começando de 2 a 5
 * é telefone fixo e pode ser de outra pessoa.
 */
export function formasDoCelular(telefone) {
  const d = String(telefone ?? "").replace(/\D/g, "");
  if (/^\d{2}9[6-9]\d{7}$/.test(d)) return [d, d.slice(0, 2) + d.slice(3)];
  if (/^\d{2}[6-9]\d{7}$/.test(d)) return [d, `${d.slice(0, 2)}9${d.slice(2)}`];
  return d ? [d] : [];
}

/**
 * Conversa para avisar o cliente do pedido: a mais recente dele nesta loja, com ou sem o 9.
 * Sem nenhuma, cria com o telefone do pedido. `telefone` vem com 55.
 */
export async function conversaDoCliente({ db, conversaDe, lojaId, telefone, nome = "" }) {
  const formas = formasDoCelular(String(telefone).replace(/^55/, "")).map((t) => `55${t}`);
  const { data } = await db.from("tab_whatsapp_conversa").select("jid, telefone").eq("loja_id", lojaId)
    .in("telefone", formas).order("ultima_msg_em", { ascending: false }).limit(1);
  const existente = data?.[0];
  return existente
    ? conversaDe(lojaId, existente.jid, existente.telefone, nome)
    : conversaDe(lojaId, `${telefone}@s.whatsapp.net`, telefone, nome);
}

/** Última pesquisa do cliente nesta loja: a desta conversa ou a enviada ao mesmo celular com/sem o 9. */
export function pesquisasDoCliente(consulta, { lojaId, conversaId, telefone }) {
  const formas = formasDoCelular(telefone);
  const daLoja = consulta.eq("loja_id", lojaId);
  return formas.length ? daLoja.or(`conversa_id.eq.${conversaId},telefone.in.(${formas.join(",")})`) : daLoja.eq("conversa_id", conversaId);
}
