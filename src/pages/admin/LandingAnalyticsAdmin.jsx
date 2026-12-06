import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { PageHeader, PrimeButton } from "../../components/Prime.jsx";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { useCallback, useEffect, useState } from "react";
import { Activity, BarChart3, CalendarDays, Clock3, Download, Eye, MapPin, MonitorSmartphone, RotateCcw, Search, Trash2, UserRoundCheck, Users } from "lucide-react";
import { supabase } from "../../lib/supabase.js";

// Intervalo enviado à API de acessos (início e fim do período escolhido).
function intervaloDaConsulta(periodo, ini, fim) {
  const [a, b] = intervaloPeriodo(periodo, ini, fim);
  return { from: a.toISOString(), to: b.toISOString() };
}
const fmt = (v) => new Intl.NumberFormat("pt-BR").format(v || 0);
const dt = (v) => v ? new Date(v).toLocaleString("pt-BR") : "—";
const duration = (seconds = 0) => {
  const value = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(value / 3600); const m = Math.floor((value % 3600) / 60); const s = value % 60;
  return h ? `${h}h ${m}min` : m ? `${m}min ${s}s` : `${s}s`;
};

function Metric({ icon: Icon, label, value, help }) {
  // "Permanência média" já chega pronta de duration() (ex.: "3min 2s") — formatar
  // de novo como número aqui dava "NaN". As demais métricas seguem via fmt().
  const exibido = typeof value === "string" ? value : fmt(value);
  return (
    <article className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{label}</p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#012E46]/[0.08] text-[#012E46]"><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-2 text-xl font-semibold tabular-nums text-[#012E46]">{exibido}</p>
      <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{help}</p>
    </article>
  );
}

// Destaque de dados (skill destaque-laranja-claro): só o maior valor do
// conjunto fica em laranja claro — os demais seguem em azul petróleo.
function Ranking({ title, rows = [] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const topIndex = rows.findIndex((r) => r.value === max);
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
      <h3 className="text-sm font-semibold text-[#012E46]">{title}</h3>
      <div className="mt-4 space-y-3">
        {rows.slice(0, 7).map((row, i) => (
          <div key={row.label}>
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="truncate font-medium text-[var(--pp-text-body)]">{row.label}</span>
              <strong className="text-[#012E46]">{fmt(row.value)}</strong>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#EEF1F4]">
              <div className="h-full rounded-full" style={{ width: `${Math.max(4, row.value / max * 100)}%`, background: i === topIndex ? "var(--pp-destaque)" : "#012E46" }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function LandingAnalyticsAdmin() {
  const [periodo, setPeriodo] = useState("30"); const [ini, setIni] = useState(""); const [fim, setFim] = useState(""); const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(""); const [search, setSearch] = useState("");
  const [device, setDevice] = useState(""); const [browser, setBrowser] = useState(""); const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true); setError("");
    try {
      const { data: auth } = await supabase.auth.getSession();
      const token = auth?.session?.access_token;
      if (!token) throw new Error("Faça login novamente.");
      const params = new URLSearchParams({ ...intervaloDaConsulta(periodo, ini, fim), page: String(page) });
      if (search) params.set("q", search); if (device) params.set("device", device); if (browser) params.set("browser", browser); if (status) params.set("status", status);
      const response = await fetch(`/api/landing-analytics?${params}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Falha ao carregar métricas.");
      setData(body);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [periodo, ini, fim, page, search, device, browser, status]);
  useEffect(() => { const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 350); return () => window.clearTimeout(timer); }, [searchInput]);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => load({ silent: true }), 10000);
    return () => window.clearInterval(timer);
  }, [load]);
  async function removeVisit(visit) {
    if (!window.confirm("Excluir permanentemente este registro de acesso?")) return;
    try {
      const { data: auth } = await supabase.auth.getSession();
      const response = await fetch(`/api/landing-analytics?id=${encodeURIComponent(visit.id)}`, { method: "DELETE", headers: { authorization: `Bearer ${auth?.session?.access_token || ""}` } });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Não foi possível excluir.");
      await load({ silent: true });
    } catch (e) { setError(e.message); }
  }
  function clearFilters() { setSearchInput(""); setSearch(""); setDevice(""); setBrowser(""); setStatus(""); setPage(1); }
  async function exportCsv() {
    try {
      const { data: auth } = await supabase.auth.getSession();
      const params = new URLSearchParams({ ...intervaloDaConsulta(periodo, ini, fim), export: "1" });
      if (search) params.set("q", search); if (device) params.set("device", device); if (browser) params.set("browser", browser); if (status) params.set("status", status);
      const response = await fetch(`/api/landing-analytics?${params}`, { headers: { authorization: `Bearer ${auth?.session?.access_token || ""}` } });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Falha ao exportar.");
      const columns = ["Início", "Fim", "Permanência (s)", "Cidade", "UF", "País", "IP", "Dispositivo", "Sistema", "Navegador", "Resolução", "Origem"];
      const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const rows = body.visits.map((v) => [v.started_at || v.created_at, v.ended_at, v.duration_seconds, v.city, v.state, v.country, v.ip_address, v.device_name || v.device_type, v.os, [v.browser, v.browser_version].filter(Boolean).join(" "), v.screen_width && v.screen_height ? `${v.screen_width}x${v.screen_height}` : "", v.referrer].map(quote).join(";"));
      const blob = new Blob(["﻿", columns.map(quote).join(";"), "\n", rows.join("\n")], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `audiencia-landing-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href);
    } catch (e) { setError(e.message); }
  }
  const peak = Math.max(...(data?.byDay || []).map((r) => r.value), 1);
  const peakDiaIndex = (data?.byDay || []).findIndex((r) => r.value === peak);
  // Trocar o período (incl. data personalizada) sempre volta para a página 1 —
  // senão a lista pode ficar numa página que não existe mais no novo recorte.
  return <div className="space-y-5 pb-8">
    <PageHeader
      icone={<Activity />}
      titulo="Audiência da landing page"
      descricao="Acessos a www.pedidoprime.com.br por dispositivo, navegador e localização aproximada. Indicadores globais — não mudam com a empresa selecionada."
    />
    <div className="flex justify-end">
      <FiltroPeriodo valor={periodo} onMudar={(v) => { setPeriodo(v); setPage(1); }} ini={ini} fim={fim} onIni={(v) => { setIni(v); setPage(1); }} onFim={(v) => { setFim(v); setPage(1); }} />
    </div>
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_180px_180px_180px_auto]">
        <label className="relative"><span className="sr-only">Buscar em todos os dados</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pp-text-muted)]" /><input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Buscar IP, cidade, dispositivo, navegador, resolução…" className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[#012E46] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[#012E46]/15" /></label>
        <select value={device} onChange={(e) => { setDevice(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)]"><option value="">Todos os dispositivos</option>{(data?.filterOptions?.devices || []).map((v) => <option key={v}>{v}</option>)}</select>
        <select value={browser} onChange={(e) => { setBrowser(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)]"><option value="">Todos os navegadores</option>{(data?.filterOptions?.browsers || []).map((v) => <option key={v}>{v}</option>)}</select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-11 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)]"><option value="">Todos os status</option><option value="active">Em andamento</option><option value="finished">Finalizados</option></select>
        <div className="flex gap-2">
          <button type="button" onClick={clearFilters} title="Limpar filtros" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)]"><RotateCcw className="h-4 w-4" /></button>
          <PrimeButton variante="blue" onClick={exportCsv} className="!h-11"><Download className="h-4 w-4" />CSV</PrimeButton>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">A busca considera todos os registros do período e todos os campos técnicos, antes da paginação.</p>
    </section>
    {error ? <div className="rounded-2xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] p-4 text-sm font-semibold text-[#A0173B]"><p>Não foi possível carregar a audiência.</p><p className="mt-1 font-normal">{error}</p><PrimeButton variante="blue" onClick={load} className="mt-3 !px-4 !py-2 !text-xs">Tentar novamente</PrimeButton></div> : null}
    {loading ? <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-8 text-center text-[var(--pp-text-muted)]">Carregando indicadores…</div> : data ? <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric icon={Eye} label="Visualizações" value={data.total} help="Resultados no filtro atual" /><Metric icon={Activity} label="Ativos agora" value={data.activeNow} help="Sessões com sinal nos últimos 45s" /><Metric icon={Clock3} label="Permanência média" value={duration(data.averageDuration)} help="Tempo médio por sessão" /><Metric icon={UserRoundCheck} label="Visitantes recorrentes" value={data.returningVisitors} help="Mais de um acesso no período" /></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric icon={Users} label="Visitantes únicos" value={data.unique} help="Navegadores identificados" /><Metric icon={CalendarDays} label="Sessões" value={data.sessions} help="Sessões no resultado" /><Metric icon={MonitorSmartphone} label="Dispositivos" value={data.devices?.length} help="Categorias identificadas" /><Metric icon={Eye} label="Acessos rápidos" value={data.shortSessions} help="Permanência de até 10 segundos" /></div>
      <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4"><div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-[#012E46]" /><h3 className="text-sm font-semibold text-[#012E46]">Visualizações por dia</h3></div>{data.byDay.length ? <div className="mt-5 flex h-44 items-end gap-1.5">{data.byDay.map((r, i) => <div key={r.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${r.date}: ${r.value}`}><span className="hidden text-[9px] font-semibold text-[#012E46] group-hover:block">{r.value}</span><div className="w-full rounded-t" style={{ height: `${Math.max(4, r.value / peak * 100)}%`, background: i === peakDiaIndex ? "var(--pp-destaque)" : "#012E46" }} /><span className="hidden text-[8px] text-[var(--pp-text-muted)] md:block">{r.date.slice(5)}</span></div>)}</div> : <div className="mt-4 rounded-xl bg-[rgba(1,46,70,0.035)] p-8 text-center text-sm text-[var(--pp-text-muted)]">As visualizações aparecerão aqui conforme novos acessos forem registrados.</div>}</section>
      <div className="grid gap-4 lg:grid-cols-4"><Ranking title="Dispositivos" rows={data.devices} /><Ranking title="Navegadores" rows={data.browsers} /><Ranking title="Localizações" rows={data.locations} /><Ranking title="Acessos por IP" rows={data.ips} /></div>
      <section className="overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] p-4"><div className="flex items-center gap-2"><MapPin className="h-5 w-5 text-[#012E46]" /><h3 className="text-sm font-semibold text-[#012E46]">Acessos recentes</h3></div><span className="rounded-full border border-[#5E8C31]/25 bg-[#5E8C31]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#3F6420]">Atualização automática · 10s</span></div><div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left text-xs"><thead className="bg-[rgba(1,46,70,0.035)] uppercase tracking-wide text-[var(--pp-text-muted)]"><tr><th className="p-3">Início</th><th>Fim</th><th>Permanência</th><th>Localização</th><th>IP</th><th>Dispositivo</th><th>Navegador</th><th>Resolução</th><th aria-label="Ações" /></tr></thead><tbody>{data.visits.map((v) => <tr key={v.id} className="border-t border-[var(--pp-border)] hover:bg-[rgba(1,46,70,0.04)]"><td className="p-3">{dt(v.started_at || v.created_at)}</td><td>{v.ended_at ? dt(v.ended_at) : <span className="inline-flex items-center gap-1 font-semibold text-[#3F6420]"><span className="h-1.5 w-1.5 rounded-full bg-[#5E8C31]" />Em andamento</span>}</td><td><span className="inline-flex items-center gap-1 font-semibold text-[#012E46]"><Clock3 className="h-3.5 w-3.5 text-[#012E46]" />{duration(v.duration_seconds)}</span></td><td>{[v.city, v.state, v.country].filter(Boolean).join(" / ") || "—"}</td><td className="font-mono">{v.ip_address || "—"}</td><td>{v.device_name || v.device_type || "—"}</td><td>{[v.browser, v.browser_version].filter(Boolean).join(" ") || "—"}</td><td>{v.screen_width && v.screen_height ? `${v.screen_width}×${v.screen_height}` : "—"}</td><td className="pr-3"><button type="button" onClick={() => removeVisit(v)} title="Excluir registro" className="flex h-8 w-8 items-center justify-center rounded-lg border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.12)]"><Trash2 className="h-4 w-4" /></button></td></tr>)}</tbody></table></div><footer className="flex flex-col items-center justify-between gap-3 border-t border-[var(--pp-border)] px-4 py-3 sm:flex-row"><p className="text-xs text-[var(--pp-text-muted)]">Página {data.page} de {data.totalPages} · 10 registros por página</p><div className="flex gap-2"><button type="button" disabled={data.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="rounded-lg border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)] disabled:opacity-40">Anterior</button><button type="button" disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border-0 bg-[#012E46] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Próxima</button></div></footer></section>
      <p className="text-xs text-[var(--pp-text-muted)]">A localização é aproximada e fornecida pela infraestrutura de rede; não utiliza GPS. IP e identificadores devem seguir a política de privacidade e retenção do Pedido Prime.</p>
    </> : null}
  </div>;
}
