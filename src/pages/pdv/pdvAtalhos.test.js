import { describe, expect, it } from "vitest";
import {
  ATALHOS_FIXOS, atalhoBloqueiaPadraoDoNavegador, atalhoPermitidoComModalAberto,
  combinacaoDoEvento, foraDeCampoDeTexto, resolverAtalho,
} from "./pdvAtalhos";

const evento = (over = {}) => ({ key: "", ctrlKey: false, altKey: false, metaKey: false, target: { tagName: "DIV" }, ...over });

describe("ATALHOS_FIXOS", () => {
  it("tem exatamente F1..F12 e Esc, na ordem da seção 6", () => {
    expect(ATALHOS_FIXOS.map((a) => a.tecla)).toEqual([
      "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Esc",
    ]);
  });
});

describe("combinacaoDoEvento", () => {
  it("mantém F1..F12 como estão", () => {
    expect(combinacaoDoEvento(evento({ key: "F9" }))).toBe("F9");
  });
  it("normaliza Escape e Delete", () => {
    expect(combinacaoDoEvento(evento({ key: "Escape" }))).toBe("esc");
    expect(combinacaoDoEvento(evento({ key: "Delete" }))).toBe("del");
  });
  it("normaliza Ctrl+letra e Alt+letra em minúsculo", () => {
    expect(combinacaoDoEvento(evento({ key: "T", ctrlKey: true }))).toBe("ctrl+t");
    expect(combinacaoDoEvento(evento({ key: "m", altKey: true }))).toBe("alt+m");
  });
  it("Ctrl+Alt+letra não é tratado como atalho reconhecido (ambíguo)", () => {
    expect(combinacaoDoEvento(evento({ key: "t", ctrlKey: true, altKey: true }))).toBe("t");
  });
  it("tecla solta (ex.: '*') passa como está", () => {
    expect(combinacaoDoEvento(evento({ key: "*" }))).toBe("*");
  });
});

describe("atalhoBloqueiaPadraoDoNavegador", () => {
  it("é true só para F1..F12", () => {
    expect(atalhoBloqueiaPadraoDoNavegador("F1")).toBe(true);
    expect(atalhoBloqueiaPadraoDoNavegador("F12")).toBe(true);
    expect(atalhoBloqueiaPadraoDoNavegador("esc")).toBe(false);
    expect(atalhoBloqueiaPadraoDoNavegador("ctrl+t")).toBe(false);
  });
});

describe("atalhoPermitidoComModalAberto", () => {
  it("só Esc e Enter passam com modal aberto", () => {
    expect(atalhoPermitidoComModalAberto("esc")).toBe(true);
    expect(atalhoPermitidoComModalAberto("enter")).toBe(true);
    expect(atalhoPermitidoComModalAberto("F6")).toBe(false);
    expect(atalhoPermitidoComModalAberto("ctrl+t")).toBe(false);
  });
});

describe("foraDeCampoDeTexto", () => {
  it("falso dentro de input/textarea/select/contenteditable", () => {
    expect(foraDeCampoDeTexto(evento({ target: { tagName: "INPUT" } }))).toBe(false);
    expect(foraDeCampoDeTexto(evento({ target: { tagName: "TEXTAREA" } }))).toBe(false);
    expect(foraDeCampoDeTexto(evento({ target: { tagName: "SELECT" } }))).toBe(false);
    expect(foraDeCampoDeTexto(evento({ target: { tagName: "DIV", isContentEditable: true } }))).toBe(false);
  });
  it("verdadeiro fora de campo de texto", () => {
    expect(foraDeCampoDeTexto(evento({ target: { tagName: "BUTTON" } }))).toBe(true);
  });
});

describe("resolverAtalho", () => {
  it("sem modal, devolve a combinação normalizada", () => {
    expect(resolverAtalho(evento({ key: "F6" }))).toBe("F6");
  });
  it("com modal aberto, só deixa passar Esc/Enter", () => {
    expect(resolverAtalho(evento({ key: "F6" }), { modalAberto: true })).toBeNull();
    expect(resolverAtalho(evento({ key: "Escape" }), { modalAberto: true })).toBe("esc");
  });
});
