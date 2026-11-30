import { describe, it, expect, vi } from "vitest";
import { criarEvolution, qrDaResposta, ErroEvolution, EVENTOS_WEBHOOK } from "../../supabase/functions/whatsapp-evolution/evolution.js";

const resposta = (status, corpo) => ({ ok: status < 400, status, text: async () => JSON.stringify(corpo) });

describe("cliente Evolution", () => {
  it("exige URL e chave", () => {
    expect(() => criarEvolution({ url: "", apiKey: "k" })).toThrow(ErroEvolution);
  });
  it("cria instância com webhook e manda a chave no header", async () => {
    const fetchFn = vi.fn(async () => resposta(201, { qrcode: { base64: "data:image/png;base64,AAA" } }));
    const evo = criarEvolution({ url: "https://evo.exemplo.com/", apiKey: "SEGREDO", fetchFn });
    const r = await evo.criarInstancia("hml-loja-1", "https://fn/webhook");
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://evo.exemplo.com/instance/create");
    expect(init.headers.apikey).toBe("SEGREDO");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ instanceName: "hml-loja-1", integration: "WHATSAPP-BAILEYS", groupsIgnore: true });
    expect(body.webhook).toEqual({ enabled: true, url: "https://fn/webhook", byEvents: false, base64: false, events: EVENTOS_WEBHOOK });
    expect(qrDaResposta(r)).toBe("data:image/png;base64,AAA");
  });
  it("estado e envio de texto", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(resposta(200, { instance: { state: "OPEN" } }))
      .mockResolvedValueOnce(resposta(201, { key: { id: "MSG1" } }));
    const evo = criarEvolution({ url: "http://x", apiKey: "k", fetchFn });
    expect(await evo.estado("a b")).toBe("open");
    expect(fetchFn.mock.calls[0][0]).toBe("http://x/instance/connectionState/a%20b");
    const r = await evo.enviarTexto("i", "5518996075887", "oi");
    expect(r.key.id).toBe("MSG1");
    expect(JSON.parse(fetchFn.mock.calls[1][1].body)).toMatchObject({ number: "5518996075887", text: "oi" });
  });
  it("erro HTTP vira ErroEvolution com status e mensagem", async () => {
    const evo = criarEvolution({ url: "http://x", apiKey: "k", fetchFn: async () => resposta(403, { response: { message: ["já existe"] } }) });
    await expect(evo.conectar("i")).rejects.toMatchObject({ name: "ErroEvolution", status: 403, message: "já existe" });
  });
  it("servidor fora do ar vira 503", async () => {
    const evo = criarEvolution({ url: "http://x", apiKey: "k", fetchFn: async () => { throw new TypeError("fetch failed"); } });
    await expect(evo.estado("i")).rejects.toMatchObject({ status: 503 });
  });
  it("QR sem prefixo ganha data URL; vazio = null", () => {
    expect(qrDaResposta({ base64: "BBB" })).toBe("data:image/png;base64,BBB");
    expect(qrDaResposta({})).toBeNull();
  });
});
