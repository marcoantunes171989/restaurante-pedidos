import { describe, expect, it } from "vitest";
import {
  agruparItensPorSetor,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlComprovanteConvenio,
  htmlComprovanteSangria,
  htmlConferenciaMesa,
  htmlPedidoProducao,
  htmlCupomClienteSimplificado,
  htmlPreConta,
  htmlPreContaPorParte,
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
      expect(html).toMatch(/VALOR A PAGAR/);
      expect(html).toMatch(/Sem a taxa de serviço/);
      expect(html).toContain("PRIME10");
      expect(html).not.toMatch(/Acréscimo/); // zerado não ocupa papel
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

  // Pré-conta de UMA parte da divisão (pedido do usuário, 04/12/2026): a tela
  // de dividir conta (PdvReceberDividido.jsx) já calcula o valor de cada modo
  // — o cupom só mostra o que ela manda, sem refazer a conta.
  describe("pré-conta por parte (tela Dividir a conta)", () => {
    const ctxBase = { lojaInfo: { nome: "Burger Station" }, mesa: "Mesa 12", pedidoNumero: "1038", operador: "Ana Souza" };

    it("partes iguais: mostra o número da parte e o total de partes", () => {
      const html = htmlPreContaPorParte({ ...ctxBase, parte: { modo: "partesIguais", numeroParte: 2, totalPartes: 4, taxaPorPessoa: true, valor: 54.21 } });
      expect(html).toContain("PARTE 2 DE 4");
      expect(html).toMatch(/VALOR DESTA PARTE/);
      expect(html).toMatch(/R\$\s54,21/);
    });

    it("por percentual: mostra o percentual escolhido", () => {
      const html = htmlPreContaPorParte({ ...ctxBase, parte: { modo: "porPercentual", percentual: 60, valor: 130.08 } });
      expect(html).toContain("POR PERCENTUAL");
      expect(html).toContain("60%");
    });

    it("item compartilhado: lista os itens marcados e quantas pessoas dividem", () => {
      const html = htmlPreContaPorParte({
        ...ctxBase,
        parte: { modo: "itemCompartilhado", pessoas: 3, valor: 10.67, itens: [{ name: "Porção de batata", quantity: 1, total: 32 }] },
      });
      expect(html).toContain("ITEM COMPARTILHADO");
      expect(html).toContain("3 pessoas");
      expect(html).toContain("Porção de batata");
    });

    it("por itens: lista os itens selecionados dessa parte", () => {
      const html = htmlPreContaPorParte({
        ...ctxBase,
        parte: { modo: "porItens", valor: 54.9, itens: [{ name: "Pizza Média Calabresa", quantity: 1, total: 54.9 }] },
      });
      expect(html).toContain("POR ITENS");
      expect(html).toContain("Pizza Média Calabresa");
    });

    it("por valor: não lista itens, só o valor declarado", () => {
      const html = htmlPreContaPorParte({ ...ctxBase, parte: { modo: "porValor", valor: 40 } });
      expect(html).toContain("VALOR DECLARADO");
      expect(html).not.toContain("DESCRIÇÃO");
      expect(html).toMatch(/R\$\s40,00/);
    });

    it("deixa claro que é só a pré-conta DESTA parte, não da conta inteira", () => {
      const html = htmlPreContaPorParte({ ...ctxBase, parte: { modo: "porValor", valor: 40 } });
      expect(html).toMatch(/só a pré-conta DESTA parte/);
    });
  });

  // Todos os cupons de 80mm seguem o padrão da pré-conta: escopo .pc, sem faixa preta.
  it("todos os cupons usam o mesmo layout (título, rodapé e sem classes antigas)", () => {
    const ctx = { lojaInfo: { nome: "Burger Station" }, itens: [{ name: "Burger", quantity: 2, price: 10 }], pagamentos: [] };
    [htmlCupomClienteSimplificado, htmlComprovanteCompletoPagamento, htmlConferenciaMesa, htmlComprovanteEntregaRetirada,
      htmlComprovanteConvenio, htmlComprovanteSangria, htmlPedidoProducao].forEach((gerar) => {
      const html = gerar(ctx);
      expect(html).toMatch(/^<div class="pc">/);
      expect(html).toContain("BURGER STATION");
      expect(html).toContain("PEDIDO PRIME");
      expect(html).not.toMatch(/class="(box|cols|qr|sec)\b/);
    });
  });

  it("comprovante final diz quem pagou e o quê; venda simples continua só com a forma", () => {
    const pagamentos = [
      { forma: "PIX", valor: 36.19, itens: [{ nome: "Smash Duplo", qtd: 1, valor: 36.19 }] },
      { forma: "Dinheiro", valor: 11, pagador: "1 de 3 pessoas", itens: [{ nome: "Porção de fritas", qtd: 1 / 3, valor: 11 }] },
      { forma: "Cartão", valor: 20 },
    ];
    for (const gerar of [htmlComprovanteCompletoPagamento, htmlComprovanteEntregaRetirada]) {
      const html = gerar({ lojaInfo: { nome: "Burger Station" }, itens: [], pagamentos });
      expect(html).toContain("1x Smash Duplo");
      expect(html).toContain("Dinheiro · 1 de 3 pessoas");
      expect(html).toContain("⅓x Porção de fritas");
      expect(html).toContain("Pagamento por valor");
    }
    const simples = [{ forma: "PIX", valor: 10 }];
    expect(htmlComprovanteCompletoPagamento({ itens: [], pagamentos: simples })).toContain('<div class="row"><span>PIX</span>');
    expect(htmlComprovanteEntregaRetirada({ itens: [], pagamentos: simples })).not.toContain("PAGAMENTOS");
  });
});
