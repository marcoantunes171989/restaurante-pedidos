import { describe, expect, it } from "vitest";
import { COLUNAS, colunaDoEstado, ehFixo, lerLista, limparTelefone, linkWhatsApp, primeiraMensagem } from "./funilVendas";
import { ESTADOS } from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";

describe("funil de vendas", () => {
  it("toda situação do agente cai em uma coluna só (menos sem interesse)", () => {
    for (const { id } of ESTADOS) {
      const n = COLUNAS.filter((c) => c.estados.includes(id)).length;
      expect([id, n]).toEqual([id, id === "encerrado" ? 0 : 1]);
    }
    expect(colunaDoEstado("contatado")).toBe("contatado");
  });
  it("a 1ª mensagem usa o fato do negócio, a cidade certa e sempre dá saída", () => {
    const m = primeiraMensagem({ estabelecimento: "Pizzaria Exemplo", cidade: "Guararapes", segmento: "Pizzaria", destaque: "Vi que vocês têm 45 sabores." });
    expect(m).toContain("aqui de Guararapes. Vi que vocês têm 45 sabores. No Pedido Prime, um atendente com IA");
    expect(m).toContain("não escrevo mais");
    const fora = primeiraMensagem({ nome: "Ana", estabelecimento: "Bar X", cidade: "Araçatuba" });
    expect(fora).toMatch(/^Olá, Ana! Sou o Marco Antônio, consultor de automação comercial de Guararapes\./);
    expect(fora).not.toContain("Vi que");
    expect(fora).toContain("QR Code");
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
