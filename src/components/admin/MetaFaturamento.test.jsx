// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import MetaFaturamento from "./MetaFaturamento";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
const montar = async (props) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<MetaFaturamento lojaId={9} anoInicial={2026} {...props} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const digitar = async (id, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(q(id), valor);
  q(id).dispatchEvent(new Event("input", { bubbles: true }));
});
const banco = () => ({ rpc: vi.fn(async (nome, args) => ({ data: { metas: nome === "app_metas_faturamento" ? [{ mes: "2026-12", valor: 50000 }] : args.p_metas }, error: null })) });

describe("Parâmetros › Meta de faturamento", () => {
  it("carrega o ano e salva só o mês alterado, na empresa em foco", async () => {
    const supabase = banco();
    await montar({ supabase, podeEditar: true });
    expect(q("meta-mes-12").value).toBe("50.000,00");
    await digitar("meta-mes-1", "40000,00");
    await act(async () => { el.querySelector('button[type="submit"]').click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(supabase.rpc).toHaveBeenCalledWith("app_salvar_metas_faturamento", { p_loja_id: 9, p_metas: [{ mes: "2026-01", valor: 40000 }] });
    expect(el.textContent).toContain("Metas salvas");
  });
  it("sem permissão, só mostra", async () => {
    await montar({ supabase: banco() });
    expect(q("meta-mes-12").readOnly).toBe(true);
    expect(el.querySelector('button[type="submit"]')).toBeNull();
  });
  it("some quando o banco ainda não tem a função", async () => {
    await montar({ supabase: { rpc: async () => ({ data: null, error: { code: "PGRST202" } }) } });
    expect(el.textContent).toBe("");
  });
});
