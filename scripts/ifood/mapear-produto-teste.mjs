// ════════════════════════════════════════════════════════════
//  Mapeia um produto existente para um código de item do iFood,
//  só para teste local do webhook (ver api/ifood-webhook.js).
//  produto_canal_externo é gravável por service_role (migration 174).
//
//    node scripts/ifood/mapear-produto-teste.mjs --loja-id=1 --produto-id=3 --codigo=SKU-TESTE-BURGER
// ════════════════════════════════════════════════════════════
import { createClient } from "@supabase/supabase-js";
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
const lojaId = Number(arg("loja-id"));
const produtoId = Number(arg("produto-id"));
const codigo = arg("codigo");

if (!url || !serviceKey) {
  console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em scripts/.env.");
  process.exit(1);
}
if (!lojaId || !produtoId || !codigo) {
  console.error("Use --loja-id=<id> --produto-id=<id> --codigo=<codigo_externo>.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function main() {
  const { data, error } = await admin
    .from("produto_canal_externo")
    .upsert(
      { loja_id: lojaId, produto_id: produtoId, canal: "ifood", codigo_externo: codigo, ativo: true },
      { onConflict: "loja_id,canal,codigo_externo" }
    )
    .select()
    .single();
  if (error) throw error;

  console.log(`✓ Mapeado: produto_id=${produtoId} <- código iFood "${codigo}" (loja ${lojaId})`);
  console.log(data);
}

main().catch((e) => { console.error(e); process.exit(1); });
