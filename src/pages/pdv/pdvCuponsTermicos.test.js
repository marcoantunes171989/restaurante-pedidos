import { describe, expect, it } from "vitest";
import {
  agruparItensPorSetor,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteConvenio,
  htmlComprovanteEntregaRetirada,
  htmlComprovanteSangria,
  htmlConferenciaMesa,
  htmlCupomClienteSimplificado,
  htmlPedidoProducao,
  htmlPreConta,
  htmlPreContaPorParte,
  linhasModificadores,
  montarCtxConta,
  setorDoItemCupom,
} from "./pdvCuponsTermicos";

const LOJA = { nome: "Burger Station" };

describe("pdvCuponsTermicos — setor dos itens", () => {
  const setores = [
    { id: 1, nome: "Cozinha", ativo: true },
    { id: 2, nome: "Bar", ativo: true },
  ];
  const products = [
    { id: 10, name: "X-Burger", setorId: 1 },
    { id: 11, name: "Suco", setorId: 2 },
    { id: 12, name: "Brownie", category: "Sobremesas" },
  ];

  it.each([
    ["X-Burger", "Cozinha"],
    ["Suco", "Bar"],
  ])("resolve o setor de %s pelo vínculo do produto: %s", (nome, setor) => {
    expect(setorDoItemCupom({ name: nome }, products, setores)).toBe(setor);
  });

  it("sem setor cadastrado, cai na heurística da categoria", () => {
    expect(setorDoItemCupom({ name: "Brownie" }, products, setores)).toBe("Sobremesa");
  });

  it("o setor do produto vale mais; sem ele, vale o da categoria cadastrada", () => {
    const categorias = [{ id: 5, nome: "Bebidas", setorId: 2 }];
    const produtos = [
      { id: 1, name: "Água", category: "Bebidas", categoriaId: 5 },
      { id: 2, name: "Chopp", setorId: 1, category: "Bebidas", categoriaId: 5 },
    ];

    expect(setorDoItemCupom({ name: "Água" }, produtos, setores, categorias)).toBe("Bar");
    expect(setorDoItemCupom({ name: "Chopp" }, produtos, setores, categorias)).toBe("Cozinha");
  });

  it("agrupa os itens por setor na ordem do cadastro", () => {
    const itens = [
      { name: "Suco", quantity: 1 },
      { name: "X-Burger", quantity: 2 },
      { name: "Brownie", quantity: 1 },
    ];

    const grupos = agruparItensPorSetor(itens, products, setores);

    expect(grupos.map((g) => g.setor)).toEqual(["Cozinha", "Bar", "Sobremesa"]);
    expect(grupos[0].itens).toHaveLength(1);
    expect(grupos[0].itens[0].name).toBe("X-Burger");
  });

  it("escreve os modificadores com + e -", () => {
    const linhas = linhasModificadores({
      extraIngredients: ["Bacon"],
      removedIngredients: ["Cebola"],
      observation: "Bem passado",
    });

    expect(linhas).toEqual(["+ Bacon", "- Sem Cebola", "Obs: Bem passado"]);
  });
});

describe("pdvCuponsTermicos — cupom do cliente, entrega e comprovante completo", () => {
  const itemUnico = [{ name: "Burger", quantity: 1, price: 34.9 }];

  it("o cupom simplificado traz a marca, o aviso de não fiscal e o desconto do cupom", () => {
    const html = htmlCupomClienteSimplificado({
      lojaInfo: { nome: "Burger Station", documento: "12345678000199" },
      pedidoNumero: "1024",
      itens: itemUnico,
      subtotal: 34.9,
      desconto: 3.49,
      cupomCodigo: "PRIME10",
      total: 31.41,
      formaPagamento: "PIX",
    });

    for (const trecho of [/PEDIDO PRIME/, /CUPOM DO CLIENTE/, /PRIME10/, /NÃO FISCAL/i]) {
      expect(html).toMatch(trecho);
    }
  });

  it("o cupom simplificado mostra a mesa quando informada, e omite a linha em delivery/balcão", () => {
    const base = { lojaInfo: LOJA, pedidoNumero: "1024", itens: itemUnico, subtotal: 34.9, total: 34.9 };

    expect(htmlCupomClienteSimplificado({ ...base, mesa: "Mesa 07" })).toContain(
      '<span>Mesa</span><span class="b">Mesa 07</span>',
    );
    expect(htmlCupomClienteSimplificado(base)).not.toContain("<span>Mesa</span>");
  });

  it("o comprovante de entrega imprime o endereço (escapado); o de retirada e o sem endereço, não", () => {
    const contexto = {
      lojaInfo: LOJA,
      pedidoNumero: "7351",
      endereco: "Avenida Paulista, 1000 · <b>Bela Vista</b>",
      itens: [],
    };

    const entrega = htmlComprovanteEntregaRetirada({ ...contexto, tipo: "entrega" });

    expect(entrega).toMatch(/COMPROVANTE DE ENTREGA/);
    expect(entrega).toContain("Endereço");
    expect(entrega).toContain("Avenida Paulista, 1000 · &lt;b&gt;Bela Vista&lt;/b&gt;");
    expect(htmlComprovanteEntregaRetirada({ ...contexto, tipo: "retirada" })).not.toContain("Avenida Paulista");
    expect(htmlComprovanteEntregaRetirada({ ...contexto, tipo: "entrega", endereco: "" })).not.toContain("Endereço");
  });

  it("o comprovante completo lista os pagamentos e o controle interno", () => {
    const html = htmlComprovanteCompletoPagamento({
      lojaInfo: LOJA,
      mesa: "Mesa 07",
      comanda: "CMD-1",
      itens: [{ name: "Burger", quantity: 2, price: 34.9 }],
      subtotal: 69.8,
      total: 69.8,
      pagamentos: [{ forma: "PIX", valor: 69.8 }],
      pagamentoId: "PAG-123",
      operador: "Ana",
    });

    for (const trecho of [/COMPROVANTE COMPLETO/, /PIX/, /CONTROLE INTERNO/, /PAG-123/]) {
      expect(html).toMatch(trecho);
    }
  });
});

// Mockup do usuário (04/12/2026): itens por comanda (com cliente ou "Sem identificação"),
// itens compartilhados da mesa, divisão sugerida por comanda e por pessoa, e CPF mascarado no papel.
describe("pdvCuponsTermicos — pré-conta (mockup 04/12/2026)", () => {
  const pedidos = [
    {
      id: "P1", command: "101", customer: "Maria Fernandes", createdAtISO: "2026-12-04T19:42:00Z", garcom: "Carlos",
      items: [{ name: "Burger Bacon Duplo", quantity: 2, price: 38.9 }],
    },
    { id: "P2", command: "102", items: [{ name: "Pizza Média Calabresa", quantity: 1, price: 54.9 }] },
    // Sem comanda: entram como itens da mesa.
    { id: "P3", items: [{ name: "Porção Batata Rústica", quantity: 1, price: 32 }] },
  ];
  const subtotal = 2 * 38.9 + 54.9 + 32;

  /** Pré-conta da Mesa 12 com 4 pessoas, cupom de 10, serviço de 10% (15) e CPF do cliente. */
  const preContaDaMesa12 = () => htmlPreConta(montarCtxConta({
    lojaInfo: LOJA,
    conta: { mesa: "Mesa 12", aberturaISO: "2026-12-04T19:42:00Z" },
    pedidos,
    currentUser: { name: "Ana Souza" },
    pessoas: 4,
    garcom: "Carlos",
    cpfCliente: "52998224725",
    financeiros: {
      subtotal,
      desconto: 10,
      cupomCodigo: "PRIME10",
      acrescimo: 0,
      taxaServico: 15,
      taxaServicoPct: 10,
      total: subtotal - 10 + 15,
    },
  }));

  it("agrupa por comanda, com o nome do cliente ou 'Sem identificação'", () => {
    const html = preContaDaMesa12();

    for (const trecho of [
      "COMANDA 101", "MARIA FERNANDES", "COMANDA 102", "SEM IDENTIFICAÇÃO", "ITENS DA MESA", "COMPARTILHADOS",
    ]) {
      expect(html).toContain(trecho);
    }
    expect(html).toMatch(/Subtotal comanda 101/);
    expect(html).toMatch(/Subtotal itens da mesa/);
  });

  it("mostra o bloco financeiro com os rótulos do mockup", () => {
    const html = preContaDaMesa12();

    expect(html).toMatch(/VALOR A PAGAR/);
    expect(html).toMatch(/Sem a taxa de serviço/);
    expect(html).toContain("PRIME10");
    expect(html).not.toMatch(/Acréscimo/); // zerado não ocupa papel
    expect(html).toMatch(/Taxa de serviço 10% \(opcional\)/);
  });

  it("sugere divisão igual por pessoa e por comanda (com a fração dos itens da mesa)", () => {
    const html = preContaDaMesa12();

    expect(html).toMatch(/Igual por 4 pessoas/);
    expect(html).toMatch(/Comanda 101 \+ 1\/2 mesa/);
    expect(html).toMatch(/Comanda 102 \+ 1\/2 mesa/);
  });

  it.each([
    [1, false],
    [2, true],
  ])("com %s pessoa(s), a divisão igual por pessoa aparece? %s", (pessoas, aparece) => {
    const html = htmlPreConta(montarCtxConta({
      lojaInfo: LOJA,
      conta: { mesa: "Mesa 12" },
      pedidos,
      pessoas,
      financeiros: { subtotal, total: subtotal },
    }));

    expect(/Igual por \d+ pessoas/.test(html)).toBe(aparece);
  });

  it("mascara o CPF do cliente: o documento inteiro nunca aparece no papel", () => {
    const html = preContaDaMesa12();

    expect(html).toContain("***.982.247-**");
    expect(html).not.toContain("52998224725");
  });

  it("sem nenhuma comanda (balcão/mesa direta), lista os itens direto, sem grupos", () => {
    const html = htmlPreConta(montarCtxConta({
      lojaInfo: LOJA,
      conta: { mesa: "Balcão" },
      pedidos: [{ id: "P9", items: [{ name: "Água", quantity: 1, price: 5 }] }],
      financeiros: { subtotal: 5, total: 5 },
    }));

    expect(html).not.toContain("COMANDA");
    expect(html).not.toContain("ITENS DA MESA");
    expect(html).toContain("Água");
  });
});

// Pré-conta de UMA parte da divisão (04/12/2026): a tela Dividir a conta (PdvReceberDividido.jsx)
// calcula o valor de cada modo; o cupom só mostra o que ela manda, sem refazer a conta.
describe("pdvCuponsTermicos — pré-conta por parte (tela Dividir a conta)", () => {
  const base = { lojaInfo: LOJA, mesa: "Mesa 12", pedidoNumero: "1038", operador: "Ana Souza" };
  const parteImpressa = (parte) => htmlPreContaPorParte({ ...base, parte });

  it("partes iguais mostram o número da parte, o total de partes e o valor", () => {
    const html = parteImpressa({ modo: "partesIguais", numeroParte: 2, totalPartes: 4, taxaPorPessoa: true, valor: 54.21 });

    expect(html).toContain("PARTE 2 DE 4");
    expect(html).toMatch(/VALOR DESTA PARTE/);
    expect(html).toMatch(/R\$\s54,21/);
  });

  it("por percentual mostra o percentual escolhido", () => {
    const html = parteImpressa({ modo: "porPercentual", percentual: 60, valor: 130.08 });

    expect(html).toContain("POR PERCENTUAL");
    expect(html).toContain("60%");
  });

  it("item compartilhado lista os itens marcados e quantas pessoas dividem", () => {
    const html = parteImpressa({
      modo: "itemCompartilhado",
      pessoas: 3,
      valor: 10.67,
      itens: [{ name: "Porção de batata", quantity: 1, total: 32 }],
    });

    expect(html).toContain("ITEM COMPARTILHADO");
    expect(html).toContain("3 pessoas");
    expect(html).toContain("Porção de batata");
  });

  it("por itens lista os itens selecionados dessa parte", () => {
    const html = parteImpressa({
      modo: "porItens",
      valor: 54.9,
      itens: [{ name: "Pizza Média Calabresa", quantity: 1, total: 54.9 }],
    });

    expect(html).toContain("POR ITENS");
    expect(html).toContain("Pizza Média Calabresa");
  });

  it("por valor não lista itens, só o valor declarado", () => {
    const html = parteImpressa({ modo: "porValor", valor: 40 });

    expect(html).toContain("VALOR DECLARADO");
    expect(html).not.toContain("DESCRIÇÃO");
    expect(html).toMatch(/R\$\s40,00/);
  });

  it("deixa claro que é só a pré-conta DESTA parte, não da conta inteira", () => {
    expect(parteImpressa({ modo: "porValor", valor: 40 })).toMatch(/só a pré-conta DESTA parte/);
  });
});

describe("pdvCuponsTermicos — padrão visual e pagamentos", () => {
  // Todos os cupons de 80mm seguem o padrão da pré-conta: escopo .pc, sem faixa preta.
  it.each([
    ["htmlCupomClienteSimplificado", htmlCupomClienteSimplificado],
    ["htmlComprovanteCompletoPagamento", htmlComprovanteCompletoPagamento],
    ["htmlConferenciaMesa", htmlConferenciaMesa],
    ["htmlComprovanteEntregaRetirada", htmlComprovanteEntregaRetirada],
    ["htmlComprovanteConvenio", htmlComprovanteConvenio],
    ["htmlComprovanteSangria", htmlComprovanteSangria],
    ["htmlPedidoProducao", htmlPedidoProducao],
  ])("%s usa o mesmo layout: escopo .pc, título, rodapé e nenhuma classe antiga", (_nome, gerar) => {
    const html = gerar({
      lojaInfo: LOJA,
      itens: [{ name: "Burger", quantity: 2, price: 10 }],
      pagamentos: [],
    });

    expect(html).toMatch(/^<div class="pc">/);
    expect(html).toContain("BURGER STATION");
    expect(html).toContain("PEDIDO PRIME");
    expect(html).not.toMatch(/class="(box|cols|qr|sec)\b/);
  });

  it("o comprovante final diz quem pagou e o quê; a venda simples continua só com a forma", () => {
    const pagamentos = [
      { forma: "PIX", valor: 36.19, itens: [{ nome: "Smash Duplo", qtd: 1, valor: 36.19 }] },
      { forma: "Dinheiro", valor: 11, pagador: "1 de 3 pessoas", itens: [{ nome: "Porção de fritas", qtd: 1 / 3, valor: 11 }] },
      { forma: "Cartão", valor: 20 },
    ];

    for (const gerar of [htmlComprovanteCompletoPagamento, htmlComprovanteEntregaRetirada]) {
      const html = gerar({ lojaInfo: LOJA, itens: [], pagamentos });
      for (const trecho of ["1x Smash Duplo", "Dinheiro · 1 de 3 pessoas", "⅓x Porção de fritas", "Pagamento por valor"]) {
        expect(html).toContain(trecho);
      }
    }

    const venda = { itens: [], pagamentos: [{ forma: "PIX", valor: 10 }] };
    expect(htmlComprovanteCompletoPagamento(venda)).toContain('<div class="row"><span>PIX</span>');
    expect(htmlComprovanteEntregaRetirada(venda)).not.toContain("PAGAMENTOS");
  });
});
