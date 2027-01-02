// @vitest-environment jsdom
// "Ver notas" do Painel Fiscal: abre só as notas do aviso, mesmo que estejam muito atrás das mais recentes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertasFiscais } from "../../../lib/fiscal/alertasFiscais";
import { destinoDoAlerta } from "../../../lib/fiscal/painelFiscal";
import { listarDocumentosFiscais } from "../../../lib/fiscal/notasFiscais";
import NotasFiscaisEmitidas from "./NotasFiscaisEmitidas";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

const BASE = Date.now() - 3600000;
const doc = (i, extra = {}) => ({ id: `d${i}`, modelo: 65, serie: 1, numero: 1000 - i, ambiente: "homologacao", status: "autorizado", chave: null, protocolo: "1", cstat: 100,
  xmotivo: "Autorizado", valor_total: 10, criado_em: new Date(BASE - i * 60000).toISOString(), dh_autorizacao: new Date(BASE - i * 60000).toISOString(), tp_emis: 1, ...extra });
const presa = (i) => doc(i, { id: "presa", modelo: 55, numero: 4, status: "reservado", protocolo: null, cstat: null, xmotivo: null, valor_total: 29.99, dh_autorizacao: null });
/** Banco de mentira com a mesma paginação da RPC real (no máximo 200 por chamada, da mais nova para a mais antiga). */
const banco = (docs) => ({ rpc: vi.fn(async (_n, p) => {
  const antes = p.p_antes ? new Date(p.p_antes).getTime() : Infinity;
  return { data: { ok: true, documentos: docs.filter((d) => new Date(d.criado_em).getTime() < antes).slice(0, Math.min(p.p_limite, 200)) }, error: null };
}) });
async function montar(props) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<NotasFiscaisEmitidas lojaInfo={{ id: 9, nome: "Burger Station" }} {...props} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const qa = (id) => [...container.querySelectorAll(`[data-testid="${id}"]`)];
const botao = (texto) => [...container.querySelectorAll("button")].find((b) => b.textContent === texto);

describe("Notas emitidas aberta por um aviso", () => {
  it("do aviso à tela: a nota com 101 mais novas aparece sozinha, aberta e com as ações", async () => {
    const supabase = banco([...Array.from({ length: 101 }, (_, i) => doc(i)), presa(101), ...Array.from({ length: 36 }, (_, i) => doc(102 + i))]);
    const aviso = alertasFiscais({ notas: await listarDocumentosFiscais(supabase, 9, { limite: 200 }) })[0];
    expect(aviso).toMatchObject({ id: "reservadas", quantidade: 1, ids: ["presa"] });
    const { foco } = destinoDoAlerta(aviso.destino, aviso);
    const onVerTodas = vi.fn();
    await montar({ supabase, aviso: foco, onVerTodas });
    expect(qa("nota-linha").map((l) => l.dataset.nota)).toEqual(["presa"]);
    expect(container.textContent).toContain("NF-e 4");
    expect(container.textContent).toContain("Não enviada à SEFAZ");
    expect(botao("Emitir agora")).toBeTruthy();
    expect(botao("Inutilizar número")).toBeTruthy();
    expect(container.querySelector('[data-testid="notas-filtros"]')).toBeNull();
    await act(async () => botao("Ver todas as notas").click());
    expect(onVerTodas).toHaveBeenCalled();
    expect(qa("nota-linha")).toHaveLength(10);
    expect(container.querySelector('[data-testid="notas-filtros"]')).not.toBeNull();
  });
  it("também acha a nota além da primeira leitura de 200", async () => {
    const supabase = banco([...Array.from({ length: 250 }, (_, i) => doc(i)), presa(250)]);
    await montar({ supabase, aviso: { ids: ["presa"], desde: presa(250).criado_em, texto: "1 nota" } });
    expect(qa("nota-linha")).toHaveLength(1);
  });
  it("sem aviso a lista abre como antes; a nota presa entra no filtro Com problema", async () => {
    const supabase = banco([doc(0), presa(1), doc(2)]);
    await montar({ supabase });
    expect(qa("nota-linha")).toHaveLength(3);
    expect(qa("nota-detalhe")).toHaveLength(0);
    await act(async () => [...container.querySelectorAll('[aria-label="Filtrar notas"] button')].find((b) => b.textContent.startsWith("Com problema")).click());
    expect(qa("nota-linha").map((l) => l.dataset.nota)).toEqual(["presa"]);
  });
  it("nota reservada há pouco continua Em preparo", async () => {
    await montar({ supabase: banco([{ ...presa(0), criado_em: new Date().toISOString() }]) });
    expect(container.textContent).toContain("Em preparo");
  });
});
