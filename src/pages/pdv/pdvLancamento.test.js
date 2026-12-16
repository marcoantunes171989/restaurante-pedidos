import { describe, expect, it, vi } from "vitest";
import { acoesDeLancamento, ajustarDigitado, avisoDoLancamento, montarParcela } from "./pdvLancamento";

const conta = { key: "Mesa 01", mesa: "Mesa 01" };
const base = { conta, forma: { id: 2, nome: "PIX" }, restante: 72.38, digitado: "7238", pontosDisponiveis: 0, aceitaTroco: false, pontosPorReal: 100 };

describe("lançamento de pagamento", () => {
  it("monta a parcela e não deixa passar do que falta", () => {
    const r = montarParcela({ ...base, digitado: "99999" });
    expect(r).toMatchObject({ aplicado: 72.38, falta: 0, parcela: { forma: "PIX", formaId: 2, pontos: false, valor: 72.38 } });
    expect(avisoDoLancamento(r)).toContain("Conta quitada.");
  });

  it("em dinheiro o valor maior vale, porque dele sai o troco", () => {
    expect(montarParcela({ ...base, digitado: "10000", aceitaTroco: true })).toMatchObject({ aplicado: 100, falta: 0 });
  });

  it("parcial mostra quanto falta", () => {
    const r = montarParcela({ ...base, digitado: "2000" });
    expect(r.falta).toBeCloseTo(52.38);
    expect(avisoDoLancamento(r)).toContain("Falta");
  });

  it("pontos respeitam o saldo e guardam a quantidade", () => {
    const pontos = { ...base, forma: { nome: "Pontos", pontos: true }, pontosDisponiveis: 10, aceitaTroco: true };
    expect(montarParcela({ ...pontos, digitado: "2000" }).erro).toContain("Saldo em pontos");
    expect(montarParcela({ ...pontos, digitado: "1000" })).toMatchObject({ pontos: 1000, parcela: { formaId: null, pontosQtd: 1000 } });
  });

  it.each([
    [{ conta: null }, "Selecione uma conta"],
    [{ forma: null }, "Escolha a forma"],
    [{ restante: 0 }, "Conta já quitada"],
    [{ digitado: "" }, "Digite o valor"],
  ])("recusa %o", (troca, mensagem) => {
    expect(montarParcela({ ...base, ...troca }).erro).toContain(mensagem);
  });

  it("o campo aceita só números e trava no teto quando não há troco", () => {
    expect(ajustarDigitado("007a5", { teto: 100, aceitaTroco: false })).toBe("75");
    expect(ajustarDigitado("99999", { teto: 72.38, aceitaTroco: false })).toBe("7238");
    expect(ajustarDigitado("99999", { teto: 72.38, aceitaTroco: true })).toBe("99999");
  });

  it("lança na conta, zera o campo e registra pontos na auditoria", () => {
    let pagamentos = {};
    const deps = {
      conta, formaAtual: { nome: "Pontos", pontos: true }, restante: 30, digitado: "500", pontosDisponiveis: 10, aceitaTroco: false,
      pontosPorReal: 100, telefone: "189", setFormaSelecionada: vi.fn(), setPainelMobile: vi.fn(), setBufferEntrada: vi.fn(),
      setPagamentosPorConta: (f) => { pagamentos = f(pagamentos); }, notify: vi.fn(), auditar: vi.fn(),
    };
    const acoes = acoesDeLancamento(deps);
    acoes.registrarPagamentoParcial();
    expect(pagamentos["Mesa 01"]).toHaveLength(1);
    expect(deps.setBufferEntrada).toHaveBeenLastCalledWith("");
    expect(deps.auditar).toHaveBeenCalledWith("pagamento_pontos", "comanda", null, { mesa: "Mesa 01", valor: 5, pontos: 500, telefone: "189" });
    acoes.selecionarForma({ nome: "Pontos", pontos: true });
    expect(deps.setBufferEntrada).toHaveBeenLastCalledWith("1000");
  });
});
