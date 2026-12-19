// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import MonitorSefaz from "./MonitorSefaz.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
const desmontar = () => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; };
afterEach(desmontar);
const q = (id) => container.querySelector(`[data-testid="${id}"]`);
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

vi.mock("../../../lib/fiscal/fiscalApi", () => ({ buscarEmitenteFiscal: vi.fn(async () => ({ uf: "SP" })) }));

const agora = () => new Date().toISOString();
const item = (modelo, autorizador, status, extra = {}) => ({ modelo, autorizador, status, fonte: "portal", coletado_em: agora(), desde: agora(), motivo: null, ...extra });
const retrato = (extra = {}) => ({
  ok: true,
  itens: [item("nfce", "SP", "indisponivel", { fonte: "consulta" }), item("nfce", "SVRS", "operando"), item("nfe", "SP", "operando"), item("cte", "SP", "operando")],
  historico: [],
  coleta: { publicaEm: agora(), fontes: {}, lojaCertificadoId: 1 },
  contingencia: { ativa: [], agendada: [] },
  ...extra,
});

async function montar(resposta, props = {}) {
  const buscar = vi.fn(async () => resposta);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<MonitorSefaz lojaInfo={{ id: 1 }} lojas={[{ id: 1, nome: "Loja A" }]} buscar={buscar} {...props} />));
  await esperar();
  return buscar;
}

describe("Monitor SEFAZ", () => {
  it("destaca a UF da loja e orienta a contingência da NFC-e", async () => {
    await montar(retrato());
    expect(q("minha-nfce").textContent).toContain("Indisponível");
    expect(q("minha-nfce").textContent).toContain("contingência off-line");
  });

  it("separa por documento e mostra as 27 UFs", async () => {
    await montar(retrato());
    expect(container.querySelectorAll('[data-testid^="uf-"]')).toHaveLength(27);
    expect(q("uf-SP").textContent).toContain("Indisponível");
    await act(async () => { [...container.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith("NF-e")).click(); });
    expect(q("uf-SP").textContent).toContain("Operando");
    expect(q("uf-AC").textContent).toContain("Sem dados");
  });

  it("dado velho deixa de valer como operando", async () => {
    const velho = new Date(Date.now() - 40 * 60 * 1000).toISOString();
    await montar(retrato({ itens: [item("nfce", "SVRS", "operando", { coletado_em: velho })] }));
    expect(q("uf-AC").textContent).toContain("Sem dados");
  });

  it("mostra a contingência ativa", async () => {
    await montar(retrato({ contingencia: { ativa: [{ svc: "SVC-AN", ufs: ["SP"], texto: "SP em contingência" }], agendada: [] } }));
    expect(q("monitor-contingencia-ativa").textContent).toContain("SP em contingência");
  });

  it("só o administrador geral escolhe o certificado", async () => {
    await montar(retrato());
    expect(q("monitor-certificado")).toBeNull();
    desmontar();
    const buscar = await montar(retrato(), { isSuperAdmin: true });
    const select = container.querySelector("#monitor-loja-cert");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(buscar).toHaveBeenCalledWith({ acao: "sefaz_monitor_config", lojaId: null });
  });

  it("erro do servidor aparece com opção de tentar de novo", async () => {
    await montar({ ok: false, erro: "O banco ainda não tem a migration 339 (Monitor SEFAZ)." });
    expect(container.textContent).toContain("migration 339");
    expect(container.textContent).toContain("Tentar de novo");
  });

  it("o balão mostra quantos estados estão com problema", async () => {
    await montar(retrato());
    expect(q("balao-nfce").textContent).toBe("1");
  });

  const comLeituras = () => {
    const hora = Math.floor(Date.now() / 3600000) * 3600000 - 3600000; // hora anterior, completa
    const linha = { modelo: "nfe", autorizador: "SP", hora: new Date(hora).toISOString(), minutos: "o".repeat(45) + "i".repeat(15) };
    const respostas = { sefaz_monitor: retrato(), sefaz_monitor_horas: { ok: true, agora: agora(), horas: [linha] } };
    return vi.fn(async (c) => respostas[c.acao]);
  };

  it("abre o gráfico no estado da loja, em linha, com o último minuto lido", async () => {
    const buscar = comLeituras();
    await montar(null, { buscar });
    await esperar();
    expect(buscar).toHaveBeenCalledWith({ acao: "sefaz_monitor_horas", uf: "SP" });
    expect([...q("grafico-nfe").querySelectorAll('[data-testid="trecho"]')].map((t) => t.dataset.situacao).slice(0, 2)).toEqual(["operando", "instavel"]);
    expect(q("ultimo-nfe").textContent).toContain("Instável");
    expect(q("grafico-nfce").textContent).toContain("Nenhuma leitura nas últimas 24 h");
    expect(q("monitor-atualizado").textContent).toContain("Último minuto lido");
  });

  it("troca para barras: 24 colunas por documento, com a divisão da hora", async () => {
    await montar(null, { buscar: comLeituras() });
    await esperar();
    await act(async () => { [...container.querySelectorAll("button")].find((b) => b.textContent === "Barras").click(); });
    for (const d of ["nfce", "nfe", "cte"]) expect(container.querySelectorAll(`[data-testid="barra-${d}"]`)).toHaveLength(24);
    const cheia = [...container.querySelectorAll('[data-testid="barra-nfe"]')].find((b) => b.dataset.total === "60");
    expect([...cheia.children].map((c) => c.style.height)).toEqual(["75%", "25%"]);
  });

  it("tocar em outro estado muda o gráfico", async () => {
    const buscar = comLeituras();
    await montar(null, { buscar });
    await act(async () => { q("uf-BA").click(); });
    await esperar();
    expect(buscar).toHaveBeenCalledWith({ acao: "sefaz_monitor_horas", uf: "BA" });
    expect(q("grafico-uf").value).toBe("BA");
  });
});
