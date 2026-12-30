import { describe, it, expect } from "vitest";
import {
  classificarRespostaLead, textoApresentacao, APRESENTACAO_PADRAO,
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

describe("texto da apresentação", () => {
  it("apresentação usa o nome, o texto da loja e termina oferecendo PARAR", () => {
    expect(textoApresentacao("Ana")).toContain("Oi, Ana!");
    expect(textoApresentacao("")).toContain("Oi!");
    expect(APRESENTACAO_PADRAO).toMatch(/PARAR/);
    expect(textoApresentacao("Ana", "Olá{nome}! Conheça o Pedido Prime.")).toBe("Olá, Ana! Conheça o Pedido Prime.");
  });
});
