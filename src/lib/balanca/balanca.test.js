// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import { interpretarRespostaToledo, calcularPrato, formatarKg, STX, ETX } from "./protocoloToledo.js";
import { lerPesoEstavel, definirPesoSimulado, simulacaoPermitida, lerConfigBalanca, salvarConfigBalanca, pedidosAoEmulador } from "./conexaoBalanca.js";

const q = (corpo) => `${STX}${corpo}${ETX}`;

describe("protocolo Toledo Prix", () => {
  it("lê peso estável em gramas (5 e 6 dígitos)", () => {
    expect(interpretarRespostaToledo(q("01250"))).toEqual({ ok: true, pesoKg: 1.25 });
    expect(interpretarRespostaToledo(q("000642"))).toEqual({ ok: true, pesoKg: 0.642 });
    expect(interpretarRespostaToledo("00642")).toEqual({ ok: true, pesoKg: 0.642 }); // QZ já sem STX/ETX
  });

  it("reconhece instável, negativo e sobrecarga", () => {
    expect(interpretarRespostaToledo(q("IIIII")).motivo).toBe("INSTAVEL");
    expect(interpretarRespostaToledo(q("NNNNN")).motivo).toBe("NEGATIVO");
    expect(interpretarRespostaToledo(q("SSSSS")).motivo).toBe("SOBRECARGA");
  });

  it("recusa resposta vazia ou estranha", () => {
    expect(interpretarRespostaToledo("").motivo).toBe("SEM_RESPOSTA");
    expect(interpretarRespostaToledo(q("12a45")).motivo).toBe("INVALIDA");
  });

  it("vale o último quadro quando chegam dois", () => {
    expect(interpretarRespostaToledo(q("IIIII") + q("00500"))).toEqual({ ok: true, pesoKg: 0.5 });
  });
});

describe("cálculo do prato", () => {
  it("desconta a tara e arredonda no centavo", () => {
    const r = calcularPrato({ pesoBrutoKg: 0.942, taraKg: 0.3, precoKg: 79.9 });
    expect(r).toMatchObject({ ok: true, pesoLiquidoKg: 0.642, total: 51.3 });
  });

  it("não aceita balança vazia nem peso menor que a tara", () => {
    expect(calcularPrato({ pesoBrutoKg: 0, precoKg: 50 }).motivo).toBe("ZERO");
    expect(calcularPrato({ pesoBrutoKg: 0.2, taraKg: 0.3, precoKg: 50 }).motivo).toBe("ABAIXO_DA_TARA");
  });

  it("formata o peso em pt-BR", () => {
    expect(formatarKg(0.642)).toBe("0,642 kg");
  });
});

describe("leitura até estabilizar", () => {
  it("espera o peso parar de mexer", async () => {
    const respostas = [q("IIIII"), q("IIIII"), q("00480")];
    const transporte = { pedirPeso: vi.fn(async () => respostas.shift()), fechar: vi.fn() };
    const r = await lerPesoEstavel({}, { transporte, intervaloMs: 0 });
    expect(r).toEqual({ ok: true, pesoKg: 0.48 });
    expect(transporte.pedirPeso).toHaveBeenCalledTimes(3);
  });

  it("desiste se nunca estabiliza", async () => {
    const transporte = { pedirPeso: async () => q("IIIII"), fechar: async () => {} };
    const r = await lerPesoEstavel({}, { transporte, intervaloMs: 0, tentativas: 3 });
    expect(r).toEqual({ ok: false, motivo: "INSTAVEL" });
  });

  it("para na hora em sobrecarga", async () => {
    const transporte = { pedirPeso: vi.fn(async () => q("SSSSS")), fechar: async () => {} };
    const r = await lerPesoEstavel({}, { transporte, intervaloMs: 0 });
    expect(r.motivo).toBe("SOBRECARGA");
    expect(transporte.pedirPeso).toHaveBeenCalledTimes(1);
  });

  it("balança simulada responde o peso definido", async () => {
    definirPesoSimulado(0.735);
    expect(await lerPesoEstavel({ conexao: "simulada" }, { intervaloMs: 0 })).toEqual({ ok: true, pesoKg: 0.735 });
    definirPesoSimulado("SOBRECARGA");
    expect((await lerPesoEstavel({ conexao: "simulada" }, { intervaloMs: 0 })).motivo).toBe("SOBRECARGA");
  });

  it("balança simulada é o emulador da Prix: prato balançando para depois de 3 leituras", async () => {
    const antes = pedidosAoEmulador();
    definirPesoSimulado(0.942, 3);
    expect(await lerPesoEstavel({ conexao: "simulada" }, { intervaloMs: 0 })).toEqual({ ok: true, pesoKg: 0.942 });
    expect(pedidosAoEmulador() - antes).toBe(4); // 3 ENQ instáveis + 1 estável
    definirPesoSimulado("INSTAVEL");
    expect((await lerPesoEstavel({ conexao: "simulada" }, { intervaloMs: 0, tentativas: 3 })).motivo).toBe("INSTAVEL");
    definirPesoSimulado("NEGATIVO");
    expect((await lerPesoEstavel({ conexao: "simulada" }, { intervaloMs: 0 })).motivo).toBe("NEGATIVO");
  });

  it("configuração continua valendo se o navegador não deixar gravar (Safari anônimo)", () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error("QuotaExceededError"); };
    try {
      expect(() => salvarConfigBalanca(77, { ativa: true, taraKg: 0.4 })).not.toThrow();
      expect(lerConfigBalanca(77)).toMatchObject({ ativa: true, taraKg: 0.4 });
    } finally {
      Storage.prototype.setItem = original;
    }
  });

  it("simulação proibida no site de produção", () => {
    expect(simulacaoPermitida("pedidoprime.com.br")).toBe(false);
    expect(simulacaoPermitida("www.pedidoprime.com.br")).toBe(false);
    expect(simulacaoPermitida("localhost")).toBe(true);
    expect(simulacaoPermitida("pedido-prime-homologacao.vercel.app")).toBe(true);
    // achado em HML: o site de homologação também termina em pedidoprime.com.br
    expect(simulacaoPermitida("homologacao.pedidoprime.com.br")).toBe(true);
  });
});

describe("configuração por computador", () => {
  it("guarda e lê por loja", () => {
    salvarConfigBalanca(7, { ativa: true, porta: "COM5", taraKg: 0.31 });
    expect(lerConfigBalanca(7)).toMatchObject({ ativa: true, porta: "COM5", taraKg: 0.31, velocidade: 2400, conexao: "qz" });
    expect(lerConfigBalanca(8).ativa).toBe(false);
  });
});
