import { describe, it, expect } from "vitest";
import { classificarTurno, escolherModelo, motivoComResumo, ultimaFalaDoCliente } from "../../supabase/functions/whatsapp-evolution/roteamento.js";

const H = (...m) => m.map(([role, content]) => ({ role, content }));

describe("classificarTurno", () => {
  it.each([
    ["que horas vocês abrem?", "consulta"],
    ["qual a taxa de entrega?", "consulta"],
    ["aceita pix?", "pedido"], // pagamento fica no modelo principal
    ["cadê meu pedido", "consulta"],
    ["vocês têm estacionamento", "consulta"],
    ["quero um x-burger", "pedido"],
    ["meu pedido veio errado", "pedido"],
    ["quero cancelar", "pedido"],
    ["", "pedido"],
    ["me conta uma história longa sobre o dia que eu fui aí e achei o lugar muito bonito mas o horário", "pedido"],
  ])("%s → %s", (t, esperado) => expect(classificarTurno(t)).toBe(esperado));

  it("no meio de um pedido nunca é consulta", () => {
    const h = H(["user", "quero 2 x-burger"], ["assistant", "Resumo: 2 x-burger, total R$ 50. Posso registrar?"]);
    expect(classificarTurno("qual o horário?", h)).toBe("pedido");
  });
  it("depois de uma resposta comum, dúvida simples é consulta", () => {
    expect(classificarTurno("que horas fecha?", H(["user", "oi"], ["assistant", "Oi! Como posso ajudar?"]))).toBe("consulta");
  });
});

describe("escolherModelo", () => {
  const base = { modeloPrincipal: "claude-opus-5-5", historico: [] };
  it("sem modelo de consulta configurado: sempre o principal (padrão desligado)", () => {
    expect(escolherModelo({ ...base, texto: "que horas abrem?" })).toBe("claude-opus-5-5");
    expect(escolherModelo({ ...base, texto: "que horas abrem?", modeloConsulta: "  " })).toBe("claude-opus-5-5");
  });
  it("com modelo configurado: consulta vai para o menor e pedido continua no principal", () => {
    expect(escolherModelo({ ...base, texto: "que horas abrem?", modeloConsulta: "claude-haiku-5-5" })).toBe("claude-haiku-5-5");
    expect(escolherModelo({ ...base, texto: "quero uma pizza", modeloConsulta: "claude-haiku-5-5" })).toBe("claude-opus-5-5");
  });
});

describe("motivoComResumo", () => {
  it("junta assunto, última fala e pedido, dentro de 300 caracteres", () => {
    const m = motivoComResumo({ motivo: "Cliente pediu atendimento: reclamação", ultimaFalaCliente: "o lanche chegou frio", pedidoEmAndamento: "#42 saiu para entrega" });
    expect(m).toContain("Cliente disse: \"o lanche chegou frio\"");
    expect(m).toContain("Pedido: #42");
    expect(m.length).toBeLessThanOrEqual(300);
  });
  it("trunca sem perder o motivo", () => {
    const m = motivoComResumo({ motivo: "x".repeat(500), ultimaFalaCliente: "y".repeat(500) });
    expect(m.length).toBeLessThanOrEqual(300);
    expect(m.startsWith("xxx")).toBe(true);
  });
  it("sem dados usa motivo genérico", () => expect(motivoComResumo({})).toBe("Cliente precisa de atendimento"));
});

describe("ultimaFalaDoCliente", () => {
  it("pega a última do cliente, sem marcadores", () => {
    expect(ultimaFalaDoCliente(H(["user", "oi"], ["assistant", "olá"], ["user", "[áudio] quero falar com alguém"]))).toBe("quero falar com alguém");
    expect(ultimaFalaDoCliente([])).toBe("");
  });
});

import { vi } from "vitest";
import { conversarComIA, MODELO_IA } from "../../supabase/functions/whatsapp-evolution/ia.js";

describe("o modelo escolhido chega na chamada da IA", () => {
  const cliente = () => ({ beta: { messages: { create: vi.fn().mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "Abrimos às 18h 😊" }] }) } } });
  const acoes = { registrarPedido: vi.fn(), consultarPedidos: vi.fn(), chamarAtendente: vi.fn() };

  it("dúvida simples usa o modelo menor quando configurado", async () => {
    const client = cliente();
    const modelo = escolherModelo({ texto: "que horas abrem?", historico: [], modeloPrincipal: MODELO_IA, modeloConsulta: "claude-haiku-5-5" });
    const r = await conversarComIA({ client, system: "s", historico: [], texto: "que horas abrem?", contexto: "", acoes, modelo });
    expect(client.beta.messages.create.mock.calls[0][0].model).toBe("claude-haiku-5-5");
    expect(r.resposta).toContain("18h");
  });
  it("sem configuração, o principal é usado como antes", async () => {
    const client = cliente();
    const modelo = escolherModelo({ texto: "que horas abrem?", historico: [], modeloPrincipal: MODELO_IA });
    await conversarComIA({ client, system: "s", historico: [], texto: "que horas abrem?", contexto: "", acoes, modelo });
    expect(client.beta.messages.create.mock.calls[0][0].model).toBe(MODELO_IA);
  });
});
