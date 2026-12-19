import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 126: reparo SOMENTE de ACL da assinatura de
// 14 argumentos (com p_device_id) de public.app_sessao_iniciar. Não pode mexer
// em corpo, tabelas, políticas, na assinatura antiga de 13 args nem em outras
// RPCs. A migration se autovalida em runtime; este teste é a segunda camada e
// roda sem Postgres.
const CAMINHO_MIGRATION = "supabase/migrations/126_reparo_acl_sessao_iniciar.sql";
const sql = readFileSync(CAMINHO_MIGRATION, "utf8");

// Sem comentários de linha: citar uma tabela numa explicação é aceitável, mas
// alterá-la em SQL executável fugiria do escopo desta migration.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

const TIPOS_14_ARGS =
  "uuid, text, text, text, text, text, text, text, text, text, boolean, text, text, text";

// Mesma lista de tipos, tolerante a quebras de linha entre eles.
const LISTA_TIPOS_14_ARGS =
  "\\(\\s*uuid,\\s*text,\\s*text,\\s*text,\\s*text,\\s*text,\\s*text,\\s*text,\\s*text,\\s*text,\\s*boolean,\\s*text,\\s*text,\\s*text\\s*\\)";

/** Monta a regex de uma instrução sobre app_sessao_iniciar com 14 args. */
const instrucaoSessaoIniciar = (inicio, fim) =>
  new RegExp(`${inicio} public\\.app_sessao_iniciar${LISTA_TIPOS_14_ARGS}\\s*${fim}`);

describe("migration 126: ACL da assinatura de 14 args (app_sessao_iniciar)", () => {
  const casosDeAcl = [
    ["libera EXECUTE para authenticated", "grant execute on function", "to authenticated"],
    ["fecha PUBLIC com revoke all", "revoke all on function", "from public"],
    ["fecha anon e authenticated antes do grant", "revoke all on function", "from anon, authenticated"],
  ];

  it.each(casosDeAcl)("%s", (_titulo, inicio, fim) => {
    expect(sqlExecutavel).toMatch(instrucaoSessaoIniciar(inicio, fim));
  });

  it("confere PUBLIC por aclexplode (grantee = 0), nunca por has_function_privilege('public', ...)", () => {
    expect(sqlExecutavel).toContain("aclexplode(");
    expect(sqlExecutavel).toContain("grantee = 0");
    expect(sqlExecutavel).not.toMatch(/has_function_privilege\(\s*'public'/);
  });
});

describe("migration 126: assinatura antiga de 13 args fica intocada", () => {
  it("nenhuma instrução cita a assinatura de 13 args (sem o p_device_id final)", () => {
    // A lista de 13 tipos é prefixo da de 14; só é 13 de verdade quando
    // "boolean, text, text" fecha o parêntese logo em seguida.
    const fechamentoDe13Args = /boolean,\s*text,\s*text\s*\)/;
    expect(sqlExecutavel).not.toMatch(fechamentoDe13Args);
  });

  it("a assinatura de 14 args mantém seus 14 tipos", () => {
    expect(sql).toContain(TIPOS_14_ARGS);
  });
});

describe("migration 126: escopo restrito a ACL", () => {
  it("não concede privilégio de tabela (select/insert/update/delete/all)", () => {
    expect(sqlExecutavel).not.toMatch(/grant\s+(select|insert|update|delete|all)\s+on\s+(table\s+)?public\.\w+/i);
  });

  it.each([
    ["tab_user_sessions"],
    ["tab_dispositivos"],
    ["app_dispositivo_registrar"],
  ])("%s só pode aparecer em comentário, nunca em SQL executável", (nome) => {
    expect(sqlExecutavel).not.toContain(nome);
  });

  it("não cria, altera nem remove policies", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+policy\b/i);
  });

  it("não recria o corpo de app_sessao_iniciar", () => {
    expect(sqlExecutavel).not.toMatch(/create\s+(or\s+replace\s+)?function\s+public\.app_sessao_iniciar/i);
  });

  it("não cita service_role nem em comentário", () => {
    expect(sql)
      .not.toContain("service_role");
  });

  it("roda em transação e recarrega o schema do PostgREST no fim", () => {
    expect(sql)
      .toMatch(/^begin;/m);
    expect(sql)
      .toMatch(/^commit;/m);
    expect(sql)
      .toContain("notify pgrst, 'reload schema'");
  });
});
