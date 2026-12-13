// Toda tela do administrativo precisa ter endereço conhecido: sem isso, recarregar a página cai no Dashboard.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { describe, expect, it } from "vitest";
import { SECOES_ADMIN_RECONHECIDAS } from "./historicoNavegacao";

describe("endereços do administrativo", () => {
  it("reconhece todas as telas que o App.jsx desenha", () => {
    const app = readFileSync(resolve(cwd(), "src/App.jsx"), "utf8");
    const telas = [...new Set([...app.matchAll(/ativo === "([a-z0-9-]+)"/g)].map((m) => m[1]))];
    expect(telas.length).toBeGreaterThan(30);
    expect(telas.filter((t) => !SECOES_ADMIN_RECONHECIDAS.includes(t))).toEqual([]);
  });
});
