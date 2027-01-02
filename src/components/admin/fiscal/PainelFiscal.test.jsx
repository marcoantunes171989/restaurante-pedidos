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

const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent === texto);
const indicadores = () => el.querySelector('[data-testid="painel-indicadores"]').textContent;
async function abrir(rpc, onIr = vi.fn()) {
  passosAtivacao.mockReturnValue({ passos: [passo("ligar", true)], total: 1, feitos: 1, ligada: true, prontos: true });
  el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
  await act(async () => root.render(<PainelFiscal supabase={{ rpc }} lojaInfo={{ id: 9 }} onIr={onIr} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return onIr;
}
const doc = (i, x = {}) => ({ id: `d${i}`, modelo: 65, numero: 900 - i, status: "autorizado", tp_emis: 1, valor_total: 10, ambiente: "homologacao", criado_em: new Date(Date.now() - 3 * 86400000 - i * 60000).toISOString(), ...x });
const listar = (docs, p) => docs.filter((d) => !p.p_antes || new Date(d.criado_em) < new Date(p.p_antes)).slice(0, p.p_limite);

describe("Painel Fiscal: leitura das notas", () => {
  it("falha na leitura não vira zero: mostra traço, avisa e relê no Tentar de novo", async () => {
    let cai = true;
    await abrir(async (nome) => (nome === "app_fiscal_listar_documentos" && cai ? { data: null, error: { message: "fora do ar" } } : { data: { ok: true, documentos: [] }, error: null }));
    expect(indicadores()).not.toMatch(/R\$|0/);
    expect(el.textContent).toContain("Não foi possível ler as notas");
    cai = false;
    await act(async () => botao("Tentar de novo").click());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(el.textContent).not.toContain("Não foi possível ler as notas");
    expect(indicadores()).toMatch(/R\$\s0,00/);
  });
  it("nota presa atrás das 200 mais recentes continua no aviso, e Ver notas leva até ela", async () => {
    const docs = Array.from({ length: 230 }, (_, i) => doc(i));
    const presa = doc(500, { id: "presa", status: "reservado" });
    const onIr = await abrir(async (nome, p) => ({ data: { ok: true, documentos: nome === "app_fiscal_notas_pendentes" ? [presa] : nome === "app_fiscal_listar_documentos" ? listar([...docs, presa], p) : [] }, error: null }));
    expect(el.textContent).toContain("1 nota reservada sem envio à SEFAZ");
    await act(async () => botao("Ver notas").click());
    expect(onIr).toHaveBeenCalledWith({ tela: "notas-fiscais", aba: null, foco: expect.objectContaining({ ids: ["presa"], desde: presa.criado_em }) });
  });
  it("banco sem a migration 423: segue com as recentes, sem erro; loja pequena nem chama a função nova", async () => {
    const docs = Array.from({ length: 230 }, (_, i) => doc(i));
    await abrir(async (nome, p) => (nome === "app_fiscal_notas_pendentes" ? { data: null, error: { code: "PGRST202", message: "Could not find the function" } } : { data: { ok: true, documentos: nome === "app_fiscal_listar_documentos" ? listar(docs, p) : [] }, error: null }));
    expect(el.textContent).not.toContain("Não foi possível ler as notas");
    act(() => root.unmount()); el.remove();
    const rpc = vi.fn(async () => ({ data: { ok: true, documentos: [doc(1)] }, error: null }));
    await abrir(rpc);
    expect(rpc.mock.calls.some(([nome]) => nome === "app_fiscal_notas_pendentes")).toBe(false);
  });
});
