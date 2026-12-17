import { describe, expect, it } from "vitest";
import {
  classificarMotivoCupom,
  dentroDoHorarioCupom,
  legendaCupom,
  validarCupomLocal,
} from "./pdvCupomValidacao";

describe("pdvCupomValidacao", () => {
  // Cupom de 10% válido o ano todo, 3 usos no total, 1 já usado, mínimo de R$ 50.
  const cupomBase = {
    id: 1,
    codigo: "PRIME10",
    ativo: true,
    tipo: "percentual",
    valor: 10,
    minimoCompra: 50,
    quantidadeTotal: 3,
    quantidadeUsada: 1,
    inicioEm: "2026-01-01T00:00:00",
    fimEm: "2026-12-31T23:59:59",
    canal: "ambos",
    horaInicio: "",
    horaFim: "",
  };
  const MEIO_DIA = new Date("2026-08-06T12:00:00");

  /** Valida o código PRIME10 numa conta de R$ 100 ao meio-dia; `cupom` e `conta` ajustam o cenário. */
  function validar({ cupom = {}, conta = {} } = {}) {
    return validarCupomLocal({
      cupons: [{ ...cupomBase, ...cupom }],
      codigo: "PRIME10",
      valorConta: 100,
      agora: MEIO_DIA,
      ...conta,
    });
  }

  it("aceita cupom válido, dentro do prazo e com saldo", () => {
    const resultado = validarCupomLocal({
      cupons: [cupomBase],
      codigo: "prime10",
      valorConta: 100,
      agora: MEIO_DIA,
    });

    expect(resultado.ok).toBe(true);
    expect(resultado.status).toBe("valido");
    expect(resultado.desconto).toBe(10);
    expect(resultado.restantes).toBe(2);
  });

  it("rejeita um código que não existe", () => {
    const resultado = validarCupomLocal({ cupons: [cupomBase], codigo: "XYZ", valorConta: 100 });

    expect(resultado.ok).toBe(false);
    expect(resultado.status).toBe("nao_encontrado");
  });

  it.each([
    ["fora do prazo", { conta: { agora: new Date("2027-01-02T00:00:00") } }, "expirado"],
    ["com a quantidade esgotada", { cupom: { quantidadeUsada: 3 } }, "esgotado"],
    ["abaixo do consumo mínimo", { conta: { valorConta: 20 } }, "minimo"],
  ])("rejeita o cupom %s", (_motivo, cenario, statusEsperado) => {
    expect(validar(cenario).status).toBe(statusEsperado);
  });

  it("aceita a conta que atinge exatamente o consumo mínimo", () => {
    const resultado = validar({ conta: { valorConta: 50 } });

    expect(resultado.ok).toBe(true);
    expect(resultado.status).toBe("valido");
    expect(resultado.desconto).toBe(5);
  });

  describe("canal da conta", () => {
    it("rejeita conta externa em cupom só interno", () => {
      const resultado = validar({ cupom: { canal: "interno" }, conta: { canalConta: "externo" } });

      expect(resultado.ok).toBe(false);
      expect(resultado.status).toBe("canal");
      expect(resultado.motivo).toMatch(/interno/i);
    });

    it("rejeita conta interna em cupom só externo", () => {
      const resultado = validar({ cupom: { canal: "externo" }, conta: { canalConta: "interno" } });

      expect(resultado.status).toBe("canal");
      expect(resultado.motivo).toMatch(/externo|delivery/i);
    });
  });

  describe("horário permitido do cupom", () => {
    const almoco = { horaInicio: "11:00", horaFim: "14:00" };

    it("rejeita fora do horário e cita a janela na mensagem", () => {
      const resultado = validar({ cupom: almoco, conta: { agora: new Date("2026-08-06T16:30:00") } });

      expect(resultado.status).toBe("horario");
      expect(resultado.motivo).toMatch(/11:00|14:00/);
    });

    it("aceita dentro do horário", () => {
      const resultado = validar({ cupom: almoco, conta: { agora: new Date("2026-08-06T12:30:00") } });

      expect(resultado.ok).toBe(true);
    });

    it.each([
      ["às 23:15, dentro da janela noturna", "2026-08-06T23:15:00", true],
      ["às 10:00, fora da janela noturna", "2026-08-06T10:00:00", false],
    ])("a janela 22:00–02:00 cobre a virada do dia: %s", (_quando, instante, dentro) => {
      const noturno = { horaInicio: "22:00", horaFim: "02:00", agora: new Date(instante) };

      expect(dentroDoHorarioCupom(noturno)).toBe(dentro);
    });
  });

  it.each([
    ["Cupom expirado.", "expirado"],
    ["Cupom esgotado.", "esgotado"],
    ["Cupom não encontrado.", "nao_encontrado"],
    ["Este cupom é válido apenas para consumo interno (mesa).", "canal"],
    ["Cupom fora do horário permitido (11:00 às 14:00).", "horario"],
  ])("classifica a mensagem do banco %j como %s", (mensagem, status) => {
    expect(classificarMotivoCupom(mensagem)).toBe(status);
  });

  it("monta a legenda do cupom válido com o desconto e os usos restantes", () => {
    const legenda = legendaCupom("valido", { desconto: 13.06, restantes: 2 });

    expect(legenda.tom).toBe("ok");
    expect(legenda.texto.replace(/\u00a0/g, " ")).toBe("Cupom válido · −R$ 13,06 · 2 restante(s)");
  });
});
