// Estoque: o que repor, quanto dura e onde o dinheiro está parado. Só produto com controle de estoque entra nas contas.
import { custoDasVendas, diasDoPeriodo, linhasDoEstoque, resumoDoEstoque, unidadesVendidas } from "../../../../app/relatorios/estoqueAnalise.js";
import { inteiro, quantidade, reais } from "../../../../components/painel/valores.js";
import { noPeriodo, somar } from "../base.js";
import { dias, plural } from "../../../../components/painel/formatos.js";

const SITUACOES = { critico: "Repor", atencao: "Repor", excesso: "Sobrando", semMovimento: "Parado", normal: "Em dia", semControle: "Sem controle" };
const POUCOS_DIAS = 7;

export function montarEstoque(b) {
  const vendido = unidadesVendidas(b.pagos);
  const linhas = linhasDoEstoque(b.products, vendido, diasDoPeriodo(b.pagos, b.periodo, b.ini, b.fim)).map((l) => ({ ...l, id: l.nome, situacao: SITUACOES[l.status] }));
  const { controladas, valorTotal, parado } = resumoDoEstoque(linhas);
  const nomes = new Set(controladas.map((l) => l.nome));
  const saiu = (pagos) => somar(pagos.flatMap((o) => o.items.filter((it) => nomes.has(it.name)).map((it) => Number(it.quantity) || 0)));
  const repor = controladas.filter((l) => l.situacao === "Repor");
  const parados = controladas.filter((l) => l.situacao === "Parado");
  const acabam = controladas.filter((l) => l.cobertura != null).sort((x, y) => x.cobertura - y.cobertura);
  const zerados = repor.filter((l) => l.posterior <= 0);
  const porCategoria = new Map();
  controladas.forEach((l) => { if (l.valorEstoque > 0) porCategoria.set(l.categoria, (porCategoria.get(l.categoria) || 0) + l.valorEstoque); });
  const comCusto = controladas.some((l) => l.custoUnit != null);
  const custo = b.resumo.margem == null ? null : custoDasVendas(b.pagos, b.products);

  const avisos = [];
  const irPara = (situacao) => ({ aba: "estoque", filtro: { situacao } });
  if (zerados.length) avisos.push({ texto: `${plural(zerados.length, ["produto zerado", "produtos zerados"])}`, detalhe: zerados.slice(0, 2).map((l) => l.nome).join(" e "), abrir: irPara("Repor") });
  const logo = acabam.find((l) => l.posterior > 0 && l.cobertura < POUCOS_DIAS);
  if (logo) avisos.push({ texto: `${logo.nome} acaba em ${dias(logo.cobertura)}`, detalhe: `Restam ${quantidade(logo.posterior)}${logo.minimo ? `, o mínimo é ${quantidade(logo.minimo)}` : ""}` });
  if (parados.length) avisos.push({ texto: `${plural(parados.length, ["produto parado", "produtos parados"])}`, detalhe: comCusto ? `${reais(parado)} sem nenhuma venda` : "Nenhuma venda no período", abrir: irPara("Parado") });
  const emDia = controladas.filter((l) => l.situacao === "Em dia").length;
  if (emDia) avisos.unshift({ bom: true, texto: `${plural(emDia, ["produto em dia", "produtos em dia"])}`, detalhe: "Acima do mínimo e com saída" });
  if (!controladas.length) avisos.push({ texto: "Nenhum produto com controle de estoque", detalhe: "Ligue o controle no cadastro do produto", abrir: { tela: "products" } });

  return {
    titulo: "Estoque",
    topo: { rotulo: "Dinheiro em estoque, agora", valor: comCusto ? reais(valorTotal) : "—", detalhe: comCusto ? `${plural(controladas.length, ["produto", "produtos"])} com controle` : "Cadastre o custo e ligue o controle de estoque" },
    numeros: [
      { rotulo: "Para repor", valor: inteiro(repor.length), detalhe: zerados.length ? plural(zerados.length, ["zerado", "zerados"]) : "no mínimo ou abaixo", ruim: repor.length > 0 },
      { rotulo: "Parado no período", valor: comCusto ? reais(parado) : "—", detalhe: plural(parados.length, ["produto", "produtos"]) },
      { rotulo: "Saídas", par: [saiu(b.pagos), b.resumoAntes ? saiu(b.pagosAntes) : null], texto: (v) => `${quantidade(v)} un.` },
      { rotulo: "Custo do que vendeu", valor: reais(custo), detalhe: custo == null ? "Cadastre o custo" : "só o que tem custo" },
    ],
    grafico: {
      titulo: "Saídas do estoque", texto: (v) => `${quantidade(v)} un.`,
      ...noPeriodo(b, b.pagos.filter((o) => o.createdAtISO).map((o) => ({ quando: new Date(o.createdAtISO), valor: saiu([o]) })).filter((x) => x.valor > 0)),
      vazio: "Nenhuma saída de produto com controle de estoque.",
    },
    avisos,
    quadros: [
      { titulo: "Acabam primeiro", texto: dias, itens: acabam.slice(0, 5).map((l) => ({ nome: l.nome, valor: l.cobertura })), vazio: "Sem venda de produto com controle de estoque." },
      { titulo: "Onde está o dinheiro", itens: [...porCategoria].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([nome, valor]) => ({ nome, valor })), vazio: "Sem estoque com custo cadastrado." },
    ],
    tabela: {
      aba: "Situação", titulo: "Situação do estoque", unidade: ["produto", "produtos"], busca: "Buscar produto", linhas: [...linhas].sort((x, y) => y.vendido - x.vendido), abre: "produto", semPeriodo: true,
      colunas: [
        { id: "nome", titulo: "Produto" }, { id: "categoria", titulo: "Categoria", filtro: true, todos: "todas" }, { id: "situacao", titulo: "Situação", filtro: true, todos: "todas", ruim: (l) => l.situacao === "Repor" },
        { id: "posterior", titulo: "No estoque", tipo: "quantidade", de: (l) => (l.controla ? l.posterior : null), forte: true }, { id: "minimo", titulo: "Mínimo", tipo: "quantidade", de: (l) => (l.controla ? l.minimo : null) },
        { id: "vendido", titulo: "Vendido", tipo: "quantidade" }, { id: "cobertura", titulo: "Dura", tipo: "dias" }, { id: "valorEstoque", titulo: "Valor em estoque", tipo: "reais" },
        { id: "custoUnit", titulo: "Custo de cada", tipo: "reais", soExcel: true },
      ],
      total: { valorEstoque: comCusto ? valorTotal : null },
      noCelular: (l) => ({ detalhe: l.situacao === "Repor" ? `Repor${l.minimo ? `, mínimo ${quantidade(l.minimo)}` : ""}` : l.situacao, valor: l.controla ? `${quantidade(l.posterior)} un.` : "—", ruim: l.situacao === "Repor" }),
    },
  };
}
