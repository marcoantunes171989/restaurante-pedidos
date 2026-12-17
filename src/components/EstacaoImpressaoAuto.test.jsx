// @vitest-environment jsdom
// Estação de impressão automática: imprime as filas pendentes e grava o resultado.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cupons = vi.hoisted(() => ({ imprimirFilaProducao: vi.fn() }));
vi.mock("../pages/pdv/pdvCuponsTermicos", () => cupons);

import EstacaoImpressaoAuto from "./EstacaoImpressaoAuto";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
beforeEach(() => { vi.useFakeTimers(); cupons.imprimirFilaProducao.mockReset().mockResolvedValue(true); });
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; vi.useRealTimers(); });
const render = (props) => {
  if (!root) { el = document.createElement("div"); root = createRoot(el); }
  return act(async () => root.render(<EstacaoImpressaoAuto {...props} />));
};
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("EstacaoImpressaoAuto", () => {
  const jobs = [
    { id: 1, status: "pendente", tentativas: 2 },
    { id: 2, status: "impresso" },
    { id: 3, status: "pendente", impressaoAuto: false },
    { id: 4, status: "pendente" },
  ];

  it("imprime só as pendentes automáticas, uma a cada 400 ms, sem repetir", async () => {
    const atualizar = vi.fn(async () => {});
    const lojaInfo = { id: 9 };
    await render({ impressoes: jobs, lojaInfo, onAtualizarStatus: atualizar });
    expect(el.innerHTML).toBe("");
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(1);
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledWith(jobs[0], { lojaInfo });
    await passar(399);
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(1);
    await passar(1);
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(2);
    expect(atualizar.mock.calls).toEqual([
      [1, { status: "impresso", tentativas: 3, precisaIntervencao: false }],
      [4, { status: "impresso", tentativas: 1, precisaIntervencao: false }],
    ]);
    await render({ impressoes: [...jobs], lojaInfo, onAtualizarStatus: atualizar });
    await passar(1000);
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(2);
  });

  it("grava o erro quando não imprime ou quando dá exceção", async () => {
    const atualizar = vi.fn(async () => {});
    cupons.imprimirFilaProducao.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("travou")).mockRejectedValueOnce({});
    await render({ impressoes: [{ id: 1, status: "pendente" }, { id: 2, status: "pendente" }, { id: 3, status: "pendente" }], onAtualizarStatus: atualizar });
    await passar(1000);
    const erro = (erroMsg) => ({ status: "erro", erroMsg, tentativas: 1, precisaIntervencao: true });
    expect(atualizar.mock.calls).toEqual([
      [1, erro("Falha na impressão automática (pop-up bloqueado ou cancelado). Reimprima no painel.")],
      [2, erro("travou")],
      [3, erro("Erro inesperado na impressão automática.")],
    ]);
  });

  it("desligada não faz nada; ao desmontar para a sequência (a que já esperava a vez ainda sai)", async () => {
    await render({ impressoes: jobs, ativo: false });
    expect(cupons.imprimirFilaProducao).not.toHaveBeenCalled();
    await render({ impressoes: [...jobs, { id: 5, status: "pendente" }], ativo: true });
    act(() => root.unmount());
    root = null;
    await passar(2000);
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(2);
  });
});
