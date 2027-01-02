// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvFechamentoCaixa from "./PdvFechamentoCaixa";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const FORMAS = [{ nome: "Dinheiro" }, { nome: "Pix" }, { nome: "Crédito" }];

let container = null;
let root = null;

function montar(props = {}) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <PdvFechamentoCaixa
        caixaNumero="01"
        operadorNome="Ana Souza"
        fundoCaixa={100}
        formasPagamento={FORMAS}
        pendencias={{ mesasAbertas: 0, comandasAbertas: 0, externoAberto: 0 }}
        {...props}
      />
    );
  });
}

afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  container = null;
  root = null;
});

const q = (testid) => container.querySelector(`[data-testid="${testid}"]`);
const digitar = async (testid, valor) => {
  const input = q(testid);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("PdvFechamentoCaixa — conferência cega (F12)", () => {
  it("mostra as finalizadoras numeradas e começa com a primeira selecionada", () => {
    montar();
    expect(q("fechamento-finalizadora-Dinheiro")).toBeTruthy();
    expect(q("fechamento-finalizadora-Pix")).toBeTruthy();
    expect(q("fechamento-valor")).toBeTruthy();
  });

  // O componente não recebe nenhuma prop de valor esperado (ver assinatura acima) — quem
  // cruza informado × esperado é a fita impressa, depois de encerrar (pdvCuponsTermicos.js),
  // nunca esta tela: começa com o total informado zerado, sem nada pra comparar.
  it("começa com o total informado zerado — nada de esperado pra comparar na tela", () => {
    montar();
    expect(q("fechamento-total-informado").textContent).toMatch(/R\$\s*0,00/);
  });

  it("contagem de cédulas soma sozinha no valor contado (só para Dinheiro)", async () => {
    montar();
    await digitar("fechamento-cedula-100", "2");
    expect(q("fechamento-valor").value).toMatch(/200,00/);
  });

  it("preenche dos centavos para os reais: 15700 é R$ 157,00", async () => {
    montar();
    await digitar("fechamento-valor", "15700");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-total-informado").textContent).toMatch(/157,00/);
  });

  it("informar uma finalizadora avança para a próxima e soma no total informado", async () => {
    montar();
    await digitar("fechamento-valor", "540,00");
    await act(async () => { q("fechamento-informar").click(); });

    expect(q("fechamento-finalizadora-Pix").className).toContain("border-[#012E46]");
    expect(q("fechamento-total-informado").textContent).toMatch(/540,00/);
  });

  it("só o Dinheiro é obrigatório: Encerrar libera com ele informado, sem exigir Pix e Crédito", async () => {
    montar();
    expect(q("fechamento-encerrar").disabled).toBe(true);
    expect(q("fechamento-finalizadora-Dinheiro").textContent).toContain("obrigatório");
    expect(q("fechamento-finalizadora-Pix").textContent).toContain("opcional");
    expect(q("fechamento-finalizadora-Crédito").textContent).toContain("opcional");

    await digitar("fechamento-valor", "10,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-encerrar").disabled).toBe(false);
  });

  it("informar só opcionais (sem o Dinheiro) continua bloqueando o Encerrar", async () => {
    montar();
    act(() => { q("fechamento-finalizadora-Pix").click(); });
    await digitar("fechamento-valor", "10,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-encerrar").disabled).toBe(true);
  });

  it("encerrar só com o Dinheiro leva apenas o que foi informado (as opcionais não viram zero)", async () => {
    const onEncerrar = vi.fn();
    montar({ onEncerrar });
    await digitar("fechamento-valor", "250,00");
    await act(async () => { q("fechamento-informar").click(); });
    act(() => { q("fechamento-encerrar").click(); });
    expect(onEncerrar).toHaveBeenCalledWith({ Dinheiro: 250 }, null);
  });

  it("loja sem Dinheiro cadastrado mantém todas as finalizadoras obrigatórias", async () => {
    montar({ formasPagamento: [{ nome: "Pix" }, { nome: "Crédito" }] });
    await digitar("fechamento-valor", "10,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-encerrar").disabled).toBe(true);
    await digitar("fechamento-valor", "10,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-encerrar").disabled).toBe(false);
  });

  it("bloqueia Encerrar quando há pendências, mesmo com tudo informado", async () => {
    montar({ pendencias: { mesasAbertas: 2, comandasAbertas: 0, externoAberto: 0 } });
    for (const forma of ["Dinheiro", "Pix", "Crédito"]) {
      act(() => { q(`fechamento-finalizadora-${forma}`).click(); });
      await digitar("fechamento-valor", "10,00");
      await act(async () => { q("fechamento-informar").click(); });
    }
    expect(q("fechamento-encerrar").disabled).toBe(true);
    expect(container.textContent).toMatch(/2 mesa\(s\) aberta\(s\)/);
  });

  it("corrigir apaga o valor já informado e deixa informar de novo, às cegas", async () => {
    montar();
    await digitar("fechamento-valor", "540,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-total-informado").textContent).toMatch(/540,00/);

    act(() => { [...container.querySelectorAll("button")].find((b) => b.textContent === "corrigir").click(); });
    expect(q("fechamento-total-informado").textContent).toMatch(/0,00/);
    expect(q("fechamento-valor").value).toBe("");
  });

  it("Encerrar chama onEncerrar com o que foi informado", async () => {
    const onEncerrar = vi.fn();
    montar({ onEncerrar });
    for (const forma of ["Dinheiro", "Pix", "Crédito"]) {
      act(() => { q(`fechamento-finalizadora-${forma}`).click(); });
      await digitar("fechamento-valor", "10,00");
      await act(async () => { q("fechamento-informar").click(); });
    }
    act(() => { q("fechamento-encerrar").click(); });
    expect(onEncerrar).toHaveBeenCalledWith({ Dinheiro: 10, Pix: 10, "Crédito": 10 }, null);
  });

  it("Encerrar leva a contagem de cédulas do Dinheiro pra fita, quando foi usada", async () => {
    const onEncerrar = vi.fn();
    montar({ onEncerrar });
    await digitar("fechamento-cedula-100", "2");
    await act(async () => { q("fechamento-informar").click(); });
    for (const forma of ["Pix", "Crédito"]) {
      act(() => { q(`fechamento-finalizadora-${forma}`).click(); });
      await digitar("fechamento-valor", "10,00");
      await act(async () => { q("fechamento-informar").click(); });
    }
    act(() => { q("fechamento-encerrar").click(); });
    expect(onEncerrar).toHaveBeenCalledWith(
      { Dinheiro: 200, Pix: 10, "Crédito": 10 },
      expect.objectContaining({ 100: "2" }),
    );
  });

  it("Esc chama onFechar", () => {
    const onFechar = vi.fn();
    montar({ onFechar });
    act(() => { q("tela-fechamento-caixa").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onFechar).toHaveBeenCalled();
  });
});

describe("PdvFechamentoCaixa — andamento e pendências (redesenho)", () => {
  it("sem pendências: não mostra o aviso e o passo 1 diz 'nenhuma'", () => {
    montar();
    expect(q("fechamento-pendencias")).toBeNull();
    expect(container.querySelector('[aria-label="Andamento do fechamento"]').textContent).toContain("nenhuma");
  });

  it("com pendências: lista só o que existe, numa frase, e bloqueia o Encerrar", () => {
    montar({ pendencias: { mesasAbertas: 2, comandasAbertas: 0, balcaoAberto: 0, externoAberto: 1 } });
    const aviso = q("fechamento-pendencias");
    expect(aviso.textContent).toContain("2 mesa(s) aberta(s)");
    expect(aviso.textContent).toContain("1 pedido(s) externo(s) em aberto");
    expect(aviso.textContent).not.toContain("comanda(s)");
    expect(q("fechamento-encerrar").disabled).toBe(true);
  });

  it("o passo 2 conta as finalizadoras informadas (0 de 3 → 1 de 3)", async () => {
    montar();
    const passos = () => container.querySelector('[aria-label="Andamento do fechamento"]').textContent;
    expect(passos()).toContain("0 de 3");
    await digitar("fechamento-valor", "100,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(passos()).toContain("1 de 3");
  });

  it("mostra o aviso de conferência cega uma vez só, sem os textos repetidos do desenho antigo", () => {
    montar();
    const t = container.textContent;
    expect(t).toContain("Conferência cega");
    expect(t).not.toContain("Por que cego?");
    expect(t).toContain("Pede a senha do supervisor");
  });
});
