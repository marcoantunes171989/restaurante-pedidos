import React, { useMemo, useState } from "react";
import { Clock, Monitor, Package, Receipt, Scale, ShoppingBag, Star, Store, Users } from "lucide-react";
import { AvisoErro, Carregando, SituacaoDados } from "../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../components/graficos/contextoDados.js";
import FallbackPainel from "../components/FallbackPainel.jsx";
import FiltroPeriodo from "../components/FiltroPeriodo.jsx";
import { FilterChip } from "../components/Prime";
import { IconRelatorios } from "../components/PrimeIcons";
import { formatarDataBR } from "../lib/formatarDataBR.js";
import { supabase } from "../lib/supabase";
import { ICONE_LARANJA_9 } from "../lib/estilosAdmin.js";
import { ehIdRelatorioValido, relatorioVisivelNaLoja } from "../lib/relatoriosNav";
import { ehPago, intervaloPeriodo } from "../lib/relatorios/analiseVendas.js";
import { CuponsProdutoModal } from "./relatorios/CuponsProdutoModal.jsx";
import { RelatorioCupom } from "./relatorios/RelatorioCupom.jsx";
import { RelatorioEstoque } from "./relatorios/RelatorioEstoque.jsx";
import { RelatorioPermanencia } from "./relatorios/RelatorioPermanencia.jsx";
import { RelatorioSatisfacao } from "./relatorios/RelatorioSatisfacao.jsx";
import { RelatorioClientes } from "./relatorios/RelatorioClientes.jsx";
import { RELATORIOS_SUBMENU_LABELS } from "./relatoriosMenu.js";

// ════════════════════════════════════════════════════════════
//  Relatórios de vendas — filtros + exportação (Excel/PDF/imprimir)
// ════════════════════════════════════════════════════════════

// Cada aba pesada é carregada só quando aberta.
const RelatorioVisaoGeral = React.lazy(() => import("../pages/admin/relatorios/RelatorioVisaoGeral.jsx"));
const RelatorioControleCanais = React.lazy(() => import("../pages/admin/relatorios/RelatorioControleCanais.jsx"));
const RelatorioVendas = React.lazy(() => import("../pages/admin/relatorios/RelatorioVendas.jsx"));
const RelatorioVendasPorPdv = React.lazy(() => import("../pages/admin/relatorios/RelatorioVendasPorPdv.jsx"));
const RelatorioVendasPorQuilo = React.lazy(() => import("../pages/admin/relatorios/RelatorioVendasPorQuilo.jsx"));
const HistoricoVendas = React.lazy(() => import("../pages/admin/relatorios/HistoricoVendas.jsx"));
const MovimentacoesEstoque = React.lazy(() => import("../pages/admin/relatorios/MovimentacoesEstoque.jsx"));

const ROTULOS_PERIODO = {
  hoje: "Hoje", ontem: "Ontem", "7": "Últimos 7 dias", "15": "Últimos 15 dias", "30": "Últimos 30 dias",
  mes: "Este mês", tudo: "Todo o período",
};

const DESCRICAO_RELATORIO = {
  geral: "Resultado do período: quanto, quando e por onde você vende.",
  vendas: "Produtos, categorias e combinações que mais faturam.",
  canais: "Quanto cada canal representa nos pedidos, com o período anterior.",
  pdv: "Faturamento, ticket e formas de pagamento de cada PDV.",
  quilo: "Quilos, pratos e horário de pico do buffet.",
  cupom: "Cada venda paga: valores, tempos e itens.",
  estoque: "Situação, reposição e dinheiro parado em estoque.",
  clientes: "Quem compra, com que frequência e quem procurar.",
  permanencia: "Quanto tempo cada atendimento leva até o pagamento.",
  satisfacao: "Notas, NPS e comentários da pesquisa.",
};

// Atalhos da Visão geral para as demais abas (na ordem de exibição).
const ATALHOS_DA_VISAO_GERAL = [
  { aba: "canais", icone: Store, titulo: "Canais", texto: "Entrega, WhatsApp, balcão, mesa…" },
  { aba: "vendas", icone: ShoppingBag, titulo: "Vendas", texto: "Produtos e curva ABC" },
  { aba: "pdv", icone: Monitor, titulo: "Vendas por PDV", texto: "Faturamento de cada ponto de venda" },
  { aba: "quilo", icone: Scale, titulo: "Vendas por quilo", texto: "Quilos, pratos e pico do buffet", soComPeso: true },
  { aba: "cupom", icone: Receipt, titulo: "Cupom / Mesa / Comanda", texto: "Venda a venda" },
  { aba: "estoque", icone: Package, titulo: "Estoque", texto: "Reposição e cobertura" },
  { aba: "clientes", icone: Users, titulo: "Clientes", texto: "Frequência e retorno" },
  { aba: "permanencia", icone: Clock, titulo: "Permanência", texto: "Tempo até o pagamento" },
  { aba: "satisfacao", icone: Star, titulo: "Satisfação", texto: "Notas e comentários" },
];

// Mantém os itens sem data de criação (não dá para excluí-los pelo período).
function dentroDoPeriodo(registros, periodo, ini, fim, campoData) {
  if (periodo === "tudo") return registros;
  const [inicio, fimDoPeriodo] = intervaloPeriodo(periodo, ini, fim);
  return registros.filter((registro) => {
    if (!registro[campoData]) return true;
    const data = new Date(registro[campoData]);
    return data >= inicio && data <= fimDoPeriodo;
  });
}

function AtalhoRelatorio({ icone: Icone, titulo, texto, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-start gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3 text-left transition hover:border-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/10 text-[#012E46]"><Icone className="h-4 w-4" aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#012E46]">{titulo}</span>
        <span className="block text-[11px] leading-snug text-[var(--pp-text-muted)]">{texto}</span>
      </span>
    </button>
  );
}

/** Alterna entre as duas visões de uma aba de relatório. */
export function AlternarVisao({ rotulo, valor, onMudar, opcoes }) {
  return (
    <div role="group" aria-label={rotulo} className="pp-filter-panel flex flex-wrap gap-2">
      {opcoes.map(([id, texto]) => <FilterChip key={id} size="sm" selected={valor === id} label={texto} onClick={() => onMudar(id)} />)}
    </div>
  );
}

function CabecalhoDoRelatorio({ aba, periodo, aoMudarPeriodo, ini, aoMudarIni, fim, aoMudarFim, dados }) {
  const titulo = aba === "geral" ? "Relatórios" : `Relatórios — ${RELATORIOS_SUBMENU_LABELS[aba]}`;
  return (
    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="min-w-0">
        <h2 className="page-title flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-dash-navy">
          <span className={ICONE_LARANJA_9}><IconRelatorios /></span>
          {titulo}
        </h2>
        <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">{DESCRICAO_RELATORIO[aba]}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        <div className="pp-filter-panel min-w-0">
          <FiltroPeriodo valor={periodo} onMudar={aoMudarPeriodo} ini={ini} fim={fim} onIni={aoMudarIni} onFim={aoMudarFim} />
        </div>
        <SituacaoDados dados={dados} />
      </div>
    </div>
  );
}

export function RelatoriosAdmin({ pdvs = [], orders, products, lojaInfo, pesquisas = [], irParaMesas = () => {}, irParaProdutos = () => {}, currentUser = null, aba: abaProp = "geral", onAbaChange = () => {}, vendePorPeso = false }) {
  const [periodo, setPeriodo] = useState("7");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [drill, setDrill] = useState(null); // produto clicado → cupons
  const [visaoVendas, setVisaoVendas] = useState("analise"); // analise | historico
  const [visaoEstoque, setVisaoEstoque] = useState("situacao"); // situacao | movimentos
  const dados = useDadosVendas();

  // A aba é controlada pelo App (fonte única: o estado central ligado à URL),
  // sem estado local. Aba inválida/ausente cai em "geral"; "quilo" só existe
  // para loja com produto por peso (balança).
  const aba = ehIdRelatorioValido(abaProp) && relatorioVisivelNaLoja(abaProp, { vendePorPeso }) ? abaProp : "geral";

  const filtrados = useMemo(() => dentroDoPeriodo(orders, periodo, ini, fim, "createdAtISO"), [orders, periodo, ini, fim]);
  const rotuloPeriodo = periodo === "periodo"
    ? `${formatarDataBR(ini) || "início"} a ${formatarDataBR(fim) || "hoje"}`
    : ROTULOS_PERIODO[periodo];
  const comum = { orders, products, filtrados, periodo, ini, fim, lojaInfo };
  const lojaDaConsulta = lojaInfo?.id ?? null;
  const chaveDaLoja = lojaInfo?.id ?? "todas";

  // Cupons (pedidos pagos) que contêm um determinado produto.
  const verCupons = (nome) => setDrill({ nome, cupons: filtrados.filter((o) => ehPago(o) && o.items.some((it) => it.name === nome)) });

  const atalhos = ATALHOS_DA_VISAO_GERAL.filter((a) => !a.soComPeso || vendePorPeso);

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <CabecalhoDoRelatorio
        aba={aba}
        periodo={periodo}
        aoMudarPeriodo={setPeriodo}
        ini={ini}
        aoMudarIni={setIni}
        fim={fim}
        aoMudarFim={setFim}
        dados={dados}
      />

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && orders.length === 0 ? <Carregando /> : (
        // Cada aba é React.lazy() sem Suspense próprio: sem este, a 1ª visita a
        // cada aba (chunk ainda não baixado) bolhava pro Suspense raiz (main.jsx)
        // e apagava a tela inteira (cabeçalho, menu) em vez de só este painel.
        <React.Suspense fallback={<FallbackPainel rotulo="Abrindo o relatório…" />}>
        <>
          {aba === "geral" && (
            <>
              <RelatorioVisaoGeral {...comum} irParaMesas={irParaMesas} irParaVendas={() => onAbaChange("vendas")} />
              <nav aria-label="Outros relatórios" className="grid gap-2 min-[400px]:grid-cols-2 lg:grid-cols-3">
                {atalhos.map(({ aba: destino, icone, titulo, texto }) => (
                  <AtalhoRelatorio key={destino} icone={icone} titulo={titulo} texto={texto} onClick={() => onAbaChange(destino)} />
                ))}
              </nav>
            </>
          )}
          {aba === "vendas" && (
            <>
              <AlternarVisao rotulo="Visão de vendas" valor={visaoVendas} onMudar={setVisaoVendas} opcoes={[["analise", "Análise"], ["historico", "Histórico de vendas"]]} />
              {visaoVendas === "analise"
                ? <RelatorioVendas {...comum} rotuloPeriodo={rotuloPeriodo} onVerCupons={verCupons} />
                : <HistoricoVendas key={chaveDaLoja} supabase={supabase} lojaId={lojaDaConsulta} periodo={periodo} ini={ini} fim={fim} />}
            </>
          )}
          {aba === "canais" && <RelatorioControleCanais orders={orders} filtrados={filtrados} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} rotuloPeriodo={rotuloPeriodo} />}
          {aba === "pdv" && <RelatorioVendasPorPdv filtrados={filtrados} pdvs={pdvs} periodo={periodo} rotuloPeriodo={rotuloPeriodo} lojaInfo={lojaInfo} />}
          {aba === "quilo" && <RelatorioVendasPorQuilo {...comum} rotuloPeriodo={rotuloPeriodo} />}
          {aba === "cupom" && <RelatorioCupom pedidos={filtrados} products={products} lojaInfo={lojaInfo} periodo={periodo} ini={ini} fim={fim} currentUser={currentUser} />}
          {aba === "estoque" && (
            <>
              <AlternarVisao rotulo="Visão de estoque" valor={visaoEstoque} onMudar={setVisaoEstoque} opcoes={[["situacao", "Situação"], ["movimentos", "Movimentações"]]} />
              {visaoEstoque === "situacao"
                ? <RelatorioEstoque {...comum} irParaProdutos={irParaProdutos} />
                : <MovimentacoesEstoque key={chaveDaLoja} supabase={supabase} lojaId={lojaDaConsulta} products={products} periodo={periodo} ini={ini} fim={fim} />}
            </>
          )}
          {aba === "clientes" && <RelatorioClientes {...comum} />}
          {aba === "permanencia" && <RelatorioPermanencia pedidos={filtrados} orders={orders} products={products} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} />}
          {aba === "satisfacao" && <RelatorioSatisfacao pesquisas={dentroDoPeriodo(pesquisas, periodo, ini, fim, "criadoEmISO")} todasPesquisas={pesquisas} pedidos={filtrados} orders={orders} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} />}
        </>
        </React.Suspense>
      )}

      {/* Drill-down: cupons de um produto */}
      {drill && <CuponsProdutoModal nome={drill.nome} cupons={drill.cupons} lojaInfo={lojaInfo} onFechar={() => setDrill(null)} />}
    </div>
  );
}
