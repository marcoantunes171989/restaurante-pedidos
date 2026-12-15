// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CampanhaAutomatica from "./CampanhaAutomatica";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let container; let root;
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

const texto = () => container.textContent;
const botao = (nome) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(nome));
const clicar = async (nome) => { await act(async () => { botao(nome).click(); }); };
const apiFalsa = (extra = {}) => ({
  status: vi.fn(async () => ({ config: { status: "conectado" } })),
  campanhaSituacao: vi.fn(async () => null),
  campanhaPrevia: vi.fn(async () => ({ elegiveis: 2, sem_compra: 1, nao_contatar: 1, recente: 0, sem_celular: 0, limite_dia: 10, dias: 1 })),
  campanhaCriar: vi.fn(async () => ({ ok: true })),
  campanhaAcao: vi.fn(async () => ({ ok: true })),
  ...extra,
});
const montar = async (api, props = {}) => {
  await act(async () => {
    root.render(<CampanhaAutomatica lojaId={9} api={api} mensagem="Olá {nome}! Temos novidades." segmento="VIP" nomeExemplo="Maria Silva" telefones={["18999990001", "18999990002"]} {...props} />);
  });
  await act(async () => {});
};

describe("CampanhaAutomatica", () => {
  it("confere quem recebe antes de enviar e mostra o texto final", async () => {
    const api = apiFalsa();
    await montar(api);
    expect(api.campanhaCriar).not.toHaveBeenCalled();
    await clicar("Conferir quem recebe");
    expect(texto()).toContain("2 cliente(s) vão receber");
    expect(texto()).toContain("pediram para não receber: 1");
    expect(texto()).toContain("responda SAIR");
    await clicar("Enviar para 2");
    expect(api.campanhaCriar).toHaveBeenCalledWith(9, { mensagem: "Olá {nome}! Temos novidades.", telefones: ["18999990001", "18999990002"], segmento: "VIP" });
  });
  it("sem WhatsApp conectado não oferece envio automático", async () => {
    await montar(apiFalsa({ status: vi.fn(async () => ({ config: { status: "desconectado" } })) }));
    expect(texto()).toContain("WhatsApp › Configurações");
    expect(botao("Conferir")).toBeUndefined();
  });
  it("sem empresa escolhida não chama o servidor", async () => {
    const api = apiFalsa();
    await montar(api, { lojaId: null });
    expect(texto()).toContain("Escolha uma empresa");
    expect(api.campanhaSituacao).not.toHaveBeenCalled();
  });
  it("função ou banco antigos: avisa que ainda não está disponível", async () => {
    await montar(apiFalsa({ campanhaSituacao: vi.fn(async () => { throw new Error("Ação inválida."); }) }));
    expect(texto()).toContain("ainda não está disponível");
  });
  it("campanha em andamento: acompanha, pausa e cancela só com confirmação", async () => {
    const api = apiFalsa({ campanhaSituacao: vi.fn(async () => ({ id: 3, status: "ativa", enviados: 4, pendentes: 6, falhas: 0, ignorados: 0, enviados_hoje: 4, limite_dia: 10 })) });
    await montar(api);
    expect(texto()).toContain("Enviando: 4 de 10 enviados");
    await clicar("Pausar");
    expect(api.campanhaAcao).toHaveBeenCalledWith(9, 3, "pausar");
    await clicar("Cancelar campanha");
    expect(api.campanhaAcao).toHaveBeenCalledTimes(1);
    await clicar("Confirmar cancelamento");
    expect(api.campanhaAcao).toHaveBeenLastCalledWith(9, 3, "cancelar");
  });
});
