// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SituacaoFiscal, QuadroDaNota, HistoricoFiscal } from "./AbaFiscalProduto.jsx";
import { resumoFiscalProduto } from "../../../lib/fiscal/resumoFiscalProduto.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz;
async function mostrar(el) { const c = document.createElement("div"); document.body.append(c); raiz = createRoot(c); await act(async () => raiz.render(el)); }
afterEach(async () => { await act(async () => raiz.unmount()); document.body.innerHTML = ""; });
const REGRA = { id: 1, regraNome: "Lanches", cfopCodigo: "5102", csosn: "102", cstPis: "49", cstCofins: "49" };
const resumo = (fiscal) => resumoFiscalProduto({ name: "X", lojaFiscalRegraId: 1, fiscal }, { lojaFiscalRegras: [REGRA] }, "1");

describe("aba fiscal do produto", () => {
  it("pronto e com falta: aviso no topo e linha destacada", async () => {
    await mostrar(<><SituacaoFiscal resumo={resumo({ ncm: "2106.90.90" })} /><QuadroDaNota resumo={resumo({})} /></>);
    expect(document.body.textContent).toContain("Pronto para nota");
    expect(document.body.textContent).toContain("Falta preencher");
  });
  it("Reverter só devolve ao formulário e avisa que precisa salvar", async () => {
    const onRestaurar = vi.fn();
    const antes = { fiscal: { ncm: "2106.90.10" } };
    await mostrar(<HistoricoFiscal produtoId={5} onRestaurar={onRestaurar} buscar={vi.fn().mockResolvedValue([{ id: 1, antes, depois: { fiscal: { ncm: "2106.90.90" } }, usuario: "ana@x", criadoEm: "2026-12-26T10:00:00Z" }])} />);
    expect(document.body.textContent).toContain("NCM: 2106.90.10 → 2106.90.90");
    await act(async () => { document.querySelector("button").click(); });
    expect(onRestaurar).toHaveBeenCalledWith(antes);
    expect(document.body.textContent).toContain("toque em Salvar para valer");
  });
  it("sem histórico ou com falha na leitura: mensagem neutra", async () => {
    await mostrar(<HistoricoFiscal produtoId={5} onRestaurar={() => {}} buscar={vi.fn().mockRejectedValue(new Error("x"))} />);
    expect(document.body.textContent).toContain("Nenhuma mudança fiscal registrada");
  });
});
