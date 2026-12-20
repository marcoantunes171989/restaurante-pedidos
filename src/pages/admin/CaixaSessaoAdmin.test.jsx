// @vitest-environment jsdom
// Página do administrativo "Fechamento de Caixa" (abrir, suprimento/sangria, fechar, histórico).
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
  it("caixa fechado: campo de moeda formatado e Abrir caixa manda o valor em reais", async () => {
    const api = await montar();
    expect(document.body.textContent).toContain("Caixa fechado");
    const campo = document.querySelector('input[placeholder="R$ 0,00"]');
    await digitar(campo, "100");
    expect(campo.value).toBe("R$ 100");
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).toHaveBeenCalledWith(100, null);
  });

  it("com operadores cadastrados, abre como \"Eu mesmo\" por padrão e aceita escolher um operador", async () => {
    const api = await montar({ operadores: OPERADORES, usuarioNome: "Maria" });
    const select = document.querySelector("select");
    expect(select.options[0].textContent).toBe("Eu mesmo (Maria)");
    expect(botao("Abrir caixa").disabled).toBe(false);
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).toHaveBeenCalledWith(0, null);
    await act(async () => { select.value = "1"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).toHaveBeenLastCalledWith(0, 1);
  });

  it("usuário de caixa (sem gestão): sem botão de operadores e sem histórico de caixas fechados", async () => {
    const fechado = { id: 3, status: "fechado", abertoEmISO: "2026-12-10T10:00:00-03:00", valorEsperado: 50, valorFechamento: 50, diferenca: 0 };
    await montar({ caixas: [fechado], operadores: OPERADORES, operadoresApi: null, mostrarHistorico: false });
    expect(document.body.textContent).not.toContain("Operadores de caixa");
    expect(document.body.textContent).not.toContain("Caixas fechados");
  });

  it("gestão continua vendo o histórico de caixas fechados e o cadastro de operadores", async () => {
    const fechado = { id: 3, status: "fechado", abertoEmISO: "2026-12-10T10:00:00-03:00", valorEsperado: 50, valorFechamento: 50, diferenca: 0 };
    await montar({ caixas: [fechado], operadores: OPERADORES, operadoresApi: { criar() {}, editar() {}, remover() {} } });
    expect(document.body.textContent).toContain("Operadores de caixa");
    expect(document.body.textContent).toContain("Caixas fechados");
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

  it("histórico: caixa sem conferência tem o botão Conferir; conferido mostra o selo", async () => {
    const fechados = [
      { id: 1, status: "fechado", abertoEmISO: "2026-12-06T10:00:00-03:00", fechadoEmISO: "2026-12-06T20:00:00-03:00", valorEsperado: 100, valorFechamento: 95, diferenca: -5, tesourariaStatus: "pendente", codigoConferencia: "ABC" },
      { id: 2, status: "fechado", abertoEmISO: "2026-12-05T10:00:00-03:00", fechadoEmISO: "2026-12-05T20:00:00-03:00", valorEsperado: 50, valorFechamento: 50, diferenca: 0, tesourariaStatus: "conferido" },
    ];
    const api = await montar({ caixas: fechados });
    expect(document.body.textContent).toContain("Caixas fechados");
    expect(document.body.textContent).toContain("Conferido");
    await clicar(botao("Conferir"));
    expect(document.body.textContent).toContain("Conferir tesouraria");
    // com o caixa fechado a página também tem o campo "Fundo de troco": o do modal é o último
    const campos = document.querySelectorAll('input[placeholder="R$ 0,00"]');
    await digitar(campos[campos.length - 1], "150");
    await clicar(botao("Confirmar conferência"));
    expect(api.conferir).toHaveBeenCalledWith(1, 150);
  });

  it("botão Operadores de caixa só existe quando a loja tem a API de operadores", async () => {
    await montar({ operadoresApi: { criar: vi.fn(), editar: vi.fn(), remover: vi.fn() } });
    expect(botao("Operadores de caixa")).toBeTruthy();
  });
});

describe("CaixaSessaoAdmin — campo em reais (fundo de troco)", () => {
  it("'10' vale R$ 10,00 e '10,5' vale R$ 10,50 (sem máscara de centavos)", async () => {
    const api = await montar();
    const campo = document.querySelector('input[placeholder="R$ 0,00"]');
    await digitar(campo, "10");
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).toHaveBeenLastCalledWith(10, null);
    await digitar(campo, "10,5");
    expect(campo.value).toBe("R$ 10,5");
    await clicar(botao("Abrir caixa"));
    expect(api.abrir).toHaveBeenLastCalledWith(10.5, null);
  });
});
