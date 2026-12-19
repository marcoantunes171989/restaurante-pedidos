// @vitest-environment jsdom
// Peças do novo layout do PDV: indicador de passos, paleta de funções e faixa do turno.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi, afterEach } from "vitest";
import PdvFaixaTurno from "./PdvFaixaTurno";
import PdvPaletaFuncoes from "./PdvPaletaFuncoes";
import PdvPassos from "./PdvPassos";

// Informa ao React que os testes rodam em ambiente com act().
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ---------------------------------------------------------------- Auxiliares de montagem
let raiz = null;
let contenedor = null;

async function montarTela(elemento) {
  contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
  await act(async () => raiz.render(elemento));
}

afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
  raiz = null;
  contenedor = null;
  vi.useRealTimers();
});

const porTestId = (id) => contenedor.querySelector(`[data-testid="${id}"]`);
const porCodigo = (codigo) => contenedor.querySelector(`[data-codigo="${codigo}"]`);

// Escreve em um campo do jeito que o React percebe (setter nativo + evento input).
async function digitarNoCampo(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

// Funções oferecidas à paleta: duas livres e uma bloqueada por falta de conta.
const FUNCOES_DA_PALETA = [
  { nome: "Desconto", codigo: "11", grupo: "Pagamento", descricao: "d", disponivel: true },
  { nome: "Notas fiscais", codigo: "40", grupo: "Fiscal", descricao: "n", disponivel: true },
  { nome: "Dividir", codigo: "13", grupo: "Pagamento", descricao: "x", disponivel: false, bloqueio: "Escolha uma conta primeiro" },
];

describe("PdvPassos (indicador de passos)", () => {
  it("marca o passo atual, permite voltar e bloqueia o que ainda não pode ser acessado", async () => {
    const aoEscolherPasso = vi.fn();
    await montarTela(<PdvPassos passo={1} maxPasso={1} onPasso={aoEscolherPasso} />);
    expect(contenedor.querySelector('[data-passo="1"]').getAttribute("aria-current")).toBe("step");
    expect(contenedor.querySelector('[data-passo="2"]').disabled).toBe(true);
    await act(async () => contenedor.querySelector('[data-passo="0"]').click());
    expect(aoEscolherPasso).toHaveBeenCalledWith(0);
  });
});

describe("PdvPaletaFuncoes (paleta de funções)", () => {
  it("fechada não renderiza nada; aberta lista as funções com o código", async () => {
    await montarTela(<PdvPaletaFuncoes aberta={false} funcoes={FUNCOES_DA_PALETA} />);
    expect(porTestId("paleta-funcoes")).toBeNull();
    act(() => raiz.unmount());
    contenedor.remove();
    await montarTela(<PdvPaletaFuncoes aberta funcoes={FUNCOES_DA_PALETA} />);
    expect(porTestId("paleta-lista").textContent).toContain("Desconto");
    expect(porCodigo("40")).not.toBeNull();
  });

  it("digitar o código completo executa a função sem mais nenhum clique", async () => {
    vi.useFakeTimers({ now: Date.now() });
    const aoExecutar = vi.fn();
    await montarTela(<PdvPaletaFuncoes aberta funcoes={FUNCOES_DA_PALETA} onExecutar={aoExecutar} />);
    await digitarNoCampo(porTestId("paleta-entrada"), "11");
    const TEMPO_DO_ATRASO_AUTOMATICO = 300;
    await act(async () => { vi.advanceTimersByTime(TEMPO_DO_ATRASO_AUTOMATICO); });
    expect(aoExecutar).toHaveBeenCalledWith(expect.objectContaining({ codigo: "11" }));
  });

  it("função bloqueada avisa o motivo em vez de executar", async () => {
    const aoExecutar = vi.fn();
    const aoBloquear = vi.fn();
    await montarTela(<PdvPaletaFuncoes aberta funcoes={FUNCOES_DA_PALETA} onExecutar={aoExecutar} onBloqueada={aoBloquear} />);
    await act(async () => porCodigo("13").click());
    expect(aoExecutar).not.toHaveBeenCalled();
    expect(aoBloquear).toHaveBeenCalledWith(expect.stringContaining("Escolha uma conta primeiro"));
  });

  it("filtra pelo nome e a tecla Esc fecha a paleta", async () => {
    const aoFechar = vi.fn();
    await montarTela(<PdvPaletaFuncoes aberta funcoes={FUNCOES_DA_PALETA} onFechar={aoFechar} />);
    await digitarNoCampo(porTestId("paleta-entrada"), "notas");
    expect(porCodigo("11")).toBeNull();
    await act(async () => { porTestId("paleta-entrada").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(aoFechar).toHaveBeenCalled();
  });
});

describe("PdvFaixaTurno", () => {
  it("o resumo do turno começa recolhido e o chip fiscal indica os problemas", async () => {
    const aoAlternar = vi.fn();
    await montarTela(<PdvFaixaTurno nfceAtiva alertasFiscais={2} onAlternar={aoAlternar}><p>detalhe</p></PdvFaixaTurno>);
    expect(porTestId("resumo-turno-completo")).toBeNull();
    expect(porTestId("chip-fiscal").textContent).toContain("2 com problema");
    await act(async () => porTestId("btn-resumo-turno").click());
    expect(aoAlternar).toHaveBeenCalled();
  });
});
