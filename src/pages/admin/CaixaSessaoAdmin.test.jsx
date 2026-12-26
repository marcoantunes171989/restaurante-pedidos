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
  await act(async () => root.render(<CaixaSessaoAdmin caixas={[]} api={api} operadores={[]} {...props} api={props.api || api} />));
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

  it("suprimento: abre o modal, registra o valor em reais com o motivo e fecha", async () => {
    const api = await montar({ caixaAberto: ABERTO });
    await clicar(botao("+ Suprimento"));
    expect(document.body.textContent).toContain("Registrar suprimento");
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "25");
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
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "40");
    if (exigir) await digitar(pin(), "4321");
    await clicar(botao("Registrar"));
    expect(api.movimentar.mock.calls[0]).toEqual(esperado);
  });

  it("fechar caixa: mostra a diferença contado × esperado e confirma com o valor contado", async () => {
    const api = await montar({ caixaAberto: ABERTO });
    await clicar(botao("Fechar caixa"));
    expect(document.body.textContent).toContain("Esperado em dinheiro");
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "90");
    expect(document.body.textContent).toMatch(/Diferença:\s*-?−?R\$\s*10,00/);
    await clicar(botao("Confirmar fechamento"));
    // o operador que fecha já vem preenchido com quem abriu o caixa (operadorAberturaId = 1)
    expect(api.fechar).toHaveBeenCalledWith(90, 100, -10, 1);
  });

  it("botão Operadores de caixa só existe quando a loja tem a API de operadores", async () => {
    await montar({ operadoresApi: { criar: vi.fn(), editar: vi.fn(), remover: vi.fn() } });
    expect(botao("Operadores de caixa")).toBeTruthy();
  });
});
