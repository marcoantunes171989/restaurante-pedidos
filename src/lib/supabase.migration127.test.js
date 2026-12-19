import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 127: reparo SOMENTE de ACL de
// public.app_sessao_encerrar(uuid, text). Corpo, tabelas, políticas e outras
// RPCs (inclusive app_sessao_encerrar_remota, que é outra função) ficam
// intocados. A migration se autovalida em runtime; este teste é a segunda
// camada e roda sem Postgres.
const CAMINHO_MIGRATION = "supabase/migrations/127_reparo_acl_sessao_encerrar.sql";
const sql = readFileSync(CAMINHO_MIGRATION, "utf8");

// Sem comentários de linha: citar nomes numa explicação é permitido, mexer
// neles em SQL executável não.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

// Alvo de todas as instruções de ACL (tolera espaços/quebras entre os tipos).
const FUNCAO_ALVO = "public\\.app_sessao_encerrar\\(uuid,\\s*text\\)";
const REVOKE_PUBLIC = new RegExp(`revoke all on function ${FUNCAO_ALVO}\\s*from public`);
const REVOKE_ANON_AUTH = new RegExp(`revoke all on function ${FUNCAO_ALVO}\\s*from anon, authenticated`);
const GRANT_AUTHENTICATED = new RegExp(`grant execute on function ${FUNCAO_ALVO}\\s*to authenticated`);
const GRANT_PARA_ANON = new RegExp(`grant execute on function ${FUNCAO_ALVO}\\s*to[^;]*anon`);

/** Regex de has_function_privilege para um papel sobre a função alvo. */
const privilegioDoPapel = (papel) =>
  new RegExp(`has_function_privilege\\(\\s*'${papel}',\\s*'public\\.app_sessao_encerrar\\(uuid,text\\)',\\s*'execute'\\s*\\)`);

describe("migration 127: ACL de app_sessao_encerrar(uuid, text)", () => {
  it("o alvo é exatamente a assinatura (uuid, text)", () => {
    expect(sql)
      .toContain("public.app_sessao_encerrar(uuid, text)");
  });

  it("PUBLIC perde o acesso com revoke all", () => {
    expect(sqlExecutavel).toMatch(REVOKE_PUBLIC);
  });

  it("o revoke de anon/authenticated vem ANTES do grant", () => {
    const posicaoRevoke = sqlExecutavel.search(REVOKE_ANON_AUTH);
    const posicaoGrant = sqlExecutavel.search(GRANT_AUTHENTICATED);
    expect(posicaoRevoke).toBeGreaterThan(-1);
    expect(posicaoGrant).toBeGreaterThan(posicaoRevoke);
  });

  it("só authenticated recebe EXECUTE; anon não recebe grant", () => {
    expect(sqlExecutavel).toMatch(GRANT_AUTHENTICATED);
    expect(sqlExecutavel).not.toMatch(GRANT_PARA_ANON);
  });
});

describe("migration 127: validação final embutida", () => {
  it("confere SECURITY DEFINER lendo prosecdef em pg_proc", () => {
    expect(sqlExecutavel).toContain("v_prosecdef");
    expect(sqlExecutavel).toMatch(/select\s+p\.prosecdef,\s*p\.proconfig/);
    expect(sqlExecutavel).toMatch(/if not coalesce\(v_prosecdef, false\) then/);
  });

  it("confere search_path=public em proconfig", () => {
    expect(sqlExecutavel).toContain("'search_path=public' = any (v_proconfig)");
  });

  it("confere que authenticated TEM EXECUTE", () => {
    expect(sqlExecutavel).toMatch(privilegioDoPapel("authenticated"));
  });

  it("confere que anon NÃO tem EXECUTE", () => {
    expect(sqlExecutavel).toMatch(privilegioDoPapel("anon"));
  });

  it("confere PUBLIC por aclexplode (grantee = 0), nunca por has_function_privilege('public', ...)", () => {
    expect(sqlExecutavel).toContain("aclexplode(");
    expect(sqlExecutavel).toContain("grantee = 0");
    expect(sqlExecutavel).not.toMatch(/has_function_privilege\(\s*'public'/);
  });
});

describe("migration 127: transação e recarga do schema", () => {
  it("roda entre begin e commit e avisa o PostgREST no fim", () => {
    expect(sql)
      .toMatch(/^begin;/m);
    expect(sql)
      .toMatch(/^commit;/m);
    expect(sql)
      .toContain("notify pgrst, 'reload schema'");
  });
});

describe("migration 127: escopo restrito a ACL", () => {
  it("não recria o corpo de app_sessao_encerrar", () => {
    expect(sqlExecutavel).not.toMatch(/create\s+(or\s+replace\s+)?function\s+public\.app_sessao_encerrar\b/i);
  });

  it("não toca app_sessao_encerrar_remota, que é outra função", () => {
    expect(sqlExecutavel).not.toContain("app_sessao_encerrar_remota");
  });

  it("não concede privilégio de tabela (select/insert/update/delete/all)", () => {
    expect(sqlExecutavel).not.toMatch(/grant\s+(select|insert|update|delete|all)\s+on\s+(table\s+)?public\.\w+/i);
  });

  it("não cria, altera nem remove policies", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+policy\b/i);
  });

  it("não grava nem apaga dados em SQL executável", () => {
    expect(sqlExecutavel).not.toMatch(/^\s*(insert into|update\s+public\.|delete from)\s/im);
  });

  it.each([["tab_user_sessions"], ["tab_access_events"]])(
    "%s só pode aparecer em comentário, nunca em SQL executável",
    (tabela) => {
      expect(sqlExecutavel).not.toContain(tabela);
    },
  );

  it("não cita service_role nem em comentário", () => {
    expect(sql)
      .not.toContain("service_role");
  });
});
