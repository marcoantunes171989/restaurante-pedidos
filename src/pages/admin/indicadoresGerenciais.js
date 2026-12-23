// Cálculos do período usados pelo Dashboard e pela Análise Gerencial: as duas
// telas partem dos mesmos números, para um valor nunca divergir do outro.
import { useEffect, useMemo, useState } from "react";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { clientesNoPeriodo, mesasAbertasAgora, prioridades } from "../../lib/dashboard/analiseDashboard.js";
import { abaixoDoMinimo, intervaloAnterior, intervaloPeriodo, pedidosNoIntervalo, rankingProdutos, resumoEstoque, resumoVendas, rotuloComparacao, serieTemporal, variacaoPct } from "../../lib/relatorios/analiseVendas.js";
import { resumoFinanceiro } from "../../lib/financeiro.js";
import { listarDocumentosFiscais, resumoFiscalPeriodo } from "../../lib/fiscal/notasFiscais.js";
import { listarVendasCaixa } from "../../lib/fiscal/vendaCaixa.js";
import { fetchLancamentos } from "../../lib/supabase.js";

export const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
export const decimal = (v) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const emEstoque = (produto) => Number(produto.estoque) || 0;

const PERIODO_PADRAO = "hoje";
const SEM_DATA = "";

// Período, data inicial e final escolhidos no filtro do topo.
export function useFiltroDePeriodo() {
  const [periodo, setPeriodo] = useState(PERIODO_PADRAO);
  const [ini, setIni] = useState(SEM_DATA);
  const [fim, setFim] = useState(SEM_DATA);
  return { periodo, setPeriodo, ini, setIni, fim, setFim };
}

export function useIndicadoresGerenciais({ filtro, orders, products, supabase, lojaId }) {
  const { periodo, ini, fim } = filtro;
  const dados = useDadosVendas();
  const [extras, setExtras] = useState({ carregando: true, lancamentos: [], registrosCaixa: [], documentosFiscais: [] });

  // Financeiro (lançamentos) e fiscal (notas emitidas / venda balcão) não vêm
  // prontos do App — o Dashboard busca os dois por conta própria, como as
  // telas de Financeiro e Notas Emitidas já fazem. Front tolerante: qualquer
  // falha (migration pendente, sem permissão) só deixa a seção vazia.
  const temExtras = !!supabase && lojaId != null;
  useEffect(() => {
    if (!temExtras) return undefined;
    let vivo = true;
    Promise.all([
      fetchLancamentos(lojaId),
      listarVendasCaixa(supabase, lojaId).then((r) => (r.ok ? r.vendas : [])),
      listarDocumentosFiscais(supabase, lojaId, { limite: 200 }).catch(() => []),
    ]).then(([lancamentos, registrosCaixa, documentosFiscais]) => {
      if (vivo) setExtras({ carregando: false, lancamentos, registrosCaixa, documentosFiscais });
    });
    return () => { vivo = false; };
  }, [temExtras, supabase, lojaId]);

  // Janela do período escolhido; "tudo" não limita (null).
  const intervaloAtual = useMemo(() => (periodo === "tudo" ? null : intervaloPeriodo(periodo, ini, fim)), [periodo, ini, fim]);
  const filtrados = useMemo(() => (intervaloAtual ? pedidosNoIntervalo(orders, intervaloAtual) : orders), [orders, intervaloAtual]);
  const anteriores = useMemo(() => pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim)), [orders, periodo, ini, fim]);
  const atual = useMemo(() => resumoVendas(filtrados, products), [filtrados, products]);
  const anterior = useMemo(() => (anteriores.length ? resumoVendas(anteriores, products) : null), [anteriores, products]);
  const serie = useMemo(() => serieTemporal({ orders, periodo, ini, fim }), [orders, periodo, ini, fim]);
  const topProdutos = useMemo(() => rankingProdutos(atual.pagos, products).slice(0, 5), [atual.pagos, products]);
  const reposicao = useMemo(() => products.filter(abaixoDoMinimo).sort((a, b) => emEstoque(a) - emEstoque(b)), [products]);
  const mesas = mesasAbertasAgora(orders);
  const identificados = clientesNoPeriodo(filtrados);
  const acoes = prioridades({ atual, anterior, semEstoque: reposicao.length });

  const comparadoA = rotuloComparacao(periodo);
  const delta = (campo) => (anterior ? variacaoPct(atual[campo], anterior[campo]) : null);
  const serieDe = (campo) => serie.pontos.map(campo);
  const semDados = orders.length === 0;

  const estoque = useMemo(() => resumoEstoque(products, atual.pagos), [products, atual.pagos]);
  const financeiro = useMemo(
    () => resumoFinanceiro(extras.lancamentos, { desde: intervaloAtual?.[0] ?? null, ate: intervaloAtual?.[1] ?? null }),
    [extras.lancamentos, intervaloAtual],
  );
  const fiscal = useMemo(
    () => resumoFiscalPeriodo(extras.documentosFiscais, extras.registrosCaixa, intervaloAtual),
    [extras.documentosFiscais, extras.registrosCaixa, intervaloAtual],
  );
  const lucroLiquido = atual.margem == null ? null : atual.margem - financeiro.despesasPagasPeriodo;

  return {
    periodo, dados, extras, temExtras, atual, anterior, serie, topProdutos, reposicao, mesas, identificados, acoes,
    comparadoA, delta, serieDe, semDados, estoque, financeiro, fiscal, lucroLiquido,
  };
}
