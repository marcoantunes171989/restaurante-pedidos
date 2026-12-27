// Módulos e telas por empresa: regra de acesso (tela > módulo > plano, demonstração que vence) e
// paridade com o banco (migration 326).
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODULOS_CATALOGO, ajusteVigente, moduloDaTela } from "./modulos.js";
import { bloqueadaPorAjuste, canAccessModule, getBlockedModuleMessage, MODULOS_LABEL, MODULOS_SEMPRE_LIVRES } from "./plans.js";

const PLANO = { id: 1, slug: "start" };
const planoModulos = ["dashboard", "products", "cardapioext", "whatsapp"].map((s) => ({ planoId: 1, moduloSlug: s, podeAcessar: true }));
const base = { assinatura: { lojaId: 9, planoId: 1 }, plano: PLANO, planoModulos, isSuperAdmin: false };
const com = (...liberacoes) => ({ ...base, liberacoes });
const aj = (alvoTipo, alvo, modo, demoFim = null) => ({ lojaId: 9, alvoTipo, alvo, modo, demoFim });
const telas = MODULOS_CATALOGO.flatMap((m) => m.telas.map((t) => t.id));

describe("acesso por módulo e tela", () => {
  it("sem ajuste, nada muda para quem tem, não tem ou está sem plano", () => {
    for (const t of telas) {
      expect(canAccessModule(t, com())).toBe(canAccessModule(t, base));
      expect(bloqueadaPorAjuste(t, base)).toBe(false);
      expect(canAccessModule(t, { isSuperAdmin: false, liberacoes: [] })).toBe(true);
    }
  });

  it("inclui o módulo inteiro e deixa a tela valer acima dele", () => {
    const ctx = com(aj("modulo", "fiscal", "contratado"), aj("tela", "cancelamento-nfe", "removido"));
    expect(canAccessModule("painel-fiscal", ctx)).toBe(true);
    expect(canAccessModule("cancelamento-nfe", ctx)).toBe(false);
    expect(canAccessModule("financeiro", ctx)).toBe(false);
  });

  it("remove o que o plano dava, inclusive de empresa sem plano", () => {
    expect(canAccessModule("products", com(aj("modulo", "cardapio", "removido")))).toBe(false);
    expect(canAccessModule("cashier", { liberacoes: [aj("tela", "cashier", "removido")] })).toBe(false);
    expect(bloqueadaPorAjuste("cashier", { liberacoes: [aj("tela", "cashier", "removido")] })).toBe(true);
  });

  it("demonstração vale até o último dia e depois volta ao plano", () => {
    const lib = [aj("modulo", "delivery", "demo", "2026-12-20")];
    expect(ajusteVigente("entregadores", lib, "2026-12-20")?.modo).toBe("demo");
    expect(ajusteVigente("entregadores", lib, "2026-12-21")).toBeNull();
    const vencida = com(aj("modulo", "financeiro", "demo", "2001-01-01"), aj("modulo", "delivery", "demo", "2001-01-01"));
    expect(canAccessModule("lancamentos", vencida)).toBe(false);
    expect(bloqueadaPorAjuste("lancamentos", vencida)).toBe(true);
    expect(canAccessModule("cardapioext", vencida)).toBe(true); // o plano já dava
    expect(getBlockedModuleMessage("lancamentos", vencida.liberacoes).titulo).toBe("Demonstração encerrada");
  });

  it("Fornecedores acompanha Contas a Pagar, no plano e nos ajustes", () => {
    expect(canAccessModule("fornecedores", base)).toBe(false);
    expect(canAccessModule("fornecedores", com(aj("tela", "contas-pagar", "contratado")))).toBe(true);
    expect(canAccessModule("fornecedores", { liberacoes: [aj("modulo", "financeiro", "removido")] })).toBe(false);
    expect(getBlockedModuleMessage("fornecedores", [aj("modulo", "financeiro", "removido")])).toMatchObject({ titulo: "Módulo não liberado", descricao: expect.stringContaining("Contas a Pagar") });
  });

  it("essenciais nunca fecham e o administrador geral passa", () => {
    for (const t of MODULOS_SEMPRE_LIVRES) expect(canAccessModule(t, com(aj("tela", t, "removido")))).toBe(true);
    expect(canAccessModule("fiscal", { ...com(aj("modulo", "fiscal", "removido")), isSuperAdmin: true })).toBe(true);
  });

  it("toda tela pertence a um módulo só e todo módulo de plano (fora essenciais e plataforma) está no catálogo", () => {
    expect(new Set(telas).size).toBe(telas.length);
    const fora = Object.keys(MODULOS_LABEL).filter((s) => !MODULOS_SEMPRE_LIVRES.includes(s) && !["lojas", "licencas", "controle-acessos"].includes(s) && !moduloDaTela(s));
    expect(fora).toEqual([]);
  });
});

describe("migration 326 — o banco repete a regra", () => {
  const sql = readFileSync("supabase/migrations/326_modulos_por_estabelecimento.sql", "utf8");
  const todas = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
  const trecho = (nome) => sql.slice(sql.indexOf(`function public.${nome}(`), sql.indexOf("$$;", sql.indexOf(`function public.${nome}(`)));

  it("o catálogo do banco é o mesmo do app", () => {
    const atual = readFileSync("supabase/migrations/386_fiscal_central_atualizacoes.sql", "utf8");
    const catalogo = atual.slice(atual.indexOf("function public.app_catalogo_telas("), atual.indexOf("$$;", atual.indexOf("function public.app_catalogo_telas(")));
    const pares = [...catalogo.matchAll(/\('([a-z-]+)', '([a-z]+)'\)/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(pares.sort()).toEqual(MODULOS_CATALOGO.flatMap((m) => m.telas.map((t) => `${t.id}:${m.id}`)).sort());
    const essenciais = sql.match(/if p_tela in \(([^)]+)\) then return true/)[1].match(/[a-z]+/g);
    expect(essenciais.sort()).toEqual([...MODULOS_SEMPRE_LIVRES].sort());
  });

  it("cada rota protegida existe no banco e aponta para telas do catálogo", () => {
    const rotas = [...trecho("app_rota_telas").matchAll(/\('([a-z_/]+)', (?:true|false), array\[([^\]]+)\]\)/g)];
    expect(rotas.length).toBeGreaterThan(40);
    for (const [, rota, lista] of rotas) {
      const nome = rota.replace("rpc/", "");
      expect(todas, rota).toMatch(rota.startsWith("rpc/") ? new RegExp(`function\\s+(public\\.)?${nome}\\s*\\(`, "i") : new RegExp(`create table (if not exists )?(public\\.)?${nome}\\b`, "i"));
      for (const t of lista.match(/[a-z-]+/g)) expect(telas, `${rota} → ${t}`).toContain(t);
    }
  });

  it("é idempotente, sem transação solta, e mantém a API executável", () => {
    expect(sql).not.toMatch(/^\s*(begin|commit)\s*;/im);
    expect(sql.match(/create table(?! if not exists)/g)).toBeNull();
    expect(sql.match(/create function/g)).toBeNull();
    expect(sql).toContain("grant execute on function public.app_api_pre_request() to public");
    expect(sql).toContain("notify pgrst, 'reload config'");
  });
});
