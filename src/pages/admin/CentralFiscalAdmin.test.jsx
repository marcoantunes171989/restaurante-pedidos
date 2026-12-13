// @vitest-environment jsdom
// Página do administrativo "Central Fiscal": seções, catálogos, regras, templates e versões.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CentralFiscalAdmin from "./CentralFiscalAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NCMS = [{ id: 1, codigo: "2106.90.90", descricao: "Preparações alimentícias" }, { id: 2, codigo: "2202.10.00", descricao: "Refrigerantes", ativo: false }];
const REGRAS = [{ id: 7, nome: "Venda interna", status: "rascunho", segmento: "Bar" }, { id: 8, nome: "Venda ST", status: "publicada" }];
const VERSOES = [{ id: 70, regraId: 7, versao: 1, status: "rascunho" }, { id: 80, regraId: 8, versao: 2, status: "publicada", vigenciaInicio: "2026-01-01" }];

let root, el, api, regrasApi, templatesApi;
const montar = async (props = {}) => {
  api = { ncm: { add: vi.fn(), editar: vi.fn(async () => true), remover: vi.fn(async () => {}) } };
  regrasApi = { publicar: vi.fn(), novaVersao: vi.fn(), inativar: vi.fn(), remover: vi.fn() };
  templatesApi = { anexarRegra: vi.fn(), desanexarRegra: vi.fn(), remover: vi.fn() };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(
    <CentralFiscalAdmin ehSuper dados={{ ncm: NCMS }} api={api} regras={REGRAS} versoes={VERSOES} regrasApi={regrasApi}
      templates={[{ id: 3, nome: "Pizzaria SP", uf: "SP" }]} templateRegras={[]} templatesApi={templatesApi} {...props} />,
  ));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const linhas = () => [...document.querySelectorAll('[data-testid="fiscal-linha"]')].map((l) => l.textContent);
const confirmar = () => document.querySelector('[data-testid="acesso-confirmar"]');

describe("CentralFiscalAdmin — Central Fiscal (admin)", () => {
  it("mostra os números e leva à seção ao clicar", async () => {
    await montar();
    const numeros = document.querySelector('[data-testid="fiscal-numeros"]');
    expect(numeros.textContent).toContain("1 publicadas · 1 rascunhos");
    await clicar([...numeros.querySelectorAll("button")].find((b) => b.textContent.startsWith("NCM")));
    expect(linhas()).toHaveLength(2);
    expect(linhas()[0]).toContain("Preparações alimentícias");
  });

  it("catálogo: liga/desliga, exclui com confirmação e filtra inativos", async () => {
    await montar();
    await clicar(botao("NCM (2)"));
    await clicar(document.querySelector('[aria-label="NCM 2202.10.00 ativo"]'));
    expect(api.ncm.editar).toHaveBeenCalledWith(2, { ativo: true });
    await clicar(botao("Excluir 2106.90.90"));
    expect(api.ncm.remover).not.toHaveBeenCalled();
    await clicar(confirmar());
    expect(api.ncm.remover).toHaveBeenCalledWith(1);
    await clicar(botao("Inativos"));
    expect(linhas()).toHaveLength(1);
  });

  it("excluir vários selecionados também pede confirmação", async () => {
    await montar();
    await clicar(botao("NCM (2)"));
    await clicar(document.querySelector('[aria-label="Selecionar 2106.90.90"]'));
    await clicar(document.querySelector('[aria-label="Selecionar 2202.10.00"]'));
    await clicar(botao("Excluir selecionados"));
    expect(api.ncm.remover).not.toHaveBeenCalled();
    await clicar(confirmar());
    expect(api.ncm.remover).toHaveBeenCalledTimes(2);
  });

  it("regras: publica o rascunho, abre nova versão da publicada e inativa", async () => {
    await montar();
    await clicar(botao("Regras fiscais (2)"));
    await clicar(botao("Publicar v1"));
    expect(regrasApi.publicar).toHaveBeenCalledWith({ regraId: 7, versaoId: 70, versao: 1 });
    await clicar(botao("Nova versão"));
    expect(regrasApi.novaVersao).toHaveBeenCalledWith(8, VERSOES[1]);
    await clicar(botao("Inativar"));
    expect(regrasApi.inativar).toHaveBeenCalledWith(7, true);
  });

  it("templates anexam regra publicada; versões mostram a vigência", async () => {
    await montar();
    await clicar(botao("Templates (1)"));
    await clicar(botao("Regras"));
    await clicar(document.querySelector('[data-testid="fiscal-linha"] input[type="checkbox"]'));
    expect(templatesApi.anexarRegra).toHaveBeenCalledWith(3, 8);
    await clicar(botao("Versões"));
    await clicar([...document.querySelectorAll('[data-testid="fiscal-linha"] button')][1]);
    expect(document.body.textContent).toContain("vigência 01/01/2026");
  });

  it("sem ser super administrador é só consulta", async () => {
    await montar({ ehSuper: false });
    await clicar(botao("NCM (2)"));
    expect(botao("Cadastrar NCM")).toBeUndefined();
    expect(botao("Excluir 2106.90.90")).toBeUndefined();
    expect(document.body.textContent).toContain("Modo consulta");
  });
});
