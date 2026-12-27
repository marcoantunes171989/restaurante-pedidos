// ════════════════════════════════════════════════════════════
//  CRM — clientes e seus pedidos (/admin/crm)
//  Topo: período e os 4 números principais. Abaixo, duas abas:
//  "Clientes" (localizar, filtrar e abrir cada um) e
//  "Oportunidades" (o que fazer e retenção). O detalhe do
//  cliente abre na janela central do sistema.
// ════════════════════════════════════════════════════════════
import { useMemo, useState } from "react";
import { Check, ChevronRight, Download, MessageCircle, Settings, SlidersHorizontal } from "lucide-react";
import { PageHeader, PrimeButton, EmptyState, FilterChip, CAMPO_LABEL_CLS, CAMPO_INPUT_CLS, CAMPO_SELECT_CLS } from "../../components/Prime";
import { Paginador } from "../../components/graficos/Graficos.jsx";
import { IconBusca, IconCrm } from "../../components/PrimeIcons";
import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import ModalCentral from "../../components/ModalCentral.jsx";
import CampanhaAutomatica from "../../components/admin/CampanhaAutomatica.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { tempoRelativo } from "../../lib/tempoRelativo.js";
import { rotuloPeriodoSelecionado } from "../../lib/periodos.js";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { itemCombinaBusca } from "../../lib/buscaPedido";
import { rotuloNumeroPedido, rotuloMesa, rotuloComanda, comandaVisivel } from "../../lib/numeroPedido";
import { somaDosItens } from "../../lib/valorDoItem.js";

// Regras configuráveis do CRM (VIP / inatividade) — persistidas no banco (config_crm da empresa).
const CRM_CFG_PADRAO = { vipPedidos: 5, vipValor: 200, inatividadeDias: 30 };
const POR_PAGINA = 20;
const ROTULOS_PERIODO = { hoje: "Hoje", ontem: "Ontem", "7": "Últimos 7 dias", "15": "Últimos 15 dias", "30": "Últimos 30 dias", mes: "Este mês", tudo: "Todo o período" };
const SEGMENTOS = [["todos", "Todos"], ["vip", "VIP"], ["recorrente", "Recorrentes"], ["novo", "Novos"], ["inativo", "Inativos"], ["risco", "Em risco"], ["alto", "Alto ticket"], ["baixo", "Baixo ticket"]];
const FILTROS_EXTRAS = [
  { chave: "origem", rotulo: "Origem do pedido", opcoes: [["todos", "Todas"], ["mesa", "Mesa"], ["qr", "QR Code / Comanda"]] },
  { chave: "frequencia", rotulo: "Quantidade de pedidos", opcoes: [["todos", "Todas"], ["1", "1 pedido"], ["2-3", "2 a 3"], ["4-6", "4 a 6"], ["6+", "Acima de 6"]] },
  { chave: "faturamento", rotulo: "Total gasto", opcoes: [["todos", "Todos"], ["ate50", "Até R$ 50"], ["50-150", "R$ 50 a 150"], ["150-300", "R$ 150 a 300"], ["300+", "Acima de R$ 300"]] },
];
const SEM_FILTROS = { origem: "todos", frequencia: "todos", faturamento: "todos" };
const ORDENS = [["pedidos", "Mais pedidos"], ["valor", "Maior faturamento"], ["ticket", "Maior ticket médio"], ["recente", "Pedido mais recente"], ["inativo", "Mais tempo sem comprar"], ["nome", "Nome (A–Z)"]];

// Cores dos selos: verde = positivo, vermelho = atenção, laranja = destaque, petróleo = neutro.
const SELO = {
  destaque: "border-[rgba(243,133,37,0.45)] bg-[var(--pp-destaque-soft)] text-[#012E46]",
  alerta: "border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.07)] text-[#C81E4A]",
  positivo: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]",
  neutro: "border-[var(--pp-border)] bg-[#F7F9FA] text-[var(--pp-text-body)]",
};
const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const ROTULO = "text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)] max-sm:tracking-normal";
const COLUNAS = "xl:grid xl:grid-cols-[2.25rem_minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,0.7fr)_4.5rem_6.5rem_7rem_1rem] xl:items-center xl:gap-3";

function formatarTelefone(t) {
  const d = String(t || "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t || "—";
}
const linkWhats = (tel) => `https://wa.me/55${String(tel || "").replace(/\D/g, "")}`;
const totalDoPedido = (o) => somaDosItens(o.items);
const chaveCliente = (c) => `${c.telefone}|${c.id}`;
const inicial = (nome) => (nome || "?").trim().charAt(0);

function baixarCSV(conteudo, nome) {
  const blob = new Blob(["﻿" + conteudo], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = nome; link.click(); URL.revokeObjectURL(url);
}

function Selos({ tags }) {
  return tags.map((t) => (
    <span key={t.t} className={`inline-flex shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${SELO[t.tom]}`}>{t.t}</span>
  ));
}

function Numero({ rotulo, valor, apoio }) {
  return (
    <div className="pp-cartao-valor min-w-0 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3">
      <p className={ROTULO}>{rotulo}</p>
      <p className="pp-valor-cartao mt-1 text-xl font-semibold tabular-nums text-[#012E46]">{valor}</p>
      {apoio && <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{apoio}</p>}
    </div>
  );
}

export default function CrmClientesAdmin({ lojaId = null, campanhaApi = undefined, clientes = [], orders = [], fidTransacoes = [], fidRecompensas = [], lancarPontos = null, configCrm = {}, salvarConfigCrm = async () => {}, statusMap = {}, statusLabels = {} }) {
  const [aba, setAba] = useState("clientes");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("pedidos");
  const [segmento, setSegmento] = useState("todos");
  const [filtros, setFiltros] = useState(SEM_FILTROS);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [selecionado, setSelecionado] = useState(null);
  const [campanhaAberta, setCampanhaAberta] = useState(false);
  const [configAberta, setConfigAberta] = useState(false);
  const [preset, setPreset] = useState("tudo");
  const [dataIni, setDataIni] = useState("");
  const [dataFim, setDataFim] = useState("");
  // Regras vêm do banco (config_crm da empresa em foco); fallback nos padrões.
  const cfgCrm = useMemo(() => ({ ...CRM_CFG_PADRAO, ...(configCrm || {}) }), [configCrm]);

  const saldoPorCliente = useMemo(() => {
    const m = {};
    fidTransacoes.forEach((t) => { if (t.clienteId != null) m[t.clienteId] = (m[t.clienteId] || 0) + t.pontos; });
    return m;
  }, [fidTransacoes]);

  // Pedidos de clientes dentro do período selecionado
  const pedidosPeriodo = useMemo(() => {
    let ini = null, fim = null;
    if (preset !== "tudo") {
      const [a, b] = intervaloPeriodo(preset, dataIni, dataFim);
      ini = a.getTime() > 0 ? a : null;
      fim = b;
    }
    return orders.filter((o) => {
      if (!o.clienteTelefone || o.status === "cancelled") return false;
      const t = new Date(o.createdAtISO);
      return !(ini && t < ini) && !(fim && t > fim);
    });
  }, [orders, preset, dataIni, dataFim]);

  // Consolida cada cliente com os pedidos vinculados pelo telefone (no período)
  const [agora] = useState(() => Date.now());
  const dados = useMemo(() => (clientes || []).map((c) => {
    const peds = pedidosPeriodo
      .filter((o) => o.clienteTelefone === c.telefone)
      .sort((a, b) => new Date(b.createdAtISO) - new Date(a.createdAtISO));
    const total = peds.reduce((s, o) => s + totalDoPedido(o), 0);
    const ultimo = peds[0]?.createdAtISO || null;
    const primeiro = peds[peds.length - 1]?.createdAtISO || null;
    const cont = {};
    peds.forEach((o) => o.items.forEach((i) => { cont[i.name] = (cont[i.name] || 0) + i.quantity; }));
    const fav = Object.entries(cont).sort((a, b) => b[1] - a[1])[0] || null;
    const baldesHora = { Manhã: 0, Tarde: 0, Noite: 0 };
    peds.forEach((o) => { if (!o.createdAtISO) return; const h = new Date(o.createdAtISO).getHours(); baldesHora[h < 12 ? "Manhã" : h < 18 ? "Tarde" : "Noite"]++; });
    const horario = peds.length ? Object.entries(baldesHora).sort((a, b) => b[1] - a[1])[0][0] : "—";
    // Canal principal (deriva de mesa/comanda — pedido não armazena origem)
    const canal = peds.some((o) => o.command) ? "Mesa / QR Code" : peds.some((o) => o.table) ? "Mesa" : "—";
    const diasSemComprar = ultimo ? Math.floor((agora - new Date(ultimo).getTime()) / 86400000) : null;
    let intervaloMedio = null;
    if (peds.length >= 2 && ultimo && primeiro) intervaloMedio = Math.round(((new Date(ultimo) - new Date(primeiro)) / 86400000) / (peds.length - 1));
    return {
      ...c, pedidos: peds, qtd: peds.length, total, ultimo, primeiro,
      ticket: peds.length ? total / peds.length : 0,
      favorito: fav ? { nome: fav[0], qtd: fav[1] } : null,
      horario, canal, diasSemComprar, intervaloMedio,
      pontos: saldoPorCliente[c.id] || 0,
    };
  }), [clientes, pedidosPeriodo, saldoPorCliente, agora]);

  // Indicadores do período
  const totalGeral = dados.reduce((s, c) => s + c.total, 0);
  const totalPedidos = dados.reduce((s, c) => s + c.qtd, 0);
  const comPedidos = dados.filter((c) => c.qtd > 0).length;
  const ticketGeral = totalPedidos > 0 ? totalGeral / totalPedidos : 0;
  const ticketMedioBase = comPedidos > 0 ? dados.reduce((s, c) => s + c.ticket, 0) / comPedidos : 0;

  // Classificação automática
  const ehVip = (c) => c.qtd > 0 && (c.qtd >= cfgCrm.vipPedidos || c.total >= cfgCrm.vipValor);
  const ehInativo = (c) => c.qtd > 0 && c.diasSemComprar != null && c.diasSemComprar > cfgCrm.inatividadeDias;
  const ehRisco = (c) => c.qtd >= 2 && !ehInativo(c) && c.intervaloMedio != null && c.diasSemComprar != null && c.diasSemComprar > c.intervaloMedio * 1.5;
  const noSegmento = (c, seg) => {
    if (seg === "vip") return ehVip(c);
    if (seg === "recorrente") return c.qtd >= 2;
    if (seg === "novo") return c.qtd === 1;
    if (seg === "inativo") return ehInativo(c);
    if (seg === "risco") return ehRisco(c);
    if (seg === "alto") return c.qtd > 0 && ticketMedioBase > 0 && c.ticket >= ticketMedioBase;
    if (seg === "baixo") return c.qtd > 0 && c.ticket < ticketMedioBase;
    return true;
  };
  const tagsDo = (c) => {
    if (c.qtd === 0) return [{ t: "Sem pedidos", tom: "neutro" }];
    const tags = [];
    if (ehVip(c)) tags.push({ t: "VIP", tom: "destaque" });
    if (ehInativo(c)) tags.push({ t: "Inativo", tom: "alerta" });
    else if (ehRisco(c)) tags.push({ t: "Em risco", tom: "alerta" });
    if (c.qtd >= 2 && !ehVip(c)) tags.push({ t: "Recorrente", tom: "neutro" });
    if (c.qtd === 1) tags.push({ t: "Novo", tom: "positivo" });
    tags.push(noSegmento(c, "alto") ? { t: "Alto ticket", tom: "positivo" } : { t: "Baixo ticket", tom: "neutro" });
    return tags;
  };
  const acaoSugerida = (c) => {
    if (c.qtd === 0) return "Convidar para o primeiro pedido.";
    if (ehInativo(c)) return "Enviar cupom de retorno com oferta especial.";
    if (ehRisco(c)) return "Reativar com mensagem personalizada.";
    if (ehVip(c)) return "Enviar oferta de fidelidade exclusiva.";
    if (c.ticket < ticketMedioBase) return "Incentivar adicionais, bebidas e sobremesas.";
    if (c.qtd === 1) return "Estimular a segunda compra com benefício.";
    return "Inserir em programa de fidelidade.";
  };

  // Quantidade em cada segmento (mesma regra usada no filtro)
  const contagem = Object.fromEntries(SEGMENTOS.map(([v]) => [v, dados.filter((c) => noSegmento(c, v)).length]));

  // Segmento + filtros + busca + ordenação
  const filtrados = dados.filter((c) => {
    if (!noSegmento(c, segmento)) return false;
    const temComanda = c.pedidos.some((o) => o.command);
    if (filtros.origem === "qr" && !temComanda) return false;
    if (filtros.origem === "mesa" && temComanda) return false;
    if (filtros.frequencia === "1" && c.qtd !== 1) return false;
    if (filtros.frequencia === "2-3" && !(c.qtd >= 2 && c.qtd <= 3)) return false;
    if (filtros.frequencia === "4-6" && !(c.qtd >= 4 && c.qtd <= 6)) return false;
    if (filtros.frequencia === "6+" && !(c.qtd > 6)) return false;
    if (filtros.faturamento === "ate50" && !(c.total <= 50)) return false;
    if (filtros.faturamento === "50-150" && !(c.total > 50 && c.total <= 150)) return false;
    if (filtros.faturamento === "150-300" && !(c.total > 150 && c.total <= 300)) return false;
    if (filtros.faturamento === "300+" && !(c.total > 300)) return false;
    if (busca.trim() && !itemCombinaBusca(busca, [c.nome, c.telefone, String(c.telefone || "").replace(/\D/g, "")], c.pedidos)) return false;
    return true;
  }).sort((a, b) => {
    if (ordem === "valor") return b.total - a.total;
    if (ordem === "ticket") return b.ticket - a.ticket;
    if (ordem === "recente") return new Date(b.ultimo || b.criadoEm || 0) - new Date(a.ultimo || a.criadoEm || 0);
    if (ordem === "inativo") return (b.diasSemComprar || 0) - (a.diasSemComprar || 0);
    if (ordem === "nome") return String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR");
    return b.qtd - a.qtd || b.total - a.total;
  });

  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, paginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  const filtrosAtivos = Object.values(filtros).filter((v) => v !== "todos").length;
  const temRecorte = filtrosAtivos > 0 || segmento !== "todos" || !!busca.trim();
  const clienteAberto = dados.find((c) => chaveCliente(c) === selecionado) || null;
  const rotuloSegmento = SEGMENTOS.find((s) => s[0] === segmento)?.[1] || "Todos";

  const escolherSegmento = (v) => { setSegmento(v); setPagina(1); };
  const mudarFiltro = (chave, v) => { setFiltros((f) => ({ ...f, [chave]: v })); setPagina(1); };
  const limpar = () => { setBusca(""); setSegmento("todos"); setFiltros(SEM_FILTROS); setPagina(1); };
  const verSegmento = (v) => { setBusca(""); setFiltros(SEM_FILTROS); escolherSegmento(v); setAba("clientes"); };

  // Retenção
  const recorrentes = contagem.recorrente;
  const taxaRecorrencia = comPedidos > 0 ? Math.round((recorrentes / comPedidos) * 100) : null;
  const intervalos = dados.filter((c) => c.intervaloMedio != null).map((c) => c.intervaloMedio);
  const tempoMedioEntrePedidos = intervalos.length ? Math.round(intervalos.reduce((s, v) => s + v, 0) / intervalos.length) : null;
  const recuperaveis = dados.filter((c) => ehInativo(c) && c.qtd >= 2).length;
  const maiorCliente = dados.reduce((acc, c) => (c.total > (acc?.total || 0) ? c : acc), null);
  const maiorTicket = dados.filter((c) => c.qtd >= 2).reduce((acc, c) => (c.ticket > (acc?.ticket || 0) ? c : acc), null);
  const pontosDistribuidos = (fidTransacoes || []).filter((t) => t.tipo === "earn").reduce((s, t) => s + (Number(t.pontos) || 0), 0);

  const oportunidades = [
    { seg: "inativo", t: `sem comprar há mais de ${cfgCrm.inatividadeDias} dias`, d: "Enviar mensagem de retorno com oferta especial.", tom: "alerta" },
    { seg: "risco", t: "em risco de parar de comprar", d: "Estão demorando mais que o normal. Reativar com mensagem personalizada.", tom: "alerta" },
    { seg: "vip", t: "clientes VIP", d: "Criar campanha exclusiva para quem mais compra.", tom: "destaque" },
    { seg: "recorrente", t: "compraram mais de uma vez", d: "Inserir no programa de fidelidade.", tom: "neutro" },
    { seg: "alto", t: "com ticket acima da média", d: "Oferecer combos premium e produtos adicionais.", tom: "positivo" },
    { seg: "baixo", t: "com ticket abaixo da média", d: "Incentivar adicionais, bebidas e sobremesas.", tom: "neutro" },
  ].filter((o) => contagem[o.seg] > 0);

  const rotuloPeriodo = preset === "tudo" ? "todo o histórico" : (ROTULOS_PERIODO[preset] || rotuloPeriodoSelecionado(preset, dataIni, dataFim)).toLowerCase();

  function exportarClientesCSV() {
    let csv = "Nome;Telefone;Pedidos;Faturamento;Ticket medio;Ultimo pedido;Produto favorito;Horario;Canal\n";
    filtrados.forEach((c) => { csv += `${c.nome};${formatarTelefone(c.telefone)};${c.qtd};${c.total.toFixed(2)};${c.ticket.toFixed(2)};${c.ultimo ? new Date(c.ultimo).toLocaleDateString("pt-BR") : "-"};${c.favorito?.nome || "-"};${c.horario};${c.canal}\n`; });
    baixarCSV(csv, `crm-clientes-${preset}.csv`);
  }

  return (
    <main className="space-y-4">
      <PageHeader icone={<IconCrm />} titulo="CRM — Clientes" descricao="Quem compra, quanto compra e quem precisa de atenção."
        acao={(
          <div className="flex flex-wrap gap-2" aria-label="Ações do CRM">
            <PrimeButton variante="ghost" onClick={() => setConfigAberta(true)}><Settings aria-hidden="true" className="h-4 w-4" />Configurar</PrimeButton>
            <PrimeButton variante="ghost" onClick={exportarClientesCSV}><Download aria-hidden="true" className="h-4 w-4" />Exportar</PrimeButton>
            <PrimeButton onClick={() => setCampanhaAberta(true)}>Criar campanha</PrimeButton>
          </div>
        )} />

      {/* Período e números principais */}
      <section aria-label="Resumo do período" className="space-y-2">
        <FiltroPeriodo valor={preset} onMudar={(v) => { setPreset(v); setPagina(1); }} ini={dataIni} fim={dataFim} onIni={setDataIni} onFim={setDataFim} />
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Numero rotulo="Vendas a clientes identificados" valor={formatCurrency(totalGeral)} apoio={`${totalPedidos} pedido(s)`} />
          <Numero rotulo="Ticket médio" valor={totalPedidos > 0 ? formatCurrency(ticketGeral) : "—"} apoio="por pedido" />
          <Numero rotulo="Clientes que compraram" valor={comPedidos} apoio={`de ${dados.length} identificados`} />
          <Numero rotulo="Recorrência" valor={taxaRecorrencia != null ? `${taxaRecorrencia}%` : "—"} apoio={`${recorrentes} voltaram a comprar`} />
        </div>
        <p className="text-xs text-[var(--pp-text-muted)]">Valores calculados sobre <b className="font-semibold text-[var(--pp-text)]">{rotuloPeriodo}</b>.</p>
      </section>

      {/* Abas */}
      <div role="tablist" aria-label="Seções do CRM" className="flex gap-1 border-b border-[var(--pp-border)]">
        {[["clientes", "Clientes", dados.length], ["oportunidades", "Oportunidades", oportunidades.length]].map(([v, t, n]) => (
          <button key={v} type="button" role="tab" aria-selected={aba === v} onClick={() => setAba(v)}
            className={`-mb-px flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-semibold transition ${aba === v ? "border-[var(--pp-destaque)] text-[#012E46]" : "border-transparent text-[var(--pp-text-muted)] hover:text-[#012E46]"}`}>
            {t}
            <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${aba === v ? "bg-[#012E46] text-white" : "bg-[#F2F4F7] text-[var(--pp-text-body)]"}`}>{n}</span>
          </button>
        ))}
      </div>

      {aba === "clientes" && (
        <section className={CARTAO}>
          <div className="flex flex-wrap gap-1.5" aria-label="Segmentos de clientes">
            {SEGMENTOS.map(([v, t]) => (
              <FilterChip key={v} size="sm" selected={segmento === v} label={`${t} ${contagem[v]}`} onClick={() => escolherSegmento(v)} />
            ))}
          </div>

          <div className="mt-3 flex flex-col gap-2 md:flex-row">
            <div className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
              <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} aria-label="Buscar cliente" placeholder="Buscar por nome, telefone ou pedido"
                className={`${CAMPO_INPUT_CLS} !rounded-xl !pl-11`} />
            </div>
            <div className="flex gap-2">
              <select value={ordem} onChange={(e) => { setOrdem(e.target.value); setPagina(1); }} aria-label="Ordenar por" className={`${CAMPO_SELECT_CLS} min-w-0 flex-1 !rounded-xl md:w-56`}>
                {ORDENS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <PrimeButton variante="ghost" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos((v) => !v)} className="shrink-0">
                <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />Filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ""}
              </PrimeButton>
            </div>
          </div>

          {filtrosAbertos && (
            <div className="mt-2 grid gap-3 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-3 sm:grid-cols-3">
              {FILTROS_EXTRAS.map((f) => (
                <label key={f.chave} className="min-w-0">
                  <span className={CAMPO_LABEL_CLS}>{f.rotulo}</span>
                  <select value={filtros[f.chave]} onChange={(e) => mudarFiltro(f.chave, e.target.value)} className={`${CAMPO_SELECT_CLS} !rounded-xl`}>
                    {f.opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div className="mt-3 flex min-h-6 flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--pp-text-muted)]" aria-live="polite">{filtrados.length} cliente(s){temRecorte ? ` de ${dados.length}` : ""}</p>
            {temRecorte && <button type="button" onClick={limpar} className="text-xs font-semibold text-[#012E46] underline underline-offset-2">Limpar filtros</button>}
          </div>

          {filtrados.length === 0 ? (
            <div className="mt-2">
              <EmptyState icone={<IconCrm />}
                titulo={clientes.length === 0 ? "Ainda não existem clientes identificados." : "Nenhum cliente encontrado."}
                dica={clientes.length === 0
                  ? "Os clientes entram aqui quando pedem pelo cardápio digital externo informando nome e telefone. Divulgue o link em Cadastros › Cardápio externo."
                  : "Mude a busca, o segmento ou os filtros."} />
            </div>
          ) : (
            <>
              <div aria-hidden="true" className={`mt-2 hidden border-b border-[var(--pp-border)] pb-2 pl-3 pr-16 ${ROTULO} ${COLUNAS}`}>
                <span>#</span><span>Cliente</span><span>Classificação</span><span>Último pedido</span>
                <span className="text-right">Pedidos</span><span className="text-right">Ticket médio</span><span className="text-right">Total gasto</span><span />
              </div>
              <ul className="mt-2 space-y-2 xl:mt-0 xl:space-y-0">
                {visiveis.map((c, i) => {
                  const posicao = (paginaAtual - 1) * POR_PAGINA + i + 1;
                  const primeiro = posicao === 1 && (ordem === "pedidos" || ordem === "valor" || ordem === "ticket");
                  return (
                    <li key={chaveCliente(c)} className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] pr-2 transition hover:bg-[#F7F9FA] xl:rounded-none xl:border-0 xl:border-b">
                      <button type="button" onClick={() => setSelecionado(chaveCliente(c))} aria-label={`Abrir cliente ${c.nome}`}
                        className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 p-3 text-left ${COLUNAS}`}>
                        <span className={`hidden text-xs font-semibold tabular-nums xl:block ${primeiro ? "flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--pp-destaque-soft)] text-[#012E46] xl:flex" : "text-[var(--pp-text-muted)]"}`}>{posicao}º</span>
                        <span className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-48">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#012E46] text-sm font-semibold uppercase text-white">{inicial(c.nome)}</span>
                          <span className="min-w-0">
                            <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{c.nome}</span>
                            <span className="block pp-cabe text-xs text-[var(--pp-text-muted)]">{formatarTelefone(c.telefone)}</span>
                          </span>
                        </span>
                        <span className="flex min-w-0 flex-wrap gap-1"><Selos tags={tagsDo(c)} /></span>
                        <span className="basis-full text-xs text-[var(--pp-text-muted)] xl:basis-auto"><span className="xl:hidden">Último pedido: </span>{c.ultimo ? tempoRelativo(c.ultimo) : "—"}</span>
                        <span className="text-right text-[13px] tabular-nums text-[var(--pp-text)]">{c.qtd}<span className="xl:hidden"> pedido(s)</span></span>
                        <span className="hidden text-right text-[13px] tabular-nums text-[var(--pp-text)] xl:block">{c.qtd > 0 ? formatCurrency(c.ticket) : "—"}</span>
                        <span className="ml-auto text-right text-[13px] font-semibold tabular-nums text-[#012E46] xl:ml-0">{formatCurrency(c.total)}</span>
                        <ChevronRight aria-hidden="true" className="hidden h-4 w-4 text-[var(--pp-text-muted)] xl:block" />
                      </button>
                      <a href={linkWhats(c.telefone)} target="_blank" rel="noopener noreferrer" aria-label={`Chamar ${c.nome} no WhatsApp`} title="Chamar no WhatsApp"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] text-[#3F6420] transition hover:bg-[rgba(94,140,49,0.2)]">
                        <MessageCircle aria-hidden="true" className="h-4 w-4" />
                      </a>
                    </li>
                  );
                })}
              </ul>
              <Paginador pagina={paginaAtual} total={filtrados.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="cliente(s)" />
            </>
          )}
        </section>
      )}

      {aba === "oportunidades" && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className={CARTAO}>
            <h2 className="text-base font-semibold text-[#012E46]">O que fazer agora</h2>
            <p className="text-xs text-[var(--pp-text-muted)]">Abra a lista de cada grupo para chamar os clientes ou criar uma campanha.</p>
            {oportunidades.length === 0 && <div className="mt-3"><EmptyState titulo="Sem oportunidades neste período." dica="Escolha um período com pedidos." /></div>}
            <ul className="mt-3 divide-y divide-[#E5E7EB]">
              {oportunidades.map((o) => (
                <li key={o.seg} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                  <span className={`flex h-12 w-14 shrink-0 items-center justify-center rounded-xl border text-xl font-semibold tabular-nums ${SELO[o.tom]}`}>{contagem[o.seg]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--pp-text)]">{o.t}</p>
                    <p className="text-xs leading-5 text-[var(--pp-text-muted)]">{o.d}</p>
                  </div>
                  <PrimeButton variante="ghost" onClick={() => verSegmento(o.seg)} aria-label={`Ver clientes: ${o.t}`} className="shrink-0">Ver clientes</PrimeButton>
                </li>
              ))}
            </ul>
          </section>

          <div className="space-y-4">
            <section className={CARTAO}>
              <h2 className="text-base font-semibold text-[#012E46]">Retenção</h2>
              <div className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                <Numero rotulo="Entre pedidos" valor={tempoMedioEntrePedidos != null ? `${tempoMedioEntrePedidos} dias` : "—"} apoio="tempo médio" />
                <Numero rotulo="Novos" valor={contagem.novo} apoio="1 pedido no período" />
                <Numero rotulo="Recuperáveis" valor={recuperaveis} apoio="inativos que já voltaram" />
                <Numero rotulo="Pontos" valor={pontosDistribuidos.toLocaleString("pt-BR")} apoio="distribuídos na fidelidade" />
              </div>
            </section>
            <section className={CARTAO}>
              <h2 className="text-base font-semibold text-[#012E46]">Destaques</h2>
              {!maiorCliente && <p className="mt-2 text-xs text-[var(--pp-text-muted)]">Sem vendas no período.</p>}
              <div className="mt-3 space-y-2">
                {[
                  maiorCliente && { rotulo: "Maior faturamento", c: maiorCliente, v: formatCurrency(maiorCliente.total), apoio: `${maiorCliente.qtd} pedido(s)` },
                  maiorTicket && { rotulo: "Maior ticket médio entre recorrentes", c: maiorTicket, v: formatCurrency(maiorTicket.ticket), apoio: "por pedido" },
                ].filter(Boolean).map((d) => (
                  <button key={d.rotulo} type="button" onClick={() => setSelecionado(chaveCliente(d.c))}
                    className="flex w-full items-center gap-3 rounded-xl border border-[rgba(243,133,37,0.45)] bg-[var(--pp-destaque-soft)] p-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className={`block ${ROTULO}`}>{d.rotulo}</span>
                      <span className="block pp-cabe text-sm font-semibold text-[#012E46]">{d.c.nome}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold tabular-nums text-[#012E46]">{d.v}</span>
                      <span className="block text-xs text-[var(--pp-text-muted)]">{d.apoio}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {clienteAberto && (
        <ClienteModal cliente={clienteAberto} tags={tagsDo(clienteAberto)} acao={acaoSugerida(clienteAberto)}
          recompensas={fidRecompensas} lancarPontos={lancarPontos} statusMap={statusMap} statusLabels={statusLabels}
          onFechar={() => setSelecionado(null)} />
      )}
      {campanhaAberta && <CampanhaModal lojaId={lojaId} api={campanhaApi} clientes={filtrados} rotuloSegmento={rotuloSegmento} onFechar={() => setCampanhaAberta(false)} />}
      {configAberta && <ConfigCrmModal cfg={cfgCrm} onSalvar={async (c) => { const ok = await salvarConfigCrm(c); if (ok !== false) setConfigAberta(false); }} onFechar={() => setConfigAberta(false)} />}
    </main>
  );
}

// Detalhe do cliente: resumo, ação sugerida, fidelidade e histórico.
function ClienteModal({ cliente: c, tags, acao, recompensas, lancarPontos, statusMap, statusLabels, onFechar }) {
  return (
    <ModalCentral ariaLabel={`Cliente ${c.nome}`} titulo={c.nome} badges={<Selos tags={tags} />} onFechar={onFechar}
      subtitulo={`${formatarTelefone(c.telefone)}${c.criadoEm ? ` · cliente desde ${new Date(c.criadoEm).toLocaleDateString("pt-BR")}` : ""}`}
      acoes={(
        <a href={linkWhats(c.telefone)} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] px-4 text-[13px] font-semibold text-[#3F6420] hover:bg-[rgba(94,140,49,0.2)]">
          <MessageCircle aria-hidden="true" className="h-4 w-4" />Chamar no WhatsApp
        </a>
      )}>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Numero rotulo="Total gasto" valor={formatCurrency(c.total)} apoio={`${c.qtd} pedido(s)`} />
        <Numero rotulo="Ticket médio" valor={c.qtd > 0 ? formatCurrency(c.ticket) : "—"} apoio="por pedido" />
        <Numero rotulo="Sem comprar" valor={c.diasSemComprar != null ? `${c.diasSemComprar} dia(s)` : "—"} apoio={c.ultimo ? `último pedido ${tempoRelativo(c.ultimo)}` : null} />
        <Numero rotulo="Frequência" valor={c.intervaloMedio != null ? `~${c.intervaloMedio} dia(s)` : "—"} apoio="entre pedidos" />
      </div>

      <div className="rounded-xl border border-[rgba(243,133,37,0.45)] bg-[var(--pp-destaque-soft)] p-4">
        <p className={ROTULO}>Ação sugerida</p>
        <p className="mt-1 text-sm font-semibold text-[#012E46]">{acao}</p>
      </div>

      {c.qtd > 0 && (
        <dl className="grid gap-3 rounded-xl border border-[var(--pp-border)] p-4 sm:grid-cols-3">
          {[["Produto favorito", c.favorito ? `${c.favorito.nome} (${c.favorito.qtd}×)` : "—"], ["Horário preferido", c.horario], ["Origem", c.canal]].map(([r, v]) => (
            <div key={r} className="min-w-0"><dt className={ROTULO}>{r}</dt><dd className="text-sm font-semibold text-[var(--pp-text)] [overflow-wrap:anywhere]">{v}</dd></div>
          ))}
        </dl>
      )}

      {lancarPontos && <FidelidadePainelCliente cliente={c} pontos={c.pontos} recompensas={recompensas} lancarPontos={lancarPontos} />}

      <section>
        <h3 className="text-sm font-semibold text-[#012E46]">Histórico de pedidos ({c.pedidos.length})</h3>
        {c.pedidos.length === 0 && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Sem pedidos neste período.</p>}
        <div className="mt-2 space-y-2">
          {c.pedidos.map((o) => (
            <div key={o.id} className="rounded-xl border border-[var(--pp-border)] p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--pp-text-muted)]">
                  {rotuloNumeroPedido(o)} • {new Date(o.createdAtISO).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  {o.table ? ` • ${rotuloMesa(o.table)}` : ""}{comandaVisivel(o.command) ? ` • ${rotuloComanda(o.command)}` : ""}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${SELO[o.paymentStatus === "paid" ? "positivo" : "destaque"]}`}>{o.paymentStatus === "paid" ? "Pago" : "Em aberto"}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusMap[o.status]?.chip || SELO.neutro}`}>{statusLabels[o.status] || statusMap[o.status]?.label}</span>
                </span>
              </div>
              {o.items.map((it, idx) => (
                <div key={idx} className="flex justify-between gap-3 py-0.5 text-[13px]">
                  <span className="text-[var(--pp-text-body)]"><b className="font-semibold text-[var(--pp-text)]">{it.quantity}×</b> {it.name}</span>
                  <span className="shrink-0 tabular-nums text-[var(--pp-text)]">{formatCurrency(it.price * it.quantity)}</span>
                </div>
              ))}
              <div className="mt-1.5 flex justify-between border-t border-[var(--pp-border)] pt-1.5 text-[13px] font-semibold">
                <span className="text-[var(--pp-text-muted)]">Total do pedido</span>
                <span className="tabular-nums text-[#012E46]">{formatCurrency(totalDoPedido(o))}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </ModalCentral>
  );
}

// Saldo de pontos do cliente + lançar/resgatar.
function FidelidadePainelCliente({ cliente, pontos, recompensas = [], lancarPontos }) {
  const [valor, setValor] = useState("");
  const n = Number(valor) || 0;
  const ativas = recompensas.filter((r) => r.ativo !== false);
  return (
    <div className="rounded-xl border border-[var(--pp-border)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-[#012E46]">Fidelidade: <span className="tabular-nums">{pontos}</span> ponto(s)</p>
        <div className="ml-auto flex items-center gap-2">
          <input inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} placeholder="Qtd." aria-label="Quantidade de pontos"
            className="h-11 w-20 rounded-xl border border-[var(--pp-border)] bg-white px-2 text-center text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
          <PrimeButton variante="ghost" disabled={n <= 0} onClick={() => { lancarPontos(cliente.id, n, "adjust", "Ajuste manual"); setValor(""); }}>Lançar</PrimeButton>
          <PrimeButton variante="ghost" disabled={n <= 0 || n > pontos} onClick={() => { lancarPontos(cliente.id, -n, "redeem", "Resgate manual"); setValor(""); }}>Resgatar</PrimeButton>
        </div>
      </div>
      {ativas.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ativas.map((r) => (
            <PrimeButton key={r.id} compacto variante="ghost" disabled={pontos < r.pontosNecessarios} onClick={() => lancarPontos(cliente.id, -r.pontosNecessarios, "redeem", `Resgate: ${r.nome}`, r.id)}>
              Resgatar {r.nome} · {r.pontosNecessarios} pts
            </PrimeButton>
          ))}
        </div>
      )}
    </div>
  );
}

// Regras de classificação (VIP / inatividade).
function ConfigCrmModal({ cfg, onSalvar, onFechar }) {
  const [f, setF] = useState({ vipPedidos: cfg.vipPedidos, vipValor: cfg.vipValor, inatividadeDias: cfg.inatividadeDias });
  const num = (v, min = 1) => Math.max(min, Math.round(Number(String(v).replace(/\D/g, "")) || 0));
  const campo = (chave, rotulo) => (
    <label className="block min-w-0">
      <span className={CAMPO_LABEL_CLS}>{rotulo}</span>
      <input inputMode="numeric" value={f[chave]} onChange={(e) => setF({ ...f, [chave]: num(e.target.value) })} className={CAMPO_INPUT_CLS} />
    </label>
  );
  return (
    <ModalCentral ariaLabel="Configurar CRM" titulo="Configurar CRM" subtitulo="Regras que classificam os clientes" tamanho="md" onFechar={onFechar}
      rodape={(
        <div className="flex justify-end gap-2">
          <PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>
          <PrimeButton onClick={() => onSalvar({ vipPedidos: num(f.vipPedidos), vipValor: num(f.vipValor), inatividadeDias: num(f.inatividadeDias) })}>Salvar regras</PrimeButton>
        </div>
      )}>
      <div className="rounded-xl border border-[var(--pp-border)] p-4">
        <p className="text-sm font-semibold text-[#012E46]">Cliente VIP</p>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">É VIP quem atingir qualquer um dos critérios.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {campo("vipPedidos", "Pedidos (mínimo)")}
          {campo("vipValor", "Total gasto em R$ (mínimo)")}
        </div>
      </div>
      <div className="rounded-xl border border-[var(--pp-border)] p-4">
        <p className="text-sm font-semibold text-[#012E46]">Cliente inativo</p>
        <p className="mb-3 mt-0.5 text-xs text-[var(--pp-text-muted)]">É inativo quem está sem comprar há mais dias que o informado.</p>
        {campo("inatividadeDias", "Dias sem comprar")}
      </div>
      <button type="button" onClick={() => setF({ ...CRM_CFG_PADRAO })} className="text-xs font-semibold text-[var(--pp-text-muted)] underline hover:text-[#012E46]">Restaurar padrão (5 pedidos · R$ 200 · 30 dias)</button>
    </ModalCentral>
  );
}

// Campanha (WhatsApp) para os clientes do recorte atual.
const MODELOS = [
  { t: "Retorno", m: "Olá {nome}! Sentimos sua falta por aqui. Volte a pedir e aproveite um mimo especial no seu próximo pedido. Estamos te esperando!" },
  { t: "Fidelidade (VIP)", m: "Oi {nome}! Você é um cliente muito especial pra gente. Preparamos uma oferta exclusiva. Faça seu pedido pelo nosso cardápio digital!" },
  { t: "Novidade", m: "Olá {nome}! Chegaram novidades no nosso cardápio. Dá uma olhada e peça já o seu favorito!" },
  { t: "Promoção", m: "{nome}, promoção especial só hoje! Aproveite e faça seu pedido com desconto. Corre que é por tempo limitado!" },
];

function CampanhaModal({ lojaId, api, clientes = [], rotuloSegmento = "Todos", onFechar }) {
  const [msg, setMsg] = useState(MODELOS[0].m);
  const [enviados, setEnviados] = useState(() => new Set());
  const [copiado, setCopiado] = useState(false);
  const comTel = clientes.filter((c) => String(c.telefone || "").replace(/\D/g, "").length >= 10);
  const primeiroNome = (nome) => (String(nome || "").trim().split(/\s+/)[0] || "cliente");
  const personalizar = (nome) => msg.replace(/\{nome\}/g, primeiroNome(nome));
  const abrirWhats = (c) => {
    window.open(`${linkWhats(c.telefone)}?text=${encodeURIComponent(personalizar(c.nome))}`, "_blank", "noopener");
    setEnviados((s) => new Set(s).add(c.telefone));
  };
  const copiarMsg = () => { try { navigator.clipboard?.writeText(msg); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* Clipboard pode estar indisponível por permissão ou contexto */ } };
  const exportarContatos = () => {
    let csv = "Nome;Telefone;Mensagem\n";
    comTel.forEach((c) => { csv += `${c.nome};${formatarTelefone(c.telefone)};"${personalizar(c.nome).replace(/"/g, '""')}"\n`; });
    baixarCSV(csv, "campanha-contatos.csv");
  };
  const telMasc = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 4 ? `****-${d.slice(-4)}` : "—"; };

  return (
    <ModalCentral ariaLabel="Criar campanha" titulo="Criar campanha" subtitulo={`Segmento: ${rotuloSegmento} · ${comTel.length} cliente(s) com WhatsApp`} onFechar={onFechar}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section>
          <h3 className="text-sm font-semibold text-[#012E46]">1. Mensagem</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {MODELOS.map((t) => <FilterChip key={t.t} size="sm" selected={msg === t.m} label={t.t} onClick={() => setMsg(t.m)} />)}
          </div>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={5} aria-label="Mensagem da campanha" className={`${CAMPO_INPUT_CLS} mt-2 resize-none !rounded-xl`} />
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Use <code className="rounded bg-[#F2F4F7] px-1 text-[#012E46]">{"{nome}"}</code> para personalizar.</p>
          <p className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-3 text-[13px] leading-5 text-[var(--pp-text-body)]">{personalizar(comTel[0]?.nome || "Maria Silva")}</p>
          <PrimeButton variante="ghost" onClick={copiarMsg} className="mt-2">{copiado ? "Copiado" : "Copiar mensagem"}</PrimeButton>
        </section>

        <div className="min-w-0 space-y-4">
        <CampanhaAutomatica lojaId={lojaId} api={api} mensagem={msg} segmento={rotuloSegmento} nomeExemplo={comTel[0]?.nome} telefones={comTel.map((c) => c.telefone)} />
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#012E46]">Ou um por um ({enviados.size} de {comTel.length})</h3>
            <PrimeButton variante="ghost" onClick={exportarContatos} disabled={comTel.length === 0}>Exportar lista</PrimeButton>
          </div>
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">O WhatsApp abre uma conversa por vez. Toque em “Enviar” em cada cliente.</p>
          <div className="mt-2 space-y-1.5">
            {comTel.length === 0 && <EmptyState titulo="Nenhum cliente com telefone." dica="Ajuste o segmento ou os filtros antes de criar a campanha." />}
            {comTel.map((c) => {
              const enviado = enviados.has(c.telefone);
              return (
                <div key={chaveCliente(c)} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] px-3 py-2">
                  <div className="min-w-0">
                    <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{c.nome || "Cliente"}</p>
                    <p className="text-xs text-[var(--pp-text-muted)]">{telMasc(c.telefone)} · {c.qtd} pedido(s)</p>
                  </div>
                  <PrimeButton compacto variante={enviado ? "ghost" : "blue"} onClick={() => abrirWhats(c)} className="shrink-0">
                    {enviado ? <><Check className="h-3.5 w-3.5" aria-hidden="true" /> Enviado</> : "Enviar"}
                  </PrimeButton>
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </div>
    </ModalCentral>
  );
}
