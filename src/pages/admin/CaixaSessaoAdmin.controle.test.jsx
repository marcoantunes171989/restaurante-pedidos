// @vitest-environment jsdom
// Controle financeiro do caixa (migration 360) na tela Fechamento de Caixa e nos cadastros de PDV e operador.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import CaixaSessaoAdmin from "./CaixaSessaoAdmin";
import PdvsCaixaAdmin from "./PdvsCaixaAdmin";
import OperadoresCaixaAdmin from "./OperadoresCaixaAdmin";
import ControleFinanceiroCaixa from "../../components/admin/ControleFinanceiroCaixa";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const render = async (ui) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(ui));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const digitar = async (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(texto));
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const campo = (rotulo) => [...document.querySelectorAll("label")].find((l) => l.textContent.includes(rotulo))?.querySelector("input,select")
  || [...document.querySelectorAll("div")].find((d) => d.firstElementChild?.textContent?.includes(rotulo) && d.querySelector("input,select"))?.querySelector("input,select");

const PDVS = [{ id: 1, lojaId: 1, codigo: "01", nome: "Caixa principal", ativo: true, padrao: true }, { id: 2, lojaId: 1, codigo: "02", nome: "Balcão", ativo: true, padrao: false }];
const OPS = [{ id: 7, lojaId: 1, codigo: "007", nome: "Ana Souza", ativo: true, temSenha: true }];
const mkApi = () => ({ abrir: vi.fn(async () => true), movimentar: vi.fn(async () => true), fechar: vi.fn(async () => true), conferir: vi.fn(async () => true), fetchMovimentos: vi.fn(async () => []) });

describe("Fechamento de Caixa com controle financeiro LIGADO", () => {
  it("abrir exige operador reconhecido e senha: sem eles, avisa e não chama o banco", async () => {
    const api = mkApi(); const avisar = vi.fn();
    await render(<CaixaSessaoAdmin caixas={[]} api={api} operadores={OPS} politica={{ controla: true }} pdvs={PDVS} avisar={avisar} />);
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/Código do operador/));
  });
  it("mostra o nome ao digitar o código e abre com PDV, operador e senha", async () => {
    const api = mkApi(); const avisar = vi.fn();
    await render(<CaixaSessaoAdmin caixas={[]} api={api} operadores={OPS} politica={{ controla: true }} pdvs={PDVS} avisar={avisar} />);
    await digitar(document.querySelector('input[placeholder="Ex.: 001"]'), "007");
    expect(document.querySelector('[data-testid="nome-operador"]').textContent).toContain("Ana Souza");
    await digitar(document.querySelector('input[type="password"]'), "1234");
    await clicar(botao("Abrir caixa"));
    // PDV padrão (id 1) vem escolhido; fundo de troco 0.
    expect(api.abrir).toHaveBeenCalledWith(0, 7, { pdvId: 1, senha: "1234" });
  });
  it("PDV com caixa aberto não aparece na lista de PDVs livres", async () => {
    const api = mkApi();
    await render(<CaixaSessaoAdmin caixas={[{ id: 5, lojaId: 1, status: "aberto", pdvId: 1 }]} api={api} operadores={OPS} politica={{ controla: true }} pdvs={PDVS} />);
    const opcoes = [...document.querySelectorAll("select option")].map((o) => o.textContent);
    expect(opcoes.some((t) => t.includes("Balcão"))).toBe(true);
    expect(opcoes.some((t) => t.includes("Caixa principal"))).toBe(false);
  });
  it("fechar exige código e senha do operador e manda a senha ao banco", async () => {
    const api = mkApi(); const avisar = vi.fn();
    await render(<CaixaSessaoAdmin caixaAberto={{ id: 5, lojaId: 1, valorAbertura: 0, operadorAberturaId: 7, pdvId: 1 }} caixas={[]} api={api} operadores={OPS} politica={{ controla: true }} pdvs={PDVS} avisar={avisar} />);
    await clicar(botao("Fechar caixa"));
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).not.toHaveBeenCalled();
    await digitar(document.querySelector('input[placeholder="Ex.: 001"]'), "007");
    await digitar(document.querySelector('input[type="password"]'), "1234");
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).toHaveBeenCalledWith(0, 0, 0, 7, null, "1234");
  });
});

describe("Fechamento de Caixa com controle financeiro DESLIGADO", () => {
  it("não oferece abrir nem fechar e mostra o PDV padrão", async () => {
    await render(<CaixaSessaoAdmin caixas={[]} api={mkApi()} operadores={[]} politica={{ controla: false }} pdvs={PDVS} />);
    const box = document.querySelector('[data-testid="caixa-sem-controle"]');
    expect(box.textContent).toContain("não controla o financeiro do caixa");
    expect(box.textContent).toContain("Caixa principal");
    expect(botao("Abrir caixa")).toBeUndefined();
  });
});

describe("Cadastro de Operador", () => {
  it("exige código, nome e senha no cadastro novo", async () => {
    const api = { criar: vi.fn(async () => ({ id: 1 })), editar: vi.fn(), remover: vi.fn() };
    await render(<OperadoresCaixaAdmin operadores={[]} api={api} />);
    await clicar(botao("+ Cadastrar operador"));
    await clicar(botao("Salvar"));
    expect(api.criar).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Informe o código.");
    expect(document.body.textContent).toContain("Informe o nome.");
    expect(document.body.textContent).toContain("Informe a senha.");
    const inputs = document.querySelectorAll("input");
    await digitar(inputs[0], "001"); await digitar(inputs[1], "Lucas"); await digitar(inputs[2], "abcd");
    await clicar(botao("Salvar"));
    expect(api.criar).toHaveBeenCalledWith({ codigo: "001", nome: "Lucas", senha: "abcd" });
  });
  it("na edição a senha é opcional e nunca aparece", async () => {
    const api = { criar: vi.fn(), editar: vi.fn(async () => ({})), remover: vi.fn() };
    await render(<OperadoresCaixaAdmin operadores={OPS} api={api} />);
    expect(document.body.textContent).toContain("Cadastrada");
    await clicar(botao("Editar"));
    await clicar(botao("Salvar"));
    expect(api.editar).toHaveBeenCalledWith(7, { codigo: "007", nome: "Ana Souza" });
  });
});

describe("Cadastro de PDV", () => {
  it("lista com o padrão marcado e valida código e nome", async () => {
    const api = { criar: vi.fn(async () => ({})), editar: vi.fn(), remover: vi.fn(), definirPadrao: vi.fn(), avisar: vi.fn() };
    await render(<PdvsCaixaAdmin pdvs={PDVS} politica={{ controla: false }} api={api} lojaId={1} />);
    expect(document.querySelector('[data-testid="pdv-1"]').textContent).toContain("Padrão");
    await clicar(botao("+ Cadastrar PDV"));
    await clicar(botao("Salvar"));
    expect(api.criar).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Informe o código.");
  });
  it("sem controle, não deixa inativar o único PDV ativo", async () => {
    const api = { criar: vi.fn(), editar: vi.fn(), remover: vi.fn(), definirPadrao: vi.fn(), avisar: vi.fn() };
    await render(<PdvsCaixaAdmin pdvs={[PDVS[0]]} politica={{ controla: false }} api={api} lojaId={1} />);
    await clicar(botao("Inativar"));
    expect(api.editar).not.toHaveBeenCalled();
    expect(api.avisar).toHaveBeenCalledWith(expect.stringMatching(/ao menos 1 PDV ativo/));
  });
});

describe("Parâmetro: o cliente controla o financeiro do caixa?", () => {
  it("Não sem PDV cadastrado é recusado com aviso", async () => {
    const onSalvar = vi.fn(); const avisar = vi.fn();
    await render(<ControleFinanceiroCaixa politica={{ controla: true }} pdvs={[]} lojaId={1} onSalvar={onSalvar} avisar={avisar} />);
    await clicar(document.querySelector('[data-testid="controle-financeiro-nao"]'));
    expect(onSalvar).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/Cadastre ao menos 1 PDV/));
  });
  it("Não com PDV e sem caixa aberto grava; sem política definida, avisa que falta escolher", async () => {
    const onSalvar = vi.fn(async () => true);
    await render(<ControleFinanceiroCaixa politica={null} pdvs={PDVS} lojaId={1} onSalvar={onSalvar} />);
    expect(document.body.textContent).toContain("Ainda não definido");
    await clicar(document.querySelector('[data-testid="controle-financeiro-nao"]'));
    expect(onSalvar).toHaveBeenCalledWith(false);
  });
});
