import { describe, it, expect } from "vitest";
import { mensagemDeRecusaDoCaixa } from "./parametrosCaixa";
import { mensagemDoEstorno } from "./relatorios/historicos";

describe("recusas de caixa fechado", () => {
  it.each(["caixa_fechado", "caixa_ja_fechado"])("%s vira frase no recebimento e no estorno", (codigo) => {
    for (const texto of [mensagemDeRecusaDoCaixa({ message: codigo }), mensagemDoEstorno({ message: codigo })]) {
      expect(texto).toMatch(/caixa/i);
      expect(texto).not.toContain(codigo);
    }
  });
});
