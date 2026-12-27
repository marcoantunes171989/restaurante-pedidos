// @vitest-environment jsdom
// Tela Fornecedores, a escolha na conta e a data da compra (migration 407).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ buscarCadastro: vi.fn(), salvarFornecedor: vi.fn(), ativarFornecedor: vi.fn(), corrigirDataDaCompra: vi.fn() }));
const confirmar = vi.hoisted(() => vi.fn());
vi.mock("../../lib/fornecedoresApi.js", () => api);
vi.mock("../../lib/confirmar.js", () => ({ confirmar }));
const { default: FornecedoresAdmin } = await import("./FornecedoresAdmin.jsx");
const { default: CampoFornecedor } = await import("../../components/admin/fornecedores/CampoFornecedor.jsx");
const { CampoDataDaCompra, DataDaCompraDaParcela } = await import("../../components/admin/fornecedores/DataDaCompra.jsx");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const H = "2026-12-27T10:00:00.123456+00:00";
const F = (id, nome, x) => ({ id, nome, documento: null, telefone: null, email: null, contato: null, observacao: null, ativo: true, atualizadoEm: H, ...x });
let root, el;
const montar = async (no) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(no)); };
const tela = (lista, situacao = "ok") => { api.buscarCadastro.mockResolvedValue({ situacao, lista }); return montar(<FornecedoresAdmin lojaId={1} />); };
const texto = () => document.body.textContent;
const B = (nome) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === nome || b.getAttribute("aria-label") === nome);
const clicar = (nome) => act(async () => { B(nome).click(); });
const campo = (rotulo) => document.getElementById([...document.querySelectorAll("label")].reverse().find((l) => l.textContent.startsWith(rotulo)).htmlFor);
const digitar = (input, v) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v); input.dispatchEvent(new Event("input", { bubbles: true })); });
beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });

describe("tela Fornecedores", () => {
  it("abre nos ativos, com a quantidade no filtro e o CNPJ com letras inteiro", async () => {
    await tela([F(1, "Alfa", { documento: "12ABC34501DE35" }), F(2, "Beta", { ativo: false })]);
    expect(texto()).toContain("12.ABC.345/01DE-35");
    expect(texto()).not.toContain("Beta");
    await clicar("Inativos1");
    expect([...document.querySelectorAll('[data-testid="fornecedor"]')].map((x) => x.textContent)).toEqual(["BetaSem documentoInativoEditar"]);
  });
  it("sem a 407 e com falha, só o aviso", async () => {
    await tela([], "ausente");
    expect([texto().includes("Falta uma atualização do banco para usar Fornecedores. As contas seguem normais."), !!B("Novo fornecedor")]).toEqual([true, false]);
    act(() => root.unmount());
    await tela([], "falhou");
    expect(texto()).toContain("Não foi possível carregar os fornecedores. Recarregue a página.");
  });
  it("cadastra uma vez só, mesmo com dois cliques", async () => {
    let responder;
    api.salvarFornecedor.mockReturnValue(new Promise((r) => { responder = r; }));
    await tela([]);
    await clicar("Novo fornecedor");
    await clicar("Salvar fornecedor");
    expect(texto()).toContain("Escreva o nome, com pelo menos 2 letras.");
    await digitar(campo("Nome *"), "Alfa");
    await digitar(campo("CNPJ ou CPF"), "12.ABC.345/01DE-36");
    await clicar("Salvar fornecedor");
    expect(texto()).toContain("CNPJ ou CPF inválido. Confira ou deixe vazio.");
    await digitar(campo("CNPJ ou CPF"), "12.abc.345/01de-35");
    const salvar = B("Salvar fornecedor");
    await act(async () => { salvar.click(); });
    await act(async () => { salvar.click(); });
    expect(api.salvarFornecedor.mock.calls).toEqual([[1, null, { nome: "Alfa", documento: "12ABC34501DE35", telefone: "", email: "", contato: "", observacao: "" }, null]]);
    await act(async () => responder(F(9, "Alfa")));
    expect(texto()).toContain("Fornecedor salvo.");
  });
  it("completar envia só o documento, com a hora como veio", async () => {
    const existe = F(3, "Alfa", { telefone: "(18) 3333-0000" });
    api.salvarFornecedor.mockResolvedValueOnce({ ...existe, jaExistia: true }).mockResolvedValueOnce({ ...existe, documento: "52998224725" });
    await tela([existe]);
    await clicar("Novo fornecedor");
    await digitar(campo("Nome *"), "Alfa");
    await digitar(campo("CNPJ ou CPF"), "52998224725");
    await clicar("Salvar fornecedor");
    expect(texto()).toContain('"Alfa" já está cadastrado, sem CNPJ ou CPF. Quer completar o cadastro com 529.982.247-25?');
    await clicar("Completar cadastro");
    expect(api.salvarFornecedor.mock.calls[1]).toEqual([1, 3, { documento: "52998224725", completar: true }, H]);
    expect(texto()).toContain("Cadastro completado.");
  });
  it("parecido pergunta antes; já existe abre o cadastro; inativo oferece reativar", async () => {
    api.ativarFornecedor.mockResolvedValue(F(2, "Beta"));
    await tela([F(1, "Alfa Bebidas"), F(2, "Beta", { ativo: false })]);
    await clicar("Novo fornecedor");
    await digitar(campo("Nome *"), "Alfa");
    await clicar("Salvar fornecedor");
    expect(api.salvarFornecedor).not.toHaveBeenCalled();
    await clicar("É o mesmo");
    await clicar("Abrir cadastro");
    expect([texto().includes("Editar fornecedor"), campo("Nome *").value]).toEqual([true, "Alfa Bebidas"]);
    await clicar("Cancelar");
    await clicar("Novo fornecedor");
    await digitar(campo("Nome *"), "Beta");
    api.salvarFornecedor.mockResolvedValue({ ...F(2, "Beta", { ativo: false }), jaExistia: true });
    await clicar("Salvar fornecedor");
    expect(texto()).toContain('"Beta" já está cadastrado, mas inativo.');
    await clicar("Reativar");
    expect(api.ativarFornecedor).toHaveBeenCalledWith(1, 2, true, H);
    expect(texto()).toContain("Fornecedor reativado.");
  });
  it("outra pessoa mudou antes: recusa e mantém o digitado; inativar pergunta antes", async () => {
    await tela([F(1, "Alfa")]);
    await clicar("Editar Alfa");
    confirmar.mockResolvedValueOnce(null);
    await clicar("Inativar fornecedor");
    expect(api.ativarFornecedor).not.toHaveBeenCalled();
    await digitar(campo("Contato"), "João");
    api.salvarFornecedor.mockRejectedValue({ message: "fornecedor_alterado_por_outro" });
    await clicar("Salvar fornecedor");
    expect(api.salvarFornecedor.mock.calls[0][3]).toBe(H);
    expect([texto().includes("Outra pessoa alterou este fornecedor. Nada foi salvo."), campo("Contato").value]).toEqual([true, "João"]);
  });
});

describe("fornecedor na conta", () => {
  const lista = [F(1, "Alfa"), F(2, "Beta", { ativo: false })];
  it("mostra o inativo já ligado, mas não o oferece", async () => {
    const onMudar = vi.fn();
    await montar(<CampoFornecedor lojaId={1} lista={lista} valor={2} onMudar={onMudar} onCadastro={vi.fn()} />);
    expect(campo("Fornecedor").textContent).toBe("Beta (inativo)");
    await act(async () => campo("Fornecedor").click());
    expect([...document.querySelectorAll("[data-opcao]")].map((b) => b.textContent)).toEqual(["Alfa", "Sem fornecedor"]);
    await clicar("Alfa");
    expect(onMudar).toHaveBeenCalledWith(1);
  });
  it("diz quantos achou, fecha ao sair com Tab e não puxa o foco de volta", async () => {
    await montar(<><CampoFornecedor lojaId={1} lista={[...lista, F(3, "Alfama")]} valor={null} onMudar={vi.fn()} onCadastro={vi.fn()} /><input id="seguinte" /></>);
    await act(async () => campo("Fornecedor").click());
    const status = () => document.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe("2 fornecedores.");
    await digitar(campo("Fornecedor"), "alfam");
    expect(status()).toBe("1 fornecedor.");
    await digitar(campo("Fornecedor"), "zz");
    expect(status()).toBe("Nenhum fornecedor encontrado.");
    await act(async () => B("Sem fornecedor").focus());
    expect(status()).toBeTruthy(); // andar pela lista não fecha
    await act(async () => document.getElementById("seguinte").focus());
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect([status(), document.activeElement.id]).toEqual([undefined, "seguinte"]);
  });
  it("nome comprido sem espaço quebra em qualquer ponto", async () => {
    await montar(<CampoFornecedor lojaId={1} lista={[F(1, "A".repeat(120))]} valor={null} onMudar={vi.fn()} onCadastro={vi.fn()} />);
    await act(async () => campo("Fornecedor").click());
    expect([...document.querySelectorAll("[data-opcao]")].every((b) => b.className.includes("[overflow-wrap:anywhere]"))).toBe(true); // a medida real é conferida no navegador
  });
  it("cadastro rápido volta escolhido; quem já existe pode ser usado", async () => {
    const onMudar = vi.fn(), onCadastro = vi.fn();
    await montar(<CampoFornecedor lojaId={1} lista={lista} valor={null} onMudar={onMudar} onCadastro={onCadastro} />);
    await act(async () => campo("Fornecedor").click());
    await digitar(campo("Fornecedor"), "Gama");
    await clicar('Cadastrar "Gama"');
    api.salvarFornecedor.mockResolvedValue({ ...F(7, "Gama", { documento: "52998224725" }), jaExistia: true });
    await clicar("Salvar e usar");
    await clicar("Usar este");
    expect([onMudar.mock.calls, onCadastro.mock.calls[0][0].id]).toEqual([[[7]], 7]);
  });
});

describe("data da compra na tela", () => {
  it("outra pessoa informou antes: diz isso, sem pedir um motivo que não há onde escrever", async () => {
    api.corrigirDataDaCompra.mockRejectedValue({ message: "serie_motivo_da_data" });
    await montar(<DataDaCompraDaParcela lojaId={1} serieId={9} hoje="2026-12-27" onSalva={vi.fn()} />);
    await clicar("Informar");
    await digitar(campo("Data da compra *"), "2026-12-20");
    await clicar("Salvar data");
    expect(document.querySelector('[role="alert"]').textContent).toBe("Outra pessoa já informou a data desta compra. Recarregue a página.");
  });
  it("o campo avisa sem impedir quando a compra é depois do vencimento", async () => {
    await montar(<CampoDataDaCompra valor="2026-12-27" hoje="2026-12-27" primeiroVencimento="2026-12-20" onMudar={vi.fn()} />);
    expect([!!document.querySelector('[role="alert"]'), document.querySelector('[role="status"]').textContent]).toEqual([false, "A compra está depois do primeiro vencimento. Confira as datas."]);
  });
  it("informar não pede motivo; corrigir pede", async () => {
    const onSalva = vi.fn();
    await montar(<DataDaCompraDaParcela lojaId={1} serieId={9} hoje="2026-12-27" onSalva={onSalva} />);
    await clicar("Informar");
    await digitar(campo("Data da compra *"), "2026-12-20");
    await clicar("Salvar data");
    expect(api.corrigirDataDaCompra).toHaveBeenCalledWith(1, 9, "2026-12-20", null);
    expect(onSalva).toHaveBeenCalledWith("2026-12-20");
    act(() => root.unmount());
    await montar(<DataDaCompraDaParcela lojaId={1} serieId={9} data="2026-12-20" hoje="2026-12-27" onSalva={onSalva} />);
    await clicar("Corrigir");
    await digitar(campo("Data da compra *"), "2026-12-19");
    await digitar(campo("Motivo da alteração *"), " a b ");
    await clicar("Salvar data");
    expect([api.corrigirDataDaCompra.mock.calls.length, texto().includes("Escreva o motivo para trocar a data da compra (pelo menos 5 letras).")]).toEqual([1, true]);
    await digitar(campo("Motivo da alteração *"), "Data da nota");
    await clicar("Salvar data");
    expect(api.corrigirDataDaCompra).toHaveBeenLastCalledWith(1, 9, "2026-12-19", "Data da nota");
  });
});
