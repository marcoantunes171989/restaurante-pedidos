/**
 * Relatório "Vendas por quilo" (buffet / comida por quilo, balança Toledo).
 *
 * Função pura sobre os pedidos já carregados no app — sem consulta, sem estado.
 * Cada item lançado pela balança (`unidade: "kg"`) é um prato: `quantity` = kg
 * líquidos, `price` = preço por kg. Só entram pedidos pagos e não cancelados
 * (mesma regra `ehPago` dos outros relatórios). O faturamento é o valor dos
 * pratos (kg × preço/kg, arredondado no centavo como no caixa), sem taxa de
 * serviço, descontos ou bebidas.
 */
import { produtoPorPeso, itemPorPeso } from "../../pages/pdv/pdvHelpers.js";
import { chaveDia, ehPago, intervaloAnterior, intervaloPeriodo, pedidosNoIntervalo, variacaoPct } from "./analiseVendas.js";

const DIA_MS = 864e5;
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
/** Horas na ordem do dia de trabalho (começa às 6h, para turno que passa da meia-noite). */
const HORAS_COMERCIAIS = Array.from({ length: 24 }, (_, i) => (i + 6) % 24);

const centavos = (v) => Math.round(v * 100) / 100;
const gramas = (kg) => Math.round(kg * 1000) / 1000;
const rotuloHora = (h) => `${String(h).padStart(2, "0")}h`;

/** A loja tem algum produto marcado "Vendido por peso"? (mostra o relatório no menu) */
export function lojaVendePorPeso(products) {
  return (products || []).some(produtoPorPeso);
}

/** Valor de um prato como o caixa cobra: kg × preço/kg, no centavo. */
export function valorDoPrato(item) {
  return centavos((Number(item?.quantity) || 0) * (Number(item?.price) || 0));
}

/** Pratos (itens pesados) dos pedidos pagos, com o momento da pesagem. */
export function pratosDosPedidos(pedidos) {
  const pratos = [];
  (pedidos || []).filter(ehPago).forEach((o) => {
    (o.items || []).forEach((it) => {
      if (!itemPorPeso(it)) return;
      const kg = Number(it.quantity) || 0;
      if (!(kg > 0)) return;
      pratos.push({
        nome: it.name || "Produto por quilo",
        kg,
        precoKg: Number(it.price) || 0,
        valor: valorDoPrato(it),
        // Dia segue a data do pedido (igual ao filtro de período); horário, a hora da pesagem.
        dia: o.createdAtISO || null,
        hora: it.pesagem?.lidoEm || o.createdAtISO || null,
      });
    });
  });
  return pratos;
}

function totais(pratos) {
  const kg = gramas(pratos.reduce((s, p) => s + p.kg, 0));
  const faturamento = centavos(pratos.reduce((s, p) => s + p.valor, 0));
  const qtd = pratos.length;
  return {
    kg,
    pratos: qtd,
    faturamento,
    pesoMedioKg: qtd ? kg / qtd : null,
    precoMedioKg: kg > 0 ? faturamento / kg : null,
  };
}

function marcarPico(pontos) {
  const maior = pontos.reduce((m, p) => Math.max(m, p.kg), 0);
  const iPico = maior > 0 ? pontos.findIndex((p) => p.kg === maior) : -1;
  const marcados = pontos.map((p, i) => ({ ...p, pico: i === iPico }));
  return { pontos: marcados, pico: iPico >= 0 ? marcados[iPico] : null };
}

function acumular(pratos, campo, chaveDe) {
  const mapa = new Map();
  pratos.forEach((p) => {
    if (!p[campo]) return;
    const chave = chaveDe(new Date(p[campo]));
    const cur = mapa.get(chave) || { kg: 0, pratos: 0, valor: 0 };
    cur.kg += p.kg;
    cur.pratos += 1;
    cur.valor += p.valor;
    mapa.set(chave, cur);
  });
  return mapa;
}

const ponto = (chave, rotulo, v) => ({
  chave, rotulo, kg: gramas(v?.kg || 0), pratos: v?.pratos || 0, valor: centavos(v?.valor || 0),
});

/** kg por horário do dia (hora da pesagem), só na faixa com movimento. */
export function kgPorHorario(pratos) {
  const mapa = acumular(pratos, "hora", (d) => d.getHours());
  const posicoes = [...mapa.keys()].map((h) => HORAS_COMERCIAIS.indexOf(h));
  if (!posicoes.length) return { pontos: [], pico: null };
  const horas = HORAS_COMERCIAIS.slice(Math.min(...posicoes), Math.max(...posicoes) + 1);
  return marcarPico(horas.map((h) => ponto(String(h), rotuloHora(h), mapa.get(h))));
}

const inicioDoDia = (data) => { const d = new Date(data); d.setHours(0, 0, 0, 0); return d; };
const fimDoDia = (data) => { const d = new Date(data); d.setHours(23, 59, 59, 999); return d; };

/** kg por dia do período (dias sem prato aparecem zerados); acima de 62 dias, por mês. */
export function kgPorDia(pratos, intervalo, agora = new Date()) {
  const comDia = pratos.filter((p) => p.dia);
  if (!comDia.length || !intervalo) return { granularidade: "dia", pontos: [], pico: null };
  const primeiro = comDia.reduce((m, p) => Math.min(m, new Date(p.dia).getTime()), Infinity);
  const inicio = inicioDoDia(intervalo[0].getTime() > 0 ? intervalo[0] : primeiro);
  const termino = intervalo[1] > fimDoDia(agora) ? fimDoDia(agora) : intervalo[1];
  const dias = Math.round((inicioDoDia(termino) - inicio) / DIA_MS) + 1;

  if (dias <= 62) {
    const mapa = acumular(comDia, "dia", chaveDia);
    const pontos = Array.from({ length: Math.max(1, dias) }, (_, i) => {
      const d = new Date(inicio);
      d.setDate(d.getDate() + i);
      const chave = chaveDia(d);
      return ponto(chave, `${chave.slice(8)}/${chave.slice(5, 7)}`, mapa.get(chave));
    });
    return { granularidade: "dia", ...marcarPico(pontos) };
  }

  const chaveMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const mapa = acumular(comDia, "dia", chaveMes);
  const pontos = [];
  for (let d = new Date(inicio.getFullYear(), inicio.getMonth(), 1); d <= termino; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    pontos.push(ponto(chaveMes(d), `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, mapa.get(chaveMes(d))));
  }
  return { granularidade: "mes", ...marcarPico(pontos) };
}

/** Quanto cada produto por quilo vendeu (lojas com mais de um, ex.: buffet e churrasco). */
export function kgPorProduto(pratos) {
  const mapa = new Map();
  pratos.forEach((p) => {
    const cur = mapa.get(p.nome) || { nome: p.nome, kg: 0, pratos: 0, valor: 0 };
    cur.kg += p.kg;
    cur.pratos += 1;
    cur.valor += p.valor;
    mapa.set(p.nome, cur);
  });
  return [...mapa.values()]
    .map((g) => ({ ...g, kg: gramas(g.kg), valor: centavos(g.valor), pesoMedioKg: g.kg / g.pratos, precoMedioKg: g.kg > 0 ? g.valor / g.kg : null }))
    .sort((a, b) => b.kg - a.kg);
}

/**
 * Tudo que a tela precisa, a partir de todos os pedidos e do período escolhido.
 * `anterior` traz o mesmo cálculo no período anterior (null quando não há base).
 */
export function relatorioVendasPorQuilo({ orders, periodo, ini, fim, agora = new Date() }) {
  const intervalo = intervaloPeriodo(periodo, ini, fim, agora);
  const pratos = pratosDosPedidos(pedidosNoIntervalo(orders, intervalo));
  const atual = totais(pratos);

  const intAnt = intervaloAnterior(periodo, ini, fim, agora);
  const pratosAnt = pratosDosPedidos(pedidosNoIntervalo(orders, intAnt));
  const anterior = pratosAnt.length ? totais(pratosAnt) : null;

  return {
    ...atual,
    anterior,
    variacao: {
      kg: anterior ? variacaoPct(atual.kg, anterior.kg) : null,
      pratos: anterior ? variacaoPct(atual.pratos, anterior.pratos) : null,
      faturamento: anterior ? variacaoPct(atual.faturamento, anterior.faturamento) : null,
    },
    porDia: kgPorDia(pratos, intervalo, agora),
    porHorario: kgPorHorario(pratos),
    porProduto: kgPorProduto(pratos),
  };
}

/** "1,234 kg" — kg com 3 casas (gramas), como na balança. */
export function formatarKg(kg) {
  if (kg == null) return "—";
  return `${Number(kg).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;
}

/** Peso de prato em gramas quando cabe ("642 g"), senão em kg. */
export function formatarPesoPrato(kg) {
  if (kg == null) return "—";
  return kg < 1 ? `${Math.round(kg * 1000).toLocaleString("pt-BR")} g` : formatarKg(kg);
}
