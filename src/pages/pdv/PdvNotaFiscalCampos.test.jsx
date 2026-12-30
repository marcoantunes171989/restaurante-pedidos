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
    expect(h.valor).toMatchObject({ nome: "BURGER STATION ALIMENTOS LTDA", CEP: "01001000", xLgr: "RUA DAS FLORES", nro: "100", xBairro: "CENTRO", xMun: "SAO PAULO", UF: "SP", cMun: "3550308", fone: "1133334444" });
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
    expect(h.valor.nome).toBe("EMPRESA BAIXADA LTDA");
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

  const EMPRESA = (extra = {}) => ({ ok: true, dados: { nome: "Fantasia", situacao: { descricao: "ATIVA", ativa: true },
    campos: { razaoSocial: "EMPRESA LTDA", cep: "01001000", logradouro: "RUA A", numero: "10", complemento: "SALA 1", bairro: "CENTRO", municipio: "SAO PAULO", uf: "SP", codigoMunicipioIbge: "3550308", telefoneFiscal: "", ...extra } } });
  const digitar = (campo, texto) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, texto);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const documento = () => el.querySelector('[data-testid="campo-documento-nota"]');
  const tem = (id) => !!el.querySelector(`[data-testid="${id}"]`);

  it("dia a dia: digitar o CNPJ basta; a consulta sai sozinha e os dados aparecem resumidos", async () => {
    consultarCnpj.mockResolvedValue(EMPRESA()); consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "110042490114" });
    const h = montar();
    expect(tem("campos-destinatario")).toBe(false);
    await digitar(documento(), "11.222.333/0001-81");
    expect(consultarCnpj).toHaveBeenCalledTimes(1);
    expect(tem("campos-destinatario")).toBe(false);
    expect(el.querySelector('[data-testid="resumo-destinatario"]').textContent).toMatch(/EMPRESA LTDA.*RUA A, 10.*110042490114/);
    expect(h.valor).toMatchObject({ nome: "EMPRESA LTDA", cMun: "3550308" });
    await act(async () => { botao("Alterar dados").click(); });
    expect(tem("campos-destinatario")).toBe(true);
    expect(el.textContent).not.toContain("IBGE");
  });
  it("trocar o CNPJ não deixa Inscrição Estadual nem complemento da empresa anterior", async () => {
    consultarCnpj.mockResolvedValueOnce(EMPRESA()).mockResolvedValueOnce(EMPRESA({ razaoSocial: "OUTRA LTDA", complemento: "" }));
    consultarInscricaoEstadual.mockResolvedValueOnce({ ok: true, ie: "110042490114" }).mockResolvedValueOnce({ ok: true, ie: "" });
    const h = montar();
    await digitar(documento(), "11222333000181");
    await digitar(documento(), "11444777000161");
    expect(h.valor).toMatchObject({ nome: "OUTRA LTDA", ie: "", xCpl: "" });
    expect(el.textContent).toContain("Sem Inscrição Estadual");
  });
  it("resposta atrasada de um CNPJ já trocado é descartada", async () => {
    let solta; consultarCnpj.mockReturnValueOnce(new Promise((r) => { solta = r; })).mockResolvedValueOnce(EMPRESA({ razaoSocial: "SEGUNDA LTDA" }));
    consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "" });
    const h = montar();
    await digitar(documento(), "11222333000181");
    await digitar(documento(), "11444777000161");
    await act(async () => { solta(EMPRESA({ razaoSocial: "PRIMEIRA LTDA" })); });
    expect(h.valor.nome).toBe("SEGUNDA LTDA");
  });
  it("cadastro sem número: abre os campos e diz o que falta", async () => {
    consultarCnpj.mockResolvedValue(EMPRESA({ numero: "" })); consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "" });
    montar();
    await digitar(documento(), "11222333000181");
    expect(tem("campos-destinatario")).toBe(true);
    expect(el.textContent).toContain("Falta preencher: número.");
  });
  it("MEI: a Receita não informa a rua; ela vem do CEP e só falta o número", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ logradouro: "Rua das Acácias", bairro: "Centro", localidade: "Guararapes", uf: "SP", ibge: "3518206" }) }));
    consultarCnpj.mockResolvedValue(EMPRESA({ logradouro: "", numero: "" })); consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "" });
    const h = montar();
    await digitar(documento(), "11222333000181");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); // três consultas em sequência
    expect(h.valor.xLgr).toBe("Rua das Acácias");
    expect(el.textContent).toContain("Falta preencher: número.");
  });
  it("trocar a cidade à mão desfaz o código do município antigo e pede o novo", async () => {
    consultarCnpj.mockResolvedValue(EMPRESA()); consultarInscricaoEstadual.mockResolvedValue({ ok: true, ie: "" });
    const h = montar();
    await digitar(documento(), "11222333000181");
    await act(async () => { botao("Alterar dados").click(); });
    await digitar([...el.querySelectorAll("label")].find((l) => l.textContent.startsWith("Município")).querySelector("input"), "Guararapes");
    expect(h.valor).toMatchObject({ xMun: "Guararapes", cMun: "" });
    expect(el.textContent).toContain("Código do município no IBGE");
  });
  it("CEP completo busca o endereço sozinho", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ logradouro: "Rua José Moana", bairro: "Jardim Iguatemi", localidade: "Guararapes", uf: "SP", ibge: "3518206" }) }));
    const h = montar();
    await act(async () => { botao("Preencher à mão").click(); });
    await digitar([...el.querySelectorAll("label")].find((l) => l.textContent.startsWith("CEP")).querySelector("input"), "16705-424");
    expect(h.valor).toMatchObject({ xLgr: "Rua José Moana", xMun: "Guararapes", UF: "SP", cMun: "3518206" });
  });
});
