import { describe, it, expect } from "vitest";
import {
  deveLembrar, textoLembrete, clienteEncerrou, atendimentoFechado, minutosLembrete, promptLembreteIA, LEMBRETE_MIN_PADRAO,
} from "../../supabase/functions/whatsapp-evolution/lembrete.js";

const agora = new Date("2026-12-01T20:00:00Z");
const ha = (min) => new Date(agora.getTime() - min * 60000).toISOString();
const conversa = { id: 1, humano_ate: null, precisa_equipe: false, lembrete_enviado_em: null };
const entrada = (min, texto = "Quero 2 X-Burger") => ({ direcao: "entrada", origem: "cliente", texto, criado_em: ha(min) });
const saida = (min, texto = "Vai querer batata junto?", origem = "ia", extra = {}) => ({ direcao: "saida", origem, texto, criado_em: ha(min), ...extra });
const base = (over = {}) => ({ conversa, ultimaEntrada: entrada(8), ultimaSaida: saida(6), agora, minutos: 5, ...over });

describe("deveLembrar", () => {
  it("cliente parado há 6 min depois de uma pergunta da IA → lembra", () => {
    expect(deveLembrar(base())).toEqual({ lembrar: true, motivo: "cliente parado" });
  });
  it("ainda dentro dos 5 minutos → não lembra", () => {
    expect(deveLembrar(base({ ultimaSaida: saida(4) })).lembrar).toBe(false);
  });
  it("só um lembrete por pausa", () => {
    expect(deveLembrar(base({ conversa: { ...conversa, lembrete_enviado_em: ha(1) } })).motivo).toBe("ja lembrado nesta pausa");
  });
  it("cliente falou por último (a loja é que deve responder) → não lembra", () => {
    expect(deveLembrar(base({ ultimaEntrada: entrada(5), ultimaSaida: saida(7) })).motivo).toBe("cliente falou por ultimo");
  });
  it("atendente humano, equipe acionada ou aviso de status → não lembra", () => {
    expect(deveLembrar(base({ conversa: { ...conversa, humano_ate: new Date(agora.getTime() + 600000).toISOString() } })).motivo).toBe("atendente humano");
    expect(deveLembrar(base({ conversa: { ...conversa, precisa_equipe: true } })).motivo).toBe("equipe vai responder");
    expect(deveLembrar(base({ ultimaSaida: saida(6, "Seu pedido saiu para entrega", "aviso") })).motivo).toBe("ultima saida nao e do robo");
    expect(deveLembrar(base({ ultimaSaida: saida(6, "Oi", "atendente") })).lembrar).toBe(false);
  });
  it("pedido concluído ou despedida → não lembra", () => {
    expect(deveLembrar(base({ ultimaSaida: saida(6, "Pedido registrado! Obrigado", "ia", { pedido_id: "PED-1" }) })).motivo).toBe("atendimento concluido");
    expect(deveLembrar(base({ ultimaSaida: saida(6, "Seu pedido #27 foi confirmado. Bom apetite!") })).motivo).toBe("atendimento concluido");
    expect(deveLembrar(base({ ultimaEntrada: entrada(8, "obrigado, só isso") })).motivo).toBe("cliente se despediu");
  });
  it("conversa parada há mais de 1 hora ou sem mensagem do cliente → não lembra", () => {
    expect(deveLembrar(base({ ultimaEntrada: entrada(90), ultimaSaida: saida(70) })).motivo).toBe("conversa esfriou");
    expect(deveLembrar(base({ ultimaEntrada: null })).motivo).toBe("cliente nunca escreveu");
  });
  it("desligado na loja (0 min) → não lembra", () => {
    expect(deveLembrar(base({ minutos: 0 })).motivo).toBe("desligado");
  });
});

describe("minutosLembrete", () => {
  it("padrão 5; valores fora da lista desligam", () => {
    expect(minutosLembrete({})).toBe(LEMBRETE_MIN_PADRAO);
    expect(minutosLembrete({ lembrete_inatividade_min: 10 })).toBe(10);
    expect(minutosLembrete({ lembrete_inatividade_min: 0 })).toBe(0);
    expect(minutosLembrete({ lembrete_inatividade_min: 7 })).toBe(0);
  });
});

describe("textoLembrete (sem IA) retoma de onde parou", () => {
  it("cardápio enviado e não aberto", () => {
    expect(textoLembrete({ nome: "Ana", situacaoLink: "enviado", ultimaSaida: saida(6) })).toMatch(/^Ana, ainda está por aí\?.*Conseguiu abrir o cardápio/s);
  });
  it("cardápio aberto", () => expect(textoLembrete({ situacaoLink: "aberto", ultimaSaida: saida(6) })).toMatch(/deu uma olhada no cardápio/));
  it("faltava endereço / pagamento / confirmação", () => {
    expect(textoLembrete({ ultimaSaida: saida(6, "Qual o endereço de entrega?") })).toMatch(/endereço de entrega/);
    expect(textoLembrete({ ultimaSaida: saida(6, "Qual a forma de pagamento?") })).toMatch(/forma de pagamento/);
    expect(textoLembrete({ ultimaSaida: saida(6, "Posso confirmar o pedido?") })).toMatch(/\*sim\*/);
  });
  it("pergunta genérica e fala sem pergunta", () => {
    expect(textoLembrete({ ultimaSaida: saida(6, "Vai querer batata junto?") })).toMatch(/aguardando sua resposta/);
    expect(textoLembrete({ ultimaSaida: saida(6, "Temos promoção hoje.") })).toMatch(/é só me mandar uma mensagem/);
  });
});

describe("encerramentos", () => {
  it("cliente encerrou", () => {
    expect(clienteEncerrou("Obrigado!")).toBe(true);
    expect(clienteEncerrou("valeu, depois eu peço")).toBe(true);
    expect(clienteEncerrou("quero um x-burger e uma coca")).toBe(false);
  });
  it("atendimento fechado", () => {
    expect(atendimentoFechado("Pedido confirmado! 🎉")).toBe(true);
    expect(atendimentoFechado("Vai querer bebida?")).toBe(false);
  });
  it("prompt da IA pede uma mensagem curta e individual", () => {
    expect(promptLembreteIA({ nome: "Ana", minutos: 5 })).toMatch(/Ana.*5 minutos.*UMA mensagem curta.*de onde a conversa parou/s);
  });
});
