import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 130: reparo SOMENTE de ACL de
// public.app_is_super() e public.app_loja_id(). Corpo, tabelas, políticas e
// outras RPCs (app_caller_email, app_sessao_*, pub_*) não podem ser tocados.
// A migration se autovalida em runtime; este teste é a segunda camada e roda
// sem Postgres.
const sql = readFileSync("supabase/migrations/130_reparo_acl_helpers_tenant.sql", "utf8");
const migration129 = readFileSync("supabase/migrations/129_hardening_fila_impressoes.sql", "utf8");

// Sem comentários de linha: citar nomes na explicação é permitido; alterá-los
// em SQL executável não.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

// Instruções grant/revoke executáveis (evita falso positivo de comentários e
// de docstrings de COMMENT ON FUNCTION ao procurar service_role/postgres).
const instrucoesDeAcl = sqlExecutavel.match(/\b(grant|revoke)\b[^;]*;/gi) || [];

// Remove também os `comment on function ... is '...';`, que citam de propósito
// tab_impressoes_cozinha e as migrations 097/129. O fim do bloco é `';` + quebra
// de linha: um `[\s\S]*?;` simples pararia num ";" dentro do texto da docstring.
const semDocstrings = sqlExecutavel.replace(/comment on function[\s\S]*?';\n/gi, "");

/** Funções-alvo e as regex de suas instruções de ACL. */
const alvos = {
  app_is_super: "app_is_super",
  app_loja_id: "app_loja_id",
};
const instrucaoDa = (funcao, inicio, fim) =>
  new RegExp(`${inicio} on function public\\.${funcao}\\(\\)\\s*${fim}`);

describe("migration 130: arquivo e assinaturas", () => {
  it("o arquivo existe e tem conteúdo", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
  });

  it.each([["public.app_is_super()"], ["public.app_loja_id()"]])("referencia %s", (assinatura) => {
    expect(sql).toContain(assinatura);
  });
});

// Mesmo roteiro de ACL para as duas funções.
describe.each([[alvos.app_is_super], [alvos.app_loja_id]])("migration 130: ACL de %s()", (funcao) => {
  it("PUBLIC perde o acesso com revoke all", () => {
    expect(sqlExecutavel).toMatch(instrucaoDa(funcao, "revoke all", "from public"));
  });

  it("anon e authenticated são revogados ANTES do grant (fail-closed)", () => {
    const posicaoRevoke = sqlExecutavel.search(instrucaoDa(funcao, "revoke all", "from anon, authenticated"));
    const posicaoGrant = sqlExecutavel.search(instrucaoDa(funcao, "grant execute", "to authenticated"));
    expect(posicaoRevoke).toBeGreaterThan(-1);
    expect(posicaoGrant).toBeGreaterThan(posicaoRevoke);
  });

  it("só authenticated recebe EXECUTE; anon não recebe grant", () => {
    expect(sqlExecutavel).toMatch(instrucaoDa(funcao, "grant execute", "to authenticated"));
    expect(sqlExecutavel).not.toMatch(instrucaoDa(funcao, "grant execute", "to[^;]*anon"));
  });
});

describe("migration 130: nenhum grant para PUBLIC ou anon nas duas funções", () => {
  it.each([
    ["PUBLIC", /grant execute on function public\.(app_is_super|app_loja_id)\(\)\s*to[^;]*\bpublic\b/i],
    ["anon", /grant execute on function public\.(app_is_super|app_loja_id)\(\)\s*to[^;]*\banon\b/i],
  ])("nenhum GRANT EXECUTE para %s", (_papel, padrao) => {
    expect(sqlExecutavel).not.toMatch(padrao);
  });
});

describe("migration 130: service_role e postgres ficam de fora das instruções de ACL", () => {
  it("o arquivo tem instruções de grant/revoke", () => {
    expect(instrucoesDeAcl.length).toBeGreaterThan(0);
  });

  it("nenhuma instrução de ACL cita service_role", () => {
    for (const instrucao of instrucoesDeAcl) {
      expect(instrucao.toLowerCase()).not.toContain("service_role");
    }
  });

  it("nenhuma instrução de ACL cita postgres", () => {
    for (const instrucao of instrucoesDeAcl) {
      expect(instrucao.toLowerCase()).not.toContain("postgres");
    }
  });
});

describe("migration 130: pré-checagem com to_regprocedure antes de mexer na ACL", () => {
  it.each([
    ["app_is_super", /to_regprocedure\('public\.app_is_super\(\)'\)\s*is null/, /revoke all on function public\.app_is_super\(\)/],
    ["app_loja_id", /to_regprocedure\('public\.app_loja_id\(\)'\)\s*is null/, /revoke all on function public\.app_loja_id\(\)/],
  ])("%s() é checada antes do primeiro REVOKE", (_funcao, padraoPrecheck, padraoRevoke) => {
    const posicaoPrecheck = sqlExecutavel.search(padraoPrecheck);
    const posicaoRevoke = sqlExecutavel.search(padraoRevoke);
    expect(posicaoPrecheck).toBeGreaterThan(-1);
    expect(posicaoRevoke).toBeGreaterThan(posicaoPrecheck);
  });

  it("aborta com RAISE EXCEPTION se alguma função não existir", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'precheck 130:/);
  });
});

describe("migration 130: validação final embutida", () => {
  it("consulta pg_proc", () => {
    expect(sqlExecutavel).toContain("pg_proc");
  });

  it("valida as duas funções no mesmo laço (array com as duas assinaturas)", () => {
    expect(sqlExecutavel).toMatch(/array\['public\.app_is_super\(\)',\s*'public\.app_loja_id\(\)'\]/);
  });

  it("confere SECURITY DEFINER lendo prosecdef", () => {
    expect(sqlExecutavel).toContain("v_prosecdef");
    expect(sqlExecutavel).toMatch(/select\s+p\.prosecdef,\s*p\.proconfig/);
    expect(sqlExecutavel).toMatch(/if not coalesce\(v_prosecdef, false\) then/);
  });

  it("confere o dono (postgres) via pg_get_userbyid(proowner)", () => {
    expect(sqlExecutavel).toContain("pg_get_userbyid(p.proowner)");
    expect(sqlExecutavel).toMatch(/v_owner is distinct from 'postgres'/);
  });

  it("confere search_path=public em proconfig", () => {
    expect(sqlExecutavel).toContain("'search_path=public' = any (v_proconfig)");
  });

  it("confere que authenticated TEM EXECUTE", () => {
    expect(sqlExecutavel).toMatch(/has_function_privilege\('authenticated', v_nome, 'execute'\)/);
  });

  it("confere que anon NÃO tem EXECUTE", () => {
    expect(sqlExecutavel).toMatch(/has_function_privilege\('anon', v_nome, 'execute'\)/);
  });

  it("confere PUBLIC por aclexplode (grantee = 0), nunca por has_function_privilege('public', ...)", () => {
    expect(sqlExecutavel).toContain("aclexplode(");
    expect(sqlExecutavel).toContain("grantee = 0");
    expect(sqlExecutavel).not.toMatch(/has_function_privilege\(\s*'public'/);
  });

  it("o ACL do service_role fica fora do escopo, e o arquivo documenta isso", () => {
    expect(sql)
      .toMatch(/service_role.*fora de escopo|fora de escopo.*service_role/is);
  });
});

describe("migration 130: transação e recarga do schema", () => {
  it("roda entre begin e commit e avisa o PostgREST no fim", () => {
    expect(sql)
      .toMatch(/^begin;/m);
    expect(sql)
      .toMatch(/^commit;/m);
    expect(sql)
      .toContain("notify pgrst, 'reload schema'");
  });
});

describe("migration 130: escopo restrito a ACL", () => {
  it("não cria nem substitui função", () => {
    expect(sqlExecutavel).not.toMatch(/create\s+(or\s+replace\s+)?function\b/i);
  });

  it.each([
    ["ALTER FUNCTION", /\balter\s+function\b/i],
    ["DROP FUNCTION", /\bdrop\s+function\b/i],
  ])("não usa %s", (_comando, padrao) => {
    expect(sqlExecutavel).not.toMatch(padrao);
  });

  it("não concede nem revoga privilégio de tabela", () => {
    expect(sqlExecutavel).not.toMatch(
      /\b(grant|revoke)\s+(all\s+)?(select|insert|update|delete|all)\b[^;]*\bon\s+(table\s+)?public\.\w+/i,
    );
  });

  it("não cria, altera nem remove policies", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+policy\b/i);
  });

  it("não grava, apaga nem trunca dados em SQL executável", () => {
    expect(sqlExecutavel).not.toMatch(/^\s*(insert into|update\s+public\.|delete from|truncate)\s/im);
  });
});

describe("migration 130: objetos citados só em docstring, nunca alterados", () => {
  it.each([
    ["tab_impressoes_cozinha", "não altera"],
    ["tab_impressoras", "não menciona fora de comentário/docstring"],
    ["app_caller_email", "não toca"],
    ["app_sessao_iniciar", "não toca"],
    ["app_sessao_encerrar", "não toca"],
    ["pub_fidelidade_regra", "não toca"],
    ["pub_criar_pedido_v2", "não toca"],
  ])("%s: nunca aparece em SQL executável", (objeto) => {
    expect(semDocstrings).not.toContain(objeto);
  });

  it("nenhuma outra função além de app_is_super e app_loja_id aparece em SQL executável", () => {
    expect(semDocstrings)
      .not.toMatch(/\bfunction\s+public\.(?!app_is_super\b|app_loja_id\b)\w+/i);
  });
});

describe("migration 130: numeração (a 119 segue pausada)", () => {
  // A reserva do número 131 citada no cabeçalho da 130 foi realocada por
  // decisão humana (gate R0H-B.1) para a 131_canonical_application_table_acl_
  // hardening.sql, então a existência da 131 é legítima e não é conferida aqui.
  // A sequência dali em diante é assunto do Release Manifest.
  const arquivosDeMigration = readdirSync("supabase/migrations");

  it("não há migration 119 em supabase/migrations", () => {
    expect(arquivosDeMigration.some((arquivo) => /^119_/.test(arquivo))).toBe(false);
  });

  it("o arquivo 130 não contém texto de reativação da 119", () => {
    expect(sql.toLowerCase())
      .not.toMatch(/reativ\w*\s+.*119|119.*reativ/);
  });
});

describe("migration 130: a migration 129 continua idêntica byte a byte", () => {
  it("o SHA-256 da 129 é o auditado no Gate 8.84B", () => {
    const hashDa129 = createHash("sha256").update(migration129).digest("hex");
    expect(hashDa129).toBe("9a93ec996c30e04348ca2544422252ec51cd168051e66683aa0ae56d5487152b");
  });
});
