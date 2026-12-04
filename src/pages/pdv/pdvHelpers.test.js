import { describe, expect, it } from "vitest";
import { MESA_STATUS_META, mesaTemChamadoGarcom, resumoComandas, situacaoMesaVisual } from "./pdvHelpers";

describe("situacaoMesaVisual", () => {
  it("sem conta é livre", () => {
    expect(situacaoMesaVisual(null)).toBe("livre");
  });
  it("conta paga ou finalizada é livre, mesmo chamando garçom", () => {
    expect(situacaoMesaVisual({ paymentStatus: "paid" }, { chamandoGarcom: true })).toBe("livre");
    expect(situacaoMesaVisual({ situacao: "finalizada" })).toBe("livre");
  });
  it("chamando garçom tem prioridade sobre pediu a conta e pagamento parcial", () => {
    expect(situacaoMesaVisual({ solicitada: true }, { chamandoGarcom: true, pagamentoParcial: true })).toBe("chamando");
  });
  it("pediu a conta tem prioridade sobre pagamento parcial", () => {
    expect(situacaoMesaVisual({ solicitada: true }, { pagamentoParcial: true })).toBe("pendente");
  });
  it("pagamento parcial sem pedido de conta nem chamado", () => {
    expect(situacaoMesaVisual({}, { pagamentoParcial: true })).toBe("parcial");
  });
  it("sem nenhum dos anteriores, ocupada", () => {
    expect(situacaoMesaVisual({})).toBe("ocupada");
    expect(situacaoMesaVisual({ pendentePreparo: true })).toBe("ocupada");
  });
});

describe("MESA_STATUS_META", () => {
  it("tem as 5 situações da seção 3.3 da V3 (livre, ocupada, pendente, chamando, parcial)", () => {
    expect(Object.keys(MESA_STATUS_META).sort()).toEqual(["chamando", "livre", "ocupada", "parcial", "pendente"]);
  });
});

describe("mesaTemChamadoGarcom", () => {
  const chamados = [
    { tipo: "garcom", mesa: "Mesa 07" },
    { tipo: "ajuda", mesa: "Mesa 02" },
  ];
  it("true quando há chamado tipo garçom para a mesa (ignora acento/caixa)", () => {
    expect(mesaTemChamadoGarcom(chamados, "mesa 07")).toBe(true);
    expect(mesaTemChamadoGarcom(chamados, "MESA 07")).toBe(true);
  });
  it("false para outro tipo de chamado (ajuda) ou mesa sem chamado", () => {
    expect(mesaTemChamadoGarcom(chamados, "Mesa 02")).toBe(false);
    expect(mesaTemChamadoGarcom(chamados, "Mesa 99")).toBe(false);
  });
  it("sem rótulo de mesa ou sem chamados, false", () => {
    expect(mesaTemChamadoGarcom(chamados, "")).toBe(false);
    expect(mesaTemChamadoGarcom([], "Mesa 07")).toBe(false);
  });
});

describe("resumoComandas", () => {
  it("sem comandas, resumo zerado", () => {
    expect(resumoComandas([])).toEqual({ quantidade: 0, soma: 0, maisAntiga: null });
  });
  it("soma os totais e acha a mais antiga pela aberturaISO", () => {
    const cards = [
      { comanda: "C-002", total: 30, aberturaISO: "2026-12-03T11:00:00Z" },
      { comanda: "C-001", total: 50, aberturaISO: "2026-12-03T09:00:00Z" },
      { comanda: "C-003", total: 10, aberturaISO: "2026-12-03T12:00:00Z" },
    ];
    expect(resumoComandas(cards)).toEqual({ quantidade: 3, soma: 90, maisAntiga: "C-001" });
  });
});
