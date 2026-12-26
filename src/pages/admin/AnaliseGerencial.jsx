import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { AvisoErro, Carregando, Cartao, GraficoTendencia, Vazio } from "../../components/graficos/Graficos.jsx";
import { CORES } from "../../components/graficos/cores.js";
import { clientesNoPeriodo } from "../../lib/dashboard/analiseDashboard.js";
import { resumoFinanceiro } from "../../lib/financeiro.js";
import { pedidosNoIntervalo, porCanal, porFormaPagamento, rankingProdutos, resumoVendas } from "../../lib/relatorios/analiseVendas.js";
import { altasEQuedas, comparar, compararGrupos, intervalosComparados, textoDoIntervalo } from "../../lib/relatorios/comparativoVendas.js";
import { formatCurrency as moeda } from "../pdv/pdvHelpers.js";
import { Titulo } from "./blocosGerenciais.jsx";
import CabecalhoDoPainel from "./CabecalhoDoPainel.jsx";
import { decimal, inteiro, useFiltroDePeriodo, useIndicadoresGerenciais } from "./indicadoresGerenciais.js";

const NEUTRO = "#667085";
const BOM = "#1F7A3D";
// Compara o que a tela mostra: 2,52 contra 2,50 aparece como "Igual", não como "+0".
const umaCasa = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** Selo da diferença: verde quando melhorou, vermelho quando piorou. */
function Diferenca({ dado, formatar, inverter = false }) {
  const { diferenca, pct } = dado;
  if (diferenca == null) return <span className="text-[11px] text-[#667085]">Sem comparação</span>;
  const igual = diferenca === 0;
  const subiu = diferenca > 0;
  const cor = igual ? NEUTRO : subiu !== inverter ? BOM : CORES.perigo;
  const Icone = igual ? Minus : subiu ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex w-fit max-w-full flex-wrap items-center gap-x-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums" style={{ color: cor, background: `${cor}14` }}>
      <Icone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {igual ? "Igual" : <>{subiu ? "+" : "−"}{formatar(Math.abs(diferenca))}</>}
      {!igual && pct != null && <span>({subiu ? "+" : ""}{Math.round(pct)}%)</span>}
    </span>
  );
}

/** Um indicador: valor atual em destaque, o anterior logo abaixo e a diferença. */
function CartaoComparado({ rotulo, dado, formatar, inverter }) {
  const texto = (v) => (v == null ? "—" : formatar(v));
  return (
    <article className="pp-cartao-valor flex min-w-0 flex-col gap-1.5 rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-4">
      <h3 className="text-[10.5px] font-semibold uppercase leading-snug tracking-wider text-[#667085]">{rotulo}</h3>
      <p className="pp-valor-cartao font-semibold leading-tight tracking-tight text-[#012E46] [overflow-wrap:anywhere]">{texto(dado.atual)}</p>
      <p className="text-[12px] tabular-nums text-[#667085]">Antes: {texto(dado.anterior)}</p>
      <div className="mt-auto"><Diferenca dado={dado} formatar={formatar} inverter={inverter} /></div>
    </article>
  );
}

function ListaComparada({ linhas, vazio }) {
  if (!linhas.length) return <Vazio titulo={vazio} dica="" compactoAltura />;
  return (
    <ul className="divide-y divide-[#F1F4F6]">
      {linhas.map((l) => (
        <li key={l.rotulo} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold leading-snug text-[#012E46] [overflow-wrap:anywhere]">{l.rotulo}</p>
            <p className="text-[12px] tabular-nums text-[#667085]">{moeda(l.atual)} · antes {moeda(l.anterior)}</p>
          </div>
          <div className="shrink-0"><Diferenca dado={l} formatar={moeda} /></div>
        </li>
      ))}
    </ul>
  );
}

/** A comparação em uma frase, para quem só quer saber se subiu ou caiu. */
function frase({ diferenca, pct }) {
  if (diferenca === 0) return "O faturamento ficou igual ao do período anterior.";
  const percentual = pct == null ? "" : ` ${Math.abs(Math.round(pct))}%`;
  return `O faturamento ${diferenca > 0 ? "subiu" : "caiu"}${percentual} (${diferenca > 0 ? "+" : "−"}${moeda(Math.abs(diferenca))}).`;
}

// Só comparativos: cada informação é o período escolhido contra o anterior.
// A situação do momento e as pendências ficam no Dashboard.
export default function AnaliseGerencial({ orders = [], products = [], lojaNome = "", supabase = null, lojaId = null }) {
  const filtro = useFiltroDePeriodo("7");
  const { periodo, ini, fim } = filtro;
  const { dados, atual, serie, extras, temExtras, financeiro, lucroLiquido, semDados } = useIndicadoresGerenciais({ filtro, orders, products, supabase, lojaId });

  const intervalos = useMemo(() => intervalosComparados(periodo, ini, fim), [periodo, ini, fim]);
  const pedidos = useMemo(() => ({
    atual: pedidosNoIntervalo(orders, intervalos?.atual),
    anterior: pedidosNoIntervalo(orders, intervalos?.anterior),
  }), [orders, intervalos]);
  const antes = useMemo(() => resumoVendas(pedidos.anterior, products), [pedidos.anterior, products]);

  const grupos = useMemo(() => {
    const produtos = (pagos) => rankingProdutos(pagos, products).map((p) => ({ rotulo: p.nome, valor: p.valor }));
    return {
      produtos: altasEQuedas(compararGrupos(produtos(atual.pagos), produtos(antes.pagos))),
      canais: compararGrupos(porCanal(atual.pagos), porCanal(antes.pagos)),
      formas: compararGrupos(porFormaPagamento(atual.pagos), porFormaPagamento(antes.pagos)),
    };
  }, [atual.pagos, antes.pagos, products]);

  const despesasAntes = intervalos
    ? resumoFinanceiro(extras.lancamentos, { desde: intervalos.anterior[0], ate: intervalos.anterior[1] }).despesasPagasPeriodo
    : financeiro.despesasPagasPeriodo;
  const temLucro = temExtras && !extras.carregando && !extras.semFinanceiro;
  const faturamento = comparar(atual.faturamento, antes.faturamento);

  const cartoes = [
    { rotulo: "Faturamento", dado: faturamento, formatar: moeda },
    { rotulo: "Pedidos pagos", dado: comparar(atual.qtdPagos, antes.qtdPagos), formatar: inteiro },
    { rotulo: "Ticket médio", dado: comparar(atual.ticket, antes.ticket), formatar: moeda },
    { rotulo: "Itens por pedido", dado: comparar(umaCasa(atual.itensPorPedido), umaCasa(antes.itensPorPedido)), formatar: decimal },
    { rotulo: "Itens vendidos", dado: comparar(umaCasa(atual.itens), umaCasa(antes.itens)), formatar: decimal },
    { rotulo: "Clientes identificados", dado: comparar(clientesNoPeriodo(pedidos.atual), clientesNoPeriodo(pedidos.anterior)), formatar: inteiro },
    { rotulo: "Cancelados", dado: comparar(atual.cancelados.qtd, antes.cancelados.qtd), formatar: inteiro, inverter: true },
    {
      rotulo: "Lucro líquido",
      dado: comparar(temLucro ? lucroLiquido : null, temLucro && antes.margem != null ? antes.margem - despesasAntes : null),
      formatar: (v) => (v < 0 ? `−${moeda(-v)}` : moeda(v)),
    },
  ];

  let conteudo;
  if (dados.carregando && semDados) conteudo = <Carregando />;
  else if (!intervalos) {
    conteudo = <Vazio titulo="Este período não tem com o que comparar." dica="Escolha Hoje, 7 dias, 30 dias, este mês ou um período com data inicial." />;
  } else {
    conteudo = (
      <>
        <div className="rounded-2xl border border-[#E5E7EB] bg-[rgba(1,46,70,0.035)] px-4 py-3">
          <p className="text-[13px] font-semibold text-[#012E46]" data-testid="periodos-comparados">
            {textoDoIntervalo(intervalos.atual)} comparado com {textoDoIntervalo(intervalos.anterior)}
            {periodo === "hoje" && " (ontem, dia inteiro)"}
          </p>
          <p className="mt-0.5 text-[13px] text-[#475467]">
            {pedidos.anterior.length ? frase(faturamento) : "Não há pedidos no período anterior, por isso não há percentual."}
          </p>
        </div>

        <section>
          <Titulo>Resultado</Titulo>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            {cartoes.map((c) => <CartaoComparado key={c.rotulo} {...c} />)}
          </div>
        </section>

        <Cartao titulo="Faturamento nos dois períodos"
          descricao={serie.granularidade === "hora" ? "Hora a hora" : serie.granularidade === "mes" ? "Mês a mês, sem a linha do período anterior" : "Dia a dia"}>
          <GraficoTendencia pontos={serie.pontos} temAnterior={serie.temAnterior} />
        </Cartao>

        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
          <Cartao titulo="Produtos em alta" descricao="Os que mais cresceram em valor">
            <ListaComparada linhas={grupos.produtos.altas} vazio="Nenhum produto vendeu mais que antes." />
          </Cartao>
          <Cartao titulo="Produtos em queda" descricao="Os que mais perderam valor">
            <ListaComparada linhas={grupos.produtos.quedas} vazio="Nenhum produto vendeu menos que antes." />
          </Cartao>
          <Cartao titulo="Canais de venda" descricao="Onde o faturamento mudou">
            <ListaComparada linhas={grupos.canais} vazio="Nenhuma venda nos dois períodos." />
          </Cartao>
          <Cartao titulo="Formas de pagamento" descricao="Como os clientes pagaram">
            <ListaComparada linhas={grupos.formas} vazio="Nenhuma venda nos dois períodos." />
          </Cartao>
        </div>

        <p className="pb-2 text-center text-[11px] text-[var(--pp-text-muted)]">Faturamento conta somente pedidos pagos.</p>
      </>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <CabecalhoDoPainel titulo="Análise Gerencial" lojaNome={lojaNome} filtro={filtro} dados={dados} />
      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}
      {extras.semFinanceiro && <AvisoErro mensagem="Não foi possível carregar as despesas. O lucro líquido fica sem valor até recarregar a página." />}
      {conteudo}
    </div>
  );
}
