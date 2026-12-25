import { describe, expect, it } from "vitest";
import { COLUNAS, colunaDoEstado, ehFixo, lerLista, limparTelefone, linkWhatsApp, mensagemPronta, primeiraMensagem } from "./funilVendas";
import { ESTADOS } from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";

describe("funil de vendas", () => {
  it("toda situação do agente cai em uma coluna só (inclusive sem interesse)", () => {
    for (const { id } of ESTADOS) {
      const n = COLUNAS.filter((c) => c.estados.includes(id)).length;
      expect([id, n]).toEqual([id, 1]);
    }
    expect(colunaDoEstado("contatado")).toBe("contatado");
  });
  it("a 1ª mensagem é própria de cada cliente, trata pelo nome, pergunta algo e sempre dá saída", () => {
    const m = primeiraMensagem({ estabelecimento: "PIZZARIA EXEMPLO LTDA", segmento: "Pizzaria", telefone: "18999990001", destaque: "Vi que vocês têm 45 sabores." });
    expect(m).toMatch(/^Oi, pessoal da Pizzaria Exemplo, tudo bem\?/);
    expect(m).toContain("Vi que vocês têm 45 sabores. ");
    expect(m).not.toContain("Guararapes");
    const ana = primeiraMensagem({ nome: "Ana Paula", estabelecimento: "Bar X", telefone: "18999990002" });
    expect(ana).toMatch(/^Oi, Ana, tudo bem\?/);
    expect(ana).toContain("aí no Bar X");
    const textos = new Set();
    for (let i = 0; i < 40; i += 1) {
      const t = primeiraMensagem({ estabelecimento: "Lanchonete Y", segmento: "lanchonete", telefone: `189999900${10 + i}` });
      expect(t.length).toBeLessThanOrEqual(320); expect(t).toContain("assistente virtual");
      expect(t).toContain("Marco Antônio"); expect(t).toContain("não escrevo mais"); expect(t).not.toMatch(/undefined|\{/);
      textos.add(t);
    }
    expect(textos.size).toBeGreaterThan(8);
    const l = { estabelecimento: "Lanchonete Y", segmento: "lanchonete", telefone: "18999990010" };
    expect(primeiraMensagem(l)).toBe(primeiraMensagem(l));
    expect(primeiraMensagem(l, 1)).not.toBe(primeiraMensagem(l));
  });
  it("troca só o modelo automático antigo; texto escrito à mão fica", () => {
    const l = { estabelecimento: "Bar X", telefone: "18999990002" };
    expect(mensagemPronta({ ...l, mensagem_inicial: "Olá! Sou o Marco Antônio, consultor de automação comercial de Guararapes. Posso..." })).toBe(primeiraMensagem(l));
    expect(mensagemPronta({ ...l, mensagem_inicial: "Meu texto" })).toBe("Meu texto");
    const atual = primeiraMensagem(l);
    expect(atual).toContain("assistente virtual");
    expect(mensagemPronta({ ...l, mensagem_inicial: "Oi! Aqui é o Marco Antônio, do Pedido Prime. Nosso sistema atende no WhatsApp com IA, anota o pedido, manda para a cozinha e já registra no caixa." })).toBe(atual);
  });
  it("lê lista com e sem cabeçalho, avisa erro e repetido", () => {
    const r = lerLista("Pizzaria A; (18) 99999-0001; Araçatuba; Pizzaria; fazem entrega\nBar B; +55 18 99999-0002\nSem telefone; 123\nOutra; 18999990001");
    expect(r.itens.map((i) => i.telefone)).toEqual(["18999990001", "18999990002"]);
    expect(r.erros).toHaveLength(2);
    const c = lerLista("\uFEFFdata_proposta;estabelecimento;segmento;cidade;telefone\n;Lanches C;lanchonete;Birigui;5518999990003\n");
    expect(c.itens[0]).toMatchObject({ estabelecimento: "Lanches C", cidade: "Birigui", segmento: "lanchonete", telefone: "18999990003" });
  });
  it("telefone e link", () => {
    expect(limparTelefone("+55 (18) 3406-3267")).toBe("1834063267");
    expect(ehFixo("1834063267")).toBe(true);
    expect(ehFixo("18999990001")).toBe(false);
    expect(linkWhatsApp("18999990001", "Olá, tudo?")).toBe("https://wa.me/5518999990001?text=Ol%C3%A1%2C%20tudo%3F");
  });
});

describe("separação das conversas", () => {
  it("tira do Atendimento só quem foi iniciado e não está em demonstração", async () => {
    const { idsDoFunil, conversaDoCliente } = await import("./funilVendas");
    const c = [{ id: 1, telefone: "551899990001", ultima_msg_em: "1" }, { id: 2, jid: "9@lid", telefone: null, ultima_msg_em: "2" }, { id: 3, telefone: "5518999990003" }, { id: 4, telefone: "5518999990004" }, { id: 5, telefone: null, jid: "x@lid" }];
    const agora = new Date("2026-12-24T12:00:00Z");
    const leads = [
      { estado: "contatado", telefone: "18999990001", perfil: { jid: "9@lid" } }, { estado: "para_contatar", telefone: "18999990003" },
      { estado: "horario", telefone: "18999990004", perfil: { demo_ate: "2026-12-24T12:30:00Z" } },
    ];
    expect([...idsDoFunil(leads, c, agora)]).toEqual([1, 2]);
    expect(conversaDoCliente(leads[0], c).id).toBe(2);
  });
});
