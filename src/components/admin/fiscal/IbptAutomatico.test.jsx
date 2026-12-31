// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import IbptAutomatico from "./IbptAutomatico";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const LIGADA = { ok: true, ligado: true, integrar: true, temToken: true, emUso: 3, faltando: [], semAliquota: [], versao: "26.2.E", vigenciaFim: "31/01/2027", sucessoEm: "2026-12-27T11:00:00Z", erro: null };
async function montar(resumos, resposta = { ok: true, atualizados: 3, sem: [] }, parametro = { data: { ok: true, temToken: true }, error: null }) {
  let i = 0;
  const pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (_u, o) => { pedidos.push(JSON.parse(o.body)); return { ok: resposta.ok, status: resposta.ok ? 200 : 400, json: async () => resposta }; }));
  const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) }, rpc: async (nome, p) => { if (nome === "app_fiscal_ibpt_integrar") { pedidos.push(p); return parametro; } return resumos[Math.min(i++, resumos.length - 1)]; } };
  el = document.body.appendChild(document.createElement("div")); root = createRoot(el);
  await act(async () => root.render(<IbptAutomatico supabase={supabase} lojaId={9} />));
  await esperar();
  return pedidos;
}
const dados = (d) => ({ data: d, error: null });
const botao = (t) => [...el.querySelectorAll("button")].find((b) => b.textContent.includes(t));

const NAO = { ok: true, ligado: false, integrar: false, temToken: false };
const marcar = async (s) => { await act(async () => el.querySelector(`[data-testid=ibpt-integrar-${s}]`).click()); await esperar(); };

describe("parâmetro: integração com a tabela IBPT", () => {
  it("em Não, não pede token; marcar Sim grava na loja e pede o token", async () => {
    const pedidos = await montar([dados(NAO), dados({ ...NAO, integrar: true })], undefined, dados({ ok: true, temToken: false }));
    expect(el.querySelector("[data-testid=ibpt-integrar-nao]").checked).toBe(true);
    expect(el.querySelector("[data-testid=ibpt-token]")).toBeNull();
    await marcar("sim");
    expect(pedidos).toEqual([{ p_loja_id: 9, p_integrar: true }]);
    expect(el.querySelector("[data-testid=ibpt-token]")).not.toBeNull();
  });
  it("loja que já tem token: marcar Sim liga e atualiza pela API na hora", async () => {
    const pedidos = await montar([dados({ ...NAO, temToken: true }), dados(LIGADA)]);
    await marcar("sim");
    expect(pedidos).toEqual([{ p_loja_id: 9, p_integrar: true }, { acao: "ibpt_atualizar", lojaId: 9 }]);
    expect(el.textContent).toContain("Pronto: 3 NCMs");
  });
  it("marcar Não desliga sem consultar a API; o token só é apagado com confirmação", async () => {
    const pedidos = await montar([dados(LIGADA), dados({ ...NAO, temToken: true })]);
    await marcar("nao");
    expect(pedidos).toEqual([{ p_loja_id: 9, p_integrar: false }]);
    expect(el.textContent).toContain("Integração desligada");
    await act(async () => botao("Apagar token").click());
    expect(pedidos).toHaveLength(1);
    await act(async () => botao("Apagar token").click());
    await esperar();
    expect(pedidos[1]).toEqual({ acao: "ibpt_desconectar", lojaId: 9 });
  });
  it("banco sem a 406: avisa e continua em Não", async () => {
    await montar([dados({ ok: true, ligado: false })], undefined, { data: null, error: { code: "PGRST202", message: "" } });
    await marcar("sim");
    expect(el.textContent).toContain("migration 406 pendente");
    expect(el.querySelector("[data-testid=ibpt-integrar-nao]").checked).toBe(true);
  });
});

const AUTO = { uf: "SP", versao: "26.2.E", vigenciaFim: "31/01/2027", vencida: false, consultadoEm: "2026-12-27T11:00:00Z", erro: null, emUso: 2, faltando: [] };
describe("tabela do estado, sem token", () => {
  it("em Sim, já mostra a tabela ligada e não pede token; o token próprio é opcional", async () => {
    await montar([dados({ ...NAO, integrar: true, automatica: AUTO })]);
    expect(el.textContent).toContain("Ligada");
    expect(el.textContent).toContain("Tabela 26.2.E de SP, válida até 31/01/2027");
    expect(el.textContent).toContain("2 de 2 NCMs");
    expect(el.querySelector("[data-testid=ibpt-token]")).toBeNull();
    await act(async () => botao("Usar token próprio").click());
    expect(el.querySelector("[data-testid=ibpt-token]")).not.toBeNull();
  });
  it("marcar Sim busca a tabela na hora", async () => {
    const pedidos = await montar([dados({ ...NAO, automatica: null }), dados({ ...NAO, integrar: true, automatica: AUTO })], { ok: true, automatica: true, uf: "SP", versao: "26.2.E", vigenciaFim: "31/01/2027", vencida: false }, dados({ ok: true, temToken: false }));
    await marcar("sim");
    expect(pedidos).toEqual([{ p_loja_id: 9, p_integrar: true }, { acao: "ibpt_atualizar", lojaId: 9 }]);
    expect(el.textContent).toContain("Pronto: tabela 26.2.E de SP");
  });
  it("vencida dentro da tolerância: diz até quando continua em uso", async () => {
    await montar([dados({ ...NAO, integrar: true, automatica: { ...AUTO, vencida: true, vigenciaFim: "20/12/2026", toleradaAte: "19/01/2027" } })]);
    expect(el.textContent).toContain("continua usando esta tabela até 19/01/2027");
    expect(el.textContent).not.toContain("sem os tributos");
    expect(el.textContent).toContain("Em uso até 19/01/2027");
    expect(el.textContent).not.toContain("Tabela vencida");
  });
  it("vencida e sem estado: a tela diz o que acontece", async () => {
    await montar([dados({ ...NAO, integrar: true, automatica: { ...AUTO, vencida: true, vigenciaFim: "20/12/2026" } })]);
    expect(el.textContent).toContain("Tabela vencida");
    expect(el.textContent).toContain("vencida em 20/12/2026");
    act(() => root.unmount()); el.remove();
    await montar([dados({ ...NAO, integrar: true, automatica: { uf: null, emUso: 0, faltando: [] } })]);
    expect(el.textContent).toContain("Preencha o estado da loja");
    expect(botao("Atualizar agora").disabled).toBe(true);
  });
});

describe("atualização automática do IBPT", () => {
  it("sem conexão: pede o token, testa e mostra a loja ligada", async () => {
    const pedidos = await montar([dados({ ...NAO, integrar: true }), dados(LIGADA)]);
    expect(botao("Testar e conectar").disabled).toBe(true);
    const campo = el.querySelector("[data-testid=ibpt-token]");
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, " meu-token-123 "); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => botao("Testar e conectar").click());
    await esperar();
    expect(pedidos).toEqual([{ acao: "ibpt_conectar", lojaId: 9, token: "meu-token-123" }]);
    expect(el.textContent).toContain("Pronto: 3 NCMs com as alíquotas em dia.");
    expect(el.textContent).toContain("válida até 31/01/2027");
    expect(el.querySelector("[data-testid=ibpt-token]")).toBeNull();
  });
  it("token recusado depois de conectada: avisa e deixa trocar", async () => {
    await montar([dados({ ...LIGADA, erro: "TOKEN_RECUSADO" })]);
    expect(el.textContent).toContain("Token recusado");
    await act(async () => botao("Trocar token").click());
    expect(el.querySelector("[data-testid=ibpt-token]")).not.toBeNull();
  });
  it("NCM sem alíquota é mostrado", async () => {
    await montar([dados({ ...LIGADA, faltando: ["99999999"], semAliquota: ["99999999"] })]);
    expect(el.textContent).toContain("2 de 3 NCMs");
    expect(el.textContent).toContain("99999999");
  });
  it("banco sem a migration: o bloco não aparece", async () => {
    await montar([{ data: null, error: { code: "PGRST202", message: "could not find the function" } }]);
    expect(el.textContent).toBe("");
  });
});
