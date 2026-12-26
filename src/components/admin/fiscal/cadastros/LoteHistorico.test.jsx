// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import LoteView from "./LoteView.jsx";
import HistoricoView from "./HistoricoView.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, caixa;
async function mostrar(el) { caixa = document.createElement("div"); document.body.append(caixa); raiz = createRoot(caixa); await act(async () => raiz.render(el)); }
afterEach(async () => { await act(async () => raiz.unmount()); document.body.innerHTML = ""; });
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
const clicar = (b) => act(async () => { b.click(); });
const NCM = [{ id: 1, codigo: "2106.90.90" }, { id: 2, codigo: "2202.10.00" }];

describe("lote: prévia e motivo obrigatórios", () => {
  it("só confirma depois da prévia e com o motivo preenchido", async () => {
    const aplicarLote = vi.fn().mockResolvedValue(true);
    await mostrar(<LoteView produtos={[{ id: 1, name: "Lanche", ncmId: 1 }]} ncm={NCM} aplicarLote={aplicarLote} />);
    const seletor = [...document.querySelectorAll("select")].find((s) => s.textContent.includes("Não alterar"));
    await act(async () => { seletor.value = "2"; seletor.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(botao("Confirmar atualização").disabled).toBe(true);
    await clicar(botao("Ver prévia"));
    expect(botao("Confirmar atualização").disabled).toBe(false);
    await clicar(botao("Confirmar atualização"));
    const ok = document.querySelector('[data-testid="acesso-confirmar"]');
    expect(ok.disabled).toBe(true);
    const campo = document.querySelector('input[name="motivo"]');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "ajuste do contador"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar(ok);
    expect(aplicarLote).toHaveBeenCalledWith([expect.objectContaining({ id: 1 })], { ncmId: 2 }, "ajuste do contador");
  });
});

describe("histórico: reversão com prévia", () => {
  const LOG = [{ id: 7, loteId: "L1", produtoId: 1, produtoNome: "Lanche", campo: "ncmId", valorAnterior: 1, valorPosterior: 2, criadoEm: "2026-12-26T10:00:00Z", usuarioNome: "Ana", justificativa: "teste" }];
  it("sem conflito: pergunta antes e só então reverte", async () => {
    const reverter = vi.fn();
    await mostrar(<HistoricoView loteLog={LOG} listas={{ ncm: NCM }} reverter={reverter} prever={vi.fn().mockResolvedValue({ itens: [{ conflito: false }] })} />);
    await clicar(botao("Reverter lote"));
    expect(reverter).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("2202.10.00 → 2106.90.90");
    await clicar(document.querySelector('[data-testid="acesso-confirmar"]'));
    expect(reverter).toHaveBeenCalledWith(LOG);
  });
  it("com conflito: explica e não reverte", async () => {
    const reverter = vi.fn();
    await mostrar(<HistoricoView loteLog={LOG} listas={{ ncm: NCM }} reverter={reverter} prever={vi.fn().mockResolvedValue({ itens: [{ conflito: true, produto_nome: "Lanche", campo: "ncmId" }] })} />);
    await clicar(botao("Reverter lote"));
    expect(document.body.textContent).toContain("mudaram depois do lote: Lanche (NCM)");
    await clicar(document.querySelector('[data-testid="acesso-confirmar"]'));
    expect(reverter).not.toHaveBeenCalled();
  });
});
