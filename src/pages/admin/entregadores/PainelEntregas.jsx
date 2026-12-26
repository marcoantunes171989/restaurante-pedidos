// Painel de entregas da tela Entregadores (admin): quem está na rua agora,
// desempenho por entregador no período (com comparativo) e a confirmação da
// entrega com o código do cliente. Tudo lido dos pedidos já carregados no app —
// nada é gravado aqui além da própria confirmação (app_entrega_confirmar, 292).
import { useEffect, useMemo, useState } from "react";
import { Bike, CheckCircle2, Clock, Download, KeyRound, Route, Timer } from "lucide-react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { BarraDeAcoes, BotaoAcao, Cartao, GradeIndicadores, Indicador, Vazio } from "../../../components/graficos/Graficos.jsx";
import { formatarMinutos, minhasEntregas } from "../../../lib/entregadoresApi";
import { intervaloAnterior, intervaloPeriodo, rotuloComparacao, variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import { entregasEmRota, entregasNoIntervalo, entregasPorEntregador, resumoEntregas } from "../../../lib/relatorios/analiseEntregas.js";
import { baixarCsv } from "../../../lib/relatorios/exportacao.js";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { formatCurrency } from "../../pdv/pdvHelpers.js";
import { AvisoGps, CardEntrega } from "../../operacional/OpEntregas.jsx";
import { useEnvioGps } from "../../operacional/useEnvioGps.js";
import { hora } from "../../../lib/relatorios/analiseEntregas.js";
import { BotaoExpandir, LinhaEntrega, ProdutosAgrupados } from "./LinhasEntrega.jsx";
import GraficosEntregadores from "./GraficosEntregadores.jsx";
import OrdersBusca from "../../../components/orders/OrdersBusca.jsx";
import { pedidoCombinaBuscaCompleta } from "../../../lib/buscaPedido.js";
import { useBuscaPersistida } from "../../../lib/useBuscaPersistida.js";

const inteiro = (v) => Number(v || 0).toLocaleString("pt-BR");

/** Relógio que anda a cada 30 s, para o "na rua há X min" não congelar. */
function useAgora(intervaloMs = 30000) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), intervaloMs);
    return () => clearInterval(id);
  }, [intervaloMs]);
  return agora;
}

function Inicial({ nome }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.08)] text-sm font-semibold uppercase text-[#012E46]" aria-hidden="true">
      {String(nome || "?").trim().charAt(0)}
    </span>
  );
}

// ── Em rota agora ─────────────────────────────────────────────
function GrupoEmRota({ grupo, agora }) {
  const [aberto, setAberto] = useState(true);
  const id = `rota-${grupo.chave}`;
  const maisAntiga = grupo.entregas[grupo.entregas.length - 1];
  return (
    <li className="rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="grupo-em-rota">
      <div className="flex items-center gap-3">
        <BotaoExpandir aberto={aberto} onClick={() => setAberto((v) => !v)} rotulo={`entregas de ${grupo.nome}`} controla={id} />
        <Inicial nome={grupo.nome} />
        <div className="min-w-0 flex-1">
          <p className="pp-cabe text-sm font-semibold text-[#1F2933]">{grupo.nome}</p>
          <p className="text-[11px] text-[#667085]">{grupo.entregas.length} entrega(s) na rua · saiu primeiro às {hora(maisAntiga?.saiuEntregaEmISO)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#012E46] px-2.5 py-1 text-xs font-semibold tabular-nums text-white">{grupo.entregas.length}</span>
      </div>
      {aberto && (
        <ul id={id} className="mt-2 divide-y divide-[#F1F4F6] border-t border-[#F1F4F6]">
          {grupo.entregas.map((o) => <LinhaEntrega key={o.id} pedido={o} emRota agora={agora} />)}
        </ul>
      )}
    </li>
  );
}

export function EmRotaAgora({ orders = [] }) {
  const agora = useAgora();
  const [busca, setBusca] = useBuscaPersistida("entregas-rota");
  const grupos = useMemo(() => entregasPorEntregador(entregasEmRota(orders, agora).filter((o) => pedidoCombinaBuscaCompleta(o, busca))), [orders, agora, busca]);
  const total = grupos.reduce((s, g) => s + g.entregas.length, 0);
  return (
    <Cartao titulo="Em rota agora" descricao={total ? `${total} entrega(s) com ${grupos.length} entregador(es). Abra o (+) para ver os produtos.` : "Pedidos despachados que ainda não foram confirmados com o código."}>
      <OrdersBusca valor={busca} onChange={setBusca} chips={false} placeholder="Buscar entrega por Pedido Nº, entregador, cliente, telefone, item…" />
      {grupos.length === 0
        ? <Vazio titulo={busca.trim() ? "Nenhuma entrega na rua com essa busca." : "Nenhuma entrega na rua agora."} dica="Quando o caixa despachar um pedido, ele aparece aqui até o entregador confirmar." compactoAltura />
        : <ul className="grid gap-2 lg:grid-cols-2" aria-label="Entregadores com entregas na rua">{grupos.map((g) => <GrupoEmRota key={g.chave} grupo={g} agora={agora} />)}</ul>}
    </Cartao>
  );
}

// ── Desempenho por entregador ─────────────────────────────────
function LinhaEntregador({ grupo, total, anterior, comparadoA }) {
  const [aberto, setAberto] = useState(false);
  const r = grupo.resumo;
  const id = `entregador-${grupo.chave}`;
  const pct = total ? Math.round((r.entregas / total) * 100) : 0;
  const varEntregas = anterior ? variacaoPct(r.entregas, anterior.resumo.entregas) : null;
  return (
    <li className="py-2.5" data-testid="linha-entregador">
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[auto_auto_minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
        <BotaoExpandir aberto={aberto} onClick={() => setAberto((v) => !v)} rotulo={`entregas de ${grupo.nome}`} controla={id} />
        <Inicial nome={grupo.nome} />
        <div className="min-w-0">
          <p className="pp-cabe text-sm font-semibold text-[#1F2933]">{grupo.nome}</p>
          <p className="text-[11px] text-[#667085]">{pct}% das entregas{varEntregas != null ? ` · ${varEntregas >= 0 ? "+" : ""}${Math.round(varEntregas)}% vs. ${comparadoA}` : ""}</p>
        </div>
        <p className="text-right text-sm font-semibold tabular-nums text-[#012E46] md:hidden">{inteiro(r.entregas)}</p>
        <Coluna rotulo="Entregas" valor={inteiro(r.entregas)} detalhe={`${inteiro(r.confirmadas)} com código`} />
        <Coluna rotulo="Rota média" valor={formatarMinutos(r.mediaRotaMin)} detalhe="saída → entrega" />
        <Coluna rotulo="Total médio" valor={formatarMinutos(r.mediaTotalMin)} detalhe="pedido → entrega" />
        <Coluna rotulo="Valor" valor={formatCurrency(r.valor)} detalhe={r.taxas ? `taxas ${formatCurrency(r.taxas)}` : null} />
      </div>
      {/* Celular: os números do entregador numa linha abaixo do nome */}
      <dl className="mt-1.5 grid grid-cols-3 gap-2 pl-12 text-[11px] text-[#667085] md:hidden">
        <div><dt>Rota média</dt><dd className="font-semibold text-[#344054]">{formatarMinutos(r.mediaRotaMin)}</dd></div>
        <div><dt>Total médio</dt><dd className="font-semibold text-[#344054]">{formatarMinutos(r.mediaTotalMin)}</dd></div>
        <div><dt>Valor</dt><dd className="font-semibold text-[#344054]">{formatCurrency(r.valor)}</dd></div>
      </dl>
      {aberto && (
        <div id={id} className="mt-3 space-y-3 rounded-2xl bg-[rgba(1,46,70,0.035)] p-3 md:ml-12">
          <ProdutosAgrupados entregas={grupo.entregas} />
          <div>
            <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#667085]">Entregas ({grupo.entregas.length}) — abra o (+) para ver os produtos</p>
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white px-3">
              {grupo.entregas.map((o) => <LinhaEntrega key={o.id} pedido={o} mostrarData />)}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}

function Coluna({ rotulo, valor, detalhe }) {
  return (
    <div className="hidden min-w-0 text-right md:block">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#98A2B3]">{rotulo}</p>
      <p className="text-sm font-semibold tabular-nums text-[#012E46]">{valor}</p>
      {detalhe && <p className="pp-cabe text-[11px] text-[#667085]">{detalhe}</p>}
    </div>
  );
}

export function DesempenhoEntregadores({ orders = [] }) {
  const [periodo, setPeriodo] = useState("7");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [busca, setBusca] = useBuscaPersistida("entregas-desempenho");
  const atuaisBase = useMemo(() => (periodo === "tudo" ? orders.filter((o) => o.saiuEntregaEmISO && o.status !== "cancelled") : entregasNoIntervalo(orders, intervaloPeriodo(periodo, ini, fim))), [orders, periodo, ini, fim]);
  const anterioresBase = useMemo(() => {
    const intervalo = intervaloAnterior(periodo, ini, fim);
    return intervalo ? entregasNoIntervalo(orders, intervalo) : null;
  }, [orders, periodo, ini, fim]);
  // A busca vale para os números, a lista por entregador, os gráficos e o CSV (e para o período anterior, na comparação).
  const atuais = useMemo(() => atuaisBase.filter((o) => pedidoCombinaBuscaCompleta(o, busca)), [atuaisBase, busca]);
  const anteriores = useMemo(() => (anterioresBase ? anterioresBase.filter((o) => pedidoCombinaBuscaCompleta(o, busca)) : null), [anterioresBase, busca]);
  const temAnterior = !!anteriores && anteriores.length > 0;
  const r = useMemo(() => resumoEntregas(atuais), [atuais]);
  const ra = useMemo(() => (temAnterior ? resumoEntregas(anteriores) : null), [anteriores, temAnterior]);
  const grupos = useMemo(() => entregasPorEntregador(atuais), [atuais]);
  const gruposAnteriores = useMemo(() => new Map((temAnterior ? entregasPorEntregador(anteriores) : []).map((g) => [g.chave, g])), [anteriores, temAnterior]);
  const comparadoA = rotuloComparacao(periodo);
  const delta = (campo) => (ra ? variacaoPct(r[campo], ra[campo]) : null);
  const pctConfirmadas = r.entregas ? Math.round((r.confirmadas / r.entregas) * 100) : null;

  function exportar() {
    baixarCsv(`entregas-por-entregador-${periodo}.csv`,
      ["Entregador", "Entregas", "Confirmadas com código", "Pedido até a saída (min)", "Rota média (min)", "Total médio (min)", "Valor (R$)", "Taxas de entrega (R$)"],
      grupos.map((g) => [g.nome, g.resumo.entregas, g.resumo.confirmadas,
        g.resumo.mediaSaidaMin == null ? "" : Math.round(g.resumo.mediaSaidaMin), g.resumo.mediaRotaMin == null ? "" : Math.round(g.resumo.mediaRotaMin),
        g.resumo.mediaTotalMin == null ? "" : Math.round(g.resumo.mediaTotalMin), Number(g.resumo.valor.toFixed(2)), Number(g.resumo.taxas.toFixed(2))]));
  }

  return (
    <Cartao titulo="Desempenho por entregador" descricao={`${rotuloPeriodoSelecionado(periodo, ini, fim)} · pela hora em que o pedido saiu. Rota e total contam só as entregas confirmadas com o código.`}
      acao={<div className="w-full sm:w-auto"><FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} /></div>}>
      <div className="space-y-3">
        <OrdersBusca valor={busca} onChange={setBusca} className="" chips={false} placeholder="Buscar entregas por Pedido Nº, entregador, cliente, pix, externo, item…" />
        <GradeIndicadores colunas={4}>
          <Indicador rotulo="Entregas" valor={inteiro(r.entregas)} icone={Bike} variacao={delta("entregas")} comparadoA={comparadoA}
            detalhe={`${inteiro(r.confirmadas)} confirmadas${pctConfirmadas != null ? ` (${pctConfirmadas}%)` : ""}${r.semConfirmar ? ` · ${inteiro(r.semConfirmar)} sem código` : ""}`} />
          <Indicador rotulo="Pedido até a saída" valor={formatarMinutos(r.mediaSaidaMin)} icone={Clock} variacao={delta("mediaSaidaMin")} comparadoA={comparadoA} inverter detalhe="Preparo e espera na loja" />
          <Indicador rotulo="Rota média" valor={formatarMinutos(r.mediaRotaMin)} icone={Route} variacao={delta("mediaRotaMin")} comparadoA={comparadoA} inverter detalhe="Saída até a entrega" />
          <Indicador rotulo="Tempo total médio" valor={formatarMinutos(r.mediaTotalMin)} icone={Timer} variacao={delta("mediaTotalMin")} comparadoA={comparadoA} inverter detalhe="O que o cliente espera" />
        </GradeIndicadores>
        {grupos.length === 0 ? <Vazio titulo="Nenhuma entrega despachada neste período." compactoAltura /> : (
          <>
            <ul className="divide-y divide-[#F1F4F6] border-t border-[var(--pp-border)]" aria-label="Entregadores no período">
              {grupos.map((g) => <LinhaEntregador key={g.chave} grupo={g} total={r.entregas} anterior={gruposAnteriores.get(g.chave) || null} comparadoA={comparadoA} />)}
            </ul>
            <BarraDeAcoes><BotaoAcao icone={Download} onClick={exportar}>Exportar CSV</BotaoAcao></BarraDeAcoes>
            <GraficosEntregadores atuais={atuais} anteriores={temAnterior ? anteriores : null} intervalo={intervaloPeriodo(periodo, ini, fim)} />
          </>
        )}
      </div>
    </Cartao>
  );
}

// ── Confirmar a entrega com o código ──────────────────────────
/**
 * Se quem está logado é um entregador (usuário ligado no cadastro abaixo), as
 * entregas dele aparecem aqui com o campo do código — o mesmo do celular
 * (Entregas, migration 292: 5 tentativas por pedido). Para os demais, explica
 * como o entregador confirma.
 */
export function ConfirmarEntregaCodigo() {
  const [lista, setLista] = useState(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    minhasEntregas().then((l) => { if (vivo) setLista(l); }).catch(() => { if (vivo) setLista([]); });
    return () => { vivo = false; };
  }, [versao]);
  const emRota = (lista || []).filter((p) => !p.entregueClienteEm);
  const gps = useEnvioGps(emRota.length > 0);

  return (
    <Cartao titulo="Confirmar entrega com o código" descricao="O cliente recebe um código de 4 dígitos no acompanhamento do pedido. O entregador digita esse código para confirmar a entrega.">
      {emRota.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2" aria-label="Minhas entregas">
          <div className="md:col-span-2"><AvisoGps status={gps} /></div>
          {emRota.map((p) => <CardEntrega key={p.id} pedido={p} onConfirmado={() => setVersao((v) => v + 1)} />)}
        </div>
      ) : (
        <ol className="grid gap-2 sm:grid-cols-3">
          {[
            [KeyRound, "1. Ligue o usuário", "No cadastro abaixo, escolha o usuário do aplicativo de cada entregador."],
            [Bike, "2. Despache no caixa", "Ao despachar, o pedido vai para o celular do entregador e o cliente recebe o código."],
            [CheckCircle2, "3. Confirme na entrega", "No celular (Entregas), o entregador digita o código que o cliente falar. São 5 tentativas por pedido."],
          ].map(([Icone, titulo, texto]) => (
            <li key={titulo} className="flex gap-3 rounded-xl bg-[rgba(1,46,70,0.035)] p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#012E46] text-white"><Icone className="h-4 w-4" aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-[13px] font-semibold text-[#012E46]">{titulo}</span><span className="block text-[12px] leading-snug text-[#667085]">{texto}</span></span>
            </li>
          ))}
        </ol>
      )}
    </Cartao>
  );
}
