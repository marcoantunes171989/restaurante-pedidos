// Vendas por PDV: quanto cada caixa recebeu e como.
import { porFormaPagamento } from "../../../../lib/relatorios/analiseVendas.js";
import { SEM_PDV, vendasPorPdv } from "../../../../lib/relatorios/vendasPorPdv.js";
import { inteiro, pct, reais } from "../../../../components/painel/valores.js";
import { parDe, pontosDosPedidos, porHora } from "../base.js";
import { plural } from "../../../../components/painel/formatos.js";

const FORMAS_NA_TABELA = 4;
const daForma = (linha, forma) => linha.formas.find((f) => f.forma === forma)?.valor || 0;

function avisos(b, r, formas) {
  const lista = [];
  const total = r.totalValor;
  if (r.maior && r.pdvsComVenda > 1) lista.push({ bom: true, texto: `${r.maior.rotulo} vende mais`, detalhe: `${plural(r.maior.pedidos, ["pedido", "pedidos"])}, ${pct(r.maior.pctValor)} do total` });
  if (formas.length > 1) lista.push({ bom: true, texto: `${formas[0].rotulo} é a forma mais usada`, detalhe: `${reais(formas[0].valor)}, ${pct((formas[0].valor / total) * 100)} do total` });
  const parados = r.linhas.filter((l) => l.id !== SEM_PDV && l.ativo !== false && !l.pedidos);
  if (total && parados.length) lista.push({ texto: `${parados.length === 1 ? `${parados[0].rotulo} não vendeu` : `${inteiro(parados.length)} PDVs não venderam`}`, detalhe: "Nenhum pedido pago no período" });
  if (r.semPdvPedidos) lista.push({ texto: `${plural(r.semPdvPedidos, ["pedido sem PDV", "pedidos sem PDV"])}`, detalhe: "Anteriores ao controle por PDV ou sem o caixa definido" });
  return lista;
}

export function montarPdv(b) {
  const r = vendasPorPdv(b.pedidos, b.pdvs);
  const formas = porFormaPagamento(b.pagos);
  const total = b.resumo.faturamento;
  const visiveis = formas.slice(0, FORMAS_NA_TABELA);
  const lider = r.maior || (r.semPdvPedidos ? r.linhas.at(-1) : null);
  return {
    titulo: "Vendas por PDV",
    topo: { rotulo: r.maior ? `PDV que mais vende: ${lider.rotulo}` : lider ? "Vendas sem PDV definido" : "Vendas", valor: reais(lider?.valor || 0), detalhe: lider ? `${pct(lider.pctValor)} de todas as vendas` : "" },
    numeros: [...formas.slice(0, 3).map((f) => ({ rotulo: f.rotulo, valor: reais(f.valor), detalhe: `${pct((f.valor / total) * 100)} do total` })), { rotulo: "Todos os PDVs", par: parDe(b, (x) => x.faturamento) }],
    grafico: { titulo: "Vendas por horário", melhor: "Horário mais forte", pontos: porHora(pontosDosPedidos(b.pagos)) },
    avisos: avisos(b, r, formas),
    quadros: [
      { titulo: "Formas de pagamento", itens: formas.slice(0, 5).map((f) => ({ nome: f.rotulo, valor: f.valor })) },
      { titulo: "Valor por pedido", itens: r.linhas.filter((l) => l.ticket != null).sort((x, y) => y.ticket - x.ticket).slice(0, 5).map((l) => ({ nome: l.rotulo, valor: l.ticket })) },
    ],
    tabela: {
      titulo: "Quanto cada PDV recebeu", unidade: ["PDV", "PDVs"], busca: "Buscar PDV", linhas: r.linhas,
      colunas: [
        { id: "rotulo", titulo: "PDV" }, { id: "pedidos", titulo: "Pedidos", tipo: "inteiro" },
        ...visiveis.map((f) => ({ id: `forma:${f.rotulo}`, titulo: f.rotulo, tipo: "reais", de: (l) => daForma(l, f.rotulo) })),
        ...(formas.length > visiveis.length ? [{ id: "outras", titulo: "Outras formas", tipo: "reais", de: (l) => l.valor - visiveis.reduce((s, f) => s + daForma(l, f.rotulo), 0) }] : []),
        { id: "valor", titulo: "Total", tipo: "reais", forte: true }, { id: "pctValor", titulo: "Parte do total", tipo: "pct" },
        { id: "ticket", titulo: "Valor por pedido", tipo: "reais", soExcel: true }, { id: "cancelados", titulo: "Cancelados", tipo: "inteiro", soExcel: true }, { id: "abertos", titulo: "Em aberto", tipo: "inteiro", soExcel: true },
      ],
      total: {
        pedidos: r.totalPedidos, valor: r.totalValor, pctValor: r.totalPedidos ? 100 : null, ticket: r.ticket, cancelados: r.cancelados,
        ...Object.fromEntries(visiveis.map((f) => [`forma:${f.rotulo}`, f.valor])), outras: total - visiveis.reduce((s, f) => s + f.valor, 0),
      },
      noCelular: (l) => ({ detalhe: plural(l.pedidos, ["pedido", "pedidos"]) }),
    },
  };
}
