import { describe, expect, it } from "vitest";
import { buscarCotacaoDolar, cotacaoPrecisaAtualizar } from "./cotacao";

const resposta = (corpo, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(corpo) });
const agora = new Date("2026-12-15T15:00:00Z");

describe("buscarCotacaoDolar", () => {
  it("usa o PTAX do Banco Central quando responde", async () => {
    const urls = [];
    const r = await buscarCotacaoDolar({
      agora,
      fetchFn: (u) => { urls.push(u); return resposta({ value: [{ cotacaoVenda: 5.7868 }] }); },
    });
    expect(r).toEqual({ valor: 5.7868, fonte: "Banco Central (PTAX)" });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("olinda.bcb.gov.br");
    expect(urls[0]).toContain("12-15-2026");
  });

  it("cai para a AwesomeAPI quando o Banco Central falha", async () => {
    const r = await buscarCotacaoDolar({
      agora,
      fetchFn: (u) => (u.includes("bcb") ? Promise.reject(new Error("rede")) : resposta({ USDBRL: { bid: "5.7902" } })),
    });
    expect(r).toEqual({ valor: 5.7902, fonte: "AwesomeAPI" });
  });

  it("ignora valor absurdo e vazio", async () => {
    const r = await buscarCotacaoDolar({
      agora,
      fetchFn: (u) => (u.includes("bcb") ? resposta({ value: [] }) : resposta({ USDBRL: { bid: "0" } })),
    });
    expect(r).toBeNull();
  });

  it("devolve null quando nenhuma fonte responde", async () => {
    const r = await buscarCotacaoDolar({ agora, fetchFn: () => resposta({}, false) });
    expect(r).toBeNull();
  });
});

describe("cotacaoPrecisaAtualizar", () => {
  const com = (extra) => [{ chave: "usd_brl", entrada: 5.5, ...extra }];
  it("pede atualização quando não há cotação", () => {
    expect(cotacaoPrecisaAtualizar([], agora)).toBe(true);
    expect(cotacaoPrecisaAtualizar(com({ entrada: null }), agora)).toBe(true);
  });
  it("pede quando não há data ou passou de 12 horas", () => {
    expect(cotacaoPrecisaAtualizar(com({}), agora)).toBe(true);
    expect(cotacaoPrecisaAtualizar(com({ atualizado_em: "2026-12-15T02:00:00Z" }), agora)).toBe(true);
  });
  it("não pede quando está recente", () => {
    expect(cotacaoPrecisaAtualizar(com({ atualizado_em: "2026-12-15T10:00:00Z" }), agora)).toBe(false);
  });
});
