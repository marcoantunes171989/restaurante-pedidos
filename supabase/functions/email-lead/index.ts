// ════════════════════════════════════════════════════════════
//  Edge Function: email-lead
//  E-mail de confirmação para quem preenche o formulário do site.
//  O navegador só informa o WhatsApp do envio; destinatário e texto vêm
//  do servidor (contato gravado há menos de 10 minutos, um e-mail só).
//
//  Deploy:
//    supabase functions deploy email-lead --no-verify-jwt
//    supabase secrets set RESEND_API_KEY=... EMAIL_REMETENTE="Pedido Prime <contato@seudominio>"
//  Sem os dois segredos a função não envia nada e o formulário segue igual.
// ════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { enviarConfirmacao } from "./enviar.js";

const env = (k: string) => Deno.env.get(k) || "";
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const corpo = await req.json().catch(() => ({}));
  const motivo = await enviarConfirmacao({
    db: admin, whatsapp: corpo?.whatsapp, chave: env("RESEND_API_KEY"), remetente: env("EMAIL_REMETENTE"),
  });
  console.log("email-lead:", motivo);
  // Resposta sempre igual: não revela se o número está cadastrado.
  return json({ ok: true });
});
