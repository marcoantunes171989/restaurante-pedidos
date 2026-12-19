import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

// Guarda estrutural da migration 129: endurecimento multi-empresa da fila
// tab_impressoes_cozinha (policies por loja + ACL mínima). A migration também
// se valida em runtime (bloco `do $$` final); este teste é a segunda camada,
// roda sem Postgres e falha se alguém remover a proteção do arquivo.
const TABELA = "tab_impressoes_cozinha";
const lerMigration = (nome) => readFileSync(`supabase/migrations/${nome}`, "utf8");

const sql = lerMigration("129_hardening_fila_impressoes.sql");

// Sem comentários de linha: o cabeçalho cita de propósito a policy antiga
// removida e o que NÃO é tocado (ex.: tab_impressoras), o que daria falso
// positivo numa regex sobre o texto bruto.
const sqlExecutavel = sql
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

const migrationsIrmas = [
  lerMigration("125_dispositivos_sessao_seguros.sql"),
  lerMigration("126_reparo_acl_sessao_iniciar.sql"),
  lerMigration("127_reparo_acl_sessao_encerrar.sql"),
  lerMigration("128_reparo_acl_fidelidade_publica.sql"),
];

/** Texto de cada `create policy ... ;` do SQL (sem o prefixo). */
const policiesCriadas = (texto) => texto.split(/create policy/i).slice(1).map((bloco) => bloco.split(";")[0]);

/** Instruções grant/revoke sobre a tabela dada. */
const concessoesDaTabela = (texto, tabela) =>
  texto.match(new RegExp(`\\b(grant|revoke)[^;]*\\bon table\\s+public\\.${tabela}[^;]*;`, "gi")) || [];

/** Somente os GRANT (sem revoke) da tabela da fila. */
const grantsDaFila = () => concessoesDaTabela(sqlExecutavel, TABELA).filter((s) => /^grant/i.test(s.trim()));

/** Regex de uma policy nova da fila, para o comando indicado, restrita a authenticated. */
const policyPara = (sufixo, comando) =>
  new RegExp(`create policy "${TABELA}_${sufixo}_tenant"[\\s\\S]*?for ${comando}[\\s\\S]*?to authenticated`, "i");

describe("migration 129: migrations irmãs e policy antiga", () => {
  it("o arquivo existe e tem conteúdo", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
  });

  it("as migrations 125 a 128 não mencionam a tabela da fila (continuam intocadas)", () => {
    migrationsIrmas.forEach((texto) => expect(texto).not.toContain(TABELA));
  });

  it('remove a policy antiga "tab_impressoes_cozinha_all" com DROP POLICY IF EXISTS', () => {
    expect(sql)
      .toMatch(/drop policy if exists "tab_impressoes_cozinha_all" on public\.tab_impressoes_cozinha/i);
  });

  it("nenhuma policy nova usa using(true) nem with check(true)", () => {
    // Só os blocos create policy: a mensagem de erro da validação cita
    // "using(true)" como texto descritivo, não como SQL.
    const blocos = policiesCriadas(sqlExecutavel);
    expect(blocos.length)
      .toBeGreaterThan(0);
    for (const bloco of blocos) {
      expect(bloco)
        .not.toMatch(/using\s*\(\s*true\s*\)/i);
      expect(bloco)
        .not.toMatch(/with check\s*\(\s*true\s*\)/i);
    }
  });
});

describe("migration 129: policies SELECT, INSERT e UPDATE (sem DELETE nem FOR ALL)", () => {
  it.each([
    ["SELECT", "select", "select"],
    ["INSERT", "insert", "insert"],
    ["UPDATE", "update", "update"],
  ])("cria a policy de %s para authenticated", (_rotulo, sufixo, comando) => {
    expect(sql).toMatch(policyPara(sufixo, comando));
  });

  it("não cria policy de DELETE", () => {
    for (const bloco of policiesCriadas(sqlExecutavel)) {
      expect(bloco)
        .not.toMatch(/for delete/i);
    }
  });

  it("não cria policy FOR ALL", () => {
    const blocos = policiesCriadas(sqlExecutavel);
    expect(blocos.length)
      .toBeGreaterThan(0);
    for (const bloco of blocos) {
      expect(bloco)
        .not.toMatch(/for all/i);
    }
  });

  it("não cria policy para anon", () => {
    for (const bloco of policiesCriadas(sqlExecutavel)) {
      expect(bloco)
        .not.toMatch(/\bto anon\b/i);
    }
  });
});

describe("migration 129: regra de loja fail-closed", () => {
  it("usa public.app_is_super()", () => {
    expect(sql)
      .toContain("public.app_is_super()");
  });

  it("usa public.app_loja_id()", () => {
    expect(sql)
      .toContain("public.app_loja_id()");
  });

  it("exige loja_id is not null", () => {
    expect(sql)
      .toMatch(/loja_id\s+is\s+not\s+null/i);
  });

  it("as policies repetem a mesma expressão segura por loja", () => {
    const expressaoPorLoja = /loja_id is not null\s+and \(\s+public\.app_is_super\(\)\s+or loja_id = public\.app_loja_id\(\)\s+\)/g;
    const ocorrencias = sql.match(expressaoPorLoja) || [];
    // select, insert, update USING e update WITH CHECK
    expect(ocorrencias.length).toBeGreaterThanOrEqual(4);
  });
});

describe("migration 129: ACL da tabela", () => {
  it("revoga tudo de PUBLIC, anon e authenticated", () => {
    expect(sql)
      .toMatch(/revoke all privileges on table public\.tab_impressoes_cozinha from public, anon, authenticated/i);
  });

  it("devolve apenas SELECT, INSERT e UPDATE a authenticated", () => {
    expect(sql)
      .toMatch(/grant select, insert, update on table public\.tab_impressoes_cozinha to authenticated/i);
  });

  it("nenhum grant de DELETE, TRUNCATE, TRIGGER, REFERENCES ou MAINTAIN", () => {
    const grants = grantsDaFila();
    expect(grants.length)
      .toBeGreaterThan(0);
    for (const g of grants) {
      const minusculo = g.toLowerCase();
      expect(minusculo).not.toMatch(/\bdelete\b/);
      expect(minusculo).not.toMatch(/\btruncate\b/);
      expect(minusculo).not.toMatch(/\btrigger\b/);
      expect(minusculo).not.toMatch(/\breferences\b/);
      expect(minusculo).not.toMatch(/\bmaintain\b/);
    }
  });

  it("anon não recebe grant nesta tabela", () => {
    for (const g of grantsDaFila()) {
      expect(g)
        .not.toMatch(/\bto\b[^;]*\banon\b/i);
    }
  });

  it("PUBLIC não recebe grant nesta tabela", () => {
    for (const g of grantsDaFila()) {
      expect(g)
        .not.toMatch(/\bto\b[^;]*\bpublic\b/i);
    }
  });

  it("service_role não aparece em nenhum grant nem revoke da tabela", () => {
    const instrucoes = concessoesDaTabela(sqlExecutavel, TABELA);
    expect(instrucoes.length).toBeGreaterThan(0);
    for (const instrucao of instrucoes) {
      expect(instrucao.toLowerCase()).not.toContain("service_role");
    }
  });
});

describe("migration 129: validação final embutida", () => {
  it("confere a ACL real por has_table_privilege e aclexplode", () => {
    expect(sql)
      .toContain("has_table_privilege(");
    expect(sql)
      .toContain("aclexplode(");
  });

  it("confere as policies em pg_policies", () => {
    expect(sql)
      .toContain("from pg_policies");
  });
});

describe("migration 129: o que ela não faz", () => {
  it("não cita pub_criar_pedido_v2", () => {
    expect(sql)
      .not.toContain("pub_criar_pedido_v2");
  });

  it("não reativa a migration 119", () => {
    expect(sql.toLowerCase())
      .not.toMatch(/reativ\w*\s+.*119|119.*reativ/);
  });

  it("não altera tab_impressoras (só pode citá-la em comentário de escopo)", () => {
    expect(sqlExecutavel).not.toMatch(/\btab_impressoras\b/);
  });

  it("não insere, atualiza nem apaga registros da fila", () => {
    expect(sql)
      .not.toMatch(/^\s*insert into public\.tab_impressoes_cozinha/im);
    expect(sql)
      .not.toMatch(/^\s*update public\.tab_impressoes_cozinha\s+set/im);
    expect(sql)
      .not.toMatch(/^\s*delete from public\.tab_impressoes_cozinha/im);
  });
});
