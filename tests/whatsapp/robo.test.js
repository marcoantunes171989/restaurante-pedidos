import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  lerWebhook, normalizarTelefone, telefoneDoPedido, detectarIntencao, roboPausado, pausaAte,
  textoAvisoStatus, textoBoasVindas, linkCardapio, historicoAtual, acrescentarHistorico,
  nomeInstancia, lojaDaInstancia, textoStatusPedidos, LIMITE_HISTORICO,
} from "../../supabase/functions/whatsapp-evolution/robo.js";

const msg = (over = {}) => ({
  event: "messages.upsert",
  instance: "hml-loja-7",
  data: {
    key: { remoteJid: "5518996075887@s.whatsapp.net", fromMe: false, id: "ABC" },
    pushName: "Maria",
    message: { conversation: "Oi, quero pedir" },
    messageType: "conversation",
    ...over,
  },
});

describe("lerWebhook", () => {
  it("lê mensagem de texto de cliente", () => {
    const r = lerWebhook(msg());
    expect(r).toMatchObject({ tipo: "mensagem", instancia: "hml-loja-7", telefone: "5518996075887", nome: "Maria", texto: "Oi, quero pedir", deMim: false, id: "ABC" });
  });
  it("aceita evento em maiúsculas com underscore e texto estendido", () => {
    const r = lerWebhook({ ...msg({ message: { extendedTextMessage: { text: "cardápio" } } }), event: "MESSAGES_UPSERT" });
    expect(r.texto).toBe("cardápio");
  });
  it("ignora grupos, status e eventos desconhecidos", () => {
    expect(lerWebhook(msg({ key: { remoteJid: "123@g.us", id: "x" } }))).toBeNull();
    expect(lerWebhook(msg({ key: { remoteJid: "status@broadcast", id: "x" } }))).toBeNull();
    expect(lerWebhook({ event: "presence.update" })).toBeNull();
    expect(lerWebhook(null)).toBeNull();
  });
  it("endereçamento @lid usa o número alternativo", () => {
    const r = lerWebhook(msg({ key: { remoteJid: "999@lid", remoteJidAlt: "5511988887777@s.whatsapp.net", id: "y" } }));
    expect(r.jid).toBe("999@lid");
    expect(r.telefone).toBe("5511988887777");
  });
  it("marca mídia sem texto e mensagens enviadas pelo próprio aparelho", () => {
    const r = lerWebhook(msg({ key: { remoteJid: "5511988887777@s.whatsapp.net", fromMe: true, id: "z" }, message: { audioMessage: {} }, messageType: "audioMessage" }));
    expect(r.deMim).toBe(true);
    expect(r.semTexto).toBe(true);
    expect(r.midia).toBe("audioMessage");
  });
  it("lê atualização de conexão", () => {
    expect(lerWebhook({ event: "connection.update", instance: "pp-loja-1", data: { state: "open", wuid: "5511999990000@s.whatsapp.net" } }))
      .toEqual({ tipo: "conexao", instancia: "pp-loja-1", estado: "open", numero: "5511999990000", motivo: 0 });
    expect(lerWebhook({ event: "connection.update", instance: "pp-loja-1", data: { state: "close", statusReason: 515 } }).motivo).toBe(515);
  });
});

// processarEvento não recebe o corpo do webhook: citar `body` ali derrubava todo aviso de conexão (erro 500).
describe("webhook: processarEvento", () => {
  it("não usa a variável body, que só existe em webhookEvolution", () => {
    const fonte = readFileSync("supabase/functions/whatsapp-evolution/index.ts", "utf8");
    const inicio = fonte.indexOf("async function processarEvento(");
    const trecho = fonte.slice(inicio, fonte.indexOf("const conversa = await conversaDe(", inicio));
    expect(inicio).toBeGreaterThan(0);
    expect(trecho).not.toMatch(/\bbody\b/);
  });
});

describe("telefones", () => {
  it("normaliza com DDI 55", () => {
    expect(normalizarTelefone("(18) 99607-5887")).toBe("5518996075887");
    expect(normalizarTelefone("5518996075887@s.whatsapp.net")).toBe("5518996075887");
    expect(normalizarTelefone("5518996075887:12@s.whatsapp.net")).toBe("5518996075887");
    expect(normalizarTelefone("")).toBe("");
  });
  it("telefone do pedido fica sem 55 (padrão do cardápio)", () => {
    expect(telefoneDoPedido("5518996075887")).toBe("18996075887");
    expect(telefoneDoPedido("1833334444")).toBe("1833334444");
  });
});

describe("detectarIntencao", () => {
  it.each([
    ["Oi", "saudacao"], ["boa noite!", "saudacao"], ["quero ver o cardápio", "cardapio"], ["1", "cardapio"],
    ["cadê meu pedido?", "status"], ["2", "status"], ["quero falar com um atendente", "atendente"], ["3", "atendente"],
    ["tem coca gelada?", "outro"], ["", "vazio"],
  ])("%s → %s", (t, esperado) => expect(detectarIntencao(t)).toBe(esperado));
});

describe("pausa do robô", () => {
  it("fica pausado até o horário e depois volta", () => {
    const agora = new Date("2026-11-29T20:00:00Z");
    const ate = pausaAte(agora, 120);
    expect(roboPausado({ humano_ate: ate }, new Date("2026-11-29T21:59:00Z"))).toBe(true);
    expect(roboPausado({ humano_ate: ate }, new Date("2026-11-29T22:01:00Z"))).toBe(false);
    expect(roboPausado({}, agora)).toBe(false);
  });
});

describe("avisos de status", () => {
  const loja = { nome: "Burger Station" };
  const pedido = { id: "PED-10", mesa: "Externo · Entrega", itens: [{ name: "X-Burger", quantity: 2, price: 25 }] };
  it("recebido traz itens e total", () => {
    const t = textoAvisoStatus({ status: "pendente", pedido, loja });
    expect(t).toContain("Burger Station");
    expect(t).toContain("PED-10");
    expect(t).toContain("2x X-Burger");
    expect(t).toMatch(/R\$\s?50,00/);
  });
  it("pronto muda conforme a modalidade", () => {
    expect(textoAvisoStatus({ status: "finalizado", pedido, loja })).toContain("sair para entrega");
    expect(textoAvisoStatus({ status: "finalizado", pedido: { ...pedido, mesa: "Externo · Retirada" }, loja })).toContain("retirada");
  });
  it("cancelado inclui o motivo", () => {
    expect(textoAvisoStatus({ status: "cancelado", pedido: { ...pedido, motivo_cancelamento: "Sem estoque" }, loja })).toContain("Sem estoque");
  });
  it("pedido de mesa e status desconhecido não geram aviso", () => {
    expect(textoAvisoStatus({ status: "preparando", pedido: { id: "1", mesa: "Mesa 4" }, loja })).toBeNull();
    expect(textoAvisoStatus({ status: "xyz", pedido, loja })).toBeNull();
  });
});

describe("textos do robô", () => {
  it("boas-vindas sem IA traz link e menu numerado", () => {
    const link = linkCardapio("https://hml.exemplo.com/", "BRG");
    expect(link).toBe("https://hml.exemplo.com/cardapio?e=BRG");
    const t = textoBoasVindas({ loja: { nome: "Burger" }, link, mensagem: "", comIa: false });
    expect(t).toContain(link);
    expect(t).toContain("*3* — Falar com um atendente");
  });
  it("boas-vindas com IA convida a pedir pela conversa e usa mensagem personalizada", () => {
    const t = textoBoasVindas({ loja: { nome: "Burger" }, link: "L", mensagem: "Fala, chefe!", comIa: true });
    expect(t.startsWith("Fala, chefe!")).toBe(true);
    expect(t).toContain("aqui mesmo");
  });
  it("status lista até 3 pedidos", () => {
    expect(textoStatusPedidos([])).toContain("Não encontrei");
    const t = textoStatusPedidos([{ id: "A", status: "preparando" }, { id: "B", status: "entregue", status_pagamento: "pago" }]);
    expect(t).toContain("*A* — Em preparo");
    expect(t).toContain("*B* — Entregue · pago");
  });
});

describe("histórico da IA", () => {
  it("expira depois de horas sem conversa", () => {
    const conv = { historico: [{ role: "user", content: "oi" }], ultima_msg_em: "2026-11-29T08:00:00Z" };
    expect(historicoAtual(conv, new Date("2026-11-29T09:00:00Z"))).toHaveLength(1);
    expect(historicoAtual(conv, new Date("2026-11-29T20:00:00Z"))).toHaveLength(0);
  });
  it("limita o tamanho e sempre começa por user", () => {
    let h = [];
    for (let i = 0; i < 30; i++) h = acrescentarHistorico(h, { role: "user", content: `u${i}` }, { role: "assistant", content: `a${i}` });
    expect(h.length).toBeLessThanOrEqual(LIMITE_HISTORICO);
    expect(h[0].role).toBe("user");
    expect(h.at(-1).content).toBe("a29");
  });
});

describe("instância por loja e ambiente", () => {
  it("monta e reconhece o nome", () => {
    expect(nomeInstancia("HML", 12)).toBe("hml-loja-12");
    expect(lojaDaInstancia("hml", "hml-loja-12")).toBe(12);
    expect(lojaDaInstancia("prod", "hml-loja-12")).toBeNull(); // outro ambiente não entra
    expect(lojaDaInstancia("hml", "pedidoprime-aprovacao")).toBeNull();
  });
});

import { MODELOS_AVISO, chaveAviso, aplicarModelo, previaMensagem, limparModelos, limparRespostasRapidas } from "../../supabase/functions/whatsapp-evolution/robo.js";

describe("QR pelo webhook", () => {
  it("lê o base64 do QRCODE_UPDATED (com e sem prefixo)", () => {
    expect(lerWebhook({ event: "qrcode.updated", instance: "hml-loja-9", data: { qrcode: { base64: "data:image/png;base64,AAA" } } }))
      .toEqual({ tipo: "qrcode", instancia: "hml-loja-9", base64: "data:image/png;base64,AAA" });
    expect(lerWebhook({ event: "QRCODE_UPDATED", instance: "x", data: { qrcode: { base64: "BBB" } } }).base64).toBe("data:image/png;base64,BBB");
    expect(lerWebhook({ event: "qrcode.updated", instance: "x", data: {} }).base64).toBe("");
  });
});

describe("mensagens automáticas editáveis", () => {
  const loja = { nome: "Burger Station" };
  const pedido = { id: "77", cliente: "Maria Souza", mesa: "Externo · Retirada", itens: [{ name: "X", quantity: 1, price: 30 }] };
  it("chave do modelo por status e modalidade", () => {
    expect(chaveAviso("finalizado", "Externo · Entrega")).toBe("pronto_entrega");
    expect(chaveAviso("finalizado", "Externo · Retirada")).toBe("pronto_retirada");
    expect(chaveAviso("finalizado", "Externo · Local")).toBe("pronto_local");
    expect(chaveAviso("preparando", "Mesa 3")).toBeNull();
    expect(chaveAviso("xyz", "Externo · Entrega")).toBeNull();
    expect(MODELOS_AVISO.map((m) => m.chave)).toEqual(["pendente", "preparando", "pronto_entrega", "saiu_entrega", "pronto_retirada", "pronto_local", "entregue", "cancelado", "pagamento_pendente"]);
  });
  it("usa o modelo da loja com marcadores", () => {
    const t = textoAvisoStatus({ status: "preparando", pedido, loja, modelos: { preparando: "Oi {cliente}! O pedido {pedido} da {loja} já está no fogo. {total}" } });
    expect(t).toBe("Oi Maria! O pedido 77 da Burger Station já está no fogo. Total: *R$ 30,00*");
  });
  it("modelo vazio cai no padrão; linha só com marcador vazio some", () => {
    expect(textoAvisoStatus({ status: "preparando", pedido, loja, modelos: { preparando: "  " } })).toContain("está em preparo");
    expect(aplicarModelo("A\n{motivo}\nB", { motivo: "" })).toBe("A\nB");
    expect(textoAvisoStatus({ status: "cancelado", pedido, loja })).not.toMatch(/\n\n\n/);
  });
  it("prévia e limpeza do que o painel salva", () => {
    expect(previaMensagem("a   b\nc")).toBe("a b c");
    expect(previaMensagem("x".repeat(200)).length).toBe(90);
    expect(limparModelos({ preparando: " Olá ", inventado: "x", entregue: "" })).toEqual({ preparando: "Olá" });
    expect(limparRespostasRapidas([{ titulo: "Pix", texto: "chave" }, { titulo: "", texto: "x" }, null])).toEqual([{ titulo: "Pix", texto: "chave" }]);
    expect(limparRespostasRapidas(Array.from({ length: 40 }, (_, i) => ({ titulo: `t${i}`, texto: "x" })))).toHaveLength(30);
  });
});

import { statusNormalizado, pedidoDaMensagem, textoPedidoConfirmado } from "../../supabase/functions/whatsapp-evolution/robo.js";

describe("pedido novo (status recebido) e resumo do cardápio", () => {
  const loja = { nome: "Burger Station" };
  it("recebido e pendente geram o mesmo aviso de pedido recebido", () => {
    expect(statusNormalizado("recebido")).toBe("pendente");
    expect(statusNormalizado("preparando")).toBe("preparando");
    expect(chaveAviso("recebido", "Externo · Entrega")).toBe("pendente");
    const t = textoAvisoStatus({ status: "recebido", pedido: { id: "PED-1", mesa: "Externo · Entrega", itens: [] }, loja });
    expect(t).toContain("recebeu seu pedido *PED-1*");
  });
  it("reconhece o resumo que o cardápio abre no WhatsApp", () => {
    const msg = "Olá! Fiz um pedido pelo cardápio digital.\n\n*PEDIDO PED-182494080*\nCliente: Marco";
    expect(pedidoDaMensagem(msg)).toBe("PED-182494080");
    expect(pedidoDaMensagem("PEDIDO EXT-123456")).toBe("EXT-123456");
    expect(pedidoDaMensagem("quero fazer um pedido")).toBeNull();
  });
  it("confirmação traz o pedido e a situação atual", () => {
    const t = textoPedidoConfirmado({ pedido: { id: "PED-9", status: "recebido" }, loja });
    expect(t).toContain("*PED-9*");
    expect(t).toContain("Recebido — aguardando preparo");
    expect(t).toContain("responda *3*");
  });
});

import { pedidoAguardandoPagamento, linhaPagamentoPendente, textoLembretePagamento } from "../../supabase/functions/whatsapp-evolution/robo.js";

describe("pagamento pendente (retirada/entrega)", () => {
  const loja = { nome: "Burger Station" };
  const base = { id: "PED-1", cliente: "Marco Empresa", mesa: "Externo · Entrega", status_pagamento: "pendente", pagamento_forma: "Pix", itens: [{ name: "Marmitex", quantity: 1, price: 25 }] };
  it("só retirada/entrega não pagas aguardam pagamento", () => {
    expect(pedidoAguardandoPagamento(base)).toBe(true);
    expect(pedidoAguardandoPagamento({ ...base, mesa: "Externo · Retirada" })).toBe(true);
    expect(pedidoAguardandoPagamento({ ...base, status_pagamento: "pago" })).toBe(false);
    expect(pedidoAguardandoPagamento({ ...base, mesa: "Externo · Consumo no local" })).toBe(false);
    expect(pedidoAguardandoPagamento({ ...base, mesa: "Mesa 3" })).toBe(false);
  });
  it("aviso de pronto ganha a linha de pagamento quando falta pagar", () => {
    const t = textoAvisoStatus({ status: "finalizado", pedido: base, loja });
    expect(t).toContain("vai sair para entrega");
    expect(t).toContain(linhaPagamentoPendente(base));
    expect(t).toContain("R$ 25,00");
    expect(t).toContain("(Pix)");
    expect(textoAvisoStatus({ status: "finalizado", pedido: { ...base, status_pagamento: "pago" }, loja })).not.toContain("💳");
  });
  it("lembrete amigável com nome, valor e forma (e sem nome fica natural)", () => {
    const t = textoLembretePagamento({ pedido: base, loja });
    expect(t).toContain("Oi, Marco! 😊 Seu pedido *PED-1* já está pronto.");
    expect(t).toContain("*R$ 25,00* (Pix)");
    expect(textoLembretePagamento({ pedido: { ...base, cliente: "" }, loja }).startsWith("Oi! 😊")).toBe(true);
    expect(textoLembretePagamento({ pedido: base, loja, modelos: { pagamento_pendente: "Pague {valor}, {cliente}." } })).toBe("Pague R$ 25,00, Marco.");
  });
});

describe("lerWebhook — localização compartilhada (migration 251)", () => {
  const corpo = (message) => ({ event: "messages.upsert", instance: "i", data: { key: { remoteJid: "5511987654321@s.whatsapp.net", fromMe: false, id: "3A0123456789ABCDEF01" }, pushName: "Ana", message } });
  it("extrai coordenada, nome e endereço", () => {
    const r = lerWebhook(corpo({ locationMessage: { degreesLatitude: -23.5505199, degreesLongitude: -46.6333094, name: "Casa", address: "Rua A, 10" } }));
    expect(r.localizacao).toEqual({ lat: -23.55052, lng: -46.633309, nome: "Casa", endereco: "Rua A, 10" });
    expect(r.semTexto).toBe(true);
  });
  it("localização em tempo real também vale", () => {
    expect(lerWebhook(corpo({ liveLocationMessage: { degreesLatitude: -3.7, degreesLongitude: -38.5 } })).localizacao).toMatchObject({ lat: -3.7, lng: -38.5 });
  });
  it("texto comum ou coordenada inválida → sem localização", () => {
    expect(lerWebhook(corpo({ conversation: "oi" })).localizacao).toBeNull();
    expect(lerWebhook(corpo({ locationMessage: { degreesLatitude: 0, degreesLongitude: 0 } })).localizacao).toBeNull();
  });
});

describe("lerWebhook — áudio com base64 no webhook", () => {
  it("traz o arquivo e o mimetype, e a mensagem bruta sem o base64", () => {
    const r = lerWebhook({ event: "messages.upsert", instance: "i", data: { key: { remoteJid: "5511987654321@s.whatsapp.net", fromMe: false, id: "3A0123456789ABCDEF01" }, messageType: "audioMessage", message: { audioMessage: { mimetype: "audio/ogg; codecs=opus", mediaKey: "k" }, base64: "T2dnUw==" } } });
    expect(r.midiaBase64).toBe("T2dnUw==");
    expect(r.mimetype).toBe("audio/ogg; codecs=opus");
    expect(r.bruta.message).toEqual({ audioMessage: { mimetype: "audio/ogg; codecs=opus", mediaKey: "k" } });
    expect(r.semTexto).toBe(true);
  });
});

describe("saiu para entrega com o link do mapa (migration 309)", () => {
  const loja = { nome: "Burger Station" };
  const pedido = { id: "PED-9", numero: 5, mesa: "Externo · Entrega", entregador_nome: "Carlos", codigo_entrega: "4926", status_pagamento: "pago" };
  it("modelo próprio só para entrega", () => {
    expect(chaveAviso("saiu_entrega", "Externo · Entrega")).toBe("saiu_entrega");
    expect(chaveAviso("saiu_entrega", "Externo · Retirada")).toBeNull();
    expect(MODELOS_AVISO.some((m) => m.chave === "saiu_entrega")).toBe(true);
  });
  it("mensagem com entregador, link e código", async () => {
    const { linkAcompanhamento } = await import("../../supabase/functions/whatsapp-evolution/robo.js");
    const link = linkAcompanhamento("https://homologacao.pedidoprime.com.br/", "PED-9", "0123456789abcdef01234567");
    expect(link).toBe("https://homologacao.pedidoprime.com.br/cardapio/acompanhar?p=PED-9&k=0123456789abcdef01234567");
    const t = textoAvisoStatus({ status: "saiu_entrega", pedido, loja, link });
    expect(t).toContain("saiu para entrega com Carlos");
    expect(t).toContain(link);
    expect(t).toContain("*4926*");
  });
  it("sem link válido, a linha do link some (nunca manda link quebrado)", async () => {
    const { linkAcompanhamento } = await import("../../supabase/functions/whatsapp-evolution/robo.js");
    expect(linkAcompanhamento("https://x", "PED-9", "curto")).toBe("");
    const t = textoAvisoStatus({ status: "saiu_entrega", pedido, loja, link: "" });
    expect(t).not.toContain("Acompanhe no mapa");
    expect(t).toContain("*4926*");
  });
});

describe("totalItens: cópia de src/lib/valorDoItem.js", () => {
  it("soma cada item arredondado ao centavo, igual ao caixa", async () => {
    const { totalItens } = await import("../../supabase/functions/whatsapp-evolution/robo.js");
    const { somaDosItens } = await import("../../src/lib/valorDoItem.js");
    expect(totalItens([{ price: 79.9, quantity: 0.642 }, { price: 79.9, quantity: 0.642 }])).toBe(102.6);
    for (const price of [79.9, 10.1, 9.9, 19.99, "8.5", null]) {
      for (let g = 5; g <= 2000; g += 5) {
        const itens = [{ price, quantity: g / 1000 }, { price, quantity: 3 }];
        expect(totalItens(itens)).toBe(somaDosItens(itens));
      }
    }
    expect(totalItens(null)).toBe(0);
  });
});
