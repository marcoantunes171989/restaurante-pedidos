import { describe, expect, it } from "vitest";
import { destinatarioDaConsulta, faltasDoDestinatario } from "./destinatario.js";

const COMPLETO = { nome: "EMPRESA LTDA", CEP: "01001-000", nro: "10", xLgr: "RUA A", xBairro: "CENTRO", xMun: "SAO PAULO", UF: "SP", cMun: "3550308" };
describe("dados do destinatário", () => {
  it("diz em palavras o que falta", () => {
    expect(faltasDoDestinatario(COMPLETO)).toEqual([]);
    expect(faltasDoDestinatario({ ...COMPLETO, nro: " ", CEP: "0100", cMun: "" })).toEqual(["CEP", "número", "código do município"]);
  });
  it("usa a razão social, não o nome fantasia, e a inscrição escrita à mão vale mais", () => {
    const dados = { nome: "Fantasia", campos: { razaoSocial: "RAZAO LTDA", uf: "SP" } };
    expect(destinatarioDaConsulta(dados, { ie: "111" })).toMatchObject({ nome: "RAZAO LTDA", ie: "111", xCpl: "" });
    expect(destinatarioDaConsulta(dados, { ie: "111", ieDigitada: "222" }).ie).toBe("222");
    expect(destinatarioDaConsulta({ nome: "Fantasia", campos: {} }).nome).toBe("Fantasia");
  });
});
