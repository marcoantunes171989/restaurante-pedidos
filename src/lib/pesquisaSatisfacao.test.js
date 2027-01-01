import { describe, expect, it } from "vitest";
import { previaPesquisa } from "./pesquisaSatisfacao";

describe("prévia da pesquisa", () => {
  it("usa o texto da loja ou o padrão", () => {
    expect(previaPesquisa({ loja: "Burger" })).toContain("Oi, Maria!");
    expect(previaPesquisa({ modelo: "Nota {pedido}{nome}", pedido: "#7", nome: "" })).toBe("Nota #7");
  });
});
