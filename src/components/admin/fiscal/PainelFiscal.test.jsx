// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { passosAtivacao } from "../../../lib/fiscal/ativacaoFiscal";
import PainelFiscal from "./PainelFiscal";

vi.mock("../../../lib/fiscal/ativacaoFiscal", () => ({ passosAtivacao: vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const passo = (id, ok) => ({ id, titulo: `Passo ${id}`, ok, detalhe: "x", acao: "Completar", destino: "Parâmetros", alvo: "empresa" });
async function montar(passos) {
  passosAtivacao.mockReturnValue({ passos, total: passos.length, feitos: 0, ligada: true, prontos: true });
  const supabase = { rpc: async () => ({ data: { ok: true, documentos: [] }, error: null }) };
  el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
  await act(async () => root.render(<PainelFiscal supabase={supabase} lojaInfo={{ id: 9 }} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const lista = () => el.querySelector('[data-testid="painel-lista-passos"]');

describe("Painel Fiscal: passos da ativação", () => {
  it("tudo pronto: a lista fica recolhida e abre com um toque", async () => {
    await montar([passo("empresa", true), passo("ligar", true)]);
    expect(lista()).toBeNull();
    const ver = [...el.querySelectorAll("button")].find((b) => b.textContent === "Ver os 2 passos");
    await act(async () => ver.click());
    expect(lista().children).toHaveLength(2);
  });
  it("falta um passo: a lista aparece aberta, com a contagem", async () => {
    await montar([passo("empresa", false), passo("ligar", true)]);
    expect(lista().children).toHaveLength(2);
    expect(el.textContent).toContain("1 de 2 passos");
  });
});
