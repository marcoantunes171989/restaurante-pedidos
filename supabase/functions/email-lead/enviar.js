// Envio da confirmação (Resend). Separado do index.ts para ser testado sem o Deno.
import { montarEmail } from "./mensagem.js";

/**
 * A reserva no banco (migration 338) garante no máximo um e-mail por contato; se o envio
 * falhar, a reserva é desfeita. Devolve só o motivo (vai para o log, nunca para o navegador).
 */
export async function enviarConfirmacao({ db, whatsapp, chave, remetente, buscar = fetch }) {
  if (!chave || !remetente) return "nao_configurado";
  const numero = String(whatsapp ?? "").replace(/\D/g, "");
  if (numero.length < 10 || numero.length > 13) return "numero_invalido";

  const { data, error } = await db.rpc("email_lead_reservar", { p_whatsapp: numero });
  if (error) return "erro_banco";
  const lead = data?.[0];
  if (!lead) return "nada_a_enviar";

  let ok;
  try {
    const r = await buscar("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: remetente, to: [lead.email], ...montarEmail(lead.nome) }),
    });
    ok = r.ok;
  } catch {
    ok = false;
  }
  if (!ok) await db.rpc("email_lead_devolver", { p_id: lead.id });
  return ok ? "enviado" : "falha_envio";
}
