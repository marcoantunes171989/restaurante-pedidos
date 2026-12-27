// E8 parte 3: "Buscar CNPJ" no formulário de NF-e preenche o cadastro do destinatário (razão social e
// endereço), igual ao "Buscar CEP" já existente. A consulta real (BrasilAPI) é testada em cnpjLookup.test.js;
// aqui só a ligação do componente com o módulo.
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consultarCnpj, consultarInscricaoEstadual } from "../../lib/cnpjLookup";
import PdvNotaFiscalCampos from "./PdvNotaFiscalCampos";

vi.mock("../../lib/cnpjLookup", () => ({ consultarCnpj: vi.fn(), consultarInscricaoEstadual: vi.fn(async () => ({ ok: true, ie: "" })) }));

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.clearAllMocks(); });

const VAZIO = { balcao: false, documento: "", nfe: true, entrega: false, quemEntrega: "", intermediador: "", nome: "", ie: "", CEP: "", xLgr: "", nro: "", xCpl: "", xBairro: "", xMun: "", UF: "", cMun: "", fone: "" };

function montar(valorInicial = VAZIO) {
  let valor = valorInicial;
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  const onChange = (novo) => { valor = novo; act(() => root.render(<PdvNotaFiscalCampos valor={valor} onChange={onChange} nfceDisponivel nfeDisponivel />)); };
  act(() => root.render(<PdvNotaFiscalCampos valor={valor} onChange={onChange} nfceDisponivel nfeDisponivel />));
  return { el, get valor() { return valor; } };
}
const botao = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === txt);

describe("PdvNotaFiscalCampos — Buscar CNPJ (NF-e)", () => {
  it("sucesso: preenche razão social e endereço do destinatário", async () => {
    consultarCnpj.mockResolvedValue({
      ok: true,
      dados: {
        nome: "Burger Station", situacao: { descricao: "ATIVA", ativa: true },
        campos: { razaoSocial: "BURGER STATION ALIMENTOS LTDA", cep: "01001000", logradouro: "RUA DAS FLORES", numero: "100", complemento: "LOJA 2", bairro: "CENTRO", municipio: "SAO PAULO", uf: "SP", codigoMunicipioIbge: "3550308", telefoneFiscal: "1133334444" },
      },
    });
    const h = montar({ ...VAZIO, documento: "11222333000181" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(consultarCnpj).toHaveBeenCalledWith("11222333000181");
    expect(h.valor).toMatchObject({ nome: "Burger Station", CEP: "01001000", xLgr: "RUA DAS FLORES", nro: "100", xBairro: "CENTRO", xMun: "SAO PAULO", UF: "SP", cMun: "3550308", fone: "1133334444" });
    expect(h.el.textContent).not.toContain("Situação cadastral");
  });

  it("preenche a IE ativa do estado, sem trocar a que já foi digitada (rejeição 232)", async () => {
    consultarCnpj.mockResolvedValue({ ok: true, dados: { nome: "X", situacao: { descricao: "ATIVA", ativa: true }, campos: { uf: "SP" } } });
    consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "110042490114" });
    const h = montar({ ...VAZIO, documento: "11222333000181" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(consultarInscricaoEstadual).toHaveBeenCalledWith("11222333000181", "SP");
    expect(h.valor.ie).toBe("110042490114");
    const digitado = montar({ ...VAZIO, documento: "11222333000181", ie: "999" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(digitado.valor.ie).toBe("999");
    expect(digitado.el.textContent).toContain("a consulta pública mostra 110042490114");
  });

  it("sem resposta da consulta de IE: avisa para perguntar ao cliente", async () => {
    consultarCnpj.mockResolvedValue({ ok: true, dados: { nome: "X", situacao: { descricao: "ATIVA", ativa: true }, campos: { uf: "SP" } } });
    consultarInscricaoEstadual.mockResolvedValue({ ok: false });
    const h = montar({ ...VAZIO, documento: "11222333000181" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(h.el.textContent).toContain("Pergunte ao cliente");
  });

  it("CNPJ inativo: preenche os campos e avisa (a SEFAZ não autoriza nota para quem não está ativo)", async () => {
    consultarCnpj.mockResolvedValue({
      ok: true,
      dados: { nome: "Empresa Baixada", situacao: { descricao: "BAIXADA", ativa: false }, campos: { razaoSocial: "EMPRESA BAIXADA LTDA", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: "", codigoMunicipioIbge: "", telefoneFiscal: "" } },
    });
    const h = montar({ ...VAZIO, documento: "99888777000100" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(h.el.textContent).toContain("Situação cadastral na Receita: BAIXADA");
    expect(h.valor.nome).toBe("Empresa Baixada");
  });

  it("não encontrado: mostra o motivo e não mexe nos campos já preenchidos", async () => {
    consultarCnpj.mockResolvedValue({ ok: false, codigo: "NAO_ENCONTRADO", motivo: "CNPJ não encontrado na base da Receita." });
    const h = montar({ ...VAZIO, documento: "00000000000191", nome: "Já digitado" });
    await act(async () => { botao("Buscar CNPJ").click(); });
    expect(h.el.textContent).toContain("CNPJ não encontrado na base da Receita.");
    expect(h.valor.nome).toBe("Já digitado");
  });

  it("Venda Balcão e NFC-e sem entrega: não mostra o botão Buscar CNPJ (só faz sentido na NF-e)", () => {
    montar({ ...VAZIO, nfe: false });
    expect(botao("Buscar CNPJ")).toBeUndefined();
  });
});
