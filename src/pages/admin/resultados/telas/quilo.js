// Vendas por quilo: só para loja com produto vendido por peso.
import { pratosDosPedidos, relatorioVendasPorQuilo } from "../../../../lib/relatorios/vendasPorQuilo.js";
import { inteiro, reais } from "../../../../components/painel/valores.js";
import { noPeriodo } from "../base.js";
import { gramas, kg, plural } from "../../../../components/painel/formatos.js";

const FAIXAS = [["Até 300 g", 0.3], ["300 a 500 g", 0.5], ["500 a 700 g", 0.7], ["Mais de 700 g", Infinity]];
const horario = (rotulo) => { const h = Number.parseInt(rotulo, 10); return `${h}h às ${(h + 1) % 24}h`; };

export function montarQuilo(b) {
  const r = relatorioVendasPorQuilo({ orders: b.orders, periodo: b.periodo, ini: b.ini, fim: b.fim, agora: b.agora });
  const pratos = pratosDosPedidos(b.pedidos);
  const par = (campo) => [r[campo], r.anterior ? r.anterior[campo] : null];
  const dias = r.porDia.pontos.filter((p) => p.pratos);
  const valorDoPrato = (x) => (x?.pratos ? x.faturamento / x.pratos : null);
  const horas = r.porHorario.pontos.filter((p) => p.valor > 0).sort((x, y) => y.valor - x.valor);
  const avisos = [];
  if (horas.length > 1) avisos.push({ bom: true, texto: `Das ${horario(horas[0].rotulo)} é o horário mais forte`, detalhe: `${reais(horas[0].valor)} no período` });
  if (r.porProduto.length > 1) avisos.push({ bom: true, texto: `${r.porProduto[0].nome} vende mais peso`, detalhe: `${kg(r.porProduto[0].kg)} em ${plural(r.porProduto[0].pratos, ["prato", "pratos"])}` });
  if (dias.length > 2) { const pior = dias.reduce((m, p) => (p.valor < m.valor ? p : m)); avisos.push({ texto: `${pior.rotulo} foi o dia mais fraco`, detalhe: `${plural(pior.pratos, ["prato", "pratos"])}, ${reais(pior.valor)}` }); }
  return {
    titulo: "Vendas por quilo",
    topo: { rotulo: "Vendas por quilo", par: par("faturamento") },
    numeros: [
      { rotulo: "Peso vendido", par: par("kg"), texto: kg }, { rotulo: "Pratos", par: par("pratos"), texto: inteiro },
      { rotulo: "Peso por prato", valor: gramas(r.pesoMedioKg == null ? null : r.pesoMedioKg * 1000), detalhe: r.anterior ? `antes ${gramas(r.anterior.pesoMedioKg * 1000)}` : "" },
      { rotulo: "Valor por prato", par: [valorDoPrato(r), valorDoPrato(r.anterior)] },
    ],
    grafico: { titulo: "Vendas por quilo", ...noPeriodo(b, pratos.filter((p) => p.dia).map((p) => ({ quando: new Date(p.dia), valor: p.valor }))) },
    avisos,
    quadros: [
      { titulo: "Horários", itens: horas.slice(0, 5).map((p) => ({ nome: horario(p.rotulo), valor: p.valor })) },
      { titulo: "Peso dos pratos", texto: inteiro, itens: pratos.length ? FAIXAS.map(([nome, ate], i) => ({ nome, valor: pratos.filter((p) => p.kg <= ate && p.kg > (FAIXAS[i - 1]?.[1] ?? 0)).length })) : [] },
    ],
    tabela: {
      titulo: r.porDia.granularidade === "mes" ? "Vendas de cada mês" : "Vendas de cada dia", unidade: r.porDia.granularidade === "mes" ? ["mês", "meses"] : ["dia", "dias"], busca: "Buscar data", linhas: dias.map((p) => ({ ...p, id: p.chave })).reverse(),
      colunas: [
        { id: "rotulo", titulo: r.porDia.granularidade === "mes" ? "Mês" : "Dia", ordem: (l) => l.chave }, { id: "pratos", titulo: "Pratos", tipo: "inteiro" }, { id: "kg", titulo: "Peso", tipo: "kg" },
        { id: "porPrato", titulo: "Peso por prato", tipo: "gramas", de: (l) => (l.kg / l.pratos) * 1000 }, { id: "valor", titulo: "Vendas", tipo: "reais", forte: true }, { id: "valorPrato", titulo: "Valor por prato", tipo: "reais", de: (l) => l.valor / l.pratos },
      ],
      total: { pratos: r.pratos, kg: r.kg, porPrato: r.pesoMedioKg == null ? null : r.pesoMedioKg * 1000, valor: r.faturamento, valorPrato: valorDoPrato(r) },
      noCelular: (l) => ({ detalhe: `${plural(l.pratos, ["prato", "pratos"])}, ${kg(l.kg)}` }),
    },
  };
}
