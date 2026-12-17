import { useEffect, useMemo, useState } from "react";
import { Armchair, Banknote, CircleCheck, ClipboardList, Clock, HandCoins, Receipt, ShoppingBag, Wallet, XCircle } from "lucide-react";
import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import {
  Carregando,
  AvisoErro,
  Cartao,
  Composicao,
  GradeIndicadores,
  GraficoTendencia,
  Indicador,
  LinkCartao,
  Ranking,
  SituacaoDados,
  Vazio,
} from "../../components/graficos/Graficos.jsx";
import { CORES } from "../../components/graficos/cores.js";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { clientesNoPeriodo, mesasAbertasAgora, prioridades } from "../../lib/dashboard/analiseDashboard.js";
import {
  abaixoDoMinimo,
  intervaloAnterior,
  intervaloPeriodo,
  pedidosNoIntervalo,
  rankingProdutos,
  resumoEstoque,
  resumoVendas,
  rotuloComparacao,
  serieTemporal,
  variacaoPct,
} from "../../lib/relatorios/analiseVendas.js";
import { resumoFinanceiro } from "../../lib/financeiro.js";
import { listarDocumentosFiscais, resumoFiscalPeriodo } from "../../lib/fiscal/notasFiscais.js";
import { listarVendasCaixa } from "../../lib/fiscal/vendaCaixa.js";
import { fetchLancamentos } from "../../lib/supabase.js";
import { formatCurrency } from "../pdv/pdvHelpers.js";

const PRIORIDADE = {
  alta: { rotulo: "Alta", fundo: "rgba(200,30,74,0.08)", cor: "#C81E4A" },
  media: { rotulo: "Média", fundo: "rgba(243,133,37,0.12)", cor: "#F38525" },
  baixa: { rotulo: "Baixa", fundo: "rgba(1,46,70,0.06)", cor: "#012E46" },
};

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");
const decimal = (v) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

function Titulo({ children }) {
  return <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{children}</h2>;
}

function MiniEstatistica({ rotulo, valor }) {
  return (
    <div className="rounded-xl bg-[rgba(1,46,70,0.035)] px-3 py-2">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="text-base font-semibold text-[#012E46]">{valor}</dd>
    </div>
  );
}

/**
 * Painel do momento: o que está pendente, o resultado do período e o que
 * fazer. A análise detalhada de cada assunto fica nos Relatórios.
 */
export default function DashboardGerencial({
  orders = [],
  products = [],
  clientes = [],
  lojaNome = "",
  supabase = null,
  lojaId = null,
  irParaProdutos = () => {},
  irParaRelatorio = () => {},
}) {
  const [periodo, setPeriodo] = useState("hoje");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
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
  const filtrados = useMemo(
    () => (intervaloAtual ? pedidosNoIntervalo(orders, intervaloAtual) : orders),
    [orders, intervaloAtual],
  );
  const anteriores = useMemo(() => pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim)), [orders, periodo, ini, fim]);
  const atual = useMemo(() => resumoVendas(filtrados, products), [filtrados, products]);
  const anterior = useMemo(() => (anteriores.length ? resumoVendas(anteriores, products) : null), [anteriores, products]);
  const serie = useMemo(() => serieTemporal({ orders, periodo, ini, fim }), [orders, periodo, ini, fim]);
  const topProdutos = useMemo(() => rankingProdutos(atual.pagos, products).slice(0, 5), [atual.pagos, products]);
  const reposicao = useMemo(() => {
    const emEstoque = (produto) => Number(produto.estoque) || 0;
    return products.filter(abaixoDoMinimo).sort((a, b) => emEstoque(a) - emEstoque(b));
  }, [products]);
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

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="page-title text-xl font-semibold tracking-tight text-[#012E46]">Dashboard</h1>
          <p className="text-xs text-[var(--pp-text-muted)]">{lojaNome || "Loja selecionada"}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />
          <SituacaoDados dados={dados} />
        </div>
      </header>

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && semDados ? <Carregando /> : (
        <>
          <section>
            <Titulo>Operação</Titulo>
            <GradeIndicadores>
              <Indicador rotulo="Em aberto" valor={inteiro(atual.emAberto.qtd)} icone={ClipboardList} alerta={atual.emAberto.qtd > 0}
                detalhe={atual.emAberto.qtd ? `${formatCurrency(atual.emAberto.valor)} a receber` : "Nenhum pedido pendente"} />
              <Indicador rotulo="Aguardando pagamento" valor={inteiro(atual.aguardando.qtd)} icone={Wallet} alerta={atual.aguardando.qtd > 0}
                detalhe={atual.aguardando.qtd ? `${formatCurrency(atual.aguardando.valor)} no caixa` : "Nenhuma conta pedida"} />
              <Indicador rotulo="Mesas abertas" valor={inteiro(mesas)} icone={Armchair} detalhe={mesas ? "Neste momento" : "Salão livre"} />
              <Indicador rotulo="Cancelados" valor={inteiro(atual.cancelados.qtd)} icone={XCircle}
                detalhe={atual.cancelados.qtd ? `${formatCurrency(atual.cancelados.valor)} não vendidos` : "Nenhum no período"}
                variacao={anterior ? variacaoPct(atual.cancelados.qtd, anterior.cancelados.qtd) : null} comparadoA={comparadoA} inverter />
            </GradeIndicadores>
          </section>

          <section>
            <Titulo>Resultado do período</Titulo>
            <GradeIndicadores colunas={5}>
              <Indicador rotulo="Faturamento" valor={formatCurrency(atual.faturamento)} icone={Banknote}
                variacao={delta("faturamento")} comparadoA={comparadoA} serie={serieDe((p) => p.valor)}
                detalhe={atual.taxa > 0 ? `Inclui ${formatCurrency(atual.taxa)} de taxa de serviço` : null} />
              <Indicador rotulo="Pedidos pagos" valor={inteiro(atual.qtdPagos)} icone={CircleCheck}
                variacao={delta("qtdPagos")} comparadoA={comparadoA} serie={serieDe((p) => p.qtd)}
                detalhe={atual.totalPedidos ? `de ${inteiro(atual.totalPedidos)} pedido(s) no período` : null} />
              <Indicador rotulo="Ticket médio" valor={atual.ticket == null ? "—" : formatCurrency(atual.ticket)} icone={Receipt}
                variacao={delta("ticket")} comparadoA={comparadoA} serie={serieDe((p) => (p.qtd ? p.valor / p.qtd : 0))} />
              <Indicador rotulo="Itens por pedido" valor={decimal(atual.itensPorPedido)} icone={ShoppingBag}
                variacao={delta("itensPorPedido")} comparadoA={comparadoA}
                detalhe={atual.itens ? `${inteiro(atual.itens)} item(ns) vendidos` : null} />
              <Indicador rotulo="Lucro líquido" valor={extras.carregando ? "—" : (lucroLiquido == null ? "—" : formatCurrency(lucroLiquido))} icone={HandCoins}
                detalhe={atual.margem == null ? "Cadastre o custo dos produtos" : "Margem bruta menos despesas pagas"} />
            </GradeIndicadores>
          </section>

          <div className="grid gap-3 xl:grid-cols-3 xl:items-start">
            <Cartao className="xl:col-span-2" titulo="Evolução do faturamento"
              descricao={serie.granularidade === "hora" ? "Hora a hora" : serie.granularidade === "mes" ? "Mês a mês" : "Dia a dia"}
              acao={<LinkCartao onClick={() => irParaRelatorio("geral")}>Análise completa</LinkCartao>}>
              <GraficoTendencia pontos={serie.pontos} temAnterior={serie.temAnterior}
                rotuloAnterior={periodo === "hoje" ? "Ontem" : "Período anterior"}
                rotuloAtual={periodo === "hoje" ? "Hoje" : "Período atual"} />
            </Cartao>

            <Cartao titulo="O que fazer agora" descricao="Em ordem de urgência">
              {acoes.length === 0 ? (
                <Vazio titulo="Nenhuma pendência." dica="Sem contas, estoque ou quedas para tratar." />
              ) : (
                <ul className="space-y-2">
                  {acoes.map((a) => (
                    <li key={a.id} className="rounded-xl border border-[var(--pp-border)] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold leading-snug text-[#012E46]">{a.titulo}</p>
                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                          style={{ background: PRIORIDADE[a.prio].fundo, color: PRIORIDADE[a.prio].cor }}>{PRIORIDADE[a.prio].rotulo}</span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-[var(--pp-text-muted)]">{a.texto}</p>
                      {a.destino && <LinkCartao onClick={() => irParaRelatorio(a.destino)}>Ver relatório</LinkCartao>}
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <Cartao className="lg:col-span-2" titulo="Produtos que mais faturam" descricao="Cinco primeiros do período"
              acao={<LinkCartao onClick={() => irParaRelatorio("vendas")}>Ranking completo</LinkCartao>}>
              <Ranking vazio="Nenhuma venda no período."
                itens={topProdutos.map((p) => ({
                  chave: p.nome,
                  rotulo: p.nome,
                  valor: p.valor,
                  detalhe: `${inteiro(p.qtd)} un. · ${p.participacao.toFixed(0)}% das vendas`,
                }))} />
            </Cartao>

            <div className="flex min-w-0 flex-col gap-3">
              <Cartao titulo="Repor estoque" descricao="Zerados ou abaixo do mínimo"
                acao={<LinkCartao onClick={irParaProdutos}>Abrir cardápio</LinkCartao>}>
                {reposicao.length === 0 ? (
                  <p className="text-sm text-[var(--pp-text-muted)]">Nenhum produto com estoque controlado precisa de reposição.</p>
                ) : (
                  <ul className="divide-y divide-[#F1F4F6]">
                    {reposicao.slice(0, 5).map((p) => (
                      <li key={p.id ?? p.name} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                        <span className="min-w-0 truncate font-semibold text-[var(--pp-text)]">{p.name}</span>
                        <span className="shrink-0 font-semibold" style={{ color: (Number(p.estoque) || 0) <= 0 ? "#C81E4A" : "#F38525" }}>
                          {(Number(p.estoque) || 0) <= 0 ? "Zerado" : `${p.estoque} un.`}
                        </span>
                      </li>
                    ))}
                    {reposicao.length > 5 && <li className="pt-1.5 text-xs text-[var(--pp-text-muted)]">+{reposicao.length - 5} produto(s) no relatório de estoque</li>}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo="Clientes no período" acao={<LinkCartao onClick={() => irParaRelatorio("clientes")}>Ver clientes</LinkCartao>}>
                <p className="flex items-baseline gap-2">
                  <span className="text-xl font-semibold tabular-nums text-[#012E46]">{inteiro(identificados)}</span>
                  <span className="text-xs text-[var(--pp-text-muted)]">identificado(s) · {inteiro(clientes.length)} cadastrado(s)</span>
                </p>
              </Cartao>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <Cartao titulo="Financeiro" descricao="Lançamentos da empresa (contas a pagar e a receber)">
              {!temExtras ? (
                <Vazio titulo="Indisponível nesta tela." dica="" compactoAltura />
              ) : extras.carregando ? (
                <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
              ) : (
                <dl className="grid grid-cols-2 gap-2">
                  <MiniEstatistica rotulo="A receber" valor={formatCurrency(financeiro.aReceber)} />
                  <MiniEstatistica rotulo="A pagar" valor={formatCurrency(financeiro.aPagar)} />
                </dl>
              )}
            </Cartao>

            <Cartao titulo="Estoque" descricao={`${estoque.controlados} produto(s) com controle de estoque`}
              acao={<LinkCartao onClick={() => irParaRelatorio("estoque")}>Ver relatório</LinkCartao>}>
              <dl className="grid grid-cols-2 gap-2">
                <MiniEstatistica rotulo="Valor em estoque" valor={formatCurrency(estoque.valorTotal)} />
                <MiniEstatistica rotulo="Unidades" valor={inteiro(estoque.unidades)} />
              </dl>
              {estoque.valorParado > 0 && (
                <p className="mt-2 text-xs text-[var(--pp-laranja)]">{formatCurrency(estoque.valorParado)} em estoque parado (sem venda no período).</p>
              )}
            </Cartao>

            <Cartao titulo="Documentos fiscais" descricao="NF-e, NFC-e e venda balcão autorizadas no período">
              {!temExtras ? (
                <Vazio titulo="Indisponível nesta tela." dica="" compactoAltura />
              ) : extras.carregando ? (
                <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
              ) : (
                <Composicao vazio="Nenhum documento fiscal no período."
                  partes={[
                    { rotulo: "NF-e", valor: fiscal.nfe.valor, cor: CORES.petroleo, detalhe: `${inteiro(fiscal.nfe.qtd)} emitida(s)` },
                    { rotulo: "NFC-e", valor: fiscal.nfce.valor, cor: CORES.laranja, detalhe: `${inteiro(fiscal.nfce.qtd)} emitida(s)` },
                    { rotulo: "Venda Balcão", valor: fiscal.balcao.valor, cor: CORES.rampa[0], detalhe: `${inteiro(fiscal.balcao.qtd)} venda(s)` },
                  ]} />
              )}
            </Cartao>
          </div>

          <p className="flex items-center justify-center gap-1.5 pb-2 text-center text-[11px] text-[var(--pp-text-muted)]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Faturamento conta somente pedidos pagos.
          </p>
        </>
      )}
    </div>
  );
}
