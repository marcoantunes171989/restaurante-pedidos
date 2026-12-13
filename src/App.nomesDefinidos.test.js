// Trava: nome usado e nunca definido no App.jsx só aparece quando a tela é aberta.
// Foi assim que a tela de "empresa bloqueada" quebrou em produção (constante movida junto com outra tela).
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

describe("App.jsx", () => {
  it("não usa nome que não foi definido nem importado", async () => {
    const [resultado] = await new ESLint().lintFiles(["src/App.jsx"]);
    const faltando = resultado.messages.filter((m) => m.ruleId === "no-undef" || m.ruleId === "react/jsx-no-undef")
      .map((m) => `linha ${m.line}: ${m.message}`);
    expect(faltando).toEqual([]);
  }, 180000);
});
