// Validação local de cupom de desconto no PDV: prazo, saldo, consumo mínimo, canal, horário e legenda.
import { it, describe, expect } from "vitest";
import { validarCupomLocal, classificarMotivoCupom, legendaCupom, dentroDoHorarioCupom } from "./pdvCupomValidacao";

describe("validação local de cupom", () => {
  // Cupom PRIME10: 10% o ano todo, 3 usos no total (1 já usado) e consumo mínimo de R$ 50.
  const CUPOM_PRIME10 = {
    id: 1, codigo: "PRIME10", ativo: true,
    tipo: "percentual", valor: 10, minimoCompra: 50,
    quantidadeTotal: 3, quantidadeUsada: 1,
    inicioEm: "2026-01-01T00:00:00", fimEm: "2026-12-31T23:59:59",
    canal: "ambos", horaInicio: "", horaFim: "",
  };
  const MEIO_DIA = new Date("2026-08-06T12:00:00");

  /** Valida o código PRIME10 em uma conta de R$ 100 ao meio-dia; `cupom` e `conta` ajustam o cenário. */
  function validarNoCenario({ cupom = {}, conta = {} } = {}) {
    const contaPadrao = { codigo: "PRIME10", valorConta: 100, agora: MEIO_DIA };
    return validarCupomLocal({ cupons: [{ ...CUPOM_PRIME10, ...cupom }], ...contaPadrao, ...conta });
  }

  it("aceita o cupom válido, dentro do prazo e com saldo de usos", () => {
    const resposta = validarCupomLocal({ cupons: [CUPOM_PRIME10], codigo: "prime10", valorConta: 100, agora: MEIO_DIA });

    expect(resposta.ok).toBe(true);
    expect(resposta.status).toBe("valido");
    expect(resposta.desconto).toBe(10);
    expect(resposta.restantes).toBe(2);
  });

  it("recusa um código inexistente", () => {
    const resposta = validarCupomLocal({ cupons: [CUPOM_PRIME10], codigo: "XYZ", valorConta: 100 });

    expect(resposta.ok).toBe(false);
    expect(resposta.status).toBe("nao_encontrado");
  });

  it.each([
    ["fora do prazo", { conta: { agora: new Date("2027-01-02T00:00:00") } }, "expirado"],
    ["com a quantidade esgotada", { cupom: { quantidadeUsada: 3 } }, "esgotado"],
    ["abaixo do consumo mínimo", { conta: { valorConta: 20 } }, "minimo"],
  ])("recusa o cupom %s", (_motivo, cenario, statusEsperado) => {
    expect(validarNoCenario(cenario).status).toBe(statusEsperado);
  });

  it("aceita a conta que atinge exatamente o consumo mínimo", () => {
    const resposta = validarNoCenario({ conta: { valorConta: 50 } });

    expect(resposta.ok).toBe(true);
    expect(resposta.status).toBe("valido");
    expect(resposta.desconto).toBe(5);
  });

  describe("canal da conta", () => {
    it("conta externa não usa cupom exclusivo do consumo interno", () => {
      const resposta = validarNoCenario({ cupom: { canal: "interno" }, conta: { canalConta: "externo" } });

      expect(resposta.ok).toBe(false);
      expect(resposta.status).toBe("canal");
      expect(resposta.motivo).toMatch(/interno/i);
    });

    it("conta interna não usa cupom exclusivo do delivery", () => {
      const resposta = validarNoCenario({ cupom: { canal: "externo" }, conta: { canalConta: "interno" } });

      expect(resposta.status).toBe("canal");
      expect(resposta.motivo).toMatch(/externo|delivery/i);
    });
  });

  describe("horário permitido do cupom", () => {
    const CUPOM_DE_ALMOCO = { horaInicio: "11:00", horaFim: "14:00" };

    it("fora do horário a recusa cita a janela permitida", () => {
      const resposta = validarNoCenario({ cupom: CUPOM_DE_ALMOCO, conta: { agora: new Date("2026-08-06T16:30:00") } });

      expect(resposta.status).toBe("horario");
      expect(resposta.motivo).toMatch(/11:00|14:00/);
    });

    it("dentro do horário o cupom é aceito", () => {
      const resposta = validarNoCenario({ cupom: CUPOM_DE_ALMOCO, conta: { agora: new Date("2026-08-06T12:30:00") } });

      expect(resposta.ok).toBe(true);
    });

    it.each([
      ["às 23:15, dentro da janela noturna", "2026-08-06T23:15:00", true],
      ["às 10:00, fora da janela noturna", "2026-08-06T10:00:00", false],
    ])("a janela de 22:00 a 02:00 atravessa a virada do dia: %s", (_quando, instante, esperado) => {
      const janelaNoturna = { horaInicio: "22:00", horaFim: "02:00", agora: new Date(instante) };

      expect(dentroDoHorarioCupom(janelaNoturna)).toBe(esperado);
    });
  });

  it.each([
    ["Cupom expirado.", "expirado"],
    ["Cupom esgotado.", "esgotado"],
    ["Cupom não encontrado.", "nao_encontrado"],
    ["Este cupom é válido apenas para consumo interno (mesa).", "canal"],
    ["Cupom fora do horário permitido (11:00 às 14:00).", "horario"],
  ])("a mensagem do banco %j é classificada como %s", (mensagem, status) => {
    expect(classificarMotivoCupom(mensagem)).toBe(status);
  });

  it("a legenda do cupom válido mostra o desconto e os usos restantes", () => {
    const legenda = legendaCupom("valido", { desconto: 13.06, restantes: 2 });

    expect(legenda.tom).toBe("ok");
    expect(legenda.texto.replace(/\u00a0/g, " ")).toBe("Cupom válido · −R$ 13,06 · 2 restante(s)");
  });
});
