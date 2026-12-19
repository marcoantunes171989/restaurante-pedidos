// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/supabase", () => ({ supabase: {} }));
import { useForaDaMetaWhatsapp } from "./useForaDaMetaWhatsapp";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; vi.useRealTimers(); });

function Sonda({ lojaId, api }) { const n = useForaDaMetaWhatsapp(lojaId, { intervaloMs: 1000, api }); return <span data-testid="n">{n}</span>; }
async function montar(props) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<Sonda {...props} />); });
  await act(async () => {});
}

describe("useForaDaMetaWhatsapp", () => {
  it("devolve a quantidade de conversas fora da meta", async () => {
    await montar({ lojaId: 9, api: { contarForaDaMeta: vi.fn().mockResolvedValue({ qtd: 3, maisAntigaMin: 40, sla: 10 }) } });
    expect(container.textContent).toBe("3");
  });
  it("sem loja ou sem a função na api fica em 0; erro não derruba", async () => {
    await montar({ lojaId: null, api: { contarForaDaMeta: vi.fn() } });
    expect(container.textContent).toBe("0");
    act(() => root.unmount()); container.remove();
    await montar({ lojaId: 9, api: {} });
    expect(container.textContent).toBe("0");
    act(() => root.unmount()); container.remove();
    await montar({ lojaId: 9, api: { contarForaDaMeta: vi.fn().mockRejectedValue(new Error("x")) } });
    expect(container.textContent).toBe("0");
  });
  it("atualiza sozinho a cada intervalo", async () => {
    vi.useFakeTimers();
    const api = { contarForaDaMeta: vi.fn().mockResolvedValueOnce({ qtd: 1 }).mockResolvedValue({ qtd: 4 }) };
    await montar({ lojaId: 9, api });
    expect(container.textContent).toBe("1");
    await act(async () => { vi.advanceTimersByTime(1100); });
    expect(container.textContent).toBe("4");
  });
});
