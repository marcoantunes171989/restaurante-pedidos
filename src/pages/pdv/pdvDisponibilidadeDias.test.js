// Migration 244 — PDV deve filtrar a lista de inclusão pelo valor EFETIVO
// (disponivelHoje: toggle manual AND dia-da-semana permitido), nunca pelo
// campo cru `disponivel` (que no admin reflete só o toggle manual).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/pages/pdv/PdvModais.jsx", "utf8").replace(/\r\n/g, "\n");

describe("PdvModais — filtro de produto por disponibilidade efetiva", () => {
  it("a lista de inclusão filtra por disponivelHoje, não pelo disponivel cru", () => {
    expect(src).toContain('.filter((p) => p.active !== false && p.disponivelHoje !== false)');
    expect(src).not.toContain('.filter((p) => p.active !== false && p.disponivel !== false)');
  });
});
