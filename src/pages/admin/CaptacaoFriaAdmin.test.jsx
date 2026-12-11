// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import CaptacaoFriaAdmin from "./CaptacaoFriaAdmin";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

const agora = new Date("2026-12-14T13:00:00Z"); // segunda 10:00 em Brasília
const leads = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, cnpj: String(11222333000181 + i), nome_fantasia: `Pizzaria ${i + 1}`, segmento: "pizzaria", uf: "SP", municipio: "Presidente Prudente", telefone: `1899${String(1000000 + i).padStart(7, "0")}`, status: "novo" }));
const resumo = {
  por_status: { novo: 12, enviado: 10, respondeu: 3, interessado: 2, convertido: 1, opt_out: 1 },
  por_segmento: [{ segmento: "pizzaria", total: 12, novos: 12, enviados: 10, respostas: 4, interessados: 2, convertidos: 1, optouts: 1 }, { segmento: "padaria", total: 3, novos: 3, enviados: 0, respostas: 0, interessados: 0, convertidos: 0, optouts: 0 }],
  bloqueados: 4, fila_simulada: 0,
};
const apiFalsa = (over = {}) => ({
  resumo: vi.fn().mockResolvedValue(resumo), listar: vi.fn().mockResolvedValue(leads),
  configLer: vi.fn().mockResolvedValue({ config: { aquecimento_inicio: "2026-12-14" }, modelos: [] }),
  configSalvar: vi.fn().mockResolvedValue({}), modeloSalvar: vi.fn().mockResolvedValue({ id: 9 }), marcar: vi.fn().mockResolvedValue({}),
  bloquear: vi.fn().mockResolvedValue({}), gerarFilaSimulada: vi.fn().mockResolvedValue({ simulados: 5, enviados: 0 }),
  importar: vi.fn().mockResolvedValue({ recebidos: 2, inseridos: 2, duplicados: 0, bloqueados: 0, invalidos: 0 }), ...over,
});
async function montar(api) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<CaptacaoFriaAdmin lojaId={9} api={api} agora={agora} />); });
  await act(async () => {});
}
const botao = (txt) => [...container.querySelectorAll("button, label")].find((b) => b.textContent.includes(txt));

describe("CaptacaoFriaAdmin", () => {
  it("mostra a faixa de envio desligado e os indicadores", async () => {
    await montar(apiFalsa());
    expect(container.querySelector("[data-testid=faixa-simulacao]").textContent).toMatch(/DESLIGADO/);
    expect(container.textContent).toMatch(/Leads na base/);
    expect(container.textContent).toMatch(/Pediram para sair/);
  });

  it("lista leads por segmento", async () => {
    await montar(apiFalsa());
    const t = container.querySelector("[data-testid=tabela-segmentos]").textContent;
    expect(t).toMatch(/Pizzarias/);
    expect(t).toMatch(/Padarias e confeitarias/);
  });

  it("simula a fila com o limite do aquecimento (5 no 1º dia) e mostra exemplo com opt-out", async () => {
    await montar(apiFalsa());
    expect(container.querySelector("[data-testid=simulacao]").textContent).toMatch(/14\/12 · 5\/5 mensagens/);
    const ex = container.querySelector("[data-testid=exemplo-mensagem]").textContent;
    expect(ex).toMatch(/Pedido Prime/);
    expect(ex).toMatch(/PARAR/);
  });

  it("salva fila simulada sem enviar nada", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { botao("Salvar fila simulada").click(); });
    expect(api.gerarFilaSimulada).toHaveBeenCalledTimes(1);
    const itens = api.gerarFilaSimulada.mock.calls[0][1];
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.every((i) => /PARAR/.test(i.texto) && i.agendado_para)).toBe(true);
    expect(container.textContent).toMatch(/Nada foi enviado/);
  });

  it("salvar limites nunca habilita envio", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { botao("Salvar limites").click(); });
    const enviado = api.configSalvar.mock.calls[0][1];
    expect(enviado.envio_ativo).toBe(false);
    expect(enviado.modo).toBe("simulacao");
  });

  it("modelo sem opt-out não pode ser salvo", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { botao("Novo modelo").click(); });
    const ta = container.querySelector("textarea");
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    await act(async () => { set.call(ta, "Olá {nome}, aqui é o Pedido Prime, quer conhecer o sistema para restaurantes?"); ta.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(container.querySelector("[data-testid=editor-modelo]").textContent).toMatch(/PARAR/);
    expect(botao("Salvar modelo").disabled).toBe(true);
  });

  it("bloquear telefone chama a API", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector("[data-testid=lead]").querySelectorAll("button")[1].click(); });
    expect(api.bloquear).toHaveBeenCalledWith(9, leads[0].telefone, "Bloqueado pela equipe");
  });

  it("recusa arquivo de importação inválido", async () => {
    const api = apiFalsa();
    await montar(api);
    const input = container.querySelector("[data-testid=importar-arquivo]");
    const arquivo = new File([JSON.stringify({ origem: "outra", leads: [] })], "x.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [arquivo], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => {});
    expect(api.importar).not.toHaveBeenCalled();
    expect(container.querySelector("[role=alert]").textContent).toMatch(/Arquivo inválido/);
  });

  it("erro de carga mostra tentar de novo", async () => {
    await montar(apiFalsa({ resumo: vi.fn().mockRejectedValue(new Error("forbidden")) }));
    expect(container.textContent).toMatch(/Não foi possível abrir/);
  });
});

describe("CaptacaoFriaAdmin — Pipedrive", () => {
  it("sem a função publicada, a seção não aparece", async () => {
    await montar(apiFalsa());
    expect(container.querySelector("[data-testid=pipedrive]")).toBeNull();
  });
  it("sem token, avisa que falta conectar e não oferece o envio", async () => {
    await montar(apiFalsa({ pipedriveStatus: vi.fn().mockResolvedValue({ configurado: false, enviados: 0, pendentes: 3 }) }));
    const s = container.querySelector("[data-testid=pipedrive]");
    expect(s.textContent).toMatch(/ainda não conectado/);
    expect(botao("Enviar interessados")).toBeUndefined();
  });
  it("com token, envia os interessados e mostra o resultado", async () => {
    const api = apiFalsa({
      pipedriveStatus: vi.fn().mockResolvedValue({ configurado: true, enviados: 1, pendentes: 2 }),
      pipedriveSincronizar: vi.fn().mockResolvedValue({ enviados: 2, jaExistiam: 1, falhas: [], interrompido: false }),
    });
    await montar(api);
    await act(async () => { botao("Enviar interessados").click(); });
    expect(api.pipedriveSincronizar).toHaveBeenCalledWith(9);
    expect(container.textContent).toMatch(/2 lead\(s\) enviado\(s\), 1 já existiam/);
  });
  it("sem pendentes, o botão fica desabilitado", async () => {
    await montar(apiFalsa({ pipedriveStatus: vi.fn().mockResolvedValue({ configurado: true, enviados: 5, pendentes: 0 }) }));
    expect(botao("Enviar interessados").disabled).toBe(true);
  });
});
