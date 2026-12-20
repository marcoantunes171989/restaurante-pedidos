// @vitest-environment jsdom
// Caixa cancela NFC-e com PIN do supervisor (migration 304, achado em HML 07/12/2026: só o administrador conseguia).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvCancelarNfce from "./PdvCancelarNfce";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.unstubAllGlobals(); });
const espera = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const digitar = async (campo, valor) => act(async () => {
  const proto = campo.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});

const NOTA = { id: "doc-1", modelo: 65, serie: 1, numero: 71, ambiente: "homologacao", status: "autorizado", chave: "3".repeat(44), protocolo: "135260000000071",
  valor_total: 51.3, dh_autorizacao: new Date(Date.now() - 5 * 60000).toISOString(), tp_emis: 1, pedidos_ids: ["PED-1"], contingencia_numero: null };

function supabaseFalso(pinExigido) {
  return {
    rpc: vi.fn(async (nome) => {
      if (nome === "app_pin_supervisor_config" && pinExigido === false) return { data: { exigir: false, temSupervisor: false }, error: null };
      if (nome === "app_caixa_listar_nfce_cancelaveis") return { data: { ok: true, documentos: [NOTA] }, error: null };
      return { data: null, error: { message: "forbidden" } }; // emitente (admin) não abre para o caixa: vale o prazo geral
    }),
    auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
  };
}

async function montar({ respostas, pinExigido }) {
  const fetchMock = vi.fn(async (_url, init) => ({ status: 200, json: async () => respostas.shift()(JSON.parse(init.body)) }));
  vi.stubGlobal("fetch", fetchMock);
  const onCancelada = vi.fn();
  const supabase = supabaseFalso(pinExigido);
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<PdvCancelarNfce supabase={supabase} lojaInfo={{ id: 9 }} onCancelada={onCancelada} onFechar={() => {}} />));
  await espera(40);
  return { fetchMock, onCancelada, supabase };
}

describe("Cancelar NFC-e pelo caixa (PDV)", () => {
  it("lista pela função do caixa, pede o PIN, PIN errado fica na janela, PIN certo cancela com o PIN no pedido", async () => {
    const corpos = [];
    const { fetchMock, onCancelada, supabase } = await montar({ respostas: [
      (b) => { corpos.push(b); return { ok: false, code: "PIN_INVALIDO", erro: "PIN do supervisor incorreto." }; },
      (b) => { corpos.push(b); return { ok: true, situacao: "registrado", protocolo: "135260000000099", autorizadoPor: { id: 2, nome: "Marco" } }; },
    ] });
    expect(supabase.rpc).toHaveBeenCalledWith("app_caixa_listar_nfce_cancelaveis", { p_loja_id: 9 });
    expect(q("linha-cancelamento").textContent).toContain("NFC-e nº 71");

    await act(async () => { q("btn-abrir-cancelamento").click(); });
    await digitar(q("justificativa"), "Venda desfeita pelo cliente no caixa");
    await act(async () => { q("mercadoria-nao-saiu").click(); });
    await act(async () => { q("btn-cancelar-nota").click(); });
    await act(async () => { q("btn-confirmar-cancelamento").click(); });
    await espera();
    expect(fetchMock).not.toHaveBeenCalled(); // antes do PIN nada vai ao servidor
    expect(q("modal-senha-supervisor")).toBeTruthy();

    await digitar(document.querySelector('[data-testid="modal-senha-supervisor"] input'), "1111");
    await act(async () => { q("senha-supervisor-confirmar").click(); });
    await espera();
    expect(q("senha-supervisor-erro").textContent).toBe("PIN do supervisor incorreto.");

    await digitar(document.querySelector('[data-testid="modal-senha-supervisor"] input'), "246810");
    await act(async () => { q("senha-supervisor-confirmar").click(); });
    await espera();
    expect(corpos.map((c) => c.pinSupervisor)).toEqual(["1111", "246810"]);
    expect(corpos[1]).toMatchObject({ acao: "cancelar", documentoId: "doc-1", xJust: "Venda desfeita pelo cliente no caixa" });
    expect(q("modal-senha-supervisor")).toBeNull();
    expect(onCancelada).toHaveBeenCalledWith(expect.objectContaining({ protocolo: "135260000000099", autorizadoPor: { id: 2, nome: "Marco" } }));
  });

  it("parâmetro 'Exigir PIN' desmarcado: cancela direto, sem janela de PIN", async () => {
    const corpos = [];
    const { onCancelada } = await montar({ pinExigido: false, respostas: [
      (b) => { corpos.push(b); return { ok: true, situacao: "registrado", protocolo: "135260000000100", autorizadoPor: { nome: "Caixa Maria" } }; },
    ] });
    await act(async () => { q("btn-abrir-cancelamento").click(); });
    await digitar(q("justificativa"), "Venda desfeita pelo cliente no caixa");
    await act(async () => { q("mercadoria-nao-saiu").click(); });
    await act(async () => { q("btn-cancelar-nota").click(); });
    await act(async () => { q("btn-confirmar-cancelamento").click(); });
    await espera();
    expect(q("modal-senha-supervisor")).toBeNull();
    expect(corpos).toHaveLength(1);
    expect(corpos[0].pinSupervisor).toBeUndefined();
    expect(onCancelada).toHaveBeenCalledWith(expect.objectContaining({ protocolo: "135260000000100" }));
  });
});
