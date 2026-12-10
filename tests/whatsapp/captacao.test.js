import { describe, it, expect } from "vitest";
import {
  classificarRespostaLead, efeitoDaResposta, textoApresentacao, linkCaptacao, APRESENTACAO_PADRAO,
  textoInteresse, textoSemInteresse, textoDepois, textoDuvida,
} from "../../supabase/functions/whatsapp-evolution/captacao.js";

describe("classificarRespostaLead", () => {
  it.each(["sim", "Sim!", "quero", "tenho interesse", "quero conhecer", "como funciona?", "quanto custa", "qual o valor?", "me mostra", "pode ser", "quero uma demonstração", "tem teste grátis?"])(
    "'%s' → interesse", (t) => expect(classificarRespostaLead(t)).toBe("interesse"));
  it.each(["não", "Não tenho interesse", "sem interesse", "não quero, obrigado", "já tenho sistema", "não preciso", "não me interessa"])(
    "'%s' → sem_interesse", (t) => expect(classificarRespostaLead(t)).toBe("sem_interesse"));
  it.each(["depois", "me chama mais tarde", "semana que vem", "agora não", "volta a falar amanhã"])(
    "'%s' → depois", (t) => expect(classificarRespostaLead(t)).toBe("depois"));
  it.each(["vocês emitem nota fiscal de serviço?", "meu restaurante é em outra cidade", "quem é você?"])(
    "'%s' → dúvida (vai para a equipe)", (t) => expect(classificarRespostaLead(t)).toBe("duvida"));
  it("recusa vence interesse; vazio é vazio", () => {
    expect(classificarRespostaLead("não tenho interesse em saber como funciona")).toBe("sem_interesse");
    expect(classificarRespostaLead("   ")).toBe("vazio");
  });
});

describe("efeitoDaResposta", () => {
  const agora = new Date("2026-12-10T12:00:00Z");
  it("interesse chama a equipe; recusa bloqueia; depois agenda retorno em 3 dias", () => {
    expect(efeitoDaResposta("interesse", agora)).toMatchObject({ etapa: "interessado", nao_contatar: false });
    expect(efeitoDaResposta("interesse", agora).equipe).toMatch(/demonstração/);
    expect(efeitoDaResposta("sem_interesse", agora)).toMatchObject({ etapa: "sem_interesse", nao_contatar: true, equipe: null });
    expect(efeitoDaResposta("depois", agora)).toMatchObject({ etapa: "aguardando_retorno", proximo_contato_em: "2026-12-13T12:00:00.000Z" });
    expect(efeitoDaResposta("duvida", agora)).toMatchObject({ etapa: "apresentacao" });
    expect(efeitoDaResposta("vazio", agora)).toBeNull();
  });
});

describe("textos e link", () => {
  it("apresentação usa o nome, o texto da loja e termina oferecendo PARAR", () => {
    expect(textoApresentacao("Ana")).toContain("Oi, Ana!");
    expect(textoApresentacao("")).toContain("Oi!");
    expect(APRESENTACAO_PADRAO).toMatch(/PARAR/);
    expect(textoApresentacao("Ana", "Olá{nome}! Conheça o Pedido Prime.")).toBe("Olá, Ana! Conheça o Pedido Prime.");
  });
  it("respostas automáticas são curtas e educadas", () => {
    for (const f of [textoInteresse, textoSemInteresse, textoDepois, textoDuvida]) {
      expect(f("Ana").length).toBeLessThan(400);
      expect(f("Ana")).toContain("Ana");
    }
    expect(textoSemInteresse()).toMatch(/não vamos te incomodar/i);
  });
  it("linkCaptacao gera wa.me com a mensagem e ignora número inválido", () => {
    expect(linkCaptacao("+55 (18) 97777-6666")).toBe("https://wa.me/5518977776666?text=Ol%C3%A1!%20Quero%20conhecer%20o%20Pedido%20Prime.");
    expect(linkCaptacao("123")).toBe("");
  });
});
