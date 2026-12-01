// ════════════════════════════════════════════════════════════
//  Provisiona a "conta robô" usada pelo webhook do iFood
//  (api/ifood-webhook.js) para autenticar nas RPCs já existentes
//  do caixa (pub_criar_pedido_v2, app_checkout_begin/commit).
//
//  O que faz, nesta ordem, SEMPRE idempotente (rodar de novo não
//  duplica nada):
//    1. Cria (ou reaproveita) um usuário no Supabase Auth com e-mail
//       ifood-robo+<lojaId>@pedidoprime.local e senha aleatória.
//    2. Cria (ou atualiza) a linha em tab_usuarios com o MESMO
//       e-mail, ativo=true, ids_acesso=['cashier'], super_admin=false
//       — mesma mecânica de scripts/criar-auth-users.mjs.
//    3. Faz upsert em loja_integracao_ifood (loja_id, merchant_id,
//       robo_usuario_id).
//    4. IMPRIME a senha gerada UMA VEZ no terminal — guarde-a num
//       cofre de segredos (ex.: Supabase Vault, 1Password). Este
//       script NUNCA grava a senha em nenhuma tabela nem arquivo.
//
//  Requer SERVICE ROLE KEY (nunca exponha no front-end). Rode local:
//    SUPABASE_URL="https://SEU-PROJ.supabase.co" \
//    SUPABASE_SERVICE_ROLE_KEY="<service_role>" \
//    node scripts/ifood/provisionar-robo.mjs --loja-id=7 --merchant-id=<merchantId do iFood>
//
//  IMPORTANTE — limitação conhecida da v1: esta conta robô NÃO é
//  super_admin, então o pedido do iFood não terá uma comanda real
//  em tab_comandas (não existe RPC de criação de comanda disponível
//  para authenticated); isso só faz o INSERT em tab_pagamentos ser
//  pulado (ver app_checkout_commit, bloco v_pag_ok) — o pedido ainda
//  é marcado como pago e o estoque é baixado normalmente. E só gera
//  lançamento em tab_caixa_mov se a loja tiver um caixa aberto no
//  momento (operador precisa manter o caixa aberto no horário em que
//  aceita pedidos do iFood). Resolver isso de verdade (comanda real
//  e lançamento de caixa sem depender de caixa físico aberto) é
//  trabalho de uma próxima etapa — não automatizar sem revisão.
//
//  IMPORTANTE #2 — a ACL híbrida deste projeto (migration 170) NÃO
//  concede INSERT/UPDATE em tab_usuarios para service_role (só
//  SELECT/TRIGGER/TRUNCATE/MAINTAIN/REFERENCES) — é proposital,
//  essa tabela só é escrita por RPC autenticada (app_criar_usuario)
//  ou pela role postgres. Por isso este script NÃO tenta gravar em
//  tab_usuarios/loja_integracao_ifood pela service key: ele cria a
//  conta no Supabase Auth (isso a Admin API permite) e IMPRIME o SQL
//  pronto para você colar no SQL Editor (role postgres).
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
const merchantId = arg("merchant-id");

if (!url || !serviceKey) {
  console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (em scripts/.env ou no ambiente).");
  process.exit(1);
}
if (!lojaId || !/^\d+$/.test(lojaId)) {
  console.error("Use --loja-id=<id numérico da loja>.");
  process.exit(1);
}
if (!merchantId || !merchantId.trim()) {
  console.error("Use --merchant-id=<merchantId do iFood>.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const email = `ifood-robo+${lojaId}@pedidoprime.local`;

function senhaAleatoria() {
  return randomBytes(24).toString("base64url");
}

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
  const { data: loja, error: erroLoja } = await admin
    .from("tab_lojas")
    .select("id,nome")
    .eq("id", Number(lojaId))
    .maybeSingle();
  if (erroLoja) throw erroLoja;
  if (!loja) {
    console.error(`Loja ${lojaId} não encontrada.`);
    process.exit(1);
  }

  let authUser = await buscarAuthUserPorEmail(email);
  let senhaGerada = null;
  if (!authUser) {
    senhaGerada = senhaAleatoria();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: senhaGerada,
      email_confirm: true,
      user_metadata: { nome: `Robô iFood — ${loja.nome}`, loja_id: loja.id, integracao: "ifood" },
    });
    if (error) throw error;
    authUser = data.user;
    console.log(`✓ Auth user criado: ${email}`);
  } else {
    console.log(`= Auth user já existia: ${email} (senha não foi alterada)`);
  }

  // tab_usuarios e loja_integracao_ifood NÃO são graváveis por
  // service_role (ACL híbrida, migration 170 — proposital). A
  // service key só tem SELECT nelas; dá pra conferir o estado, mas
  // o INSERT/UPDATE precisa ser feito como role postgres (SQL
  // Editor) ou via app_criar_usuario (RPC autenticada como admin).
  const { data: usuarioExistente, error: erroBusca } = await admin
    .from("tab_usuarios")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (erroBusca) throw erroBusca;

  const { data: integracaoExistente, error: erroIntegracaoSel } = await admin
    .from("loja_integracao_ifood")
    .select("id,robo_usuario_id,merchant_id")
    .eq("loja_id", loja.id)
    .maybeSingle();
  if (erroIntegracaoSel) throw erroIntegracaoSel;

  if (usuarioExistente && integracaoExistente) {
    console.log(`= tab_usuarios (id=${usuarioExistente.id}) e loja_integracao_ifood já existem para a loja ${loja.id} — nada a fazer.`);
  } else if (!usuarioExistente && !integracaoExistente) {
    console.log("\n──────────────────────────────────────────────");
    console.log("Falta gravar em tab_usuarios/loja_integracao_ifood. Cole e rode no SQL Editor (role postgres):");
    console.log("──────────────────────────────────────────────");
    console.log(`with novo as (
  insert into public.tab_usuarios (nome, email, senha, perfil, ativo, ids_acesso, loja_id, super_admin)
  values ('Robô iFood — ${loja.nome}', '${email}', 'gerenciado-pelo-auth', 'Operador', true, array['cashier'], ${loja.id}, false)
  returning id
)
insert into public.loja_integracao_ifood (loja_id, merchant_id, robo_usuario_id, ativo)
select ${loja.id}, '${merchantId.trim()}', novo.id, true
from novo
returning *;`);
    console.log("──────────────────────────────────────────────\n");
  } else if (usuarioExistente && !integracaoExistente) {
    console.log("\n──────────────────────────────────────────────");
    console.log(`tab_usuarios (id=${usuarioExistente.id}) já existe. Falta só loja_integracao_ifood — cole no SQL Editor:`);
    console.log("──────────────────────────────────────────────");
    console.log(`insert into public.loja_integracao_ifood (loja_id, merchant_id, robo_usuario_id, ativo)
values (${loja.id}, '${merchantId.trim()}', ${usuarioExistente.id}, true)
returning *;`);
    console.log("──────────────────────────────────────────────\n");
  } else {
    console.log(`Aviso: loja_integracao_ifood existe (robo_usuario_id=${integracaoExistente.robo_usuario_id}) mas tab_usuarios com este e-mail não foi encontrado — confira manualmente.`);
  }

  if (senhaGerada) {
    console.log("\n──────────────────────────────────────────────");
    console.log("SENHA DA CONTA ROBÔ (só aparece agora — guarde num cofre de segredos):");
    console.log(`  e-mail: ${email}`);
    console.log(`  senha:  ${senhaGerada}`);
    console.log("Configure como variável de ambiente da função do webhook, ex.:");
    console.log(`  IFOOD_ROBO_SENHA_LOJA_${lojaId}=${senhaGerada}`);
    console.log("──────────────────────────────────────────────\n");
  } else {
    console.log("\nConta robô já existia — se perdeu a senha, use admin.auth.admin.updateUserById para trocá-la.");
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
