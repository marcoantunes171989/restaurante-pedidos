// @vitest-environment jsdom
// Fornecedores → Resumo na tela: leitura, falha, acesso, troca de loja e o clique que abre Contas a Pagar filtrada.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LancamentosAdmin } from "../App.jsx";
import { emDias, hojeISO } from "../lib/periodos.js";
import { canAccessModule } from "../lib/plans.js";
import FornecedoresAdmin from "../pages/admin/FornecedoresAdmin.jsx";
import { useDestaquesDaSecao } from "./estadoDoAdmin.js";

const base = vi.hoisted(() => ({ contas: vi.fn(), fornecedores: vi.fn(), series: vi.fn() }));
vi.mock("../lib/supabase", async (original) => ({ ...(await original()), completarSeries: base.series, fetchLancamentosCompletos: base.contas }));
vi.mock("../lib/fornecedoresApi.js", async (original) => ({ ...(await original()), carregarFornecedores: base.fornecedores, buscarCadastro: async () => ({ situacao: "ok", lista: LISTA }) }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const LISTA = [{ id: 1, nome: "Alfa", ativo: true }, { id: 2, nome: "Beta", ativo: false }];
const hoje = hojeISO();
const conta = (id, x) => ({ id, lojaId: 9, data: hoje, vencimento: emDias(hoje, 3), descricao: `Conta ${id}`, tipo: "despesa", categoria: "", valor: 10, status: "pendente", fornecedorId: 1, serieId: null, ...x });
let root, el;
beforeEach(() => {
  base.series.mockReset().mockResolvedValue("ok");
  base.contas.mockReset().mockResolvedValue([conta(1), conta(2, { valor: 20.5, fornecedorId: 2, vencimento: emDias(hoje, -5) }), conta(3, { valor: 3, fornecedorId: null })]);
  base.fornecedores.mockReset().mockResolvedValue({ situacao: "ok", lista: LISTA, compras: {} });
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); });
const abrir = async (no) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(no)); };
const texto = () => el.textContent.replace(/\u00a0/g, " ");
const clicar = (nome) => act(async () => [...el.querySelectorAll("button")].find((b) => b.textContent === nome || b.getAttribute("aria-label") === nome).click());
const resumo = async (props) => { await abrir(<FornecedoresAdmin lojaId={9} {...props} />); await clicar("Resumo"); };
const linhas = () => [...el.querySelectorAll('[data-testid="resumo-fornecedor"]')].map((x) => x.textContent.replace(/\u00a0/g, " "));

it("cria as contas que se repetem antes de ler e mostra ranking, inativo com dívida e sem fornecedor", async () => {
  await resumo();
  expect(base.series.mock.invocationCallOrder[0]).toBeLessThan(base.contas.mock.invocationCallOrder[0]);
  expect(linhas()).toEqual(["1ºBeta (inativo)R$ 20,50R$ 0,00R$ 20,50R$ 20,50R$ 0,00", "2ºAlfaR$ 10,00R$ 0,00R$ 10,00R$ 0,00R$ 10,00", "Sem fornecedorR$ 3,00R$ 0,00R$ 3,00R$ 0,00R$ 3,00"]);
});

it("falha em qualquer leitura, ou sem permissão no banco: aviso, e nenhum valor em zero", async () => {
  const falhas = [() => base.contas.mockRejectedValue(new Error("caiu")), () => base.fornecedores.mockResolvedValue({ situacao: "falhou", lista: [], compras: {} }),
    () => { base.contas.mockResolvedValue([]); base.fornecedores.mockResolvedValue({ situacao: "falhou", lista: [], compras: {} }); }]; // sem acesso, o banco devolve contas vazias e recusa os fornecedores
  for (const falhar of falhas) {
    falhar();
    await resumo();
    expect([el.querySelector('[role="alert"]')?.textContent, texto().includes("R$")]).toEqual(["Não foi possível carregar o resumo. Recarregue a página.", false]);
    act(() => root.unmount()); el.remove();
  }
  base.fornecedores.mockResolvedValue({ situacao: "ausente", lista: [], compras: {} });
  await resumo();
  expect([el.querySelector('[role="alert"]').textContent, texto().includes("R$")]).toEqual(["Falta uma atualização do banco para usar o resumo. As contas seguem normais.", false]);
});

it("módulo Contas a Pagar bloqueado fecha Fornecedores, e o Resumo com ele", () => {
  const ctx = (modo) => ({ liberacoes: [{ alvoTipo: "tela", alvo: "contas-pagar", modo }] });
  expect([canAccessModule("fornecedores", ctx("removido")), canAccessModule("fornecedores", {})]).toEqual([false, true]);
});

it("trocar de loja não mostra dado da anterior, nem com a resposta dela chegando depois", async () => {
  await resumo();
  const respostas = {};
  base.contas.mockImplementation((loja) => new Promise((r) => { respostas[loja] = r; }));
  await act(async () => root.render(<FornecedoresAdmin lojaId={10} />));
  expect([linhas(), texto().includes("Carregando o resumo")]).toEqual([[], true]);
  await act(async () => root.render(<FornecedoresAdmin lojaId={11} />));
  await act(async () => respostas[11]([conta(1, { valor: 7 })]));
  await act(async () => respostas[10]([conta(1, { valor: 999 })]));
  expect(linhas()).toEqual(["1ºAlfaR$ 7,00R$ 0,00R$ 7,00R$ 0,00R$ 7,00"]);
});

it("parcelada sem data da compra avisa quanto ficou de fora", async () => {
  base.contas.mockResolvedValue([1, 2].map((i) => conta(i, { serieId: 9, parcela: i, parcelas: 2, valor: 15 })));
  await resumo();
  expect(texto()).toContain("1 compra parcelada está sem a data da compra: R$ 30,00 fora de Comprado. Para incluir, edite uma parcela em Contas a Pagar e informe a data.");
  expect(linhas()[0]).toContain("Mais R$ 30,00 sem data da compra");
});

// A mesma ligação do painel (App.jsx): o clique troca de tela e leva o fornecedor.
function Painel({ loja = 9 }) {
  const [secao, setSecao] = useState("fornecedores");
  const { contasDe, setContasDe } = useDestaquesDaSecao(secao);
  return (
    <>
      {["fornecedores", "contas-pagar", "dashboard"].map((s) => <button key={s} onClick={() => setSecao(s)}>{`ir ${s}`}</button>)}
      {secao === "fornecedores" && <FornecedoresAdmin lojaId={loja} periodoDaVolta={contasDe?.lojaId === loja ? contasDe?.periodo : null} onVerContas={(escolha) => { setContasDe({ lojaId: loja, ...escolha }); setSecao("contas-pagar"); }} />}
      {secao === "contas-pagar" && <LancamentosAdmin key={loja} lojaId={loja} modo="pagar" comFornecedores {...(contasDe?.lojaId === loja && { fornecedorInicial: contasDe?.fornecedor, situacaoInicial: contasDe?.situacao })} />}
    </>
  );
}
const contas = () => [...el.querySelectorAll('[data-testid="lancamento"]')].length;
it("o clique abre Contas a Pagar já filtrada; voltar reabre o Resumo e o filtro não fica para trás", async () => {
  await abrir(<Painel />);
  await clicar("Resumo");
  await clicar("Beta (inativo): ver contas a pagar");
  expect([texto().includes("Valores só de Beta (inativo)."), contas()]).toEqual([true, 1]);
  await clicar("ir fornecedores");
  await clicar("Sem fornecedor: ver contas a pagar");
  expect([texto().includes("Valores só das contas sem fornecedor."), contas()]).toEqual([true, 1]);
  await act(async () => root.render(<Painel loja={10} />)); // outra empresa: sem filtro
  expect([texto().includes("Valores só"), contas()]).toEqual([false, 3]);
  await act(async () => root.render(<Painel />));
  await clicar("ir fornecedores");
  await clicar("ir contas-pagar");
  expect([texto().includes("Valores só"), contas()]).toEqual([false, 3]);
  await clicar("ir dashboard");
  await clicar("ir fornecedores");
  expect(linhas()).toEqual([]); // vindo de outra tela, abre no Cadastro
});
it("se o filtro não puder valer, a conta avisa que os valores são de todos", async () => {
  base.fornecedores.mockResolvedValue({ situacao: "falhou", lista: [], compras: {} });
  await abrir(<LancamentosAdmin lojaId={9} modo="pagar" comFornecedores fornecedorInicial="1" />);
  expect(texto()).toContain("Não foi possível filtrar por fornecedor. Os valores abaixo são de todas as contas: recarregue a página.");
});
it("lista de fornecedores atrasada: nenhum valor, nada a exportar, até o filtro valer", async () => {
  await abrir(<Painel />);
  await clicar("Resumo");
  let responder;
  base.fornecedores.mockReturnValue(new Promise((r) => { responder = r; }));
  await clicar("Alfa: ver contas a pagar");
  const exportar = () => [...el.querySelectorAll("button")].find((b) => b.textContent === "Exportar para Excel").disabled;
  const situacoes = () => el.querySelector('[role="group"][aria-label="Situação"]').textContent;
  expect([texto().includes("Carregando valores"), texto().includes("R$"), contas(), exportar(), /\d+$/.test(situacoes())]).toEqual([true, false, 0, true, false]);
  await act(async () => responder({ situacao: "ok", lista: LISTA, compras: {} }));
  expect([texto().includes("Total a pagarR$ 10,00"), contas(), exportar(), /\d+$/.test(situacoes())]).toEqual([true, 1, false, true]);
});
it("contas atrasadas: com filtro, não mostra zero como se fosse a dívida do fornecedor", async () => {
  let responder;
  base.contas.mockReturnValue(new Promise((r) => { responder = r; }));
  await abrir(<LancamentosAdmin lojaId={9} modo="pagar" comFornecedores fornecedorInicial="1" />);
  expect([texto().includes("Carregando valores"), texto().includes("R$")]).toEqual([true, false]);
  await act(async () => responder([conta(1, { valor: 10 })]));
  expect([texto().includes("Total a pagarR$ 10,00"), contas()]).toEqual([true, 1]);
});
it("fornecedor clicado que não está na lista lida: avisa", async () => {
  await abrir(<LancamentosAdmin lojaId={9} modo="pagar" comFornecedores fornecedorInicial="77" />);
  expect([texto().includes("Não foi possível filtrar por fornecedor."), contas()]).toEqual([true, 3]);
  act(() => root.unmount()); el.remove();
  await abrir(<LancamentosAdmin lojaId={9} modo="pagar" comFornecedores />);
  expect(texto()).not.toContain("Não foi possível filtrar");
});
it("sem conta em aberto abre em Todas; com conta em aberto, e pelo menu, continua Em aberto", async () => {
  const aberta = () => el.querySelector('[role="group"][aria-label="Situação"] [aria-pressed="true"]').textContent;
  base.contas.mockResolvedValue([conta(1, { status: "pago", dataPagamento: hoje }), conta(2, { fornecedorId: 2 }), conta(3, { fornecedorId: 2, status: "pago", dataPagamento: hoje })]);
  await abrir(<Painel />);
  await clicar("Resumo");
  await clicar("Alfa: ver contas a pagar");
  expect([aberta(), contas()]).toEqual(["Todas1", 1]);
  await clicar("ir fornecedores");
  await clicar("Beta (inativo): ver contas a pagar");
  expect([aberta(), contas()]).toEqual(["Em aberto1", 1]);
  await clicar("ir fornecedores");
  await clicar("Alfa: ver contas a pagar");
  await clicar("ir fornecedores");
  await clicar("ir contas-pagar");
  expect(aberta()).toBe("Em aberto1");
});
it("ir às contas e voltar mantém o período; outra tela ou outra loja, não", async () => {
  const periodo = () => el.querySelector('[role="group"][aria-label="Período"] [aria-pressed="true"]')?.textContent;
  const ida = async () => { await clicar("Resumo"); await clicar("30 dias"); await clicar("Alfa: ver contas a pagar"); };
  await abrir(<Painel />);
  await ida();
  await clicar("ir fornecedores");
  expect(periodo()).toBe("30 dias");
  await clicar("ir contas-pagar"); // pelo menu, sem clicar em fornecedor
  await clicar("ir fornecedores");
  expect(periodo()).toBeUndefined();
  await ida();
  await clicar("ir dashboard");
  await clicar("ir fornecedores");
  await clicar("Resumo");
  expect(periodo()).toBe("Este mês");
  await ida();
  await act(async () => root.render(<Painel loja={10} />));
  await clicar("ir fornecedores");
  expect(periodo()).toBeUndefined();
  await clicar("Resumo");
  expect(periodo()).toBe("Este mês");
});
it("explica por que Comprado e Pago são diferentes", async () => {
  await resumo();
  expect(texto()).toContain("Comprado conta a compra inteira no dia em que foi feita. Pago conta o que saiu no período. Por isso os dois podem ser diferentes.");
});
