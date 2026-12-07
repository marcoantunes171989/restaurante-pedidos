import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { copiarItemPedido, mensagemDeItemRecusado } from "./pedidoItem.js";

const ler = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sql = ler("supabase/migrations/302_item_por_peso_so_com_balanca.sql");
const semComentarios = sql.replace(/--[^\n]*/g, "");

describe("migration 302 — produto vendido por peso só entra pesado na balança", () => {
  it("é a única 302, em uma transação, com rollback, sem alterar dados", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^302[_.]/.test(f))).toEqual(["302_item_por_peso_so_com_balanca.sql"]);
    expect(sql).toMatch(/\n-- Rollback:\n-- drop trigger if exists trg_pp_pedido_item_peso on public\.tab_pedidos;/);
    expect(sql).toMatch(/\nbegin;\n/);
    expect(sql).toMatch(/\ncommit;\n/);
    expect(semComentarios).not.toMatch(/\b(delete\s+from|update\s+public\.|insert\s+into|truncate)\b/i);
  });

  it("confere na criação e na troca de itens, para telas logadas e cardápio sem login", () => {
    expect(sql).toContain("before insert or update of itens on public.tab_pedidos");
    expect(sql).toContain("if v_papel not in ('authenticated', 'anon') then return new; end if;");
    expect(sql).toContain("coalesce(p.operacao ->> 'vendaPorPeso', '') = 'true'");
    expect(sql).toContain("p.loja_id = new.loja_id");
  });

  it("exige kg, a leitura da balança e quantidade em gramas", () => {
    expect(sql).toContain("coalesce(v_item ->> 'unidade', '') <> 'kg'");
    expect(sql).toContain("jsonb_typeof(v_item -> 'pesagem') is distinct from 'object'");
    expect(sql).toContain("v_qtd < 0.001 or v_qtd > 50 or v_qtd <> round(v_qtd, 3)");
    expect(sql).toContain("raise exception 'item_peso_sem_balanca'");
  });

  it("não barra item que já estava igual no pedido (pedidos de antes da trava)", () => {
    expect(sql).toContain("exists (select 1 from jsonb_array_elements(old.itens) e where e = v_item)");
  });

  it("função fechada e trigger recriável (idempotente)", () => {
    expect(sql).toContain("revoke all on function public.app_pp_conferir_item_por_peso() from public, anon, authenticated;");
    expect(sql).toContain("drop trigger if exists trg_pp_pedido_item_peso on public.tab_pedidos;");
    expect(sql).toContain("security definer set search_path = public");
  });
});

describe("app — recusa e cópia de item pesado", () => {
  it("mostra mensagem clara quando o banco recusa produto por peso sem balança", () => {
    const msg = mensagemDeItemRecusado({ message: "item_peso_sem_balanca", details: "Refeição por kg" });
    expect(msg).toMatch(/"Refeição por kg" é vendido por peso/);
    expect(msg).toMatch(/Pesar prato/);
  });

  it("separar/transferir mantém kg e a leitura da balança", () => {
    const copia = copiarItemPedido({ productId: 132, name: "Refeição por kg", quantity: 0.642, price: 79.9, unidade: "kg", pesagem: { brutoKg: 0.942, taraKg: 0.3 } });
    expect(copia).toMatchObject({ productId: 132, quantity: 0.642, unidade: "kg", pesagem: { brutoKg: 0.942, taraKg: 0.3 } });
    expect(copiarItemPedido({ productId: 7, name: "Refri", quantity: 2, price: 7 }).unidade).toBeUndefined();
  });
});
