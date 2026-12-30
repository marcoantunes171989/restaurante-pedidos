// @vitest-environment jsdom
// No fechamento às cegas, o resumo das notas não mostra quanto foi vendido.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("../../lib/fiscal/notasFiscais", () => ({ listarDocumentosFiscais: async () => [] }));
vi.mock("../../lib/fiscal/envioAutomatico", () => ({ resumoFiscalDoCaixa: () => ({ total: 2, autorizadas: 1, valorAutorizado: 350, pendentes: 1, rejeitadas: 0, canceladas: 0 }) }));
const { default: ResumoFiscalCaixa } = await import("./ResumoFiscalCaixa.jsx");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it.each([[true, "Autorizadas1 · R$ 350,00"], [undefined, "Autorizadas1Pendentes"]])("mostraValor = %s", async (mostraValor, esperado) => {
  const el = document.body.appendChild(document.createElement("div")), root = createRoot(el);
  await act(async () => root.render(<ResumoFiscalCaixa supabase={{}} lojaId={1} mostraValor={mostraValor} />));
  const texto = el.textContent.replace(/\s/g, " ");
  expect(texto).toContain(esperado);
  expect(texto.includes("350")).toBe(!!mostraValor);
  act(() => root.unmount());
});
