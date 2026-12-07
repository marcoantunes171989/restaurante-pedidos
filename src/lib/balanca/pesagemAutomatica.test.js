import { describe, expect, it } from "vitest";
import { avancarPesagem, balancaPrecisaEsvaziar, estadoInicialPesagem, marcarBalancaVazia, marcarPratoLancado } from "./pesagemAutomatica.js";

const CTX = { taraKg: 0.3, precoKg: 79.9 };
const peso = (kg) => ({ ok: true, pesoKg: kg });
const instavel = { ok: false, motivo: "INSTAVEL" };
const rodar = (leituras, inicial = estadoInicialPesagem()) => leituras.reduce((st, l) => avancarPesagem(st, l, CTX), inicial);

describe("pesagem automática", () => {
  it("balança vazia → prato balança → para → lança sozinho na 2ª leitura igual", () => {
    let st = rodar([peso(0)]);
    expect(st.fase).toBe("aguardando");
    st = rodar([instavel, instavel], st);
    expect(st.fase).toBe("balancando");
    st = rodar([peso(0.942)], st);
    expect(st.fase).toBe("conferindo");
    st = rodar([peso(0.942)], st);
    expect(st.fase).toBe("lancar");
    expect(st.prato).toMatchObject({ pesoLiquidoKg: 0.642, total: 51.3 });
  });

  it("só o prato vazio (tara) conta como balança vazia", () => {
    expect(rodar([peso(0.3)]).fase).toBe("aguardando");
    expect(rodar([peso(0.3), peso(0.5), peso(0.5)]).fase).toBe("lancar");
  });

  it("peso mudando não lança (precisa de duas leituras iguais)", () => {
    const st = rodar([peso(0), peso(0.8), peso(0.9), peso(0.95)]);
    expect(st.fase).toBe("conferindo");
  });

  it("2 g de diferença ainda contam como o mesmo peso", () => {
    expect(rodar([peso(0), peso(0.942), peso(0.943)]).fase).toBe("lancar");
  });

  it("primeiro prato já em cima da balança ao abrir a pesagem: lança sozinho", () => {
    marcarBalancaVazia();
    expect(rodar([peso(0.942), peso(0.942)]).fase).toBe("lancar");
  });

  it("depois de um lançamento, a balança precisa esvaziar antes do próximo automático (evita cobrar em dobro)", () => {
    marcarPratoLancado();
    expect(balancaPrecisaEsvaziar()).toBe(true);
    const st = rodar([peso(0.942), peso(0.942), peso(0.942)]);
    expect(st.fase).toBe("ja_estava");
    expect(st.prato.total).toBe(51.3);
    // tirou o prato e pôs o próximo → agora lança
    const depois = rodar([peso(0), peso(0.75), peso(0.75)], st);
    expect(depois.fase).toBe("lancar");
    marcarBalancaVazia();
    expect(balancaPrecisaEsvaziar()).toBe(false);
  });

  it("sobrecarga e negativo viram erro e zeram a conferência", () => {
    expect(rodar([peso(0), peso(0.9), { ok: false, motivo: "SOBRECARGA" }])).toMatchObject({ fase: "erro", motivo: "SOBRECARGA", iguais: 0 });
    expect(rodar([{ ok: false, motivo: "NEGATIVO" }]).motivo).toBe("NEGATIVO");
    // depois do erro, prato certo volta a lançar
    expect(rodar([peso(0), { ok: false, motivo: "SOBRECARGA" }, peso(0.9), peso(0.9)]).fase).toBe("lancar");
  });

  it("instável no meio da conferência recomeça a contagem", () => {
    expect(rodar([peso(0), peso(0.9), instavel, peso(0.9)]).fase).toBe("conferindo");
  });
});
