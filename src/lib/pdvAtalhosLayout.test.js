// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACOES_ATALHO_PDV, teclaAtalhoValida, lerAtalhosPersonalizadosPdv, salvarAtalhosPersonalizadosPdv,
  mapaAtalhosAtual, teclaDaAcao, acaoDaTecla, aplicarRemapeamento, teclaPadraoEquivalente,
} from "./pdvAtalhosLayout";

beforeEach(() => { localStorage.clear(); });

describe("teclaAtalhoValida", () => {
  it("aceita só F2 a F12", () => {
    expect(teclaAtalhoValida("F2")).toBe(true);
    expect(teclaAtalhoValida("F12")).toBe(true);
    expect(teclaAtalhoValida("F1")).toBe(false);
    expect(teclaAtalhoValida("Esc")).toBe(false);
    expect(teclaAtalhoValida("ctrl+e")).toBe(false);
    expect(teclaAtalhoValida("")).toBe(false);
  });
});

describe("mapaAtalhosAtual / teclaDaAcao / acaoDaTecla", () => {
  it("sem overrides, usa a tecla padrão de cada ação", () => {
    const mapa = mapaAtalhosAtual({});
    for (const acao of ACOES_ATALHO_PDV) expect(mapa[acao.id]).toBe(acao.teclaPadrao);
    expect(teclaDaAcao("desconto", {})).toBe("F5");
    expect(acaoDaTecla("F5", {})).toBe("desconto");
  });
  it("com override válido, usa a tecla nova; override inválido é ignorado", () => {
    expect(teclaDaAcao("desconto", { desconto: "F6" })).toBe("F6");
    expect(teclaDaAcao("desconto", { desconto: "F1" })).toBe("F5"); // F1 não é remapeável
  });
});

describe("aplicarRemapeamento", () => {
  it("troca simples para uma tecla livre não existe (11 ações preenchem as 11 teclas) — sempre faz swap", () => {
    const r = aplicarRemapeamento("desconto", "F9", {}); // F9 é de "pagar"
    expect(r.ok).toBe(true);
    expect(r.mapa.desconto).toBe("F9");
    expect(r.mapa.pagar).toBe("F5");
    expect(r.trocouCom).toEqual({ acaoId: "pagar", label: "Pagar", teclaRecebida: "F5" });
    // nunca duplica: as duas teclas continuam distintas
    expect(r.mapa.desconto).not.toBe(r.mapa.pagar);
  });

  it("atribuir a própria tecla atual não faz nada (sem troca)", () => {
    const r = aplicarRemapeamento("desconto", "F5", {});
    expect(r.ok).toBe(true);
    expect(r.trocouCom).toBeNull();
    expect(r.mapa).toEqual({});
  });

  it("rejeita tecla fora de F2–F12", () => {
    expect(aplicarRemapeamento("desconto", "F1", {})).toMatchObject({ ok: false });
    expect(aplicarRemapeamento("desconto", "ctrl+e", {})).toMatchObject({ ok: false });
  });

  it("rejeita ação desconhecida", () => {
    expect(aplicarRemapeamento("nao_existe", "F5", {})).toMatchObject({ ok: false });
  });

  it("nunca produz duas ações com a mesma tecla, mesmo após vários remapeamentos em sequência", () => {
    let mapa = {};
    ({ mapa } = aplicarRemapeamento("desconto", "F9", mapa));
    ({ mapa } = aplicarRemapeamento("cupom", "F2", mapa));
    ({ mapa } = aplicarRemapeamento("fecharCaixa", "F5", mapa));
    const teclasUsadas = ACOES_ATALHO_PDV.map((a) => teclaDaAcao(a.id, mapa));
    expect(new Set(teclasUsadas).size).toBe(teclasUsadas.length);
  });

  it("remapear de volta ao padrão remove o override (não deixa lixo no storage)", () => {
    let mapa = {};
    ({ mapa } = aplicarRemapeamento("desconto", "F9", mapa));
    ({ mapa } = aplicarRemapeamento("desconto", "F5", mapa));
    expect(mapa.desconto).toBeUndefined();
    expect(mapa.pagar).toBeUndefined();
  });
});

describe("teclaPadraoEquivalente", () => {
  it("sem override, devolve a combinação como veio", () => {
    expect(teclaPadraoEquivalente("F5", {})).toBe("F5");
    expect(teclaPadraoEquivalente("ctrl+e", {})).toBe("ctrl+e");
    expect(teclaPadraoEquivalente("esc", {})).toBe("esc");
    expect(teclaPadraoEquivalente("F1", {})).toBe("F1");
  });
  it("com override, traduz a tecla pressionada para a tecla padrão da ação (o switch do CashierPdv não muda)", () => {
    const { mapa } = aplicarRemapeamento("desconto", "F9", {});
    expect(teclaPadraoEquivalente("F9", mapa)).toBe("F5"); // pressionou F9 → ação "desconto" → tecla padrão F5
    expect(teclaPadraoEquivalente("F5", mapa)).toBe("F9"); // pressionou F5 → ação "pagar" (trocada) → tecla padrão F9
  });
});

describe("lerAtalhosPersonalizadosPdv / salvarAtalhosPersonalizadosPdv", () => {
  it("salva e relê por loja, ignorando lixo/inválidos no storage", () => {
    salvarAtalhosPersonalizadosPdv(9, { desconto: "F9", pagar: "F5" });
    expect(lerAtalhosPersonalizadosPdv(9)).toEqual({ desconto: "F9", pagar: "F5" });
    expect(lerAtalhosPersonalizadosPdv(10)).toEqual({}); // loja diferente, nada salvo

    localStorage.setItem("pedidoPrime:pdv:atalhos:11", "{não é json válido");
    expect(lerAtalhosPersonalizadosPdv(11)).toEqual({});

    localStorage.setItem("pedidoPrime:pdv:atalhos:12", JSON.stringify({ desconto: "F1", xpto: "F9" }));
    expect(lerAtalhosPersonalizadosPdv(12)).toEqual({});
  });
});
