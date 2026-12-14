// Toda RPC app_captacao_* tem de passar pelo portão, e o portão em vigor exige super admin (330).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseRollbackSql } from "../../server/release-prod-migrate.js";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const PORTAO = "app_captacao_exigir_gestor";

// Última definição de cada função app_captacao_* (na ordem do número da migration), sem os comentários.
const definicoes = new Map();
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort((a, b) => parseInt(a, 10) - parseInt(b, 10))) {
  const sql = fs.readFileSync(path.join(DIR, f), "utf8").replace(/--.*$/gm, "");
  for (const m of sql.matchAll(/create\s+or\s+replace\s+function\s+public\.(app_captacao_\w+)\s*\([\s\S]*?\bas\s+\$\$([\s\S]*?)\$\$/gi)) {
    definicoes.set(m[1], { arquivo: f, corpo: m[2], trigger: /returns\s+trigger/i.test(m[0]) });
  }
}

describe("captação ativa: somente super admin no servidor", () => {
  it("o portão em vigor exige app_is_super e não aceita gestor da loja", () => {
    const { corpo } = definicoes.get(PORTAO);
    expect(corpo).toMatch(/app_is_super\(\)\s+is\s+not\s+true/);
    expect(corpo).not.toContain("app_pp_gestor_da_loja");
    expect(corpo).toContain("42501");
  });

  const rpcs = [...definicoes].filter(([nome, d]) => nome !== PORTAO && !d.trigger);
  it("há as 9 RPCs esperadas", () => {
    expect(rpcs.map(([n]) => n).sort()).toEqual([
      "app_captacao_bloquear", "app_captacao_config_ler", "app_captacao_config_salvar", "app_captacao_gerar_fila_simulada",
      "app_captacao_importar", "app_captacao_listar", "app_captacao_marcar", "app_captacao_modelo_salvar", "app_captacao_resumo",
    ]);
  });
  it.each(rpcs)("%s passa pelo portão", (_nome, { corpo }) => {
    expect(corpo).toContain(`perform public.${PORTAO}(p_loja_id)`);
  });

  it("o rollback da 330 é o que o executor lê e volta à regra da 319", () => {
    const rollback = parseRollbackSql(fs.readFileSync(path.join(DIR, "330_captacao_somente_super_admin.sql"), "utf8"));
    expect(rollback).toContain("app_pp_gestor_da_loja(p_loja_id)");
    expect(rollback.trim().endsWith(";")).toBe(true);
  });
});
