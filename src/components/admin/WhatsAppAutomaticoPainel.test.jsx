// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import WhatsAppAutomaticoPainel from "./WhatsAppAutomaticoPainel";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

async function montar(api) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<WhatsAppAutomaticoPainel lojaId={7} api={api} intervaloMs={60000} />); });
  await act(async () => {});
}
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(txt));

const conectado = { status: "conectado", numero_conectado: "5518996075887", robo_ativo: true, ia_ativa: false, pedido_pelo_chat: true, avisos_ativos: true, mensagem_boas_vindas: "", ia_disponivel: true };

describe("WhatsAppAutomaticoPainel", () => {
  it("sem configuração mostra o passo a passo e gera o QR ao conectar", async () => {
    const api = {
      status: vi.fn(async () => ({ config: null, ia_disponivel: true })),
      conectar: vi.fn(async () => ({ config: { ...conectado, status: "aguardando_qr", numero_conectado: null }, qr: "data:image/png;base64,QR" })),
    };
    await montar(api);
    expect(container.textContent).toContain("Dispositivos conectados");
    await act(async () => { botao("Conectar WhatsApp").click(); });
    expect(api.conectar).toHaveBeenCalledWith(7);
    expect(container.querySelector("img[alt^='QR Code']").getAttribute("src")).toBe("data:image/png;base64,QR");
    expect(container.textContent).toContain("Aguardando leitura do QR");
  });

  it("conectado: mostra número, salva só quando muda e envia teste", async () => {
    const api = {
      status: vi.fn(async () => ({ config: conectado, qr: null })),
      salvar: vi.fn(async (_l, c) => ({ config: { ...conectado, ...c } })),
      teste: vi.fn(async () => ({ ok: true })),
      mensagens: vi.fn(async () => [{ id: 1, direcao: "entrada", origem: "cliente", texto: "oi", criado_em: "2026-11-29T20:00:00Z", conversa: { nome: "Maria" } }]),
    };
    await montar(api);
    expect(container.textContent).toContain("+55 (18) 99607-5887");
    expect(container.textContent).toContain("Maria");
    const salvar = botao("Salvar WhatsApp automático");
    expect(salvar.disabled).toBe(true);
    await act(async () => { botao("Atendente com IA").click(); });
    expect(salvar.disabled).toBe(false);
    expect(container.textContent).toContain("IA pode registrar o pedido");
    await act(async () => { salvar.click(); });
    expect(api.salvar).toHaveBeenCalledWith(7, expect.objectContaining({ ia_ativa: true, robo_ativo: true }));
    expect(container.textContent).toContain("Configurações do WhatsApp salvas");
  });

  it("IA indisponível no ambiente deixa a chave travada", async () => {
    await montar({ status: async () => ({ config: { ...conectado, ia_disponivel: false } }), mensagens: async () => [] });
    expect(botao("Atendente com IA").disabled).toBe(true);
    expect(container.textContent).toContain("IA não configurada");
  });

  it("servidor fora do ar aparece como alerta", async () => {
    await montar({ status: async () => ({ config: conectado, erro_servidor: "sem conexão" }), mensagens: async () => [] });
    expect(container.querySelector("[role=alert]").textContent).toContain("sem conexão");
  });
});
