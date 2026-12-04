import { describe, it, expect } from "vitest";
import {
  aparelhoDoIdMensagem, aparelhoDaConversa, regiaoDoTelefone, origemLiberada, localizacaoValida, origemDoCliente,
} from "./origemClienteWhatsapp";

describe("aparelhoDoIdMensagem (regra do Baileys getDevice)", () => {
  it("iPhone: 3A + 18 caracteres", () => expect(aparelhoDoIdMensagem("3A0123456789ABCDEF01")).toBe("ios"));
  it("WhatsApp Web: 3E + 20 caracteres", () => expect(aparelhoDoIdMensagem("3EB0123456789ABCDEF012")).toBe("web"));
  it("Android: 32 caracteres", () => expect(aparelhoDoIdMensagem("A1B2C3D4E5F60718293A4B5C6D7E8F90")).toBe("android"));
  it("Android: 21 caracteres", () => expect(aparelhoDoIdMensagem("ABCDEFGHIJ0123456789K")).toBe("android"));
  it("Desktop: começa com 3F", () => expect(aparelhoDoIdMensagem("3F0123456789ABCDEFAB")).toBe("desktop"));
  it("Desktop: exatamente 18 caracteres", () => expect(aparelhoDoIdMensagem("ABCDEFGHIJ01234567")).toBe("desktop"));
  it("formato desconhecido não é chutado", () => {
    expect(aparelhoDoIdMensagem("2A0123456789ABCDEF01")).toBe("unknown");
    expect(aparelhoDoIdMensagem("")).toBe("unknown");
    expect(aparelhoDoIdMensagem(null)).toBe("unknown");
  });
});

describe("aparelhoDaConversa", () => {
  it("usa a mensagem MAIS RECENTE do cliente (ignora saídas)", () => {
    const r = aparelhoDaConversa([
      { direcao: "entrada", evolution_id: "3A0123456789ABCDEF01", criado_em: "2026-12-01T10:00:00Z" },
      { direcao: "entrada", evolution_id: "3EB0123456789ABCDEF012", criado_em: "2026-12-01T11:00:00Z" },
      { direcao: "saida", evolution_id: "A1B2C3D4E5F60718293A4B5C6D7E8F90", criado_em: "2026-12-01T12:00:00Z" },
    ]);
    expect(r.tipo).toBe("web");
    expect(r.rotulo).toBe("WhatsApp Web");
    expect(r.em).toBe("2026-12-01T11:00:00Z");
  });
  it("sem mensagem do cliente com id → null", () => {
    expect(aparelhoDaConversa([{ direcao: "entrada" }, { direcao: "saida", evolution_id: "3A0123456789ABCDEF01" }])).toBeNull();
    expect(aparelhoDaConversa(undefined)).toBeNull();
  });
});

describe("regiaoDoTelefone (DDD → região)", () => {
  it("número com 55", () => expect(regiaoDoTelefone("5511987654321")).toMatchObject({ ddd: 11, uf: "SP", regiao: "São Paulo e região" }));
  it("número sem 55, fixo de 10 dígitos", () => expect(regiaoDoTelefone("4133334444")).toMatchObject({ ddd: 41, uf: "PR" }));
  it("aceita máscara e jid", () => {
    expect(regiaoDoTelefone("+55 (21) 99876-5432")).toMatchObject({ ddd: 21, uf: "RJ" });
    expect(regiaoDoTelefone("5585999998888@s.whatsapp.net")).toMatchObject({ ddd: 85, uf: "CE" });
  });
  it("DDD 55 (Santa Maria) não se confunde com o código do país", () => {
    expect(regiaoDoTelefone("55999998888")).toMatchObject({ ddd: 55, uf: "RS" });
    expect(regiaoDoTelefone("5555999998888")).toMatchObject({ ddd: 55, uf: "RS" });
  });
  it("texto pronto para a tela", () => expect(regiaoDoTelefone("5561999998888").texto).toBe("Brasília · DF (DDD 61)"));
  it("DDD inexistente, estrangeiro ou vazio → null", () => {
    expect(regiaoDoTelefone("5520999998888")).toBeNull();
    expect(regiaoDoTelefone("351912345678")).toBeNull();
    expect(regiaoDoTelefone("14155550123")).toBeNull();
    expect(regiaoDoTelefone("")).toBeNull();
  });
});

describe("liberação pelo super admin", () => {
  const conversa = { telefone: "5511987654321", localizacao: { lat: -23.55, lng: -46.63, nome: "Casa" } };
  const mensagens = [{ direcao: "entrada", evolution_id: "3A0123456789ABCDEF01" }];

  it("padrão é bloqueado", () => {
    expect(origemLiberada(null)).toBe(false);
    expect(origemLiberada({})).toBe(false);
    expect(origemLiberada({ exibir_origem_cliente: "true" })).toBe(false);
    expect(origemLiberada({ exibir_origem_cliente: true })).toBe(true);
  });
  it("loja bloqueada não recebe nada", () => {
    expect(origemDoCliente({ config: { exibir_origem_cliente: false }, conversa, mensagens })).toBeNull();
  });
  it("loja liberada vê aparelho, região e localização compartilhada", () => {
    const o = origemDoCliente({ config: { exibir_origem_cliente: true }, conversa, mensagens });
    expect(o.aparelho.tipo).toBe("ios");
    expect(o.regiao.uf).toBe("SP");
    expect(o.localizacao.mapa).toBe("https://www.google.com/maps?q=-23.550000,-46.630000");
  });
});

describe("localizacaoValida", () => {
  it("rejeita coordenadas inválidas ou 0,0", () => {
    expect(localizacaoValida(null)).toBeNull();
    expect(localizacaoValida({ lat: 0, lng: 0 })).toBeNull();
    expect(localizacaoValida({ lat: 95, lng: 10 })).toBeNull();
    expect(localizacaoValida({ lat: "x", lng: 10 })).toBeNull();
  });
});
