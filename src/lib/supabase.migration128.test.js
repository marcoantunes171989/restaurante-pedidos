import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 128: reparo SOMENTE de ACL de
// public.pub_fidelidade_regra(bigint) (RPC pública do cardápio). Corpo,
// tabelas, políticas e outras RPCs não podem ser alterados. A migration se
// autovalida em runtime; este teste é a segunda camada e roda sem Postgres.
const CAMINHO_MIGRATION = "supabase/migrations/128_reparo_acl_fidelidade_publica.sql";
const sql = readFileSync(CAMINHO_MIGRATION, "utf8");

// Sem comentários de linha: mencionar nomes na explicação é aceitável, alterá-los
// em SQL executável não.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

// Fragmento comum de todas as instruções sobre a função alvo.
const FUNCAO_ALVO = "public\\.pub_fidelidade_regra\\(bigint\\)";
const REVOKE_PUBLIC = new RegExp(`revoke all on function ${FUNCAO_ALVO}\\s*from public`);
const REVOKE_ANON_AUTH = new RegExp(`revoke all on function ${FUNCAO_ALVO}\\s*from anon, authenticated`);
const GRANT_ANON_AUTH = new RegExp(`grant execute on function ${FUNCAO_ALVO}\\s*to anon, authenticated`);

/** Regex de has_function_privilege de um papel sobre a função alvo. */
const privilegioDoPapel = (papel) =>
  new RegExp(`has_function_privilege\\(\\s*'${papel}',\\s*'public\\.pub_fidelidade_regra\\(bigint\\)',\\s*'execute'\\s*\\)`);

describe("migration 128: ACL de pub_fidelidade_regra(bigint)", () => {
  it("o arquivo existe e tem conteúdo", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
  });

  it("o alvo é exatamente a assinatura (bigint)", () => {
    expect(sql)
      .toContain("public.pub_fidelidade_regra(bigint)");
  });

  it("PUBLIC perde o acesso com revoke all", () => {
    expect(sqlExecutavel).toMatch(REVOKE_PUBLIC);
  });

  it("anon e authenticated são revogados ANTES de receber o grant (fail-closed)", () => {
    const posicaoRevoke = sqlExecutavel.search(REVOKE_ANON_AUTH);
    const posicaoGrant = sqlExecutavel.search(GRANT_ANON_AUTH);
    expect(posicaoRevoke).toBeGreaterThan(-1);
    expect(posicaoGrant).toBeGreaterThan(posicaoRevoke);
  });

  it("anon recebe EXECUTE", () => {
    expect(sqlExecutavel).toMatch(GRANT_ANON_AUTH);
  });

  it("authenticated recebe EXECUTE", () => {
    expect(sqlExecutavel).toMatch(GRANT_ANON_AUTH);
  });

  it("nenhum grant de EXECUTE vai para PUBLIC", () => {
    expect(sqlExecutavel).not.toMatch(
      new RegExp(`grant execute on function ${FUNCAO_ALVO}\\s*to[^;]*\\bpublic\\b`, "i"),
    );
  });

  it("nenhum grant de EXECUTE vai para service_role (nem há menção no arquivo)", () => {
    expect(sqlExecutavel).not.toMatch(
      new RegExp(`grant execute on function ${FUNCAO_ALVO}\\s*to[^;]*service_role`, "i"),
    );
    expect(sql)
      .not.toContain("service_role");
  });
});

describe("migration 128: validação final embutida", () => {
  it("confere a assinatura com to_regprocedure e aborta se ela não existir", () => {
    expect(sqlExecutavel).toContain("to_regprocedure('public.pub_fidelidade_regra(bigint)')");
    expect(sqlExecutavel).toMatch(/if v_oid is null then/);
  });

  it("confere SECURITY DEFINER lendo prosecdef em pg_proc", () => {
    expect(sqlExecutavel).toContain("v_prosecdef");
    expect(sqlExecutavel).toMatch(/select\s+p\.prosecdef,\s*p\.proconfig/);
    expect(sqlExecutavel).toMatch(/if not coalesce\(v_prosecdef, false\) then/);
  });

  it("confere search_path=public em proconfig", () => {
    expect(sqlExecutavel).toContain("'search_path=public' = any (v_proconfig)");
  });

  it("confere que anon TEM EXECUTE", () => {
    expect(sqlExecutavel).toMatch(privilegioDoPapel("anon"));
  });

  it("confere que authenticated TEM EXECUTE", () => {
    expect(sqlExecutavel).toMatch(privilegioDoPapel("authenticated"));
  });

  it("confere PUBLIC por aclexplode (grantee = 0), nunca por has_function_privilege('public', ...)", () => {
    expect(sqlExecutavel).toContain("aclexplode(");
    expect(sqlExecutavel).toContain("grantee = 0");
    expect(sqlExecutavel).toContain("acldefault('f', p.proowner)");
    expect(sqlExecutavel).not.toMatch(/has_function_privilege\(\s*'public'/);
  });
});

describe("migration 128: transação e recarga do schema", () => {
  it("roda entre begin e commit e avisa o PostgREST no fim", () => {
    expect(sql)
      .toMatch(/^begin;/m);
    expect(sql)
      .toMatch(/^commit;/m);
    expect(sql)
      .toContain("notify pgrst, 'reload schema'");
  });
});

describe("migration 128: escopo restrito a ACL", () => {
  it("não recria o corpo de pub_fidelidade_regra", () => {
    expect(sqlExecutavel).not.toMatch(/create\s+(or\s+replace\s+)?function\s+public\.pub_fidelidade_regra\b/i);
  });

  it.each([
    ["ALTER FUNCTION", /\balter\s+function\b/i],
    ["DROP FUNCTION", /\bdrop\s+function\b/i],
  ])("não usa %s", (_comando, padrao) => {
    expect(sqlExecutavel).not.toMatch(padrao);
  });

  it("não concede nem revoga privilégio de tabela", () => {
    expect(sqlExecutavel).not.toMatch(/\b(grant|revoke)\s+(all\s+)?(select|insert|update|delete|all)\b[^;]*\bon\s+(table\s+)?public\.\w+/i);
  });

  it("não cria, altera nem remove policies", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+policy\b/i);
  });

  it("não grava, apaga nem trunca dados em SQL executável", () => {
    expect(sqlExecutavel).not.toMatch(/^\s*(insert into|update\s+public\.|delete from|truncate)\s/im);
  });

  it("nenhuma outra função aparece em SQL executável além de pub_fidelidade_regra", () => {
    // O comment on function da própria função é documentação e sai da checagem.
    const semDocumentacao = sqlExecutavel.replace(
      /comment on function public\.pub_fidelidade_regra\(bigint\) is[\s\S]*?;/, "",
    );
    expect(semDocumentacao).not.toMatch(/\bfunction\s+public\.(?!pub_fidelidade_regra\b)\w+/i);
  });
});
