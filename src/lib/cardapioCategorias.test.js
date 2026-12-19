import { describe as grupo, it as caso, expect as esperar } from "vitest";
import {
  CATEGORIA_TODOS as TODOS, slugify as gerarSlug, agruparProdutosPorCategoria as agrupar, montarListaCategorias as montarLista,
  escolherCategoriaAtiva as escolherAtiva, calcularDestinoScroll as destinoDoScroll,
} from "./cardapioCategorias";

grupo("slug da categoria", () => {
  caso("remove acentos, troca espaços e põe em minúsculas", () => {
    esperar(gerarSlug("Hambúrgueres")).toBe("cat-hamburgueres");
    esperar(gerarSlug("Combos & Promoções")).toBe("cat-combos-promocoes");
  });
  caso("jamais resulta vazio, mesmo sem caracteres aproveitáveis", () => {
    esperar(gerarSlug("")).toBe("cat-sem-nome");
    esperar(gerarSlug("!!!")).toBe("cat-sem-nome");
    esperar(gerarSlug(null)).toBe("cat-sem-nome");
  });
});

grupo("agrupamento de produtos por categoria", () => {
  const CATEGORIAS_CADASTRADAS = [
    { id: 1, nome: "Hambúrgueres", ordem: 1 }, { id: 2, nome: "Bebidas", ordem: 2 },
  ];

  caso("usa o vínculo real categoriaId (migration 068)", () => {
    const produtos = [
      { name: "X-Tudo", categoriaId: 1, price: 20 },
      { name: "Coca-Cola", categoriaId: 2, price: 6 },
    ];
    const resultado = agrupar(produtos, CATEGORIAS_CADASTRADAS);
    esperar(resultado.map((grupoItem) => grupoItem.id)).toEqual(["1", "2"]);
    esperar(resultado[0].nome).toBe("Hambúrgueres");
    esperar(resultado[0].produtos).toHaveLength(1);
  });

  caso("produto sem categoria vai para 'Outros' e a navegação segue funcionando", () => {
    const produtos = [{ name: "Item avulso", categoriaId: null, category: "", price: 10 }];
    const resultado = agrupar(produtos, CATEGORIAS_CADASTRADAS);
    esperar(resultado).toHaveLength(1);
    esperar(resultado[0].nome).toBe("Outros");
    esperar(resultado[0].id).toBe("cat-outros");
  });

  caso("durante o carregamento assíncrono, sem dados, a lista é vazia e nada quebra", () => {
    esperar(agrupar([], [])).toEqual([]);
    esperar(agrupar(undefined, undefined)).toEqual([]);
  });

  caso("nomes que colidem no slug mantêm ids únicos no DOM", () => {
    const produtos = [
      { name: "A", category: "Promoções!", categoriaId: null },
      { name: "B", category: "Promoções?", categoriaId: null },
    ];
    const resultado = agrupar(produtos, []);
    // "Promoções!" e "Promoções?" são textos livres DIFERENTES que viram o
    // MESMO slug: seguem como grupos separados, com ids distintos (do
    // contrário haveria `key`/`id` repetido no DOM).
    esperar(resultado).toHaveLength(2);
    const identificadores = resultado.map((grupoItem) => grupoItem.id);
    esperar(new Set(identificadores).size).toBe(2);
  });

  caso("segue a ordem de exibição das categorias e, dentro de cada grupo, a dos produtos", () => {
    const produtos = [
      { name: "Zebra", categoriaId: 2, price: 1 }, { name: "Água", categoriaId: 2, price: 1 },
      { name: "X-Salada", categoriaId: 1, price: 1 },
    ];
    const resultado = agrupar(produtos, CATEGORIAS_CADASTRADAS);
    esperar(resultado.map((grupoItem) => grupoItem.nome)).toEqual(["Hambúrgueres", "Bebidas"]); // ordem 1 vem antes da 2
    esperar(resultado[1].produtos.map((p) => p.name)).toEqual(["Água", "Zebra"]); // alfabética dentro do grupo
  });

  caso("categoriaId órfão (categoria excluída) não quebra e usa o nome gravado no produto", () => {
    const produtos = [{ name: "Combo antigo", categoriaId: 999, category: "Combos", price: 30 }];
    const resultado = agrupar(produtos, CATEGORIAS_CADASTRADAS);
    esperar(resultado).toHaveLength(1);
    esperar(resultado[0].nome).toBe("Combos");
    esperar(resultado[0].id).toBe("999");
  });
});

grupo("lista de categorias do menu", () => {
  caso("a primeira opção é sempre 'Todos'", () => {
    const lista = montarLista([{ id: "1", nome: "Hambúrgueres" }]);
    esperar(lista[0]).toEqual({ id: TODOS, nome: "Todos" });
    esperar(lista).toHaveLength(2);
  });
  caso("enquanto carrega (sem grupos), só 'Todos'", () => {
    esperar(montarLista([])).toEqual([{ id: TODOS, nome: "Todos" }]);
  });
});

grupo("categoria ativa durante a rolagem", () => {
  const GRUPOS_DA_PAGINA = [{ id: "1", nome: "A" }, { id: "2", nome: "B" }, { id: "3", nome: "C" }];

  caso("no topo, sem nenhuma seção na faixa, vale 'Todos'", () => {
    esperar(escolherAtiva(GRUPOS_DA_PAGINA, new Set())).toBe(TODOS);
  });

  caso("uma seção cruzando a faixa torna aquela categoria ativa (rolagem manual)", () => {
    esperar(escolherAtiva(GRUPOS_DA_PAGINA, new Set(["2"]))).toBe("2");
  });

  caso("com várias seções na faixa, ganha a primeira do cardápio", () => {
    esperar(escolherAtiva(GRUPOS_DA_PAGINA, new Set(["3", "1"]))).toBe("1");
  });
});

grupo("destino da rolagem ao clicar numa categoria", () => {
  caso("desconta a altura do cabeçalho e da barra fixa", () => {
    // Seção a 500px do topo do viewport, container já rolado 100px, 130px de deslocamento fixo.
    esperar(destinoDoScroll({ rectTop: 500, scrollAtual: 100, stickyOffset: 130 })).toBe(470);
  });
  caso("nunca fica negativo", () => {
    esperar(destinoDoScroll({ rectTop: 10, scrollAtual: 0, stickyOffset: 130 })).toBe(0);
  });
  caso("em 'Todos' (deslocamento 0) rola exatamente até o topo do sentinela", () => {
    esperar(destinoDoScroll({ rectTop: 800, scrollAtual: 800, stickyOffset: 0 })).toBe(1600);
  });
});
