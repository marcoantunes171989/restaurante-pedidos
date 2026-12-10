import { describe, it, expect } from "vitest";
import {
  lerNota, textoPesquisa, textoAgradecimento, textoAgradecimentoComentario, efeitoDaNota, podeEnviarPesquisa, validarPesquisa, MENSAGEM_PADRAO,
} from "../../supabase/functions/whatsapp-evolution/pesquisa.js";

describe("lerNota", () => {
  it.each([["5", 5], ["1", 1], [" 4 ", 4], ["nota 3", 3], ["Nota 5!", 5], ["4 estrelas", 4], ["5 estrela", 5], ["3/5", 3], ["cinco", 5], ["quatro", 4], ["⭐⭐⭐⭐", 4], ["⭐", 1], ["5 pontos", 5]])(
    "'%s' → %i", (t, n) => expect(lerNota(t)).toBe(n));
  it.each(["0", "6", "10", "2 hambúrgueres", "quero 2", "oi", "", null, undefined, "5 reais de troco", "⭐⭐⭐⭐⭐⭐", "muito bom, nota 5 pra vocês, recomendo demais", "1234"])(
    "'%s' → não é nota", (t) => expect(lerNota(t)).toBeNull());
});

describe("textos", () => {
  it("pesquisa usa nome, pedido e loja; padrão quando vazio", () => {
    const t = textoPesquisa({ nome: "Ana", pedido: "#42", loja: "Burger" });
    expect(t).toContain("Oi, Ana!");
    expect(t).toContain("#42");
    expect(t).toContain("*1 a 5*");
    expect(t).toContain("Burger");
    expect(textoPesquisa({ pedido: "#1", loja: "X", modelo: "Nota o {pedido}{nome}?" })).toBe("Nota o #1?");
    expect(MENSAGEM_PADRAO).toMatch(/\{pedido\}/);
  });
  it("agradecimento por nota: 5 leva o link; 4 agradece; baixa pede o motivo", () => {
    expect(textoAgradecimento(5, { nome: "Ana", link: "https://g.page/r/x" })).toContain("https://g.page/r/x");
    expect(textoAgradecimento(5, {})).not.toContain("http");
    expect(textoAgradecimento(4, { link: "https://x.com" })).not.toContain("http");
    expect(textoAgradecimento(2, { nome: "Ana" })).toMatch(/O que aconteceu\?/);
    expect(textoAgradecimentoComentario("Ana")).toContain("Ana");
  });
});

describe("efeito da nota e envio", () => {
  it("1-3 chama a equipe e pede comentário; só 1-2 vira reclamação", () => {
    expect(efeitoDaNota(5)).toEqual({ pedirComentario: false, chamarEquipe: false, motivoReclamacao: false });
    expect(efeitoDaNota(4).chamarEquipe).toBe(false);
    expect(efeitoDaNota(3)).toEqual({ pedirComentario: true, chamarEquipe: true, motivoReclamacao: false });
    expect(efeitoDaNota(1).motivoReclamacao).toBe(true);
  });
  it("não envia para 'não contatar' (cancela) nem fora do horário (espera)", () => {
    expect(podeEnviarPesquisa({})).toEqual({ enviar: true });
    expect(podeEnviarPesquisa({ naoContatar: true })).toMatchObject({ enviar: false, acao: "cancelar" });
    expect(podeEnviarPesquisa({ aberto: false })).toMatchObject({ enviar: false, acao: "esperar" });
  });
});

describe("validarPesquisa", () => {
  it("campos válidos", () => {
    expect(validarPesquisa({ ativa: true, atraso_min: 60, mensagem: "  oi ", link: " https://g.page/r/abc " }).campos)
      .toEqual({ pesquisa_ativa: true, pesquisa_atraso_min: 60, pesquisa_mensagem: "oi", pesquisa_link_avaliacao: "https://g.page/r/abc" });
    expect(validarPesquisa({ mensagem: "", link: "" }).campos).toEqual({ pesquisa_mensagem: null, pesquisa_link_avaliacao: null });
  });
  it("recusa espera fora das opções, link sem https e payload vazio", () => {
    expect(validarPesquisa({ atraso_min: 7 }).erro).toMatch(/Tempo/);
    expect(validarPesquisa({ link: "http://x.com" }).erro).toMatch(/https/);
    expect(validarPesquisa({ link: "javascript:alert(1)" }).erro).toMatch(/https/);
    expect(validarPesquisa({}).erro).toMatch(/Nada/);
  });
});
