// ════════════════════════════════════════════════════════════
//  Execução automática de migrations no PROD + rollback (RELEASE-AUTO-07).
//
//  Mesmo padrão de confiança de release-prod-check.js (migration 174):
//  o servidor do HML só tem a chave anon do PROD, nunca uma senha de
//  banco. Uma função SECURITY DEFINER no PROD (migration 231,
//  app_release_migration_apply/app_release_migration_rollback) confere
//  uma chave por hash (RELEASE_PROD_MIGRATE_KEY, separada da chave do
//  checador de usuários — blast radius menor se uma vazar) antes de
//  rodar o SQL. Cada chamada de função é uma transação: se o SQL falhar
//  no meio, nada fica aplicado (sem rollback manual).
//
//  Fail-closed: sem configuração, erro de rede ou resposta estranha →
//  { ok:false }, e quem chama decide o que fazer (nunca assume sucesso).
// ════════════════════════════════════════════════════════════

/* global process */

import { sqlSemComandosDeTransacao } from "./migration-sql-prod.js";

export const PROD_SUPABASE_URL_PADRAO = "https://rwnzggjxhxnfrhstbxkm.supabase.co";
const TIMEOUT_MS = 20000; // DDL pode demorar mais que uma checagem simples

const prodUrl = () => process.env.SUPABASE_PROD_URL || PROD_SUPABASE_URL_PADRAO;
const prodAnonKey = () => process.env.SUPABASE_PROD_ANON_KEY || "";
const migrateKey = () => process.env.RELEASE_PROD_MIGRATE_KEY || "";

export function prodMigrateConfigurado() {
  return Boolean(prodAnonKey() && migrateKey().length >= 32);
}

// Extrai o SQL de rollback do bloco "-- Rollback:" no cabeçalho da migration
// (mesma convenção já usada em 172/173/174: comentário de uma linha, ou um
// bloco de várias linhas de comentário logo depois do marcador). Retorna
// null se não houver bloco parseável — quem chama decide bloquear ou não.
// Linha "decorativa" do cabeçalho dos arquivos de migration deste projeto
// (bordas feitas só de caracteres repetidos, tipo "════...") — nunca é SQL,
// então para de consumir linhas do rollback ao encontrar uma.
function ehLinhaDeBorda(texto) {
  return texto.length >= 3 && /^[═─━—=*_-]+$/.test(texto);
}

export function parseRollbackSql(sqlTexto) {
  const linhas = String(sqlTexto || "").split(/\r?\n/);
  const idx = linhas.findIndex((l) => /^\s*--\s*Rollback:/i.test(l));
  if (idx === -1) return null;

  const partes = [];
  const resto = linhas[idx].replace(/^\s*--\s*Rollback:\s*/i, "").trim();
  if (resto) partes.push(resto);

  for (let i = idx + 1; i < linhas.length; i += 1) {
    const linha = linhas[i];
    if (/^\s*--/.test(linha)) {
      const texto = linha.replace(/^\s*--\s?/, "").trim();
      if (ehLinhaDeBorda(texto)) break;
      if (texto) partes.push(texto);
    } else if (linha.trim() === "") {
      if (partes.length > 0) break;
    } else {
      break;
    }
  }

  const sql = partes.join("\n").trim();
  return sql || null;
}

// Nem toda migration do projeto faz sentido rodar no PROD — algumas são
// do control-plane do próprio HML (ex.: a tabela de registro de releases,
// 230) e nunca devem ser enviadas pra lá. O cabeçalho da migration marca
// isso com "-- Escopo-release: hml"; qualquer outro valor (ou ausência da
// marca) significa "roda no PROD também", que é o padrão de sempre deste
// projeto (todas as migrations até aqui são schema compartilhado).
//
// Algumas migrations (139-171, cadeia do Maintenance Write Fence) têm
// testes próprios (migrationNNN.test.js, db-release-executor-*) que
// travam o conteúdo exato do arquivo (hash/blob Git "canônico") — editar
// o cabeçalho delas para acrescentar "-- Escopo-release: hml" quebra
// esses testes. Para essas, o escopo HML-only fica registrado AQUI
// (fora do arquivo, sem tocar no conteúdo congelado) em vez de no
// cabeçalho. 2026-11-30: confirmado ao vivo que 139-171 formam uma
// cadeia só (139/140 são a base; 141-171, exceto 165/166/167/168/171,
// dependem dela) — ainda não promovida ao PROD.
const HML_ONLY_MIGRATION_FILES_SEM_MARCA = new Set([
  "143_maintenance_rpc_guard_allowlist.sql",
  "145_maintenance_rpc_guard_cupons.sql",
  "146_maintenance_rpc_guard_produtos.sql",
  "157_maintenance_smoke_recovery_orchestration.sql",
  "158_maintenance_smoke_recovery_reconciliation.sql",
  "160_db_release_orchestrator_foundation.sql",
  "161_canonical_session_admission.sql",
  "162_db_release_runtime_hardening.sql",
  "163_app_alternar_loja_usuarios.sql",
]);

export function escopoDaMigration(sqlTexto, arquivo) {
  if (arquivo && HML_ONLY_MIGRATION_FILES_SEM_MARCA.has(arquivo)) return "hml";
  const m = String(sqlTexto || "").match(/^\s*--\s*Escopo-release:\s*(\S+)/im);
  const valor = m ? m[1].toLowerCase() : "";
  return valor === "hml" ? "hml" : "prod";
}

async function chamarRpcProd(nomeFuncao, payload) {
  if (!prodMigrateConfigurado()) return { ok: false, error: "PROD_MIGRATE_NOT_CONFIGURED" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${prodUrl()}/rest/v1/rpc/${nomeFuncao}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        apikey: prodAnonKey(),
        Authorization: `Bearer ${prodAnonKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || !body || typeof body !== "object") {
      return { ok: false, error: "PROD_MIGRATE_UNAVAILABLE", httpStatus: response.status };
    }
    if (body.ok !== true) {
      // "ja_aplicada" não é uma falha de verdade — é o retomar de uma
      // atualização que foi interrompida no meio (conexão caiu, servidor
      // reiniciou etc.) e tenta de novo a mesma migration. Trata como
      // sucesso (já estava feita) em vez de travar a nova tentativa.
      if (body.erro === "ja_aplicada") return { ok: true, jaAplicada: true };
      return { ok: false, error: "PROD_MIGRATE_FAILED", detail: typeof body.erro === "string" ? body.erro : null };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "PROD_MIGRATE_UNAVAILABLE" };
  } finally {
    clearTimeout(timer);
  }
}

// As migrations do projeto seguem o costume de embrulhar o arquivo em
// "begin; ... commit;", mas uma função PL/pgSQL já É uma transação —
// não pode conter comandos de controle de transação soltos. Tira só o
// "begin;" do começo e o "commit;" do fim (se existirem), sem tocar no
// miolo do SQL (blocos "do $$ ... $$" continuam intactos).
//
// TODA migration deste projeto começa com um cabeçalho de comentário
// ("-- ════..." + várias linhas "--  ...") antes do "begin;" real, e
// algumas (ex.: 165) têm comentário residual depois do "commit;" final
// — então o "início"/"fim" do SQL não é a mesma coisa que início/fim da
// STRING. Pula linhas de comentário/em branco ao redor do begin/commit
// em vez de ancorar direto no início/fim do texto (ancorar assim nunca
// batia, e mandar "begin;"/"commit;" soltos pro EXECUTE da função do
// PROD — migration 231 — sempre falhava).
//
// 07/12/2026 (falha da 285 no PROD): tirar só o "commit;" da ÚLTIMA linha
// não bastava — a 285 (e 286, 288, 289, 292) tem "notify"/conferência
// DEPOIS do commit. Agora o SQL é lido comando a comando
// (server/migration-sql-prod.js) e TODO comando de transação solto sai,
// em qualquer posição, sem tocar em corpos $$…$$.
export function prepararSqlParaAutomacao(sqlTexto) {
  return sqlSemComandosDeTransacao(sqlTexto);
}

// Aplica uma migration no PROD (SQL exatamente como está no repositório,
// no SHA da homologação). Cada chamada é uma transação só: falhou, nada
// ficou aplicado.
export function aplicarMigrationProd({ file, sql }) {
  return chamarRpcProd("app_release_migration_apply", {
    p_chave: migrateKey(),
    p_arquivo: file,
    p_sql: prepararSqlParaAutomacao(sql),
  });
}

// Simula, NO PROD, todas as migrations pendentes e depois os rollbacks delas
// (ordem inversa), numa transação que é sempre desfeita (migration 294) —
// pega dependência faltando, erro de sintaxe, comando proibido e rollback
// quebrado ANTES de aplicar qualquer coisa. Já aplicadas (retomada) são
// puladas pela própria função.
// { ok:true } | { ok:false, error:"SIMULACAO_FALHOU", file, fase, detail } |
// { ok:false, error:"SIMULACAO_INDISPONIVEL" } (PROD ainda sem a 294).
export async function simularMigrationsProd(migrations) {
  const lista = (migrations || []).filter((m) => m.escopo !== "hml");
  if (lista.length === 0) return { ok: true, simuladas: 0 };
  const r = await chamarRpcProdBruto("app_release_migration_simular", {
    p_chave: migrateKey(),
    p_arquivos: lista.map((m) => m.file),
    p_sqls: lista.map((m) => prepararSqlParaAutomacao(m.sql)),
    p_rollbacks: lista.map((m) => prepararSqlParaAutomacao(m.rollbackSql)),
  });
  if (!r.ok) {
    // 404 = a função ainda não existe no PROD (a própria 294 está nesta leva).
    return { ok: false, error: r.httpStatus === 404 ? "SIMULACAO_INDISPONIVEL" : (r.error || "PROD_MIGRATE_UNAVAILABLE") };
  }
  const body = r.body;
  if (body.ok === true) return { ok: true, simuladas: Number(body.simuladas) || 0 };
  return {
    ok: false,
    error: "SIMULACAO_FALHOU",
    file: typeof body.arquivo === "string" ? body.arquivo : null,
    fase: body.fase === "rollback" ? "rollback" : "apply",
    detail: typeof body.erro === "string" ? body.erro : null,
  };
}

async function chamarRpcProdBruto(nomeFuncao, payload) {
  if (!prodMigrateConfigurado()) return { ok: false, error: "PROD_MIGRATE_NOT_CONFIGURED" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS * 3);
  try {
    const response = await fetch(`${prodUrl()}/rest/v1/rpc/${nomeFuncao}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        apikey: prodAnonKey(),
        Authorization: `Bearer ${prodAnonKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || !body || typeof body !== "object") {
      return { ok: false, error: "PROD_MIGRATE_UNAVAILABLE", httpStatus: response.status };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, error: "PROD_MIGRATE_UNAVAILABLE" };
  } finally {
    clearTimeout(timer);
  }
}

// Reverte uma migration já aplicada, rodando o bloco "-- Rollback:" dela.
export function reverterMigrationProd({ file, rollbackSql }) {
  return chamarRpcProd("app_release_migration_rollback", {
    p_chave: migrateKey(),
    p_arquivo: file,
    p_sql: prepararSqlParaAutomacao(rollbackSql),
  });
}
