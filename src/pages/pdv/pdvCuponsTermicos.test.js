import { describe, expect, it } from "vitest";
import {
  agruparItensPorSetor,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlCupomClienteSimplificado,
  htmlPreConta,
  linhasModificadores,
  montarCtxConta,
  setorDoItemCupom,
} from "./pdvCuponsTermicos";

describe("pdvCuponsTermicos", () => {
  const setores = [
    { id: 1, nome: "Cozinha", ativo: true },
    { id: 2, nome: "Bar", ativo: true },
  ];
  const products = [
    { id: 10, name: "X-Burger", setorId: 1 },
    { id: 11, name: "Suco", setorId: 2 },
    { id: 12, name: "Brownie", category: "Sobremesas" },
  ];

  it("resolve setor pelo vínculo do produto", () => {
    expect(setorDoItemCupom({ name: "X-Burger" }, products, setores)).toBe("Cozinha");
    expect(setorDoItemCupom({ name: "Suco" }, products, setores)).toBe("Bar");
  });

  it("usa heurística de categoria quando não há setor", () => {
    expect(setorDoItemCupom({ name: "Brownie" }, products, setores)).toBe("Sobremesa");
  });

  it("prioriza setor do produto e cai no setor da categoria cadastrada", () => {
    const cats = [{ id: 5, nome: "Bebidas", setorId: 2 }];
    const prods = [
      { id: 1, name: "Água", category: "Bebidas", categoriaId: 5 },
      { id: 2, name: "Chopp", setorId: 1, category: "Bebidas", categoriaId: 5 },
    ];
    expect(setorDoItemCupom({ name: "Água" }, prods, setores, cats)).toBe("Bar");
    expect(setorDoItemCupom({ name: "Chopp" }, prods, setores, cats)).toBe("Cozinha");
  });

  it("agrupa itens por setor na ordem de cadastro", () => {
    const grupos = agruparItensPorSetor(
      [
        { name: "Suco", quantity: 1 },
        { name: "X-Burger", quantity: 2 },
        { name: "Brownie", quantity: 1 },
      ],
      products,
      setores,
    );
    expect(grupos.map((g) => g.setor)).toEqual(["Cozinha", "Bar", "Sobremesa"]);
    expect(grupos[0].itens).toHaveLength(1);
    expect(grupos[0].itens[0].name).toBe("X-Burger");
  });

  it("formata modificadores com + e -", () => {
    const mods = linhasModificadores({
      extraIngredients: ["Bacon"],
      removedIngredients: ["Cebola"],
      observation: "Bem passado",
    });
    expect(mods).toEqual(["+ Bacon", "- Sem Cebola", "Obs: Bem passado"]);
  });

  it("cupom simplificado traz marca e desconto de cupom", () => {
    const html = htmlCupomClienteSimplificado({
      lojaInfo: { nome: "Burger Station", documento: "12345678000199" },
      pedidoNumero: "1024",
      itens: [{ name: "Burger", quantity: 1, price: 34.9 }],
      subtotal: 34.9,
      desconto: 3.49,
      cupomCodigo: "PRIME10",
      total: 31.41,
      formaPagamento: "PIX",
    });
    expect(html).toMatch(/PEDIDO PRIME/);
    expect(html).toMatch(/CUPOM DO CLIENTE/);
    expect(html).toMatch(/PRIME10/);
    expect(html).toMatch(/NÃO FISCAL/i);
  });

  it("cupom simplificado mostra a mesa quando informada; sem mesa (delivery/balcão), não mostra a linha", () => {
    const base = { lojaInfo: { nome: "Burger Station" }, pedidoNumero: "1024", itens: [{ name: "Burger", quantity: 1, price: 34.9 }], subtotal: 34.9, total: 34.9 };
    expect(htmlCupomClienteSimplificado({ ...base, mesa: "Mesa 07" })).toContain("<span>Mesa</span><span class=\"b\">Mesa 07</span>");
    expect(htmlCupomClienteSimplificado(base)).not.toContain("<span>Mesa</span>");
  });

  it("comprovante de entrega imprime o endereço (escapado); o de retirada, não", () => {
    const ctx = { lojaInfo: { nome: "Burger Station" }, pedidoNumero: "7351", endereco: "Avenida Paulista, 1000 · <b>Bela Vista</b>", itens: [] };
    const entrega = htmlComprovanteEntregaRetirada({ ...ctx, tipo: "entrega" });
    expect(entrega).toMatch(/COMPROVANTE DE ENTREGA/);
    expect(entrega).toContain("Endereço");
    expect(entrega).toContain("Avenida Paulista, 1000 · &lt;b&gt;Bela Vista&lt;/b&gt;");
    expect(htmlComprovanteEntregaRetirada({ ...ctx, tipo: "retirada" })).not.toContain("Avenida Paulista");
    expect(htmlComprovanteEntregaRetirada({ ...ctx, tipo: "entrega", endereco: "" })).not.toContain("Endereço");
  });

  it("comprovante completo lista pagamentos e controle interno", () => {
    const html = htmlComprovanteCompletoPagamento({
      lojaInfo: { nome: "Burger Station" },
      mesa: "Mesa 07",
      comanda: "CMD-1",
      itens: [{ name: "Burger", quantity: 2, price: 34.9 }],
      subtotal: 69.8,
      total: 69.8,
      pagamentos: [{ forma: "PIX", valor: 69.8 }],
      pagamentoId: "PAG-123",
      operador: "Ana",
    });
    expect(html).toMatch(/COMPROVANTE COMPLETO/);
    expect(html).toMatch(/PIX/);
    expect(html).toMatch(/CONTROLE INTERNO/);
    expect(html).toMatch(/PAG-123/);
  });

  // Mockup do usuário (04/12/2026): itens por comanda (com cliente/"Sem
  // identificação"), itens compartilhados da mesa, divisão sugerida por
  // comanda e por pessoa, e CPF do cliente mascarado no papel.
  describe("pré-conta (mockup 04/12/2026)", () => {
    const pedidos = [
      { id: "P1", command: "101", customer: "Maria Fernandes", createdAtISO: "2026-12-04T19:42:00Z", garcom: "Carlos", items: [{ name: "Burger Bacon Duplo", quantity: 2, price: 38.9 }] },
      { id: "P2", command: "102", items: [{ name: "Pizza Média Calabresa", quantity: 1, price: 54.9 }] },
      { id: "P3", items: [{ name: "Porção Batata Rústica", quantity: 1, price: 32 }] }, // sem comanda → itens da mesa
    ];
    const conta = { mesa: "Mesa 12", aberturaISO: "2026-12-04T19:42:00Z" };
    function ctxBase(extra = {}) {
      return montarCtxConta({
        lojaInfo: { nome: "Burger Station" },
        conta,
        pedidos,
        currentUser: { name: "Ana Souza" },
        pessoas: 4,
        garcom: "Carlos",
        cpfCliente: "52998224725",
        financeiros: {
          subtotal: 2 * 38.9 + 54.9 + 32,
          desconto: 10,
          cupomCodigo: "PRIME10",
          acrescimo: 0,
          taxaServico: 15,
          taxaServicoPct: 10,
          total: 2 * 38.9 + 54.9 + 32 - 10 + 15,
        },
        ...extra,
      });
    }

    it("agrupa por comanda, com o nome do cliente ou 'Sem identificação'", () => {
      const html = htmlPreConta(ctxBase());
      expect(html).toContain("COMANDA 101");
      expect(html).toContain("MARIA FERNANDES");
      expect(html).toContain("COMANDA 102");
      expect(html).toContain("SEM IDENTIFICAÇÃO");
      expect(html).toContain("ITENS DA MESA");
      expect(html).toContain("COMPARTILHADOS");
      expect(html).toMatch(/Subtotal comanda 101/);
      expect(html).toMatch(/Subtotal itens da mesa/);
    });

    it("mostra o bloco financeiro com os rótulos do mockup", () => {
      const html = htmlPreConta(ctxBase());
      expect(html).toMatch(/VALOR A PAGAR R\$/);
      expect(html).toMatch(/Sem taxa de serviço R\$/);
      expect(html).toContain("PRIME10");
      expect(html).toMatch(/Acréscimo R\$/);
      expect(html).toMatch(/Taxa de serviço 10% \(opcional\)/);
    });

    it("sugere divisão igual por pessoa e por comanda (com fração dos itens da mesa)", () => {
      const html = htmlPreConta(ctxBase());
      expect(html).toMatch(/Igual por 4 pessoas/);
      expect(html).toMatch(/Comanda 101 \+ 1\/2 mesa/);
      expect(html).toMatch(/Comanda 102 \+ 1\/2 mesa/);
    });

    it("mascara o CPF do cliente — nunca mostra o documento inteiro no papel", () => {
      const html = htmlPreConta(ctxBase());
      expect(html).toContain("***.982.247-**");
      expect(html).not.toContain("52998224725");
    });

    it("sem nenhuma comanda (só balcão/mesa direta): lista os itens direto, sem grupos", () => {
      const html = htmlPreConta(montarCtxConta({
        lojaInfo: { nome: "Burger Station" },
        conta: { mesa: "Balcão" },
        pedidos: [{ id: "P9", items: [{ name: "Água", quantity: 1, price: 5 }] }],
        financeiros: { subtotal: 5, total: 5 },
      }));
      expect(html).not.toContain("COMANDA");
      expect(html).not.toContain("ITENS DA MESA");
      expect(html).toContain("Água");
    });
  });
});
