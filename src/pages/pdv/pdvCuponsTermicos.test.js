import { describe, expect, it } from "vitest";
import {
  agruparItensPorSetor,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlCupomClienteSimplificado,
  linhasModificadores,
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
});
