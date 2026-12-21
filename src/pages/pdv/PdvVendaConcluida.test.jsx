// @vitest-environment jsdom
// Janela "Pagamento concluído" do PDV: total, cupom, pontos, quem pagou, nota fiscal e botões de impressão.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvVendaConcluida from "./PdvVendaConcluida.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montados = [];

afterEach(() => {
  montados.splice(0).forEach(({ root, el }) => {
    act(() => root.unmount());
    el.remove();
  });
});

/** Renderiza a janela com callbacks espiões; `extra` sobrescreve qualquer prop. */
function abrir(venda, extra = {}) {
  const callbacks = { aoImprimirNota: vi.fn(), aoImprimir: vi.fn(), aoVoltar: vi.fn() };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  montados.push({ root, el });
  act(() => root.render(<PdvVendaConcluida venda={venda} notaJaNaJanela={false} {...callbacks} {...extra} />));
  const botoes = [...el.querySelectorAll("button")];
  return {
    el,
    callbacks,
    texto: () => el.textContent.replace(/\u00a0/g, " "),
    botao: (trecho) => botoes.find((b) => b.textContent.includes(trecho)),
    rotulosDosBotoes: () => botoes.map((b) => b.textContent.replace(/\u00a0/g, " ").trim()),
  };
}

const vendaDeMesa = { mesa: "Mesa 3", total: 120.5 };
const vendaComCupomEPontos = { ...vendaDeMesa, desconto: 10, cupom: "PRIME10", pontosGanhos: 25 };
const vendaExterna = { mesa: "Entrega", total: 50, externo: true, notaFiscal: { estado: "autorizada", numero: 10 } };
const vendaDividida = {
  mesa: "Balcão",
  total: 30,
  pagamentosCupom: [{ pagador: "Ana", forma: "PIX", valor: 10 }, { forma: "Dinheiro", valor: 20 }],
};

describe("PdvVendaConcluida — resumo da venda", () => {
  it("mostra título, mesa e total em uma janela de status", () => {
    const tela = abrir(vendaDeMesa);

    expect(tela.el.querySelector('[role="status"]')).not.toBeNull();
    expect(tela.el.querySelector("h2").textContent).toBe("Pagamento concluído");
    expect(tela.texto()).toContain("Mesa 3");
    expect(tela.texto()).toContain("R$ 120,50");
  });

  it("sem cupom nem pontos, não mostra as linhas verdes de cupom e de pontos", () => {
    const tela = abrir(vendaDeMesa);

    expect(tela.texto()).not.toContain("Cupom PRIME10");
    expect(tela.texto()).not.toContain("Cliente ganhou");
  });

  it("com desconto e pontos, mostra o cupom com o desconto e os pontos ganhos", () => {
    const tela = abrir(vendaComCupomEPontos);

    expect(tela.texto()).toContain("Cupom PRIME10 · −R$ 10,00");
    expect(tela.texto()).toContain("Cliente ganhou 25 pontos");
  });

  describe("quem pagou", () => {
    it("lista cada pagamento quando algum tem nome do pagador", () => {
      const tela = abrir(vendaDividida);
      const lista = tela.el.querySelector('[data-testid="sucesso-pagamentos"]');

      const linhas = [...lista.querySelectorAll("li")].map((li) => li.textContent.replace(/\u00a0/g, " "));
      expect(linhas).toEqual(["Ana · PIXR$ 10,00", "DinheiroR$ 20,00"]);
    });

    it("não mostra a lista quando nenhum pagamento tem pagador (venda simples)", () => {
      const venda = { mesa: "Balcão", total: 30, pagamentosCupom: [{ forma: "PIX", valor: 30 }] };

      expect(abrir(venda).el.querySelector('[data-testid="sucesso-pagamentos"]')).toBeNull();
      expect(abrir(vendaDeMesa).el.querySelector('[data-testid="sucesso-pagamentos"]')).toBeNull();
    });
  });
});

describe("PdvVendaConcluida — aviso da nota fiscal", () => {
  it.each([
    ["autorizada e fora da janela", { estado: "autorizada", titulo: "Nota autorizada" }, false, true],
    ["autorizada, mas já mostrada na janela", { estado: "autorizada", titulo: "Nota autorizada" }, true, false],
    ["emitindo e fora da janela", { estado: "emitindo", titulo: "Emitindo nota" }, false, true],
    ["fora (venda sem nota)", { estado: "fora", titulo: "Sem nota" }, false, false],
    ["sem nota nenhuma", undefined, false, false],
  ])("nota %s: o aviso aparece? %s", (_cenario, notaFiscal, notaJaNaJanela, aparece) => {
    const tela = abrir({ ...vendaDeMesa, notaFiscal }, { notaJaNaJanela });

    expect(tela.texto().includes(notaFiscal?.titulo ?? "@@sem-nota@@")).toBe(aparece);
  });

  it("deixa imprimir a nota autorizada pelo botão do aviso, entregando a nota ao callback", () => {
    const nota = { estado: "autorizada", titulo: "Nota autorizada", documentoId: 7 };
    const tela = abrir({ ...vendaDeMesa, notaFiscal: nota });

    act(() => tela.botao("Imprimir nota fiscal").click());

    expect(tela.callbacks.aoImprimirNota).toHaveBeenCalledWith(nota);
  });
});

describe("PdvVendaConcluida — botões", () => {
  it("venda de mesa: imprime completo, imprime simplificado e volta", () => {
    const tela = abrir(vendaDeMesa);

    expect(tela.rotulosDosBotoes()).toEqual([
      "Sim, imprimir comprovante completoP",
      "Cupom simplificado do clienteC",
      "Não, voltar ao PDV Esc",
    ]);
    act(() => tela.botao("Sim, imprimir comprovante completo").click());
    act(() => tela.botao("Cupom simplificado do cliente").click());
    act(() => tela.botao("Não, voltar ao PDV").click());

    expect(tela.callbacks.aoImprimir.mock.calls).toEqual([["completo"], ["simplificado"]]);
    expect(tela.callbacks.aoVoltar).toHaveBeenCalledTimes(1);
  });

  it("venda externa (retirada/entrega): só imprime retirada/entrega, sem cupom simplificado", () => {
    const tela = abrir(vendaExterna, { notaJaNaJanela: true });

    expect(tela.rotulosDosBotoes()).toEqual(["Sim, imprimir retirada / entregaP", "Não, voltar ao PDV Esc"]);
    act(() => tela.botao("Sim, imprimir retirada / entrega").click());
    act(() => tela.botao("Não, voltar ao PDV").click());

    expect(tela.callbacks.aoImprimir.mock.calls).toEqual([["entrega"]]);
    expect(tela.callbacks.aoVoltar).toHaveBeenCalledTimes(1);
  });

  it("o botão principal usa o estilo de imprimir e os secundários o contorno neutro", () => {
    const tela = abrir(vendaDeMesa);

    expect(tela.botao("Sim, imprimir comprovante completo").className).toContain("btn-imprimir");
    expect(tela.botao("Não, voltar ao PDV").className).toContain("border-[var(--pp-border)]");
  });

  it("modo perguntar: pergunta se deseja imprimir (Sim / Não)", () => {
    const tela = abrir(vendaDeMesa);

    expect(tela.texto()).toContain("Deseja imprimir o comprovante?");
    expect(tela.rotulosDosBotoes()[0]).toContain("Sim, imprimir");
  });

  it("impressão direta: não pergunta, avisa que já saiu e deixa só reimprimir", () => {
    const tela = abrir(vendaDeMesa, { impressaoDireta: true });

    expect(tela.texto()).not.toContain("Deseja imprimir");
    expect(tela.texto()).toContain("Comprovante enviado para impressão.");
    expect(tela.rotulosDosBotoes()[0]).toContain("Reimprimir comprovante completo");
    expect(tela.rotulosDosBotoes().at(-1)).toContain("Voltar ao PDV");
  });
});
