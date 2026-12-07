// ════════════════════════════════════════════════════════════
//  Simula um evento de pedido do iFood chamando api/ifood-webhook.js
//  diretamente em processo (sem subir servidor), usando as variáveis
//  de scripts/.env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//  SUPABASE_ANON_KEY e IFOOD_ROBO_SENHA_LOJA_<id>.
//
//    node scripts/ifood/teste-webhook-local.mjs
// ════════════════════════════════════════════════════════════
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

const faltando = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "IFOOD_ROBO_SENHA_LOJA_1"]
  .filter((k) => !process.env[k]);
if (faltando.length) {
  console.error("Faltam em scripts/.env:", faltando.join(", "));
  process.exit(1);
}

const { default: handler } = await import("../../api/ifood-webhook.js");

const eventoSimulado = {
  merchantId: "TESTE-SANDBOX-001",
  orderId: `PEDIDO-TESTE-${Date.now()}`,
  code: "PLACED",
  order: {
    customer: { name: "Cliente Simulado iFood", phone: { number: "11999998888" } },
    items: [{ id: "SKU-TESTE-BURGER", quantity: 2 }],
  },
};

function resFalso() {
  const r = {
    statusCode: 200,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    end(body) {
      console.log(`\nHTTP ${this.statusCode}`);
      try { console.log(JSON.stringify(JSON.parse(body), null, 2)); }
      catch { console.log(body); }
    },
  };
  return r;
}

console.log("Enviando evento simulado:", JSON.stringify(eventoSimulado, null, 2));
await handler({ method: "POST", body: eventoSimulado }, resFalso());
