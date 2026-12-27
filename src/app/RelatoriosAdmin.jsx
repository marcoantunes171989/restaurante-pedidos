import React, { useMemo, useState } from "react";
import { AvisoErro, Carregando, SituacaoDados } from "../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../components/graficos/contextoDados.js";
import FallbackPainel from "../components/FallbackPainel.jsx";
import FiltroPeriodo from "../components/FiltroPeriodo.jsx";
import { FiltroContado } from "../components/Lista.jsx";
import { PageHeader } from "../components/Prime";
import { formatarDataBR } from "../lib/formatarDataBR.js";
import { supabase } from "../lib/supabase";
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

/** Alterna entre as duas visões de uma aba de relatório. */
export function AlternarVisao({ rotulo, valor, onMudar, opcoes }) {
  return <FiltroContado rotulo={rotulo} valor={valor} onMudar={onMudar} opcoes={opcoes} />;
}

function CabecalhoDoRelatorio({ aba, periodo, aoMudarPeriodo, ini, aoMudarIni, fim, aoMudarFim, dados }) {
  return (
    <div className="space-y-3">
      <PageHeader titulo={aba === "geral" ? "Relatórios" : RELATORIOS_SUBMENU_LABELS[aba]} descricao={DESCRICAO_RELATORIO[aba]} acao={<SituacaoDados dados={dados} />} />
      <FiltroPeriodo valor={periodo} onMudar={aoMudarPeriodo} ini={ini} fim={fim} onIni={aoMudarIni} onFim={aoMudarFim} className="lg:w-fit" />
    </div>
  );
}

export function RelatoriosAdmin({ pdvs = [], orders, products, lojaInfo, pesquisas = [], irParaMesas = () => {}, irParaProdutos = () => {}, currentUser = null, aba: abaProp = "geral", vendePorPeso = false }) {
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
            <RelatorioVisaoGeral {...comum} irParaMesas={irParaMesas} />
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
