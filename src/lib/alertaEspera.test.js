import { describe, expect, it } from "vitest";
import { esperaEmMinutos, foraDaMeta, contarConversasForaDaMeta, textoEspera } from "./alertaEspera";

const agora = new Date("2026-12-10T15:00:00Z");
const min = (n) => new Date(agora.getTime() - n * 60000).toISOString();
const c = (o = {}) => ({ id: 1, telefone: "5518999990001", ultima_direcao: "entrada", ultima_msg_em: min(20), ...o });

describe("esperaEmMinutos / foraDaMeta", () => {
  it("só espera quem mandou a última mensagem e não está resolvido", () => {
    expect(esperaEmMinutos(c(), agora)).toBe(20);
    expect(esperaEmMinutos(c({ ultima_direcao: "saida" }), agora)).toBeNull();
    expect(esperaEmMinutos(c({ status_atendimento: "resolvida" }), agora)).toBeNull();
    expect(esperaEmMinutos(c({ ultima_msg_em: null }), agora)).toBeNull();
    expect(esperaEmMinutos(null, agora)).toBeNull();
  });
  it("passa da meta só acima do limite (e com meta definida)", () => {
    expect(foraDaMeta(c(), 10, agora)).toBe(true);
    expect(foraDaMeta(c(), 20, agora)).toBe(false); // exatamente na meta ainda está ok
    expect(foraDaMeta(c(), 30, agora)).toBe(false);
    expect(foraDaMeta(c(), null, agora)).toBe(false);
  });
});

describe("contarConversasForaDaMeta", () => {
  const lista = [
    c({ id: 1, ultima_msg_em: min(45) }), c({ id: 2, ultima_msg_em: min(12) }), c({ id: 3, ultima_msg_em: min(3) }),
    c({ id: 4, ultima_msg_em: min(90), status_atendimento: "resolvida" }), c({ id: 5, ultima_msg_em: min(60), telefone: "5518977776666" }),
    c({ id: 6, ultima_direcao: "saida", ultima_msg_em: min(120) }),
  ];
  it("conta quem passou da meta, a mais antiga e ignora resolvidas, respondidas e o número da loja", () => {
    expect(contarConversasForaDaMeta(lista, 10, agora, "+55 (18) 97777-6666")).toEqual({ qtd: 2, maisAntigaMin: 45, sla: 10 });
    expect(contarConversasForaDaMeta(lista, 10, agora, "")).toMatchObject({ qtd: 3, maisAntigaMin: 60 });
    expect(contarConversasForaDaMeta(lista, 60, agora, "")).toMatchObject({ qtd: 0 });
    expect(contarConversasForaDaMeta(undefined, 10, agora)).toEqual({ qtd: 0, maisAntigaMin: 0, sla: 10 });
  });
  it("formata a espera", () => {
    expect(textoEspera(0.2)).toBe("1 min");
    expect(textoEspera(47)).toBe("47 min");
    expect(textoEspera(125)).toBe("2 h 5 min");
    expect(textoEspera(120)).toBe("2 h");
    expect(textoEspera(null)).toBe("");
  });
});
