import { describe, it, expect, vi } from "vitest";
import {
  normalizarTexto, moedaParaNumero, areasDaLoja, regrasEntrega, textoRegrasEntrega, buscarCep, bairroAtendido, avaliarEntrega,
} from "../../supabase/functions/whatsapp-evolution/entrega.js";
import { crc16, normalizarChavePix, gerarPixCopiaECola, textoPix } from "../../supabase/functions/whatsapp-evolution/pix.js";
import { convitePagina, boasVindasRobo } from "../../supabase/functions/whatsapp-evolution/humano.js";

const cfg = { entrega: true, taxaEntrega: "8,00", tempoEntregaMin: "40", pedidoMinimo: "25,00", areasAtendimento: ["Centro", "Jardim São Paulo", "Vila Real"], obsEntrega: "Sem entrega em condomínio após 22h" };
const viaCep = (dados) => vi.fn(async () => ({ ok: true, json: async () => dados }));

describe("regras de entrega da loja", () => {
  it("normaliza textos e valores", () => {
    expect(normalizarTexto("  Jardim  São Paulo ")).toBe("jardim sao paulo");
    expect(moedaParaNumero("R$ 1.234,50")).toBe(1234.5);
    expect(moedaParaNumero(8)).toBe(8);
    expect(areasDaLoja({ areaAtendimento: "Centro, Vila Real" })).toEqual(["Centro", "Vila Real"]);
  });
  it("monta o texto das regras para a IA", () => {
    const r = regrasEntrega(cfg);
    expect(r).toMatchObject({ entrega: true, taxa: 8, tempoMin: 40, minimo: 25 });
    const t = textoRegrasEntrega(cfg);
    expect(t).toContain("Taxa de entrega: R$");
    expect(t).toContain("Jardim São Paulo");
    expect(textoRegrasEntrega({ entrega: false })).toContain("não faz entrega");
  });
  it("bairro atendido sem acento/maiúscula; null sem lista", () => {
    expect(bairroAtendido(cfg.areasAtendimento, { bairro: "JARDIM SAO PAULO" })).toBe(true);
    expect(bairroAtendido(cfg.areasAtendimento, { bairro: "Parque Furquim" })).toBe(false);
    expect(bairroAtendido([], { bairro: "Centro" })).toBeNull();
  });
});

describe("endereço pelo CEP (ViaCEP)", () => {
  it("busca e padroniza", async () => {
    const f = viaCep({ logradouro: "Rua Tenente Nicolau Maffei", bairro: "Centro", localidade: "Presidente Prudente", uf: "SP" });
    expect(await buscarCep("19010-030", { fetchFn: f })).toEqual({ cep: "19010030", rua: "Rua Tenente Nicolau Maffei", bairro: "Centro", cidade: "Presidente Prudente", uf: "SP" });
    expect(f).toHaveBeenCalledWith("https://viacep.com.br/ws/19010030/json/", expect.anything());
    expect(await buscarCep("123", { fetchFn: f })).toBeNull();
    expect(await buscarCep("00000000", { fetchFn: viaCep({ erro: true }) })).toBeNull();
    expect(await buscarCep("19010030", { fetchFn: async () => { throw new Error("rede"); } })).toBeNull();
  });
  it("dentro da área: devolve taxa e endereço padronizado", async () => {
    const f = viaCep({ logradouro: "Rua A", bairro: "Centro", localidade: "Presidente Prudente", uf: "SP" });
    const r = await avaliarEntrega({ cfg, endereco: { cep: "19010030", numero: "100", referencia: "portão azul" }, fetchFn: f });
    expect(r).toMatchObject({ atende: true, cep_valido: true, taxa: 8, tempo_min: 40, pedido_minimo: 25 });
    expect(r.endereco).toMatchObject({ rua: "Rua A", numero: "100", bairro: "Centro", cidade: "Presidente Prudente", uf: "SP", referencia: "portão azul" });
  });
  it("fora da área: recusa com carinho e oferece retirada", async () => {
    const r = await avaliarEntrega({ cfg, endereco: { cep: "19000000", numero: "1" }, fetchFn: viaCep({ logradouro: "Rua B", bairro: "Parque Furquim", localidade: "Presidente Prudente", uf: "SP" }) });
    expect(r.atende).toBe(false);
    expect(r.instrucao).toContain("retirada");
  });
  it("CEP inexistente pede para conferir; endereço sem número pede o que falta", async () => {
    expect((await avaliarEntrega({ cfg, endereco: { cep: "00000000" }, fetchFn: viaCep({ erro: true }) })).instrucao).toContain("conferir o CEP");
    const r = await avaliarEntrega({ cfg, endereco: { rua: "Rua A", bairro: "Centro" }, fetchFn: vi.fn() });
    expect(r.instrucao).toContain("falta número");
  });
  it("loja sem entrega", async () => {
    expect((await avaliarEntrega({ cfg: { entrega: false }, endereco: {} })).atende).toBe(false);
  });
});

describe("Pix copia e cola", () => {
  it("CRC16 do padrão do Banco Central", () => {
    expect(crc16("123456789")).toBe("29B1");
    const corpo = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    expect(crc16(corpo)).toBe("1D3D");
  });
  it("chave conforme o tipo", () => {
    expect(normalizarChavePix("123.456.789-09", "cpf")).toBe("12345678909");
    expect(normalizarChavePix("(18) 99607-5887", "telefone")).toBe("+5518996075887");
    expect(normalizarChavePix("+55 18 99607-5887", "telefone")).toBe("+5518996075887");
    expect(normalizarChavePix("Loja@Exemplo.com", "email")).toBe("loja@exemplo.com");
    expect(normalizarChavePix("12.345.678/0001-90", "cnpj")).toBe("12345678000190");
    expect(normalizarChavePix("123", "cpf")).toBe("");
    expect(normalizarChavePix("abc", "aleatoria")).toBe("");
  });
  it("gera o código com valor, nome, cidade, txid e CRC válido", () => {
    const c = gerarPixCopiaECola({ chave: "(18) 99607-5887", tipo: "telefone", nome: "Burger Station Ação", cidade: "Presidente Prudente", valor: 64.8, txid: "PP-PED-1048" });
    expect(c.startsWith("000201")).toBe(true);
    expect(c).toContain("0014br.gov.bcb.pix0114+5518996075887");
    expect(c).toContain("540564.80");
    expect(c).toContain("5919BURGER STATION ACAO");
    expect(c).toContain("6015PRESIDENTE PRUD");
    expect(c).toContain("62130509PPPED1048");
    expect(crc16(c.slice(0, -4))).toBe(c.slice(-4));
    expect(gerarPixCopiaECola({ chave: "", tipo: "cpf", valor: 10 })).toBe("");
    expect(gerarPixCopiaECola({ chave: "12345678909", tipo: "cpf", valor: 0 })).toBe("");
  });
  it("mensagem gentil que acompanha o código", () => {
    const t = textoPix({ nome: "Maria", valor: 64.8, pedido: "PED-1048" });
    expect(t).toContain("*PED-1048*");
    expect(t).toContain("R$");
    expect(t).toContain("comprovante");
  });
});

describe("link elegante", () => {
  it("frase-convite e o endereço sozinho na última linha", () => {
    const t = convitePagina("https://x/cardapio?e=B");
    expect(t).toBe("🛒 *Faça seu pedido pela nossa página* — com fotos, preços e promoções:\nhttps://x/cardapio?e=B");
    const b = boasVindasRobo({ loja: { nome: "B" }, link: "https://x/cardapio?e=B", mostrarLink: true, agora: new Date("2026-11-30T15:00:00Z") });
    expect(b).toContain("*Faça seu pedido pela nossa página*");
  });
});
