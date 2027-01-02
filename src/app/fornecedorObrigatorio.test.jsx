// @vitest-environment jsdom
// Fornecedor obrigatório na despesa (migration 414): a janela da conta e o parâmetro da empresa.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LancamentosAdmin } from "../App.jsx";
import RegraDoFornecedor from "../components/admin/RegraDoFornecedor.jsx";
import { hojeISO } from "../lib/periodos.js";

const base = vi.hoisted(() => ({ contas: vi.fn(), fornecedores: vi.fn(), inserir: vi.fn(), atualizar: vi.fn(), alterar: vi.fn(), regra: vi.fn(), definir: vi.fn() }));
vi.mock("../lib/supabase", async (original) => ({ ...(await original()), completarSeries: async () => "ok", fetchLancamentosCompletos: base.contas, fetchLancamentosDaSerie: async () => [],
  inserirLancamento: base.inserir, atualizarLancamento: base.atualizar, alterarSerie: base.alterar }));
vi.mock("../lib/fornecedoresApi.js", async (original) => ({ ...(await original()), carregarFornecedores: base.fornecedores, buscarRegraDoFornecedor: base.regra, definirRegraDoFornecedor: base.definir }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const hoje = hojeISO();
const conta = (id, x) => ({ id, lojaId: 9, data: hoje, vencimento: hoje, descricao: `Conta ${id}`, tipo: "despesa", categoria: "", valor: 10, status: "pendente", fornecedorId: null, serieId: null, formaPagamento: "", ...x });
let root, el;
beforeEach(() => {
  Object.values(base).forEach((f) => f.mockReset());
  base.contas.mockResolvedValue([]);
  base.inserir.mockImplementation(async (f) => ({ ...f, id: 99 }));
  base.atualizar.mockImplementation(async (id, f) => ({ ...f, id }));
  base.alterar.mockResolvedValue(2);
});
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });
const abrir = async (no) => { el = document.body.appendChild(document.createElement("div")); root = createRoot(el); await act(async () => root.render(no)); };
const contas = async (exigir, modo = "pagar") => {
  base.fornecedores.mockResolvedValue({ situacao: "ok", lista: [{ id: 1, nome: "Alfa", ativo: true }, { id: 2, nome: "Beta", ativo: false }], compras: {}, exigir });
  await abrir(<LancamentosAdmin lojaId={9} modo={modo} comFornecedores />);
};
const B = (nome) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === nome);
const clicar = (nome) => act(async () => B(nome).click());
const por = (id, v) => act(async () => {
  const campo = document.getElementById(id);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value").set.call(campo, v);
  campo.dispatchEvent(new Event(campo.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const campoFornecedor = () => document.querySelector('[data-testid="fornecedor-campo"]');
const escolher = async (nome) => { await act(async () => campoFornecedor().click()); await clicar(nome); };

it("regra ligada: conta nova só salva depois de escolher o fornecedor, e não há a opção sem", async () => {
  await contas(true);
  await clicar("Nova conta");
  await por("app-descricao-do-lancamento", "Aluguel");
  await por("app-valor-r", "50,00");
  expect([B("Salvar conta").disabled, campoFornecedor().textContent]).toEqual([true, "Escolha o fornecedor"]);
  await act(async () => campoFornecedor().click());
  expect([...document.querySelectorAll("[data-opcao]")].map((b) => b.textContent)).toEqual(["Alfa"]);
  await clicar("Alfa");
  expect(B("Salvar conta").disabled).toBe(false);
  await clicar("Salvar conta");
  expect(base.inserir.mock.calls[0][0]).toMatchObject({ descricao: "Aluguel", valor: 50, fornecedorId: 1, enviaFornecedor: true });
});

it("regra desligada, ou banco sem a 414: segue opcional", async () => {
  await contas(false);
  await clicar("Nova conta");
  await por("app-descricao-do-lancamento", "Aluguel");
  await por("app-valor-r", "50,00");
  expect(document.body.textContent).toContain("Opcional. Aluguel, salário e imposto podem ficar sem.");
  await clicar("Salvar conta");
  expect(base.inserir.mock.calls[0][0]).toMatchObject({ enviaFornecedor: false });
});

it("receita não pede fornecedor, nem em Lançamentos ao trocar a natureza", async () => {
  await contas(true, "todos");
  await clicar("Novo lançamento");
  await por("app-descricao-do-lancamento", "Aluguel do salão");
  await por("app-valor-r", "50,00");
  expect(B("Salvar lançamento").disabled).toBe(true);
  await por("app-natureza", "receita");
  expect([B("Salvar lançamento").disabled, campoFornecedor()]).toEqual([false, null]);
});

it("conta antiga sem fornecedor: a edição pede; a que tem um inativo segue salvando sem reenviar", async () => {
  base.contas.mockResolvedValue([conta(1)]);
  await contas(true);
  await clicar("Editar");
  expect(B("Salvar conta").disabled).toBe(true);
  await escolher("Alfa");
  await clicar("Salvar conta");
  expect(base.atualizar.mock.calls[0][1]).toMatchObject({ fornecedorId: 1, enviaFornecedor: true });
  act(() => root.unmount()); document.body.innerHTML = "";
  base.contas.mockResolvedValue([conta(2, { fornecedorId: 2 })]);
  await contas(true);
  await clicar("Editar");
  await clicar("Salvar conta");
  expect(base.atualizar.mock.calls[1][1]).toMatchObject({ fornecedorId: 2, enviaFornecedor: false });
});

it.each([["alguma sem fornecedor: envia para todas", null, true], ["todas com fornecedor: não reenvia", 1, false]])("esta e as próximas, %s", async (_, daSegunda, envia) => {
  base.contas.mockResolvedValue([conta(1, { serieId: 7, parcela: 1, parcelas: 2, fornecedorId: 1 }), conta(2, { serieId: 7, parcela: 2, parcelas: 2, fornecedorId: daSegunda, vencimento: "2099-01-01" })]);
  await contas(true);
  await clicar("Editar");
  await clicar("Esta e as próximas");
  expect(!!document.querySelector('[data-testid="aviso-fornecedor-proximas"]')).toBe(envia);
  await clicar("Salvar conta");
  expect(base.alterar.mock.calls[0]).toEqual([1, expect.objectContaining({ fornecedorId: 1, enviaFornecedor: envia })]);
});

it("recusa do banco aparece na janela, com o que foi digitado", async () => {
  base.inserir.mockRejectedValue({ message: "fornecedor_obrigatorio" });
  await contas(false); // outra pessoa ligou a regra com esta tela aberta
  await clicar("Nova conta");
  await por("app-descricao-do-lancamento", "Aluguel");
  await por("app-valor-r", "50,00");
  await clicar("Salvar conta");
  expect(document.querySelector('[role="alert"]').textContent).toBe("Escolha o fornecedor desta despesa. Se o campo não aparece, recarregue a página.");
  expect(document.getElementById("app-descricao-do-lancamento").value).toBe("Aluguel");
});

it("parâmetro: grava na hora, mostra a recusa e some quando o banco não tem a regra", async () => {
  const marcado = () => document.querySelector("input:checked").dataset.testid;
  const marcar = (v) => act(async () => document.querySelector(`[data-testid="regra-fornecedor-${v}"]`).click());
  base.regra.mockResolvedValue(true);
  base.definir.mockResolvedValueOnce(false).mockRejectedValueOnce({ message: "forbidden" });
  await abrir(<RegraDoFornecedor lojaId={9} />);
  expect(marcado()).toBe("regra-fornecedor-sim");
  await marcar("nao");
  expect([base.definir.mock.calls[0], marcado()]).toEqual([[9, false], "regra-fornecedor-nao"]);
  await marcar("sim");
  expect([marcado(), !!document.querySelector('[role="alert"]')]).toEqual(["regra-fornecedor-nao", true]);
  act(() => root.unmount()); document.body.innerHTML = "";
  base.regra.mockResolvedValue(null);
  await abrir(<RegraDoFornecedor lojaId={9} />);
  expect(document.body.textContent).toBe("");
});
