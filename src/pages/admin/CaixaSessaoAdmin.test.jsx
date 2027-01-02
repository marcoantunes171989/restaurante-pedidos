// @vitest-environment jsdom
// Página do administrativo "Fechamento de Caixa" (sessão atual: suprimento/sangria e fechar).
// Roda sozinha (sem o App): só o resumo fiscal usa o cliente Supabase, que chega por prop.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import CaixaSessaoAdmin from "./CaixaSessaoAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  const api = { abrir: vi.fn(async () => true), movimentar: vi.fn(async () => true), fechar: vi.fn(async () => true), conferir: vi.fn(async () => true), fetchMovimentos: vi.fn(async () => []) };
  await act(async () => root.render(<CaixaSessaoAdmin administrador caixas={[]} api={api} operadores={[]} {...props} api={props.api || api} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return api;
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const digitar = async (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(texto));
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

const ABERTO = { id: 7, lojaId: 1, valorAbertura: 100, abertoEmISO: "2026-12-12T11:37:00-03:00", operadorAberturaId: 1 };
const OPERADORES = [{ id: 1, nome: "Ana Souza", codigo: "007", ativo: true }];

describe("CaixaSessaoAdmin — Fechamento de Caixa (admin)", () => {
  it("caixa fechado: o botão Abrir caixa chama o assistente e a tela não traz caixas de outros períodos", async () => {
    const onAbrirCaixa = vi.fn();
    const fechado = { id: 3, status: "fechado", abertoEmISO: "2026-12-10T10:00:00-03:00", valorEsperado: 50, valorFechamento: 50, diferenca: 0 };
    await montar({ caixas: [fechado], onAbrirCaixa });
    expect(document.body.textContent).toContain("Caixa fechado");
    expect(document.body.textContent).not.toContain("Caixas fechados");
    expect(document.body.textContent).not.toContain("Conferir");
    await clicar(botao("Abrir caixa"));
    expect(onAbrirCaixa).toHaveBeenCalled();
  });

  it("gestão tem o atalho para o Histórico de caixas; o usuário de caixa não", async () => {
    const onVerHistorico = vi.fn();
    await montar({ onVerHistorico });
    await clicar(botao("Histórico de caixas"));
    expect(onVerHistorico).toHaveBeenCalled();
    act(() => root.unmount()); el.remove();
    await montar();
    expect(botao("Histórico de caixas")).toBeUndefined();
  });

  it("caixa aberto: mostra as quatro métricas e o esperado em dinheiro inclui o fundo", async () => {
    await montar({ caixaAberto: ABERTO, operadores: OPERADORES });
    const t = document.body.textContent;
    ["Aberto em", "Total vendido", "Suprimentos − Sangrias", "Esperado em dinheiro", "Ana Souza", "Nenhuma venda registrada nesta sessão."].forEach((x) => expect(t).toContain(x));
    expect(t).toMatch(/R\$\s*100,00/);
  });

  it("quem não é administrador fecha às cegas: não vê o esperado, as vendas nem a diferença", async () => {
    const movs = [{ id: 1, tipo: "venda", valor: 57, descricao: "Venda (Dinheiro)", formaPagamento: "Dinheiro" }, { id: 2, tipo: "sangria", valor: 20, descricao: "cofre" }];
    const api = { fechar: vi.fn(async () => true), fetchMovimentos: vi.fn().mockResolvedValueOnce(movs).mockResolvedValue([...movs, { ...movs[0], id: 3, valor: 3 }]) };
    await montar({ administrador: false, caixaAberto: ABERTO, api });
    const texto = () => document.body.textContent.replace(/\s/g, " ");
    const nada = () => expect(texto()).not.toMatch(/57,00|137,00|Total vendido|Vendas por forma|Esperado em dinheiro|Diferença/);
    nada();
    expect(texto()).toContain("−R$ 20,00");
    expect(document.querySelector('[data-testid="fechamento-as-cegas"]')).toBeTruthy();
    await clicar(botao("Fechar caixa"));
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "100,00");
    nada();
    await clicar(botao("Confirmar fechamento")); // entrou venda: fecha com o esperado de agora, sem avisar que mudou
    expect(api.fechar).toHaveBeenCalledWith(100, 140, -40, 1);
  });

  it("suprimento: abre o modal, registra o valor em reais com o motivo e fecha", async () => {
    const api = await montar({ caixaAberto: ABERTO });
    await clicar(botao("+ Suprimento"));
    expect(document.body.textContent).toContain("Registrar suprimento");
    expect(document.querySelector('[data-testid="sangria-fornecedor"]')).toBeNull();
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "25,00");
    await digitar(document.querySelector('input[placeholder="Ex.: reforço de troco"]'), "troco");
    await clicar(botao("Registrar"));
    expect(api.movimentar).toHaveBeenCalledWith("suprimento", 25, "troco");
    expect(document.body.textContent).not.toContain("Registrar suprimento");
  });

  it.each([
    [true, ["sangria", 40, "", "4321"]],
    [false, ["sangria", 40, ""]],
  ])("sangria com PIN obrigatório = %s: pede o PIN só quando a empresa exige", async (exigir, esperado) => {
    const supabase = { rpc: vi.fn(async () => ({ data: { exigir, temSupervisor: true }, error: null })) };
    const api = await montar({ caixaAberto: ABERTO, supabase });
    await clicar(botao("− Sangria"));
    const pin = () => document.querySelector('input[type="password"]');
    expect(Boolean(pin())).toBe(exigir);
    expect(document.querySelector('[data-testid="sangria-fornecedor"]').textContent).toBe("Pagou um fornecedor? A sangria não lança a despesa. Em Contas a Pagar, dê baixa na conta ou crie uma já como Pago.");
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "40,00");
    if (exigir) await digitar(pin(), "4321");
    await clicar(botao("Registrar"));
    expect(api.movimentar.mock.calls[0]).toEqual(esperado);
  });

  it.each([
    [true, ["suprimento", 40, "", "4321"]],
    [false, ["suprimento", 40, ""]],
  ])("suprimento com PIN obrigatório = %s: pede o PIN só quando a empresa exige (403)", async (exigir, esperado) => {
    const supabase = { rpc: vi.fn(async () => ({ data: { exigir, temSupervisor: true }, error: null })) };
    const api = await montar({ caixaAberto: ABERTO, supabase });
    await clicar(botao("+ Suprimento"));
    const pin = () => document.querySelector('input[type="password"]');
    expect(Boolean(pin())).toBe(exigir);
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "40,00");
    if (exigir) await digitar(pin(), "4321");
    await clicar(botao("Registrar"));
    expect(api.movimentar.mock.calls[0]).toEqual(esperado);
  });

  it("sangria: se não der para ler o parâmetro do PIN, mostra o campo", async () => {
    await montar({ caixaAberto: ABERTO, supabase: { rpc: vi.fn(async () => ({ data: null, error: new Error("rede") })) } });
    await clicar(botao("− Sangria"));
    expect(document.querySelector('input[type="password"]')).toBeTruthy();
  });

  it("fechar caixa: mostra a diferença contado × esperado e confirma com o valor contado", async () => {
    const api = await montar({ caixaAberto: ABERTO });
    await clicar(botao("Fechar caixa"));
    expect(document.body.textContent).toContain("Esperado em dinheiro");
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "90,00");
    expect(document.body.textContent).toMatch(/Diferença:\s*-?−?R\$\s*10,00/);
    await clicar(botao("Confirmar fechamento"));
    // o operador que fecha já vem preenchido com quem abriu o caixa (operadorAberturaId = 1)
    expect(api.fechar).toHaveBeenCalledWith(90, 100, -10, 1);
  });

  it.each([[true, [90, 100, -10, 1, null, null, "4321"]], [false, [90, 100, -10, 1]]])("fechar caixa com PIN obrigatório = %s: pede o PIN só quando a empresa exige (393)", async (exigir, esperado) => {
    const supabase = { rpc: vi.fn(async () => ({ data: { exigir, temSupervisor: true }, error: null })) };
    const api = await montar({ caixaAberto: ABERTO, supabase });
    await clicar(botao("Fechar caixa"));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const pin = () => document.querySelector('input[type="password"]');
    expect(Boolean(pin())).toBe(exigir);
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "90,00");
    if (exigir) await digitar(pin(), "4321");
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).toHaveBeenCalledWith(...esperado);
  });

  it("fechar caixa: não confirma sem o valor contado, mas aceita zero digitado", async () => {
    const api = await montar({ caixaAberto: ABERTO });
    await clicar(botao("Fechar caixa"));
    expect(botao("Confirmar fechamento").disabled).toBe(true);
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "0");
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).toHaveBeenCalledWith(0, 100, -100, 1);
  });

  it("fechar caixa: venda que entrou com a tela aberta atualiza o esperado e pede nova confirmação", async () => {
    const venda = { id: 1, tipo: "venda", valor: 50, descricao: "Venda (Dinheiro)", formaPagamento: "Dinheiro" };
    const avisar = vi.fn();
    const api = { movimentar: vi.fn(), fechar: vi.fn(async () => true), fetchMovimentos: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([venda]) };
    await montar({ caixaAberto: ABERTO, api, avisar });
    await clicar(botao("Fechar caixa"));
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "150,00");
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining("movimento novo"));
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).toHaveBeenCalledWith(150, 150, 0, 1);
  });

  it("fechar caixa: sem resposta do banco não fecha nem perde as vendas da tela", async () => {
    const venda = { id: 1, tipo: "venda", valor: 500, descricao: "Venda Dinheiro" };
    const avisar = vi.fn();
    const api = { fechar: vi.fn(async () => true), fetchMovimentos: vi.fn().mockResolvedValueOnce([venda]).mockRejectedValue(new Error("rede")) };
    await montar({ caixaAberto: ABERTO, api, avisar });
    await clicar(botao("Fechar caixa"));
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "600,00");
    await clicar(botao("Confirmar fechamento"));
    await clicar(botao("Confirmar fechamento"));
    expect(api.fechar).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringContaining("Não foi possível conferir"));
    expect(document.body.textContent).toMatch(/Diferença:\s*R\$\s*0,00/);
  });

  it("sangria: dois cliques seguidos registram uma vez só", async () => {
    let concluir;
    const api = { fetchMovimentos: vi.fn(async () => []), movimentar: vi.fn(() => new Promise((r) => { concluir = r; })) };
    await montar({ caixaAberto: ABERTO, api });
    await clicar(botao("− Sangria"));
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "30,00");
    const registrar = botao("Registrar");
    await clicar(registrar);
    await clicar(registrar);
    expect(api.movimentar).toHaveBeenCalledTimes(1);
    await act(async () => concluir(true));
  });

  it("botão Operadores de caixa só existe quando a loja tem a API de operadores", async () => {
    await montar({ operadoresApi: { criar: vi.fn(), editar: vi.fn(), remover: vi.fn() } });
    expect(botao("Operadores de caixa")).toBeTruthy();
  });
});

describe("CaixaSessaoAdmin — comprovantes em janela", () => {
  const caixa = { id: 56, valorAbertura: 200, abertoEmISO: "2026-12-23T17:20:00Z" };
  const movs = [
    { id: 1, tipo: "suprimento", valor: 50, descricao: "Troco extra", criadoEmISO: "2026-12-23T18:00:00Z" },
    { id: 2, tipo: "sangria", valor: 30, descricao: "Cofre", autorizadoPorNome: "Gestor", criadoEmISO: "2026-12-23T19:00:00Z" },
  ];
  async function abrir(rotulo) {
    await montar({ caixaAberto: caixa, api: { fetchMovimentos: async () => movs }, lojaInfo: { nome: "Loja A" } });
    await clicar(document.querySelector(`[aria-label*="${rotulo}"]`));
    return document.querySelector("[data-testid=comprovante-caixa]").getAttribute("srcdoc");
  }

  it("sangria: reimpressão com quem autorizou e o dinheiro antes e depois", async () => {
    const html = await abrir("comprovante de sangria");
    expect(html).toContain(new Date(movs[1].criadoEmISO).toLocaleString("pt-BR"));
    expect(html).not.toContain(movs[1].criadoEmISO);
    for (const t of ["COMPROVANTE DE SANGRIA", "REIMPRESSÃO", "Gestor", "Cofre", "250,00", "220,00"]) expect(html).toContain(t);
  });

  it("suprimento: reimpressão do mesmo comprovante do PDV", async () => {
    const html = await abrir("comprovante de suprimento");
    for (const t of ["COMPROVANTE DE SUPRIMENTO", "REIMPRESSÃO", "Troco extra", "200,00", "250,00"]) expect(html).toContain(t);
  });

  it("abertura: fundo de troco da sessão", async () => {
    const html = await abrir("comprovante de abertura");
    for (const t of ["ABERTURA DE CAIXA", "LOJA A", "200,00"]) expect(html).toContain(t);
  });
});
