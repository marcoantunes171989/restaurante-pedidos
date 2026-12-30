// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CONFIG_PDV_PADRAO, filtroDaAbaInicial, lerConfigPdv, salvarConfigPdv } from "./pdvConfigEstabelecimento";

afterEach(() => { localStorage.clear(); });

describe("lerConfigPdv", () => {
  it("sem nada salvo, devolve o padrão", () => {
    expect(lerConfigPdv(9)).toEqual(CONFIG_PDV_PADRAO);
  });
  it("aba inicial inválida no storage volta pro padrão (não quebra)", () => {
    localStorage.setItem("pedidoPrime:pdv:config:9", JSON.stringify({ abaInicial: "lixo", modoBalcao: true }));
    expect(lerConfigPdv(9)).toEqual({ abaInicial: "aberto", modoBalcao: true });
  });
  it("aba gravada antes da versão atual não vale; a escolhida de novo vale, mesmo sendo a mesma", () => {
    localStorage.setItem("pedidoPrime:pdv:config:9", JSON.stringify({ abaInicial: "mesa", modoBalcao: true }));
    expect(lerConfigPdv(9)).toEqual({ abaInicial: "aberto", modoBalcao: true });
    salvarConfigPdv(9, { modoBalcao: false }); // mexer em outra opção não ressuscita a antiga
    expect(lerConfigPdv(9).abaInicial).toBe("aberto");
    salvarConfigPdv(9, { abaInicial: "mesa" });
    expect(lerConfigPdv(9).abaInicial).toBe("mesa");
  });
  it("JSON corrompido no storage não derruba a leitura", () => {
    localStorage.setItem("pedidoPrime:pdv:config:9", "{não é json");
    expect(lerConfigPdv(9)).toEqual(CONFIG_PDV_PADRAO);
  });
});

describe("salvarConfigPdv", () => {
  it("salva e relê a aba inicial e o modo balcão", () => {
    salvarConfigPdv(9, { abaInicial: "comanda", modoBalcao: true });
    expect(lerConfigPdv(9)).toEqual({ abaInicial: "comanda", modoBalcao: true });
  });
  it("atualiza só o campo informado, preservando o outro", () => {
    salvarConfigPdv(9, { abaInicial: "aberto" });
    salvarConfigPdv(9, { modoBalcao: true });
    expect(lerConfigPdv(9)).toEqual({ abaInicial: "aberto", modoBalcao: true });
  });
  it("cada loja guarda a própria config, sem vazar pra outra", () => {
    salvarConfigPdv(1, { abaInicial: "delivery" });
    salvarConfigPdv(2, { abaInicial: "cliente" });
    expect(lerConfigPdv(1).abaInicial).toBe("delivery");
    expect(lerConfigPdv(2).abaInicial).toBe("cliente");
  });
});

describe("filtroDaAbaInicial", () => {
  it("abre na aba gravada; sem aba própria, em Todos", () => {
    expect(["mesa", "comanda", "balcao", "delivery"].map(filtroDaAbaInicial)).toEqual(["mesa", "comanda", "balcao", "delivery"]);
    expect(["aberto", "cliente", "pedido", undefined].map(filtroDaAbaInicial)).toEqual(["todos", "todos", "todos", "todos"]);
  });
});
