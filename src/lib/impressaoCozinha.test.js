import { describe, expect, it } from "vitest";
import {
  agruparItensPorSetorCadastro,
  htmlTesteImpressora,
  montarFilasImpressaoPedido,
  resolverImpressoraDoItem,
  resolverSetorDoItem,
  rotuloStatusImpressao,
  rotuloTipoImpressora,
  TIPOS_IMPRESSORA,
} from "./impressaoCozinha";

const CHIP_NEUTRO = "bg-[#EDF0F4] text-[#52606D]";

describe("impressaoCozinha — roteamento por setor e impressora", () => {
  // Cadastro de uma loja com três setores, cada um com sua impressora.
  const setores = [
    { id: 1, nome: "Cozinha", ativo: true },
    { id: 2, nome: "Bar", ativo: true },
    { id: 3, nome: "Sobremesa", ativo: true },
  ];
  const impressoras = [
    { id: 201, nome: "Imp Cozinha", destino: "EPSON-TM", impressaoAuto: true, ativo: true },
    { id: 202, nome: "Imp Bar", destino: "\\\\BAR\\Fila", impressaoAuto: true, ativo: true },
    { id: 203, nome: "Imp Doce", destino: "192.168.0.20:9100", impressaoAuto: false, ativo: true },
  ];
  const categories = [
    { id: 10, nome: "Bebidas", setorId: 2, impressoraId: 202 },
    { id: 11, nome: "Sobremesas", setorId: 3, impressoraId: 203 },
    { id: 12, nome: "Lanches", setorId: 1, impressoraId: 201 },
  ];
  const products = [
    { id: 100, name: "X-Burger", setorId: 1, categoriaId: 12, category: "Lanches" },
    { id: 101, name: "Suco", categoriaId: 10, category: "Bebidas" },
    { id: 102, name: "Brownie", setorId: 3, categoriaId: 11, category: "Sobremesas" },
    { id: 103, name: "Drink Especial", setorId: 2, categoriaId: 10, category: "Bebidas", impressoraId: 201 },
  ];
  const contexto = { products, categories, setores, impressoras };

  describe("setor do item", () => {
    it("o setor do produto vale mais que o da categoria", () => {
      const resolvido = resolverSetorDoItem({ name: "Brownie" }, contexto);

      expect(resolvido).toMatchObject({ setorId: 3, origem: "produto" });
    });

    it("sem setor no produto, vale o da categoria", () => {
      const resolvido = resolverSetorDoItem({ name: "Suco" }, contexto);

      expect(resolvido).toMatchObject({ setorId: 2, origem: "categoria" });
    });
  });

  describe("impressora do item", () => {
    it("vem da categoria quando o produto não define a sua", () => {
      const resolvido = resolverImpressoraDoItem({ name: "Suco" }, contexto);

      expect(resolvido.impressoraId).toBe(202);
      expect(resolvido.origemImpressora).toBe("categoria");
      expect(resolvido.impressora.nome).toBe("Imp Bar");
    });

    it("a impressora definida no produto vale mais que a da categoria", () => {
      const resolvido = resolverImpressoraDoItem({ name: "Drink Especial" }, contexto);

      expect(resolvido.impressoraId).toBe(201);
      expect(resolvido.origemImpressora).toBe("produto");
      expect(resolvido.setorId).toBe(2);
    });

    it("recorre à impressora legada do setor quando não há cadastro novo de impressoras", () => {
      const setorLegado = {
        id: 1,
        nome: "Cozinha",
        impressoraNome: "Legado Cozinha",
        impressoraDestino: "USB001",
        impressaoAuto: true,
        ativo: true,
      };
      const resolvido = resolverImpressoraDoItem(
        { name: "X-Burger" },
        {
          products: [{ id: 100, name: "X-Burger", setorId: 1 }],
          categories: [],
          setores: [setorLegado],
          impressoras: [],
        },
      );

      expect(resolvido.origemImpressora).toBe("setor-legado");
      expect(resolvido.impressora.nome).toBe("Legado Cozinha");
    });
  });

  it("separa lanche, bebida e sobremesa em três filas, cada uma com sua impressora", () => {
    const itens = [
      { name: "X-Burger", quantity: 1 },
      { name: "Suco", quantity: 1 },
      { name: "Brownie", quantity: 1 },
    ];

    const { grupos, semSetor } = agruparItensPorSetorCadastro(itens, contexto);

    expect(semSetor).toHaveLength(0);
    expect(grupos.map((g) => g.setorNome)).toEqual(["Cozinha", "Bar", "Sobremesa"]);
    expect(grupos.map((g) => g.impressoraNome)).toEqual(["Imp Cozinha", "Imp Bar", "Imp Doce"]);
    expect(grupos[2].impressaoAuto).toBe(false);
  });

  it("monta as filas do pedido com a mesa e a impressora cadastrada", () => {
    const pedido = {
      id: "PED-99",
      table: "Mesa 07",
      command: "HAM-1",
      items: [
        { name: "X-Burger", quantity: 2 },
        { name: "Suco", quantity: 1 },
      ],
      lojaId: 1,
    };

    const { filas } = montarFilasImpressaoPedido(pedido, contexto, "tablet");

    expect(filas).toHaveLength(2);
    const [filaCozinha, filaBar] = filas;
    expect(filaCozinha.mesa).toBe("Mesa 07");
    expect(filaCozinha.impressoraId).toBe(201);
    expect(filaCozinha.impressoraNome).toBe("Imp Cozinha");
    expect(filaBar.origem).toBe("tablet");
  });
});

describe("impressaoCozinha — rótulos, cupom de teste e detalhes do roteamento", () => {
  const setores = [
    { id: 1, nome: "Cozinha" },
    { id: 2, nome: "Bar" },
    { id: 3, nome: "Extra", ativo: false },
  ];
  const impressoras = [{ id: 7, nome: "Zeta" }, { id: 8, nome: "Alfa" }];
  const products = [
    { id: 1, name: "A", setorId: 3, impressoraId: 7 },
    { id: 2, name: "B", setorId: 1, impressoraId: 7 },
    { id: 3, name: "C", setorId: 1, impressoraId: 8 },
    { id: 4, name: "D", setorId: 2 },
  ];
  const contexto = { products, categories: [], setores, impressoras };

  it("ordena pelos setores ativos e depois pelo nome da impressora, deixando o setor inativo por último", () => {
    const itens = [
      { name: "A" },
      { name: "D" },
      { name: "B" },
      { name: "C" },
      { name: "X" },
      { name: "B", unidade: "kg" },
    ];

    const { grupos, semSetor } = agruparItensPorSetorCadastro(itens, contexto);

    const ordem = grupos.map((g) => `${g.setorNome}/${g.impressoraNome}`);
    expect(ordem).toEqual(["Cozinha/Alfa", "Cozinha/Zeta", "Bar/", "Extra/Zeta"]);
    const grupoSemImpressora = grupos[2];
    expect(grupoSemImpressora).toMatchObject({ impressoraId: null, impressaoAuto: true, origemImpressora: null });
    expect(semSetor).toEqual([{ name: "X", _idx: 4 }]);
  });

  it("preenche atendimento, número e marca intervenção quando não há impressora", () => {
    const pedido = {
      id: "PED-123456",
      numero: 12,
      table: "Externo · Retirada",
      origem: "ifood",
      items: [{ name: "D", quantity: 1 }],
    };

    const { filas } = montarFilasImpressaoPedido(pedido, { ...contexto, lojaId: 5, garcom: "Ana" });

    expect(filas[0]).toMatchObject({
      lojaId: 5,
      pedidoId: "PED-123456",
      pedidoNumero: "12",
      atendimento: "iFood · Delivery · Pedido Nº 12",
      garcom: "Ana",
      comanda: "",
      precisaIntervencao: true,
      origem: "sistema",
      status: "pendente",
      tentativas: 0,
    });
    expect(filas[0].itens).toEqual([
      {
        name: "D",
        quantity: 1,
        observation: "",
        removedIngredients: [],
        extraIngredients: [],
        selectedOptions: [],
        origemVinculo: "produto",
        origemImpressora: null,
      },
    ]);
  });

  describe("rótulos", () => {
    it("o status conhecido tem texto e cor próprios; o desconhecido ou ausente cai no padrão neutro", () => {
      expect(rotuloStatusImpressao("erro")).toEqual({ label: "Erro", chip: "bg-[#FDE8E8] text-[#B42318]" });
      expect(rotuloStatusImpressao("outro")).toEqual({ label: "outro", chip: CHIP_NEUTRO });
      expect(rotuloStatusImpressao()).toEqual({ label: "—", chip: CHIP_NEUTRO });
    });

    it("o tipo de impressora conhecido tem rótulo; o desconhecido volta como veio e o ausente é Local", () => {
      expect(TIPOS_IMPRESSORA.map((t) => t.id)).toEqual(["local", "rede", "compartilhada"]);
      expect(rotuloTipoImpressora("rede")).toBe("Rede (IP / porta)");
      expect(rotuloTipoImpressora("usb")).toBe("usb");
      expect(rotuloTipoImpressora()).toBe("Local");
    });
  });

  it("o cupom de teste escapa o HTML que veio do cadastro", () => {
    const impressora = { nome: '<b>"A&B"</b>', tipo: "rede", impressaoAuto: false };
    const html = htmlTesteImpressora(impressora, { nome: "Loja <1>" });

    expect(html).toContain("&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;");
    expect(html).toContain("Loja &lt;1&gt;");
    expect(html).toContain("Destino: —");
    expect(html).toContain("Auto: manual");
    expect(htmlTesteImpressora(null)).toContain("Pedido Prime");
  });
});
