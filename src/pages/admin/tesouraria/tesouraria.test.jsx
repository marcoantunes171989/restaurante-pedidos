// @vitest-environment jsdom
// Conferência da Tesouraria: contagem às cegas, nada vale zero sem aviso, e o resultado que explica a diferença.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Tesouraria from "./Tesouraria.jsx";
import { composicaoDoDinheiro, diasParado, htmlDoComprovante, manchete, porOperador, totalDasNotas } from "./contas.js";
import { caixas, conferidos, correcoes, pendentes, resultado } from "../../../../e2e/tesouraria-exemplo.mjs";

const resposta = vi.hoisted(() => ({ confirmar: "" }));
vi.mock("../../../lib/confirmar.js", () => ({ confirmar: async () => resposta.confirmar }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const movimentos = [["venda", 910, "Venda Dinheiro · Mesa 1"], ["suprimento", 50, "Troco"], ["sangria", 300, "Cofre"], ["sangria", 200, "Cofre"], ["venda", 842, "Venda PIX · Mesa 2"]]
  .map(([tipo, valor, descricao], id) => ({ id, tipo, valor, descricao, criadoEmISO: "2027-01-01T23:10:00Z", autorizadoPorNome: null }));
let root, el, chamadas, banco;
beforeEach(() => {
  resposta.confirmar = ""; chamadas = [];
  banco = {
    app_tesouraria_caixas: (a) => ({ pendentes: pendentes.length, caixas: a.p_conferidos ? conferidos : pendentes }), app_pagamento_correcoes: () => correcoes,
    app_tesouraria_contar: () => resultado, app_tesouraria_resultado: () => resultado, app_quebra_do_caixa: () => null,
    app_tesouraria_concluir: (a) => ({ ...resultado, situacao: "conferido", proximoFundo: a.p_proximo_fundo, justificativa: a.p_justificativa, conferidoPor: "Marco", conferidoEm: new Date().toISOString() }),
  };
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });

const supabase = { rpc: async (nome, argumentos) => { chamadas.push([nome, argumentos]); try { return { data: banco[nome](argumentos), error: null }; } catch (error) { return { data: null, error }; } } };
const formasPagamento = [{ id: 1, nome: "Dinheiro" }, { id: 2, nome: "PIX" }, { id: 3, nome: "Cartão de débito" }].map((f) => ({ ...f, active: true, lojaId: 9 }));
async function abrir() {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<Tesouraria supabase={supabase} lojaId={9} nomeLoja="Loja" formasPagamento={formasPagamento} caixas={caixas} lerMovimentos={async () => movimentos} />));
}
const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent === texto || b.getAttribute("aria-label") === texto);
const clicar = (texto) => act(async () => botao(texto).click());
const teste = (id) => [...el.querySelectorAll(`[data-testid="${id}"]`)];
const digitar = (seletor, texto) => act(async () => {
  const campo = el.querySelector(seletor);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, texto);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});
const ultima = (nome) => chamadas.filter(([n]) => n === nome).at(-1)?.[1];
async function contar() {
  await abrir(); await clicar("Contar: Caixa 1, Ana Souza, CX-4321");
  for (const [n, q] of [[100, "3"], [50, "4"], [20, "5"], [10, "4"]]) await digitar(`#te-nota-${n}`, q);
}

describe("lista", () => {
  it("o número do topo bate com a lista que ele abre, e a busca filtra", async () => {
    await abrir();
    for (const [i, quantos] of [[0, 3], [1, 5], [2, 3]]) {
      const faixa = el.querySelectorAll(".op-faixas button")[i];
      expect(faixa.querySelector("b").textContent).toBe(String(quantos));
      await act(async () => faixa.click());
      expect(teste("tesouraria-caixa")).toHaveLength(quantos);
    }
    await digitar('input[type="search"]', "bruno");
    expect(teste("tesouraria-caixa")).toHaveLength(2);
  });
  it("caixa a conferir não mostra nenhum valor", async () => {
    await abrir();
    teste("tesouraria-caixa").forEach((l) => expect(l.textContent).not.toContain("R$"));
  });
  it("conferidos e correções antigos aparecem ao pedir", async () => {
    await abrir();
    await act(async () => el.querySelectorAll(".op-faixas button")[1].click());
    await clicar("Mostrar os anteriores");
    expect(teste("tesouraria-caixa")).toHaveLength(6);
    await act(async () => el.querySelectorAll(".op-faixas button")[3].click());
    expect(teste("correcao")).toHaveLength(1);
    await clicar("Mostrar os anteriores");
    expect(teste("correcao")).toHaveLength(2);
  });
  it("banco sem a 401 e falha de leitura têm aviso", async () => {
    banco.app_tesouraria_caixas = () => { throw { code: "PGRST202", message: "x" }; };
    await abrir(); expect(el.textContent).toContain("(401)");
    act(() => root.unmount()); el.remove();
    banco.app_tesouraria_caixas = () => { throw new Error("forbidden"); };
    await abrir(); expect(el.textContent).toContain("não tem acesso à tesouraria");
  });
});

describe("contagem", () => {
  it("soma as notas e só grava depois de toda forma ter resposta", async () => {
    await contar();
    expect(teste("tesouraria-dinheiro")[0].textContent).toBe("R$ 640,00");
    expect(botao("Gravar e ver o resultado").disabled).toBe(true);
    await digitar("#te-forma-3", "89000");
    await clicar("O restante não veio");
    expect(botao("Gravar e ver o resultado").disabled).toBe(false);
    await clicar("Gravar e ver o resultado");
    expect(ultima("app_tesouraria_contar").p_contado).toEqual({ Dinheiro: 640, "Cartão de crédito": 0, "Cartão de débito": 0, iFood: 0, PIX: 890, "Vale-refeição": 0 });
    expect(el.querySelector("h1").textContent).toBe("Faltam R$ 20,00 em dinheiro");
  });
  it("não mostra o valor do sistema, e desistir não grava", async () => {
    await contar(); await clicar("O restante não veio");
    expect(el.textContent).not.toContain("660");
    resposta.confirmar = null;
    await clicar("Gravar e ver o resultado");
    expect(ultima("app_tesouraria_contar")).toBeUndefined();
  });
  it("erro ao gravar mantém o que foi digitado e repete com a mesma chave", async () => {
    await contar(); await clicar("O restante não veio");
    const certo = banco.app_tesouraria_contar;
    banco.app_tesouraria_contar = () => { throw new Error("rede"); };
    await clicar("Gravar e ver o resultado");
    expect(el.querySelector('[role="alert"]').textContent).toContain("tente de novo");
    expect(teste("tesouraria-dinheiro")[0].textContent).toBe("R$ 640,00");
    banco.app_tesouraria_contar = certo;
    await clicar("Gravar e ver o resultado");
    const chaves = chamadas.filter(([n]) => n === "app_tesouraria_contar").map(([, a]) => a.p_chave);
    expect(chaves).toHaveLength(2); expect(chaves[0]).toBe(chaves[1]);
  });
});

describe("resultado", () => {
  const abrirResultado = async () => { await abrir(); await clicar("Continuar: Caixa 2, Bruno Lima, CX-4320"); };
  it("explica a troca com a venda certa e deixa a falta do dinheiro sem explicação", async () => {
    await abrirResultado();
    expect(teste("tesouraria-troca")).toHaveLength(1);
    expect(teste("tesouraria-troca")[0].textContent).toContain("Venda 901, Mesa 4, R$ 48,00");
    expect(teste("tesouraria-sem-explicacao")[0].textContent).toContain("R$ 20,00 a menos em Dinheiro");
    await clicar("Passar para PIX");
    expect(el.querySelector("#corrigir-forma")?.value ?? document.querySelector("#corrigir-forma").value).toBe("2");
  });
  it("sem permissão para corrigir, não oferece a troca", async () => {
    banco.app_tesouraria_resultado = () => ({ ...resultado, permiteCorrigir: false });
    await abrirResultado();
    expect(botao("Passar para PIX")).toBeUndefined();
    await clicar("Ver as vendas do caixa");
    expect(el.textContent).toContain("Parâmetros do caixa");
  });
  it("só conclui com motivo; depois mostra o comprovante e o Reabrir", async () => {
    await abrirResultado();
    expect(botao("Concluir conferência").disabled).toBe(true);
    await digitar("#te-fundo", "20000"); await digitar("#tesouraria-justificativa", "troco errado");
    expect(el.textContent).toContain("Vai para o cofreR$ 440,00");
    await clicar("Concluir conferência");
    expect(ultima("app_tesouraria_concluir")).toMatchObject({ p_contagem: 1, p_proximo_fundo: 200, p_justificativa: "troco errado" });
    expect(botao("Imprimir comprovante")).toBeTruthy(); expect(botao("Reabrir")).toBeTruthy(); expect(botao("Contar de novo")).toBeUndefined();
  });
});

describe("contas", () => {
  it("a composição do dinheiro fecha com o sistema ou não aparece", () => {
    const linhas = composicaoDoDinheiro({ abertura: 200, movimentos, esperado: 660 });
    expect(linhas.map((l) => l.valor)).toEqual([200, 910, 50, -300, -200]);
    expect(composicaoDoDinheiro({ abertura: 200, movimentos, esperado: 661 })).toBeNull();
    expect(composicaoDoDinheiro({ abertura: null, movimentos, esperado: 660 })).toBeNull();
  });
  it("notas: nada digitado não é zero; zero digitado é", () => {
    expect(totalDasNotas({}, null)).toBeNull();
    expect(totalDasNotas({ 200: "0" }, null)).toBe(0);
    expect(totalDasNotas({ 2: "3" }, 0.35)).toBe(6.35);
  });
  it("operador que mais diverge vem primeiro; formas trocadas contam", () => {
    expect(porOperador(conferidos.slice(0, 5))).toEqual([{ operador: "Bruno Lima", caixas: 2, divergentes: 2, saldo: -35 }, { operador: "Ana Souza", caixas: 2, divergentes: 1, saldo: 12.5 }, { operador: "Carla Nunes", caixas: 1, divergentes: 0, saldo: 0 }]);
  });
  it("dias parados são de calendário", () => {
    expect(diasParado(new Date(2027, 0, 1, 23, 40).toISOString(), new Date(2027, 0, 2, 0, 10))).toBe(1);
    expect(diasParado(null)).toBe(0);
  });
  it("manchete", () => {
    expect(manchete({ bateu: true }, [])).toContain("bateu");
    expect(manchete({ bateu: false, diferenca: 0 }, [])).toContain("formas trocadas");
    expect(manchete({ bateu: false, diferenca: 30 }, [{ forma: "iFood" }])).toBe("Sobram R$ 30,00 em iFood");
  });
  it("comprovante não deixa nome virar código", () => {
    const html = htmlDoComprovante({ resultado: { ...resultado, justificativa: "<img onerror=x>" }, caixa: pendentes[0], loja: "Loja" });
    expect(html).not.toContain("<img"); expect(html).toContain("R$ 3.212,50");
  });
});
