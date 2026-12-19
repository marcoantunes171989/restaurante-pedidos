import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 131 (gates R0D a R0H-B.1): endurecimento de
// ACL de TABELAS apenas. Revoga MAINTAIN, REFERENCES, TRIGGER e TRUNCATE de
// anon/authenticated nas tabelas existentes e nos default privileges futuros do
// dono postgres. Não toca function, sequence, policy/RLS, dados nem system
// roles. A migration se autovalida em runtime (precheck e postcheck com
// has_table_privilege, aclexplode e pg_default_acl); este teste é a segunda
// camada e roda sem Postgres.
const sql = readFileSync("supabase/migrations/131_canonical_application_table_acl_hardening.sql", "utf8");
const migration130 = readFileSync("supabase/migrations/130_reparo_acl_helpers_tenant.sql", "utf8");

// Sem comentários de linha: explicar por que service_role/supabase_admin não
// são tocados é permitido; mexer neles em SQL executável não.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");
const sqlExecutavelMinusculo = sqlExecutavel.toLowerCase();

// Instruções grant/revoke/alter default privileges executáveis, para conferir
// system roles sem falso positivo vindo da documentação.
const instrucoesDeAcl = sqlExecutavel.match(/\b(grant|revoke|alter\s+default\s+privileges)\b[^;]*;/gi) || [];

/** Afirma que nenhuma instrução de ACL cita o nome dado. */
const nenhumaInstrucaoCita = (nome) => {
  for (const instrucao of instrucoesDeAcl) {
    expect(instrucao.toLowerCase()).not.toContain(nome);
  }
};

describe("migration 131: arquivo e transação", () => {
  it("o arquivo existe e tem conteúdo", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
  });

  it("roda entre begin e commit", () => {
    expect(sql)
      .toMatch(/^begin;/m);
    expect(sql)
      .toMatch(/^commit;/m);
  });
});

describe("migration 131: nada executa depois do COMMIT (gate R0H-B.3)", () => {
  // O NOTIFY pgrst que existia após o COMMIT foi removido: a migration não
  // altera nada exposto pelo PostgREST, e SQL depois do COMMIT faria um erro
  // ser reportado com o banco já confirmado. Usa o texto sem comentários para
  // não confundir documentação com SQL, e o texto bruto para provar que nem
  // comentário sobra após o COMMIT.
  it("não há NOTIFY em forma alguma (nem em comentário)", () => {
    expect(sqlExecutavelMinusculo).not.toContain("notify");
    expect(sql.toLowerCase())
      .not.toContain("notify");
  });

  it("COMMIT é o último comando executável", () => {
    const semFinalEmBranco = sqlExecutavel.replace(/\s+$/, "");
    expect(semFinalEmBranco.toLowerCase().endsWith("commit;")).toBe(true);
  });

  it("depois de 'commit;' não resta nada, nem comentário", () => {
    const posicaoCommit = sql.toLowerCase().lastIndexOf("commit;");
    expect(posicaoCommit).toBeGreaterThan(-1);
    const resto = sql.slice(posicaoCommit + "commit;".length);
    expect(resto.trim())
      .toBe("");
  });
});

describe("migration 131: revoga exatamente os quatro privilégios residuais", () => {
  it.each([
    ["MAINTAIN", /revoke\s+maintain,/],
    ["REFERENCES", /references,\s*trigger/],
    ["TRIGGER", /trigger,\s*truncate/],
    ["TRUNCATE (privilégio, não comando de dados)", /maintain,\s*references,\s*trigger,\s*truncate/],
  ])("revoga %s", (_privilegio, padrao) => {
    expect(sqlExecutavelMinusculo).toMatch(padrao);
  });

  it("nunca usa REVOKE ALL em tabelas", () => {
    expect(sqlExecutavelMinusculo).not.toMatch(/revoke\s+all\s+(privileges\s+)?on\s+table/);
  });

  it("não revoga SELECT, INSERT, UPDATE nem DELETE de tabela alguma", () => {
    expect(sqlExecutavelMinusculo).not.toMatch(
      /revoke\s+(select|insert|update|delete)[^;]*\son\s+table\s+public\.%i/,
    );
    expect(sqlExecutavelMinusculo).not.toMatch(
      /revoke\s+(select|insert|update|delete)[^;]*\son\s+table\s+public\.\w+/,
    );
  });
});

describe("migration 131: tabelas por catálogo, roles fixas e identificador protegido", () => {
  it("percorre pg_class/pg_namespace só no schema public, tabelas comuns e particionadas", () => {
    expect(sqlExecutavel).toMatch(/n\.nspname\s*=\s*'public'/);
    expect(sqlExecutavel).toMatch(/c\.relkind\s+in\s*\(\s*'r'\s*,\s*'p'\s*\)/);
  });

  it("monta o REVOKE dinâmico com format('%I', ...) para o nome da tabela", () => {
    expect(sqlExecutavel).toMatch(/format\(\s*\n?\s*'revoke maintain, references, trigger, truncate on table public\.%I from %I'/);
  });

  it("as roles-alvo são um array literal fixo ['anon','authenticated'], não vêm de consulta a catálogo", () => {
    expect(sqlExecutavel).toMatch(/v_roles\s+text\[\]\s*:=\s*array\['anon',\s*'authenticated'\]/);
  });

  it.each([["anon"], ["authenticated"]])("tem %s como alvo", (papel) => {
    expect(sqlExecutavel).toContain(`'${papel}'`);
  });
});

describe("migration 131: default privileges só do dono postgres", () => {
  it("tem o ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public ... ON TABLES", () => {
    expect(sqlExecutavelMinusculo).toMatch(
      /alter default privileges for role postgres in schema public\s+revoke maintain, references, trigger, truncate on tables from anon, authenticated/,
    );
  });

  it("nenhum ALTER DEFAULT PRIVILEGES vale para outro dono", () => {
    const alteracoes = sqlExecutavel.match(/alter\s+default\s+privileges\s+for\s+role\s+(\S+)/gi) || [];
    expect(alteracoes.length).toBeGreaterThan(0);
    for (const instrucao of alteracoes) {
      expect(instrucao.toLowerCase()).toMatch(/for\s+role\s+postgres\b/);
    }
  });

  it("não há ALTER DEFAULT PRIVILEGES para sequences nem para functions", () => {
    expect(sqlExecutavelMinusculo).not.toMatch(/alter default privileges[^;]*on\s+sequences/);
    expect(sqlExecutavelMinusculo).not.toMatch(/alter default privileges[^;]*on\s+functions/);
  });
});

describe("migration 131: system roles fora das instruções executáveis", () => {
  it("o arquivo tem instruções de grant, revoke ou alter default privileges", () => {
    expect(instrucoesDeAcl.length).toBeGreaterThan(0);
  });

  it.each([["service_role"], ["supabase_admin"], ["supabase_auth_admin"]])(
    "nenhuma instrução executável cita %s",
    (papelDeSistema) => {
      nenhumaInstrucaoCita(papelDeSistema);
    },
  );

  it("service_role e supabase_admin aparecem só em comentário de documentação", () => {
    expect(sql)
      .toMatch(/service_role/);
    expect(sql)
      .toMatch(/supabase_admin/);
    expect(sqlExecutavel).not.toMatch(/service_role/);
    expect(sqlExecutavel).not.toMatch(/supabase_admin/);
  });
});

describe("migration 131: function, sequence, policy e dados ficam intocados", () => {
  it("não cria, altera nem remove function", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+(or\s+replace\s+)?function\b/i);
  });

  it("não concede nem revoga nada ON FUNCTION", () => {
    expect(sqlExecutavel).not.toMatch(/\b(grant|revoke)\b[^;]*\bon\s+function\b/i);
  });

  it("não mexe em sequence (ALTER SEQUENCE, GRANT/REVOKE ON SEQUENCE)", () => {
    expect(sqlExecutavel).not.toMatch(/\balter\s+sequence\b/i);
    expect(sqlExecutavel).not.toMatch(/\b(grant|revoke)\b[^;]*\bon\s+sequence\b/i);
  });

  it("não mexe em policy nem liga/desliga RLS", () => {
    expect(sqlExecutavel).not.toMatch(/\b(create|alter|drop)\s+policy\b/i);
    expect(sqlExecutavel).not.toMatch(/\b(enable|disable)\s+row\s+level\s+security\b/i);
  });

  it("não grava nem apaga dados em SQL executável", () => {
    expect(sqlExecutavel).not.toMatch(/^\s*(insert into|update\s+public\.|delete from)\s/im);
    // TRUNCATE só aparece como nome de privilégio dentro de REVOKE/GRANT,
    // nunca como comando (`truncate table ...`).
    expect(sqlExecutavelMinusculo).not.toMatch(/truncate\s+table\b/);
  });

  it("não valida contagem de EXECUTE de functions (fora do escopo desta migration)", () => {
    expect(sql.toLowerCase())
      .not.toMatch(/anon execute\s*=\s*0/);
    expect(sql.toLowerCase())
      .not.toMatch(/has_function_privilege/);
  });
});

describe("migration 131: pré-checagem fail-closed antes de qualquer REVOKE/ALTER", () => {
  it("aborta com RAISE EXCEPTION prefixado 'precheck 131:'", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'precheck 131:/);
  });

  it("a pré-checagem vem antes do REVOKE dinâmico", () => {
    const posicaoPrecheck = sqlExecutavel.search(/raise exception 'precheck 131:/);
    const posicaoRevoke = sqlExecutavel.search(
      /revoke maintain, references, trigger, truncate on table public\.%I from %I/,
    );
    expect(posicaoPrecheck).toBeGreaterThan(-1);
    expect(posicaoRevoke).toBeGreaterThan(-1);
    expect(posicaoPrecheck).toBeLessThan(posicaoRevoke);
  });

  it("cobre tab_acessos (SELECT liberado; INSERT, UPDATE e DELETE não)", () => {
    expect(sqlExecutavel).toMatch(/precheck 131:.*tab_acessos.*SELECT/is);
  });

  it("cobre tab_impressoes_cozinha (SELECT, INSERT e UPDATE liberados; DELETE não)", () => {
    expect(sqlExecutavel).toMatch(/precheck 131:.*tab_impressoes_cozinha/is);
  });
});

describe("migration 131: validação final (postcheck)", () => {
  it("aborta com RAISE EXCEPTION prefixado 'validação 131:'", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'validação 131:/);
  });

  it("confirma resíduo zero em anon e authenticated por has_table_privilege, em laço sobre todas as tabelas", () => {
    expect(sqlExecutavel).toMatch(/has_table_privilege\('anon', v_reloid, v_priv\)/);
    expect(sqlExecutavel).toMatch(/has_table_privilege\('authenticated', v_reloid, v_priv\)/);
  });

  it("preserva o contrato de tab_acessos", () => {
    expect(sqlExecutavel).toMatch(/tab_acessos — authenticated deveria continuar com SELECT/);
    expect(sqlExecutavel).toMatch(/tab_acessos — authenticated NÃO deveria ter INSERT/);
  });

  it("preserva o contrato de tab_impressoes_cozinha", () => {
    expect(sqlExecutavel).toMatch(/tab_impressoes_cozinha — authenticated deveria continuar com SELECT/);
    expect(sqlExecutavel).toMatch(/tab_impressoes_cozinha — authenticated deveria continuar com INSERT/);
    expect(sqlExecutavel).toMatch(/tab_impressoes_cozinha — authenticated NÃO deveria ter DELETE/);
  });

  it("confere os default privileges em pg_default_acl (dono postgres, tipo 'r')", () => {
    expect(sqlExecutavel).toContain("pg_default_acl");
    expect(sqlExecutavel).toMatch(/d\.defaclrole\s*=\s*'postgres'::regrole/);
    expect(sqlExecutavel).toMatch(/d\.defaclobjtype\s*=\s*'r'/);
  });

  it("aceita defaclacl NULL como válido (sem linha = default implícito)", () => {
    expect(sqlExecutavel).toMatch(/if v_default_acl is not null then/);
  });
});

describe("migration 131: proveniência registrada no cabeçalho", () => {
  it("traz o SHA-256 do export R0E.1 do HML", () => {
    expect(sql)
      .toContain("d6df3a4c5550d9deb561312602259b1c08d4b4cd4ec7f90d4f09b84666a82d8b");
  });

  it("traz o retrato numérico do R0H-A (72 tabelas, 67 residuais, 5 já limpas)", () => {
    expect(sql)
      .toMatch(/72\s+tabelas/);
    expect(sql)
      .toMatch(/67\s+com/);
    expect(sql)
      .toMatch(/5\s+já limpas/);
  });

  it("não traz caminho do Windows, segredo, chave nem string de conexão", () => {
    expect(sql)
      .not.toMatch(/[A-Za-z]:\\/);
    expect(sql.toLowerCase())
      .not.toMatch(/service_role_key|anon_key|connection string|postgres:\/\//);
  });
});

describe("migration 131: numeração (realocada, sem reabrir a 119)", () => {
  const arquivosDeMigration = readdirSync("supabase/migrations");

  it("existe exatamente um arquivo numerado 131", () => {
    expect(arquivosDeMigration.filter((arquivo) => /^131_/.test(arquivo)).length).toBe(1);
  });

  // A migration 132 (app_criar_pedido, RPC de criação de pedido do fluxo
  // interno autenticado) usou o "próximo número livre" que o cabeçalho da 131
  // previa para o pedido público seguro, que segue pausado: são assuntos
  // diferentes. A 131 não foi reaberta nem editada por causa disso.
  it("se houver arquivo numerado 132, é um só", () => {
    const arquivosNumerados132 = arquivosDeMigration.filter((arquivo) => /^132_/.test(arquivo));
    expect(arquivosNumerados132.length).toBeLessThanOrEqual(1);
  });

  it("não há migration 119 em supabase/migrations (segue pausada)", () => {
    expect(arquivosDeMigration.some((arquivo) => /^119_/.test(arquivo))).toBe(false);
  });

  it("a 119 só é citada em comentário, nunca em SQL executável", () => {
    expect(sql)
      .toMatch(/119/);
    expect(sqlExecutavel).not.toMatch(/119/);
  });

  it("o cabeçalho registra a realocação da reserva anterior (pedido público seguro)", () => {
    expect(sql.toLowerCase())
      .toMatch(/realoc\w*/);
    expect(sql)
      .toMatch(/pedido público seguro/i);
  });
});

describe("migration 131: a migration 130 continua idêntica byte a byte", () => {
  it("o SHA-256 da 130 é o auditado neste gate", () => {
    const hashDa130 = createHash("sha256").update(migration130).digest("hex");
    expect(hashDa130).toBe("4c674248454afee01f13f809c72f8e7f0461c8ef883a6cbe460377b8928e5e0a");
  });
});
