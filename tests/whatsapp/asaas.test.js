import { describe, it, expect, vi } from "vitest";
import {
  criarAsaas, ASAAS_URL, copiaEColaDoQr, lerWebhookAsaas, valorConfere, textoPagamentoConfirmado, ErroAsaas, EVENTOS_PAGO,
} from "../../supabase/functions/whatsapp-evolution/asaas.js";
import { textoPix } from "../../supabase/functions/whatsapp-evolution/pix.js";

const resposta = (status, dados) => ({ ok: status >= 200 && status < 300, status, json: async () => dados });

describe("cliente Asaas", () => {
  it("usa o ambiente certo e o header access_token", async () => {
    const f = vi.fn(async () => resposta(200, { id: "QR1", payload: "000201...6304ABCD" }));
    const a = criarAsaas({ apiKey: "chave-teste", ambiente: "sandbox", fetchFn: f });
    const qr = await a.criarQr({ chave: "uuid-chave", valor: 64.8, descricao: "Pedido PED-1048", referencia: "pp:9:PED-1048" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${ASAAS_URL.sandbox}/pix/qrCodes/static`);
    expect(init.headers.access_token).toBe("chave-teste");
    expect(JSON.parse(init.body)).toMatchObject({ addressKey: "uuid-chave", value: 64.8, allowsMultiplePayments: false, format: "PAYLOAD", externalReference: "pp:9:PED-1048" });
    expect(copiaEColaDoQr(qr)).toBe("000201...6304ABCD");
  });
  it("erro do Asaas vira ErroAsaas com a descrição", async () => {
    const a = criarAsaas({ apiKey: "x", ambiente: "producao", fetchFn: async () => resposta(400, { errors: [{ description: "Chave Pix inválida" }] }) });
    await expect(a.criarQr({ chave: "k", valor: 1 })).rejects.toMatchObject({ message: "Chave Pix inválida", status: 400 });
    expect(() => criarAsaas({ apiKey: "", fetchFn: vi.fn() })).toThrow(ErroAsaas);
    expect(() => criarAsaas({ apiKey: "x", ambiente: "outro", fetchFn: vi.fn() })).toThrow(ErroAsaas);
  });
  it("lista só chaves Pix ativas válidas e registra o webhook com token e eventos de pagamento", async () => {
    const f = vi.fn(async (url) => (url.includes("addressKeys") ? resposta(200, { data: [{ key: "k1", type: "EVP" }, { type: "EVP" }] }) : resposta(200, { id: "wh1" })));
    const a = criarAsaas({ apiKey: "x", fetchFn: f });
    expect(await a.chavesPix()).toEqual([{ key: "k1", type: "EVP" }]);
    await a.criarWebhook({ url: "https://f/whatsapp-evolution?acao=asaas&l=9", email: "dono@loja.com", token: "ppwa_abc" });
    const corpo = JSON.parse(f.mock.calls[1][1].body);
    expect(corpo).toMatchObject({ authToken: "ppwa_abc", enabled: true, events: EVENTOS_PAGO, sendType: "SEQUENTIALLY" });
  });
});

describe("webhook e confirmação", () => {
  const corpo = {
    id: "evt_1", event: "PAYMENT_RECEIVED",
    payment: { id: "pay_1", value: 64.8, status: "RECEIVED", billingType: "PIX", pixQrCodeId: "QR1", externalReference: "pp:9:PED-1048", transactionReceiptUrl: "https://www.asaas.com/comprovantes/1" },
  };
  it("lê só pagamento recebido/confirmado", () => {
    expect(lerWebhookAsaas(corpo)).toMatchObject({ eventoId: "evt_1", pagamentoId: "pay_1", qrId: "QR1", valor: 64.8, tipo: "PIX", comprovante: "https://www.asaas.com/comprovantes/1" });
    expect(lerWebhookAsaas({ ...corpo, event: "PAYMENT_CREATED" })).toBeNull();
    expect(lerWebhookAsaas({ event: "PAYMENT_RECEIVED" })).toBeNull();
    expect(lerWebhookAsaas(null)).toBeNull();
  });
  it("valor confere com tolerância de 1 centavo", () => {
    expect(valorConfere(64.8, 64.8)).toBe(true);
    expect(valorConfere(64.79, 64.8)).toBe(true);
    expect(valorConfere(60, 64.8)).toBe(false);
  });
  it("mensagem de confirmação com comprovante", () => {
    const t = textoPagamentoConfirmado({ nome: "Maria", valor: 64.8, pedido: "PED-1048", comprovante: "https://www.asaas.com/comprovantes/1" });
    expect(t).toContain("✅ *Pagamento confirmado!*");
    expect(t).toContain("Maria, recebemos");
    expect(t).toContain("*PED-1048*");
    expect(t).toContain("🧾 Comprovante:\nhttps://www.asaas.com/comprovantes/1");
  });
  it("texto do Pix muda quando a confirmação é automática", () => {
    expect(textoPix({ valor: 10, pedido: "P1", automatico: true })).toContain("eu te confirmo aqui mesmo");
    expect(textoPix({ valor: 10, pedido: "P1" })).toContain("me mande o comprovante");
  });
});
