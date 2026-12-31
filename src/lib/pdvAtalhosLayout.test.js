// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACOES_ATALHO_PDV, teclaAtalhoValida, lerAtalhosPersonalizadosPdv, salvarAtalhosPersonalizadosPdv,
  mapaAtalhosAtual, teclaDaAcao, acaoDaTecla, aplicarRemapeamento, teclaPadraoEquivalente,
  ACOES_ATALHO_CTRL, teclaCtrlValida, rotuloTeclaCtrl, lerAtalhosCtrlPersonalizados, salvarAtalhosCtrlPersonalizados,
  mapaAtalhosCtrlAtual, teclaDaAcaoCtrl, acaoDaTeclaCtrl, aplicarRemapeamentoCtrl, teclaPadraoEquivalenteCtrl,
  mapaAtalhosNotaAtual, aplicarRemapeamentoNota, lerAtalhosNotaPersonalizados, salvarAtalhosNotaPersonalizados,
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

describe("teclaCtrlValida / rotuloTeclaCtrl", () => {
  it("aceita ctrl+<letra>, exceto ctrl+k (reservada pra paleta)", () => {
    expect(teclaCtrlValida("ctrl+e")).toBe(true);
    expect(teclaCtrlValida("ctrl+t")).toBe(true);
    expect(teclaCtrlValida("ctrl+z")).toBe(true);
    expect(teclaCtrlValida("ctrl+k")).toBe(false);
    expect(teclaCtrlValida("ctrl+1")).toBe(false);
    expect(teclaCtrlValida("ctrl+ee")).toBe(false);
    expect(teclaCtrlValida("alt+e")).toBe(false);
    expect(teclaCtrlValida("F5")).toBe(false);
  });
  it("rotuloTeclaCtrl mostra em maiúscula pra exibição", () => {
    expect(rotuloTeclaCtrl("ctrl+e")).toBe("Ctrl+E");
  });
});

describe("mapaAtalhosCtrlAtual / aplicarRemapeamentoCtrl / teclaPadraoEquivalenteCtrl", () => {
  it("sem overrides, usa o padrão de cada ação", () => {
    const mapa = mapaAtalhosCtrlAtual({});
    for (const acao of ACOES_ATALHO_CTRL) expect(mapa[acao.id]).toBe(acao.teclaPadrao);
    expect(teclaDaAcaoCtrl("estornar", {})).toBe("ctrl+e");
    expect(acaoDaTeclaCtrl("ctrl+t", {})).toBe("taxaServico");
  });

  it("tecla livre (não usada por nenhuma das duas ações): só atribui, sem troca", () => {
    const r = aplicarRemapeamentoCtrl("estornar", "ctrl+r", {});
    expect(r.ok).toBe(true);
    expect(r.mapa.estornar).toBe("ctrl+r");
    expect(r.trocouCom).toBeNull();
    // "taxaServico" continua com seu padrão — nunca duplicou, mas também não precisou trocar
    expect(teclaDaAcaoCtrl("taxaServico", r.mapa)).toBe("ctrl+t");
  });

  it("tecla já usada pela outra ação do catálogo: troca (nunca duplica)", () => {
    const r = aplicarRemapeamentoCtrl("estornar", "ctrl+t", {});
    expect(r.ok).toBe(true);
    expect(r.mapa.estornar).toBe("ctrl+t");
    expect(r.mapa.taxaServico).toBe("ctrl+e");
    expect(r.trocouCom).toEqual({ acaoId: "taxaServico", label: "Taxa de serviço", teclaRecebida: "ctrl+e" });
  });

  it("rejeita Ctrl+K e combinações fora do formato", () => {
    expect(aplicarRemapeamentoCtrl("estornar", "ctrl+k", {})).toMatchObject({ ok: false });
    expect(aplicarRemapeamentoCtrl("estornar", "F5", {})).toMatchObject({ ok: false });
  });

  it("teclaPadraoEquivalenteCtrl traduz a tecla pressionada; sem override, não mexe em nada", () => {
    expect(teclaPadraoEquivalenteCtrl("ctrl+e", {})).toBe("ctrl+e");
    expect(teclaPadraoEquivalenteCtrl("F5", {})).toBe("F5");
    const { mapa } = aplicarRemapeamentoCtrl("estornar", "ctrl+r", {});
    expect(teclaPadraoEquivalenteCtrl("ctrl+r", mapa)).toBe("ctrl+e");
  });

  it("tecla órfã (era o padrão de uma ação que mudou de lugar): NUNCA deixa passar como se nada tivesse mudado", () => {
    // "estornar" saiu de ctrl+e pra ctrl+r (atribuição simples, SEM swap — ctrl+e
    // fica sem dono). Se isso vazasse como "ctrl+e" sem tradução, o switch fixo
    // do CashierPdv ainda bateria no case "ctrl+e" e disparava Estornar de novo,
    // mesmo a tecla já pertencendo a ninguém — por isso devolve null, não a
    // combinação em si (ver comentário de teclaPadraoEquivalenteCtrl).
    const { mapa } = aplicarRemapeamentoCtrl("estornar", "ctrl+r", {});
    expect(teclaPadraoEquivalenteCtrl("ctrl+e", mapa)).toBeNull();
    // mas a NOVA tecla da ação funciona normalmente, traduzindo pro padrão dela
    expect(teclaPadraoEquivalenteCtrl("ctrl+r", mapa)).toBe("ctrl+e");
    // combinação fora do catálogo (nunca foi padrão de ninguém aqui): passa como veio
    expect(teclaPadraoEquivalenteCtrl("ctrl+o", mapa)).toBe("ctrl+o");
  });

  it("depois de um SWAP, as duas teclas continuam com dono — nenhuma fica órfã", () => {
    const { mapa } = aplicarRemapeamentoCtrl("estornar", "ctrl+t", {}); // troca com taxaServico
    expect(teclaPadraoEquivalenteCtrl("ctrl+e", mapa)).toBe("ctrl+t"); // taxaServico agora usa ctrl+e
    expect(teclaPadraoEquivalenteCtrl("ctrl+t", mapa)).toBe("ctrl+e"); // estornar agora usa ctrl+t
  });
});

describe("lerAtalhosCtrlPersonalizados / salvarAtalhosCtrlPersonalizados", () => {
  it("salva e relê por loja, ignorando lixo/inválidos", () => {
    salvarAtalhosCtrlPersonalizados(9, { estornar: "ctrl+r" });
    expect(lerAtalhosCtrlPersonalizados(9)).toEqual({ estornar: "ctrl+r" });
    expect(lerAtalhosCtrlPersonalizados(10)).toEqual({});
    salvarAtalhosCtrlPersonalizados(11, { estornar: "ctrl+k" }); // reservada: deve ser filtrada ao reler
    expect(lerAtalhosCtrlPersonalizados(11)).toEqual({});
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

describe("atalhos do fechamento (tipo da nota)", () => {
  it("padrão F2, F3 e F4", () => {
    expect(mapaAtalhosNotaAtual()).toEqual({ balcao: "F2", nfce: "F3", nfe: "F4" });
  });

  it("tecla já usada no grupo troca as duas", () => {
    const r = aplicarRemapeamentoNota("balcao", "F3", {});
    expect(mapaAtalhosNotaAtual(r.mapa)).toEqual({ balcao: "F3", nfce: "F2", nfe: "F4" });
  });

  it("recusa a tecla que conclui a venda", () => {
    expect(aplicarRemapeamentoNota("nfce", "F9", {}).ok).toBe(false);
  });

  it("se Pagar passar para uma tecla de nota, o tipo ganha outra livre", () => {
    expect(mapaAtalhosNotaAtual({}, "F2")).toEqual({ balcao: "F5", nfce: "F3", nfe: "F4" });
  });

  it("salva por loja", () => {
    salvarAtalhosNotaPersonalizados(1, { nfce: "F7" });
    expect(lerAtalhosNotaPersonalizados(1)).toEqual({ nfce: "F7" });
    expect(lerAtalhosNotaPersonalizados(2)).toEqual({});
  });
});
