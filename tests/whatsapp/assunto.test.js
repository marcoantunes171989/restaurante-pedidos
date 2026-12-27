// O mesmo WhatsApp atende pedidos e o funil do Pedido Prime: de que assunto é a mensagem?
import { describe, expect, it } from "vitest";
import { assuntoDaMensagem, ehDaLoja, estaNaLoja, querConhecerSistema } from "../../supabase/functions/whatsapp-evolution/assunto.js";

const AGORA = new Date("2026-12-28T12:00:00-03:00");
const h = (n) => new Date(AGORA.getTime() + n * 3600_000).toISOString();

describe("assunto da mensagem", () => {
  it.each([
    "cardápio", "Me manda o cardápio", "quero ver o cardápio", "Quero fazer um pedido", "queria pedir", "quero pedir um lanche", "quero 2 x-burguer", "me vê uma pizza grande",
    "quero um combo", "cadê meu pedido?", "meu pedido não chegou", "quero cancelar meu pedido", "vocês entregam no centro?", "qual a taxa de entrega?", "Boa noite, vocês estão abertos?", "pedido",
  ])("loja: %s", (t) => expect(assuntoDaMensagem(t)).toBe("loja"));

  it.each([
    "quanto custa o Pedido Prime?", "quero remarcar a apresentação", "quero conhecer o sistema", "qual o valor do sistema?", "sobre a reunião de amanhã", "procuro um sistema para minha pizzaria",
    "o pedido prime faz pedido de mesa?", "quero pedir uma demonstração",
  ])("venda: %s", (t) => expect(assuntoDaMensagem(t)).toBe("venda"));

  // Dono de restaurante conversando com o funil fala de pedido, cardápio e pizza o tempo todo.
  it.each([
    "oi", "Oi, tudo bem?", "sim", "1", "10 mesas", "recebo os pedidos pelo WhatsApp", "meus clientes pedem o cardápio toda hora", "tenho uma pizzaria", "trabalho com pizza e lanche",
    "tem cardápio digital?", "perco muito pedido na hora do almoço", "uns 80 pedidos por dia", "quanto custa?", "obrigado", "vocês integram com iFood?", "é no caderno",
    "aqui na lanchonete o garçom anota o pedido", "quero pedir uma informação", "",
  ])("não dá para saber, fica com quem já estava: %s", (t) => expect(assuntoDaMensagem(t)).toBeNull());

  it("cliente da loja só entra no funil com interesse claro no sistema", () => {
    for (const t of ["quero saber mais sobre o Pedido Prime", "quanto custa o pedido prime?", "vocês vendem esse sistema para restaurante?", "preciso de um sistema pra minha lanchonete"]) expect([t, querConhecerSistema(t)]).toEqual([t, true]);
    for (const t of ["oi", "quero uma pizza", "o sistema caiu?", "não consigo pagar no sistema", "chegou uma mensagem do pedido prime", "quero saber se o sistema de vocês está fora"]) expect([t, querConhecerSistema(t)]).toEqual([t, false]);
  });
});

describe("a conversa fica com quem está tratando do assunto", () => {
  const lead = (perfil = {}, extra = {}) => ({ contatado_em: h(-48), ultima_resposta_em: h(-24), perfil, ...extra });
  it("depois de falar de pedido, as respostas curtas continuam na loja; falou do sistema, volta", () => {
    const naLoja = lead({ loja_ate: h(1) });
    for (const t of ["oi", "com bacon", "sim", "pix"]) expect(ehDaLoja({ lead: naLoja, texto: t, agora: AGORA })).toBe(true);
    expect(ehDaLoja({ lead: naLoja, texto: "e a apresentação de amanhã?", agora: AGORA })).toBe(false);
    expect(estaNaLoja(lead({ loja_ate: h(-1) }), AGORA)).toBe(false);
    expect(ehDaLoja({ lead: lead({ loja_ate: h(-1) }), texto: "oi", agora: AGORA })).toBe(false);
  });
  it("pedido mais recente que a conversa do funil é da loja; pedido de demonstração não", () => {
    expect(ehDaLoja({ lead: lead(), texto: "5", pedidoEm: h(-1), agora: AGORA })).toBe(true);
    expect(ehDaLoja({ lead: lead({}, { ultima_resposta_em: h(-0.5) }), texto: "sim", pedidoEm: h(-1), agora: AGORA })).toBe(false);
    expect(ehDaLoja({ lead: lead({ demo_ate: h(-0.5) }), texto: "gostei, quanto custa?", pedidoEm: h(-1), agora: AGORA })).toBe(false);
  });
});
