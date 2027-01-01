import { describe, expect, it } from "vitest";
import { montarContexto, novaMensagem, periodoDaPergunta } from "./contexto.js";
import { montarIdeias } from "./ideias.js";
import { PERGUNTAS, TEMAS, identificarPergunta, interpretar, naoEntendida, responder } from "./motor.js";

const AGORA = new Date(2026, 10, 26, 20, 0); // quinta
const em = (mes, dia, hora = 12) => new Date(2026, mes, dia, hora).toISOString();
const pedido = (extra) => ({
  id: "PED-100001", status: "delivered", paymentStatus: "paid", table: "Mesa 03", command: "C3",
  customer: null, createdAtISO: em(10, 26), items: [{ name: "Burger Bacon", price: 30, quantity: 1 }], ...extra,
});
const products = [
  { name: "Burger Bacon", category: "Lanches", price: 30, cost: 12, controlaEstoque: true, estoque: 2, estoqueMinimo: 5, active: true },
  { name: "Suco de Laranja", category: "Bebidas", price: 10, cost: null, controlaEstoque: false, active: true },
];
const orders = [
  pedido({}),
  pedido({ id: "PED-100002", paymentStatus: "requested", createdAtISO: em(10, 24) }),
  pedido({ id: "PED-100003", status: "cancelled", cancelReason: "Desistência" }),
  pedido({ id: "PED-100004", customer: "Marina Alves", clienteTelefone: "18999990001", createdAtISO: em(8, 10) }),
];
const contexto = (pergunta = "", extra = {}) => montarContexto({ orders, products, pesquisas: [], agora: AGORA, mensagem: novaMensagem(pergunta, "7", AGORA), ...extra });
const ctx = contexto();

describe("motor do Copiloto", () => {
  it("reconhece o assunto da pergunta, com ou sem acento", () => {
    expect(identificarPergunta("Há contas para receber?")).toBe("pendencias");
    expect(identificarPergunta("o que preciso repor no estoque")).toBe("estoque");
    expect(identificarPergunta("Qual o horário de pico?")).toBe("horario");
    expect(identificarPergunta("quanto faturei")).toBe("vendas");
    expect(identificarPergunta("blablabla")).toBeNull();
  });

  it("toda pergunta pronta tem resposta própria, com e sem dados, e leva a outras perguntas", () => {
    const vazio = contexto("", { orders: [], products: [] });
    Object.entries(PERGUNTAS).forEach(([id, texto]) => {
      expect(identificarPergunta(texto)).toBe(id);
      [ctx, vazio].forEach((c) => {
        const r = interpretar(texto, c);
        expect(r.id).toBe(id);
        expect(r.titulo.length).toBeGreaterThan(8);
        expect(r.texto.length).toBeGreaterThan(8);
        expect(r.seguir).toHaveLength(3);
        expect(r.seguir.every((s) => PERGUNTAS[s] && s !== id)).toBe(true);
      });
    });
    expect(TEMAS.flatMap((t) => t.perguntas).every((id) => PERGUNTAS[id])).toBe(true);
    expect(naoEntendida().seguir.every((id) => PERGUNTAS[id])).toBe(true);
  });

  it("responde com os números da loja", () => {
    expect(responder("vendas", ctx).titulo).toContain("R$ 33,00"); // 30 + 10% de serviço
    const pendencias = responder("pendencias", ctx);
    expect(pendencias.titulo).toContain("1 pedido sem pagamento");
    expect(pendencias.linhas[0].extra).toBe("pediu a conta");
    expect(responder("estoque", ctx).linhas[0]).toEqual({ nome: "Burger Bacon", extra: "mínimo 5", valor: "2 no estoque" });
    expect(responder("clientes", ctx).pessoas).toEqual([expect.objectContaining({ nome: "Marina Alves", telefone: "18999990001", dias: 77 })]);
    expect(responder("cancelamentos", ctx).titulo).toBe("1 pedido cancelado");
    expect(responder("horario", ctx).titulo).toBe("Seu horário mais forte é das 12h às 13h");
    expect(responder("parados", ctx).linhas.map((l) => l.nome)).toEqual(["Suco de Laranja"]);
  });

  it("compara com o período anterior, com a data dos dois", () => {
    const lista = [...orders, pedido({ id: "PED-9", createdAtISO: em(10, 16), items: [{ name: "Burger Bacon", price: 30, quantity: 2 }] })];
    const r = responder("vendas", contexto("", { orders: lista }));
    expect(r.titulo).toBe("Você vendeu R$ 33,00, 50,0% a menos");
    expect(r.barras.map((b) => b.nome)).toEqual(["20/11 a 26/11", "13/11 a 19/11"]);
  });

  it("busca produto, pedido, mesa e cliente da loja", () => {
    expect(interpretar("quanto vendeu o burger?", ctx).titulo).toBe("Burger Bacon vendeu R$ 30,00");
    expect(interpretar("cupom 100002", ctx).titulo).toBe("Pedido PED-100002");
    expect(interpretar("mesa 3", ctx).titulo).toContain("Mesa 3");
    expect(interpretar("Marina", ctx).titulo).toContain("Marina Alves já gastou");
    expect(interpretar("previsão do tempo", ctx)).toBeNull();
    expect(naoEntendida().semResposta).toBe(true);
  });

  it("entende abreviação e ignora nome genérico de cliente", () => {
    expect(interpretar("refrigerante", contexto("", { products: [{ name: "Refri Lata", price: 7, active: true }] })).titulo).toContain("Refri Lata");
    const generico = contexto("", { orders: [pedido({ customer: "Cliente", createdAtISO: em(8, 10) })] });
    expect(responder("clientes", generico).titulo).toBe("Ainda não há cliente identificado");
  });
});

describe("datas da pergunta", () => {
  it("lê o período escrito na pergunta; sem ele, vale o da tela", () => {
    expect(periodoDaPergunta("quanto vendi ontem?", AGORA)).toEqual({ periodo: "ontem" });
    expect(periodoDaPergunta("vendas dos últimos 7 dias", AGORA)).toEqual({ periodo: "7" });
    expect(periodoDaPergunta("quanto vendi no sábado?", AGORA)).toEqual({ periodo: "periodo", ini: "2026-11-21", fim: "2026-11-21" });
    expect(periodoDaPergunta("quanto vendi na quinta?", AGORA).ini).toBe("2026-11-19"); // hoje é quinta: vale a passada
    expect(periodoDaPergunta("quem mais vendeu", AGORA)).toBeNull();
    expect(novaMensagem("o que mais vendeu?", "30", AGORA)).toMatchObject({ periodo: "30", de: "2026-10-28", ate: "2026-11-26" });
  });

  it("conversa aberta em outro dia responde sobre as mesmas datas", () => {
    const mensagem = novaMensagem("quanto vendi hoje?", "30", AGORA);
    const depois = montarContexto({ orders, products, mensagem, agora: new Date(2026, 11, 5, 9) });
    expect(depois.quando).toBe("em 26/11");
    expect(interpretar(mensagem.pergunta, depois).titulo).toContain("R$ 33,00");
  });
});

describe("ideias para vender mais", () => {
  const dia = (n, hora = 12) => new Date(2026, 10, 26 - n, hora).toISOString();
  const umMes = Array.from({ length: 40 }, (_, n) => pedido({ id: `P${n}`, createdAtISO: dia(n), items: [{ name: "Burger Bacon", price: 30, quantity: new Date(dia(n)).getDay() === 1 ? 1 : 4 }] }));

  it("aponta o dia fraco, quem sumiu e o produto de pouco lucro", () => {
    const caro = [{ ...products[0], cost: 27 }, products[1]];
    const ideias = montarIdeias({ orders: [...umMes, orders[3]], products: caro, agora: AGORA });
    expect(ideias.map((i) => i.id)).toEqual(["dia", "clientes", "margem"]);
    expect(ideias[0].titulo).toBe("Segunda vende 75% menos que os outros dias");
    expect(ideias[2]).toMatchObject({ titulo: "Burger Bacon dá pouco lucro", detalhe: "De cada R$ 30,00, sobram R$ 3,00" });
  });

  it("loja sem venda ou recém-aberta não recebe ideia inventada", () => {
    expect(montarIdeias({ orders: [], products: [], agora: AGORA })).toEqual([]);
    expect(montarIdeias({ orders: umMes.slice(0, 10), products: [products[0]], agora: AGORA })).toEqual([]);
  });
});
