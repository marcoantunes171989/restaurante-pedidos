// @vitest-environment jsdom
// Teste de integração: o leitor do sistema (lerPesoEstavel + interpretarRespostaToledo)
// conversando BYTE A BYTE com o emulador da Prix, como seria pelo cabo serial.
import { describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import { criarEmuladorPrix } from "./emuladorPrix.js";
import { lerPesoEstavel } from "./conexaoBalanca.js";
import { calcularPrato, ENQ } from "./protocoloToledo.js";

/** "Cabo" entre o sistema e a balança: manda o ENQ como byte e devolve a resposta como texto (como o QZ Tray/Web Serial). */
function cabo(balanca) {
  return {
    async pedirPeso() {
      const resposta = balanca.receber(new TextEncoder().encode(ENQ));
      return new TextDecoder().decode(resposta);
    },
    async fechar() {},
  };
}

describe("sistema ↔ emulador Prix (bytes no cabo)", () => {
  it("responde STX + gramas + ETX a cada ENQ", () => {
    const b = criarEmuladorPrix({ pesoKg: 0.642 });
    expect([...b.receber(Uint8Array.of(0x05))]).toEqual([0x02, 0x30, 0x30, 0x36, 0x34, 0x32, 0x03]);
    expect(b.receber(Uint8Array.of(0x41)).length).toBe(0); // byte que não é ENQ: silêncio
  });

  it("prato de churrascaria: espera estabilizar, desconta o prato e calcula", async () => {
    const b = criarEmuladorPrix();
    b.colocar(0.942, 3); // prato balançando por 3 leituras
    const leitura = await lerPesoEstavel({}, { transporte: cabo(b), intervaloMs: 0 });
    expect(leitura).toEqual({ ok: true, pesoKg: 0.942 });
    expect(b.pedidos).toBe(4);
    expect(calcularPrato({ pesoBrutoKg: leitura.pesoKg, taraKg: 0.3, precoKg: 79.9 })).toMatchObject({ pesoLiquidoKg: 0.642, total: 51.3 });
  });

  it("acima da capacidade e negativo chegam como erro claro", async () => {
    const b = criarEmuladorPrix({ capacidadeKg: 15 });
    b.colocar(16.2);
    expect((await lerPesoEstavel({}, { transporte: cabo(b), intervaloMs: 0 })).motivo).toBe("SOBRECARGA");
    b.colocar(-0.05);
    expect((await lerPesoEstavel({}, { transporte: cabo(b), intervaloMs: 0 })).motivo).toBe("NEGATIVO");
  });

  it("vários pratos seguidos, pesos variáveis", async () => {
    const b = criarEmuladorPrix();
    const pesos = [0.355, 0.512, 1.08, 0.799];
    for (const p of pesos) {
      b.colocar(p, 1);
      const r = await lerPesoEstavel({}, { transporte: cabo(b), intervaloMs: 0 });
      expect(r.pesoKg).toBeCloseTo(p, 3);
    }
  });
});
