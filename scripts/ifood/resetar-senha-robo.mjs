// ════════════════════════════════════════════════════════════
//  Redefine a senha da "conta robô" do iFood de uma loja (ver
//  scripts/ifood/provisionar-robo.mjs). Use quando a senha gerada
//  na primeira criação não foi capturada (ex.: o script quebrou
//  num passo seguinte antes de imprimir a senha).
//
//  Requer SERVICE ROLE KEY (nunca exponha no front-end). Rode local:
//    node scripts/ifood/resetar-senha-robo.mjs --loja-id=1
// ════════════════════════════════════════════════════════════
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

(() => {
  try {
    const aqui = dirname(fileURLToPath(import.meta.url));
    const txt = readFileSync(join(aqui, "..", ".env"), "utf8");
    for (const linha of txt.split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* sem arquivo .env — usa o ambiente */ }
})();

function arg(nome) {
  const pref = `--${nome}=`;
  const achado = process.argv.find((a) => a.startsWith(pref));
  return achado ? achado.slice(pref.length) : null;
}

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const lojaId = arg("loja-id");

if (!url || !serviceKey) {
  console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (em scripts/.env ou no ambiente).");
  process.exit(1);
}
if (!lojaId || !/^\d+$/.test(lojaId)) {
  console.error("Use --loja-id=<id numérico da loja>.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const email = `ifood-robo+${lojaId}@pedidoprime.local`;

async function buscarAuthUserPorEmail(alvo) {
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const achado = (data?.users || []).find((u) => (u.email || "").toLowerCase() === alvo.toLowerCase());
    if (achado) return achado;
    if (!data?.users?.length || data.users.length < 1000) return null;
    page += 1;
  }
}

async function main() {
  const user = await buscarAuthUserPorEmail(email);
  if (!user) {
    console.error(`Nenhum usuário Auth encontrado para ${email} — rode provisionar-robo.mjs primeiro.`);
    process.exit(1);
  }

  const novaSenha = randomBytes(24).toString("base64url");
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: novaSenha });
  if (error) throw error;

  console.log("\n──────────────────────────────────────────────");
  console.log("SENHA REDEFINIDA (só aparece agora — guarde num cofre de segredos):");
  console.log(`  e-mail: ${email}`);
  console.log(`  senha:  ${novaSenha}`);
  console.log("Configure como variável de ambiente da função do webhook, ex.:");
  console.log(`  IFOOD_ROBO_SENHA_LOJA_${lojaId}=${novaSenha}`);
  console.log("──────────────────────────────────────────────\n");
}

main().catch((e) => { console.error(e); process.exit(1); });
