import { useState, useEffect, useCallback } from "react";
import { Activity, Download, Search, Trash2 } from "lucide-react";
import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { PageHeader, EmptyState } from "../../components/Prime.jsx";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import { celulaCsv } from "../../lib/celulaCsv.js";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { supabase as clienteSupabase } from "../../lib/supabase.js";

const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const CAMPO = "min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const TITULO = "text-base font-semibold tracking-tight text-[#012E46]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";

// Intervalo enviado à API de acessos (início e fim do período escolhido).
function intervaloDaConsulta(periodo, ini, fim) {
  const [a, b] = intervaloPeriodo(periodo, ini, fim);
  return { from: a.toISOString(), to: b.toISOString() };
}
const formatarNumero = (valor) => new Intl.NumberFormat("pt-BR").format(valor || 0);
const formatarDataHora = (valor) => (valor ? new Date(valor).toLocaleString("pt-BR") : "—");

const SEGUNDOS_POR_HORA = 3600;
const SEGUNDOS_POR_MINUTO = 60;

/** Tempo de permanência em texto curto: "2h 5min", "3min 10s" ou "42s". */
function formatarDuracao(segundos = 0) {
  const total = Math.max(0, Number(segundos) || 0);
  const horas = Math.floor(total / SEGUNDOS_POR_HORA);
  const minutos = Math.floor((total % SEGUNDOS_POR_HORA) / SEGUNDOS_POR_MINUTO);
  const resto = total % SEGUNDOS_POR_MINUTO;
  if (horas) return `${horas}h ${minutos}min`;
  if (minutos) return `${minutos}min ${resto}s`;
  return `${resto}s`;
}
const resolucao = (v) => (v.screen_width && v.screen_height ? `${v.screen_width}×${v.screen_height}` : "");
const navegador = (v) => [v.browser, v.browser_version].filter(Boolean).join(" ");

// Destaque de dados (skill destaque-laranja-claro): só o maior valor do
// conjunto fica em laranja claro — os demais seguem em azul petróleo.
function RankingEmBarras({ title, rows = [] }) {
  const maior = Math.max(...rows.map((linha) => linha.value), 1);
  const indiceDoMaior = rows.findIndex((linha) => linha.value === maior);
  return (
    <section className={CARTAO}>
      <h3 className={TITULO}>{title}</h3>
      {rows.length === 0 && <p className="mt-3 text-xs text-[var(--pp-text-muted)]">Sem dados no período.</p>}
      <div className="mt-3 space-y-3">
        {rows.slice(0, 7).map((row, i) => (
          <div key={row.label}>
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="truncate font-medium text-[var(--pp-text-body)]">{row.label}</span>
              <strong className="font-semibold text-[#012E46]">{formatarNumero(row.value)}</strong>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#EEF1F4]">
              <div className="h-full rounded-full" style={{ width: `${Math.max(4, row.value / maior * 100)}%`, background: i === indiceDoMaior ? "var(--pp-destaque)" : "#012E46" }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function PorDia({ dias }) {
  const peak = Math.max(...dias.map((r) => r.value), 1);
  const topo = dias.findIndex((r) => r.value === peak);
  return (
    <section className={CARTAO}>
      <h3 className={TITULO}>Visualizações por dia</h3>
      {dias.length === 0 && <p className="mt-3 text-sm text-[var(--pp-text-muted)]">Os acessos aparecem aqui conforme forem registrados.</p>}
      {dias.length > 0 && (
        <div className="mt-4 flex h-40 items-end gap-1.5">
          {dias.map((r, i) => (
            <div key={r.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${r.date}: ${r.value}`}>
              <span className="hidden text-[10px] font-semibold text-[#012E46] group-hover:block">{r.value}</span>
              <div className="w-full rounded-t" style={{ height: `${Math.max(4, r.value / peak * 100)}%`, background: i === topo ? "var(--pp-destaque)" : "#012E46" }} />
              <span className="hidden text-[10px] text-[var(--pp-text-muted)] md:block">{r.date.slice(8)}/{r.date.slice(5, 7)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Visita({ v, onExcluir }) {
  return (
    <li data-testid="visita-linha" className="flex items-start gap-3 px-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--pp-text)]">
          <span className="break-words">{[v.city, v.state, v.country].filter(Boolean).join(" / ") || "Local não informado"}</span>
          {!v.ended_at && <span className="rounded-full bg-[rgba(94,140,49,0.12)] px-2.5 py-0.5 text-xs font-semibold text-[#3F6420]">Em andamento</span>}
        </p>
        <p className="text-xs text-[var(--pp-text-muted)]">
          {formatarDataHora(v.started_at || v.created_at)}{v.ended_at ? ` até ${formatarDataHora(v.ended_at)}` : ""} · {formatarDuracao(v.duration_seconds)}
        </p>
        <p className="break-words text-xs text-[var(--pp-text-muted)]">
          {[v.device_name || v.device_type, navegador(v), resolucao(v), v.ip_address].filter(Boolean).join(" · ") || "—"}
        </p>
      </div>
      <button type="button" aria-label="Excluir registro" title="Excluir registro" onClick={() => onExcluir(v)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[#C81E4A] transition hover:border-[#C81E4A]">
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

const MENSAGEM_SEM_SESSAO = "Faça login novamente.";
const PAGINA_INICIAL = 1;
const ENDPOINT_AUDIENCIA = "/api/landing-analytics";
const INTERVALO_ATUALIZACAO_MS = 10000;
const ATRASO_BUSCA_MS = 350;
const COLUNAS_CSV = ["Início", "Fim", "Permanência (s)", "Cidade", "UF", "País", "IP", "Dispositivo", "Sistema", "Navegador", "Resolução", "Origem"];

/** Cabeçalho de autorização com o token da sessão; sem sessão, pede novo login. */
async function autorizacao() {
  const { data: sessaoAuth } = await clienteSupabase.auth.getSession();
  const token = sessaoAuth?.session?.access_token;
  if (!token) throw new Error(MENSAGEM_SEM_SESSAO);
  return { authorization: `Bearer ${token}` };
}

/** Uma linha do CSV de exportação, na mesma ordem de COLUNAS_CSV. */
function linhaDoCsv(visita) {
  const campos = [
    visita.started_at || visita.created_at,
    visita.ended_at,
    visita.duration_seconds,
    visita.city,
    visita.state,
    visita.country,
    visita.ip_address,
    visita.device_name || visita.device_type,
    visita.os,
    navegador(visita),
    resolucao(visita).replace("×", "x"),
    visita.referrer,
  ];
  return campos.map(celulaCsv).join(";");
}

/** Baixa o CSV no navegador (BOM no início para o Excel reconhecer o UTF-8). */
function baixarCsv(visitas) {
  const conteudo = ["﻿", COLUNAS_CSV.map(celulaCsv).join(";"), "\n", visitas.map(linhaDoCsv).join("\n")];
  const arquivo = new Blob(conteudo, { type: "text/csv;charset=utf-8" });
  const ancora = document.createElement("a");
  ancora.href = URL.createObjectURL(arquivo);
  ancora.download = `audiencia-landing-${new Date().toISOString().slice(0, 10)}.csv`;
  ancora.click();
  URL.revokeObjectURL(ancora.href);
}

function LandingAnalyticsAdmin() {
  const [periodo, setPeriodo] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [data, setData] = useState(null);
  const [page, setPage] = useState(PAGINA_INICIAL);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [device, setDevice] = useState("");
  const [browser, setBrowser] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [excluir, setExcluir] = useState(null);

  // Parâmetros comuns à consulta e à exportação.
  const parametros = useCallback((extra) => {
    const consulta = new URLSearchParams({ ...intervaloDaConsulta(periodo, ini, fim), ...extra });
    if (search) consulta.set("q", search);
    if (device) consulta.set("device", device);
    if (browser) consulta.set("browser", browser);
    if (status) consulta.set("status", status);
    return consulta;
  }, [periodo, ini, fim, search, device, browser, status]);

  // Carrega a página atual; "silent" atualiza sem piscar o aviso de carregamento.
  const load = useCallback(async (opcoes = {}) => {
    const { silent = false } = opcoes;
    if (!silent) setLoading(true);
    setError("");
    const buscarPagina = async () => {
      const headers = await autorizacao();
      const resposta = await fetch(`${ENDPOINT_AUDIENCIA}?${parametros({ page: String(page) })}`, { headers, cache: "no-store" });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error || "Falha ao carregar métricas.");
      setData(corpo);
    };
    await buscarPagina()
      .catch((falha) => setError(falha.message))
      .finally(() => setLoading(false));
  }, [parametros, page]);

  // A busca por texto só dispara depois de uma pausa na digitação.
  useEffect(() => {
    const espera = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, ATRASO_BUSCA_MS);
    return () => window.clearTimeout(espera);
  }, [searchInput]);

  // Primeira carga (e nova carga a cada mudança de filtro ou página).
  useEffect(function primeiraCarga() {
    const espera = window.setTimeout(load, 0);
    return () => window.clearTimeout(espera);
  }, [load]);

  // A lista se atualiza sozinha a cada 10 segundos.
  useEffect(() => {
    const relogio = window.setInterval(() => { if (!document.hidden) load({ silent: true }); }, INTERVALO_ATUALIZACAO_MS);
    return () => {
      window.clearInterval(relogio);
    };
  }, [load]);

  const recarregarEmSilencio = () => load({ silent: true });

  async function removeVisit(visita) {
    const excluir = async () => {
      const headers = await autorizacao();
      const resposta = await fetch(`${ENDPOINT_AUDIENCIA}?id=${encodeURIComponent(visita.id)}`, { method: "DELETE", headers });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error || "Não foi possível excluir.");
      await recarregarEmSilencio();
    };
    await excluir().catch((falha) => setError(falha.message));
  }

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setDevice("");
    setBrowser("");
    setStatus("");
    setPage(1);
  }

  async function exportarCsv() {
    const exportar = async () => {
      const headers = await autorizacao();
      const resposta = await fetch(`${ENDPOINT_AUDIENCIA}?${parametros({ export: "1" })}`, { headers });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.error || "Falha ao exportar.");
      baixarCsv(corpo.visits);
    };
    await exportar().catch((falha) => setError(falha.message));
  }

  // Trocar o período (incl. data personalizada) sempre volta para a página 1 —
  // senão a lista pode ficar numa página que não existe mais no novo recorte.
  const voltarAoInicio = (definir) => (v) => { definir(v); setPage(1); };
  const numeros = data ? [
    ["Visualizações", formatarNumero(data.total), "no filtro atual"],
    ["Ativos agora", formatarNumero(data.activeNow), "sinal nos últimos 45s"],
    ["Permanência média", formatarDuracao(data.averageDuration), "por sessão"],
    ["Visitantes únicos", formatarNumero(data.unique), "navegadores identificados"],
    ["Visitantes recorrentes", formatarNumero(data.returningVisitors), "mais de um acesso"],
    ["Sessões", formatarNumero(data.sessions), "no resultado"],
    ["Acessos rápidos", formatarNumero(data.shortSessions), "até 10 segundos"],
    ["Dispositivos", formatarNumero(data.devices?.length), "categorias"],
  ] : [];

  return (
    <div className="space-y-3 pb-8">
      <PageHeader
        icone={<Activity />}
        titulo="Audiência da landing page"
        descricao="Acessos a www.pedidoprime.com.br. Os números são do site inteiro e não mudam com a empresa selecionada."
        acao={(
          <div className="flex flex-wrap items-center gap-2">
            <FiltroPeriodo valor={periodo} onMudar={voltarAoInicio(setPeriodo)} ini={ini} fim={fim} onIni={voltarAoInicio(setIni)} onFim={voltarAoInicio(setFim)} />
            <button type="button" className={BTN_SECUNDARIO} onClick={exportarCsv}><Download size={15} aria-hidden="true" />Exportar CSV</button>
          </div>
        )}
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] p-4 text-sm font-semibold text-[#A0173B]">
          <p>Não foi possível carregar a audiência.</p>
          <p className="mt-1 font-normal">{error}</p>
          <button type="button" className={`${BTN_SECUNDARIO} mt-3`} onClick={() => load()}>Tentar novamente</button>
        </div>
      )}

      {loading && <p className={`${CARTAO} text-center text-sm text-[var(--pp-text-muted)]`}>Carregando indicadores…</p>}

      {!loading && data && (
        <>
          <section className={CARTAO} data-testid="audiencia-numeros">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {numeros.map(([rotulo, valor, apoio]) => (
                <div key={rotulo} className="min-w-0">
                  <p className={ROTULO}>{rotulo}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-[#012E46]">{valor}</p>
                  <p className="text-[11px] text-[var(--pp-text-muted)]">{apoio}</p>
                </div>
              ))}
            </div>
          </section>

          <PorDia dias={data.byDay || []} />

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <RankingEmBarras title="Dispositivos" rows={data.devices} />
            <RankingEmBarras title="Navegadores" rows={data.browsers} />
            <RankingEmBarras title="Localizações" rows={data.locations} />
            <RankingEmBarras title="Acessos por IP" rows={data.ips} />
          </div>
        </>
      )}

      {/* Os filtros ficam fora do "carregando": buscar não pode tirar o foco do campo. */}
      <section className={CARTAO} aria-label="Acessos recentes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={TITULO}>Acessos recentes</h3>
          <p className="text-xs text-[var(--pp-text-muted)]">Atualiza sozinho a cada 10s</p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_180px_180px_160px_auto]">
          <label className="relative sm:col-span-2 lg:col-span-1">
            <span className="sr-only">Buscar em todos os dados</span>
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Buscar IP, cidade, aparelho, navegador" className={`${CAMPO} !pl-10`} />
          </label>
          <select aria-label="Dispositivo" value={device} onChange={(e) => voltarAoInicio(setDevice)(e.target.value)} className={CAMPO}>
            <option value="">Todos os dispositivos</option>
            {(data?.filterOptions?.devices || []).map((v) => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Navegador" value={browser} onChange={(e) => voltarAoInicio(setBrowser)(e.target.value)} className={CAMPO}>
            <option value="">Todos os navegadores</option>
            {(data?.filterOptions?.browsers || []).map((v) => <option key={v}>{v}</option>)}
          </select>
          <select aria-label="Situação" value={status} onChange={(e) => voltarAoInicio(setStatus)(e.target.value)} className={CAMPO}>
            <option value="">Todas as situações</option>
            <option value="active">Em andamento</option>
            <option value="finished">Finalizados</option>
          </select>
          <button type="button" className={BTN_SECUNDARIO} onClick={clearFilters}>Limpar</button>
        </div>

        {data && (
          <div className="mt-3">
            {data.visits.length === 0 && <EmptyState titulo="Nenhum acesso encontrado." dica="Ajuste o período ou os filtros." />}
            {data.visits.length > 0 && (
              <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
                {data.visits.map((v) => <Visita key={v.id} v={v} onExcluir={setExcluir} />)}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--pp-text-muted)]">Página {data.page} de {data.totalPages}</p>
              <div className="flex gap-2">
                <button type="button" className={BTN_SECUNDARIO} disabled={data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Anterior</button>
                <button type="button" className={BTN_SECUNDARIO} disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</button>
              </div>
            </div>
          </div>
        )}
      </section>

      <p className="px-1 text-xs text-[var(--pp-text-muted)]">A localização é aproximada, informada pela rede (sem GPS). IP e identificadores seguem a política de privacidade e retenção do Pedido Prime.</p>

      {excluir && (
        <Confirmacao titulo="Excluir registro?" confirmar="Excluir" mensagem="Excluir permanentemente este registro de acesso? Essa ação não pode ser desfeita."
          onConfirmar={() => removeVisit(excluir)} onFechar={() => setExcluir(null)} />
      )}
    </div>
  );
}

export default LandingAnalyticsAdmin;
