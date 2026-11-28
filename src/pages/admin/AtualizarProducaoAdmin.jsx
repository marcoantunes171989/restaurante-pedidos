import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2, ChevronDown, ChevronUp, Circle, Download, ExternalLink, Loader2,
  LockKeyhole, LockKeyholeOpen, RefreshCw, Rocket, ServerCog, Users, XCircle,
} from "lucide-react";
import { PageHeader, PrimeButton } from "../../components/Prime";
import { supabase } from "../../lib/supabase.js";
import {
  buscarPreflight,
  buscarScriptMigration,
  buscarStatus,
  buscarHistorico,
  etapasDaRelease,
  INTERVALO_PREFLIGHT_MS,
  INTERVALO_STATUS_MS,
  podePublicar,
  promover,
  STATUS_FINAIS,
  textoErro,
} from "../../lib/atualizarProducao";
import {
  buscarStatusControle,
  CONTROLE_ATUALIZACAO_INTERVALO_MS,
  desligarBloqueio,
  ligarBloqueio,
  listarUsuariosOnline,
  MENSAGEM_MAX,
  mensagemErroControle,
  MINUTOS_OPCOES,
} from "../../lib/controleAtualizacao";
import { MANUTENCAO_MENSAGEM_PADRAO, textoPrevisaoRetorno } from "../../lib/sistemaStatus";

// ════════════════════════════════════════════════════════════
//  Atualizar Produção (/admin/atualizar-producao) — só super admin.
//  Tela única: junta o que existia em 3 telas separadas (Ambientes &
//  Releases, Atualizar Produção, Controle de Atualização) — compara
//  HML×PROD, acompanha deploy, lista scripts de banco pendentes, bloqueia
//  o acesso de operação se precisar, e publica na produção. Só libera o
//  botão de publicar quando a versão está pronta, ninguém está usando a
//  produção e todos os scripts de banco foram rodados no PROD (manual).
//  O servidor repete as mesmas checagens antes de disparar.
// ════════════════════════════════════════════════════════════

const curto = (sha) => (sha ? String(sha).slice(0, 7) : "—");

function hora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });
}

function Cartao({ titulo, icone = null, children, acao = null }) {
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--pp-text)]">{icone}{titulo}</h2>
        {acao}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const CAIXA = {
  ok: "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]",
  alerta: "border-[#F38525]/40 bg-[#F38525]/10 text-[#8A4A10]",
  erro: "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]",
  neutro: "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]",
};

function Caixa({ tipo, children }) {
  return <div className={`rounded-xl border p-3 text-sm ${CAIXA[tipo]}`}>{children}</div>;
}

function Selo({ tipo = "neutro", children }) {
  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[13px] font-semibold ${CAIXA[tipo]}`}>{children}</span>;
}

function IconeEtapa({ estado }) {
  if (estado === "feito") return <CheckCircle2 className="h-5 w-5 text-[#5E8C31]" />;
  if (estado === "andando") return <Loader2 className="h-5 w-5 animate-spin text-[#F38525]" />;
  if (estado === "erro") return <XCircle className="h-5 w-5 text-[#C81E4A]" />;
  return <Circle className="h-5 w-5 text-[var(--pp-text-muted)]" />;
}

// ── Resumo dos ambientes (HML × PROD) — de /api/ambientes ──────
const HEALTH_LABEL = { ONLINE: "Online", DEGRADED: "Degradado", OFFLINE: "Offline", UNKNOWN: "Desconhecido" };
const HEALTH_TIPO = { ONLINE: "ok", DEGRADED: "alerta", OFFLINE: "erro", UNKNOWN: "neutro" };
const DEPLOY_TIPO = { READY: "ok", BUILDING: "alerta", INITIALIZING: "alerta", QUEUED: "alerta", ERROR: "erro", CANCELED: "erro", BLOCKED: "erro", UNKNOWN: "neutro" };
const HEALTH_ITENS = [
  { key: "frontend", label: "Frontend" },
  { key: "api", label: "API" },
  { key: "supabase", label: "Supabase" },
  { key: "auth", label: "Auth" },
  { key: "realtime", label: "Realtime" },
];

function agregarHealth(ambienteHealth) {
  if (!ambienteHealth) return "UNKNOWN";
  const statuses = HEALTH_ITENS.map((i) => ambienteHealth[i.key]?.status);
  if (statuses.some((s) => s === "OFFLINE")) return "OFFLINE";
  if (statuses.some((s) => s === "DEGRADED")) return "DEGRADED";
  if (statuses.some((s) => s !== "ONLINE")) return "UNKNOWN";
  return "ONLINE";
}

function formatarData(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR");
}

function formatarDuracao(ms) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.round(s / 60)}min`;
}

function AmbienteCard({ ambiente, envData, healthData }) {
  const ehProd = ambiente === "producao";
  const nome = ehProd ? "Produção" : "Homologação";
  const statusGeral = agregarHealth(healthData);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[var(--pp-border)] bg-[#F9FAFB] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${ehProd ? "bg-[#012E46] text-white" : "bg-[#F38525]/10 text-[#F38525]"}`}>
            <ServerCog className="h-4 w-4" />
          </span>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">{nome}</p>
        </div>
        <Selo tipo={HEALTH_TIPO[statusGeral] || "neutro"}>{HEALTH_LABEL[statusGeral] || "Desconhecido"}</Selo>
      </div>
      {!envData ? (
        <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
      ) : (
        <dl className="text-sm">
          <div className="flex items-center justify-between gap-2 py-0.5">
            <dt className="text-[var(--pp-text-muted)]">Branch</dt>
            <dd className="font-mono text-[13px] font-semibold text-[var(--pp-text)]">{envData.branch || "—"}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-0.5">
            <dt className="text-[var(--pp-text-muted)]">Commit</dt>
            <dd className="font-mono text-[13px] font-semibold text-[var(--pp-text)]">{curto(envData.commit?.sha)}</dd>
          </div>
          {envData.url && (
            <div className="flex items-center justify-between gap-2 py-0.5">
              <dt className="text-[var(--pp-text-muted)]">Site</dt>
              <dd>
                <a href={envData.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#012E46] underline">
                  Abrir <ExternalLink className="h-3 w-3" />
                </a>
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

function ResumoAmbientesSecao() {
  const [estado, setEstado] = useState({ status: "loading", environments: null, health: null, deployments: null });
  const [verDeploys, setVerDeploys] = useState(false);
  const montadoRef = useRef(true);

  const carregar = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) { if (montadoRef.current) setEstado((e) => ({ ...e, status: "erro" })); return; }
      const resources = ["environments", "health", "deployments"];
      const settled = await Promise.allSettled(
        resources.map((r) => fetch(`/api/ambientes?resource=${r}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((res) => res.json()))
      );
      if (!montadoRef.current) return;
      const [env, health, deploys] = settled.map((s) => (s.status === "fulfilled" && s.value?.ok ? s.value.data : null));
      setEstado({ status: "ok", environments: env, health: health?.environments || null, deployments: deploys });
    } catch {
      if (montadoRef.current) setEstado((e) => ({ ...e, status: "erro" }));
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    const t0 = setTimeout(carregar, 0);
    return () => { montadoRef.current = false; clearTimeout(t0); };
  }, [carregar]);

  const envHml = Array.isArray(estado.environments) ? estado.environments.find((e) => e.environment === "homologacao") : null;
  const envProd = Array.isArray(estado.environments) ? estado.environments.find((e) => e.environment === "producao") : null;
  const deploys = estado.deployments?.items || [];

  return (
    <Cartao titulo="Ambientes" icone={<ServerCog className="h-4 w-4" />}
      acao={(
        <PrimeButton variante="ghost" onClick={carregar}>
          <RefreshCw className="h-4 w-4" /> Atualizar
        </PrimeButton>
      )}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <AmbienteCard ambiente="homologacao" envData={envHml} healthData={estado.health?.homologacao} />
        <AmbienteCard ambiente="producao" envData={envProd} healthData={estado.health?.producao} />
      </div>

      <button type="button" onClick={() => setVerDeploys((v) => !v)} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#012E46]">
        {verDeploys ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        Histórico de deploys (Vercel)
      </button>
      {verDeploys && (
        deploys.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--pp-text-muted)]">Nenhum deploy encontrado.</p>
        ) : (
          <ul className="mt-2 max-h-72 divide-y divide-[var(--pp-border)] overflow-auto text-sm">
            {deploys.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 py-1.5">
                <span className="font-bold text-[var(--pp-text)]">{d.environment === "producao" ? "PROD" : "HML"}</span>
                <span className="font-mono text-xs text-[var(--pp-text-muted)]">{curto(d.commitSha)}</span>
                <Selo tipo={DEPLOY_TIPO[d.status] || "neutro"}>{d.status || "—"}</Selo>
                <span className="text-xs text-[var(--pp-text-muted)]">{formatarDuracao(d.durationMs)}</span>
                <span className="text-xs text-[var(--pp-text-muted)]">{formatarData(d.createdAt)}</span>
              </li>
            ))}
          </ul>
        )
      )}
    </Cartao>
  );
}

// ── Bloqueio de acesso em HML (ex-Controle de Atualização) ──────
function BloqueioAcessoSecao() {
  const [status, setStatus] = useState(null);
  const [online, setOnline] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [mensagem, setMensagem] = useState("");
  const [minutos, setMinutos] = useState(15);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [st, lista] = await Promise.all([buscarStatusControle(), listarUsuariosOnline()]);
      setStatus(st); setOnline(lista); setErro(null);
    } catch (e) {
      setErro(mensagemErroControle(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const primeira = setTimeout(carregar, 0);
    const iv = setInterval(carregar, CONTROLE_ATUALIZACAO_INTERVALO_MS);
    return () => { clearTimeout(primeira); clearInterval(iv); };
  }, [aberto, carregar]);

  const emManutencao = status?.emManutencao === true;
  const temOnline = online.length > 0;
  const podeBloquear = !carregando && !erro && !emManutencao && !temOnline && !ocupado;

  async function onBloquear() {
    if (!podeBloquear) return;
    const ok = window.confirm(`Bloquear o acesso de todos os usuários (operação/HML) por até ${minutos} minutos?\n\nSó o administrador geral continua entrando. O cardápio do cliente não é bloqueado.`);
    if (!ok) return;
    setOcupado(true); setAviso(null);
    try {
      const r = await ligarBloqueio({ mensagem, minutos });
      if (r.ok) setAviso({ tipo: "ok", texto: "Acesso bloqueado. Lembre de desbloquear ao terminar." });
      else if (r.motivo === "usuarios_online") setAviso({ tipo: "alerta", texto: `Bloqueio não feito: ${r.online} usuário(s) entraram agora. Aguarde saírem.` });
      else setAviso({ tipo: "erro", texto: "O banco não confirmou o bloqueio. Tente de novo." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemErroControle(e) });
    } finally {
      setOcupado(false); carregar();
    }
  }

  async function onDesbloquear() {
    if (ocupado) return;
    setOcupado(true); setAviso(null);
    try {
      const ok = await desligarBloqueio();
      setAviso(ok ? { tipo: "ok", texto: "Acesso liberado para todos os usuários." } : { tipo: "erro", texto: "O banco não confirmou o desbloqueio. Tente de novo." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemErroControle(e) });
    } finally {
      setOcupado(false); carregar();
    }
  }

  return (
    <Cartao titulo="Bloqueio de acesso (operação/HML)" icone={<LockKeyhole className="h-4 w-4" />}
      acao={(
        <button type="button" onClick={() => setAberto((v) => !v)} className="inline-flex items-center gap-1 text-sm font-semibold text-[#012E46]">
          {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} {aberto ? "Ocultar" : "Mostrar"}
        </button>
      )}>
      <p className="text-sm text-[var(--pp-text-muted)]">
        Bloqueio independente da publicação — trava o acesso dos usuários operacionais (não é a checagem de PROD abaixo).
      </p>
      {aberto && (
        <div className="mt-3 space-y-3">
          {erro && <Caixa tipo="erro">{erro}</Caixa>}
          {aviso && <Caixa tipo={aviso.tipo}>{aviso.texto}</Caixa>}
          <div className="flex flex-wrap items-center gap-2">
            {carregando ? <Selo tipo="neutro">Carregando…</Selo>
              : emManutencao ? <Selo tipo="erro">Acesso bloqueado</Selo>
              : <Selo tipo="ok">Acesso liberado</Selo>}
            {emManutencao && (
              <span className="text-sm text-[var(--pp-text-body)]">
                {textoPrevisaoRetorno(status?.previsaoFim) || "Sem previsão de retorno."}
              </span>
            )}
            {emManutencao && (
              <PrimeButton variante="ghost" onClick={onDesbloquear} disabled={ocupado}>
                <LockKeyholeOpen className="h-4 w-4" /> Desbloquear
              </PrimeButton>
            )}
          </div>
          <p className="flex items-center gap-1 text-sm text-[var(--pp-text-body)]">
            <Users className="h-4 w-4" /> {online.length} usuário(s) online agora (HML, últimos 2 min).
          </p>
          {!emManutencao && (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <label className="block text-sm">
                <span className="text-[var(--pp-text-muted)]">Mensagem (opcional)</span>
                <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value.slice(0, MENSAGEM_MAX))} rows={2}
                  placeholder={MANUTENCAO_MENSAGEM_PADRAO}
                  className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-2 text-sm text-[var(--pp-text-body)]" />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--pp-text-muted)]">Previsão</span>
                <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-2 text-sm text-[var(--pp-text-body)] sm:w-32">
                  {MINUTOS_OPCOES.map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </label>
            </div>
          )}
          {!emManutencao && (
            <PrimeButton onClick={onBloquear} disabled={!podeBloquear}>
              <LockKeyhole className="h-4 w-4" /> {ocupado ? "Bloqueando…" : "Bloquear acesso"}
            </PrimeButton>
          )}
        </div>
      )}
    </Cartao>
  );
}

// ── Histórico de releases ───────────────────────────────────────
function HistoricoReleasesSecao() {
  const [itens, setItens] = useState(null);
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(async () => {
    const { httpStatus, body } = await buscarHistorico(20);
    if (httpStatus === 200 && body?.ok) setItens(body.items || []);
  }, []);

  useEffect(() => {
    if (!aberto || itens !== null) return;
    const t0 = setTimeout(carregar, 0);
    return () => clearTimeout(t0);
  }, [aberto, itens, carregar]);

  return (
    <Cartao titulo="Histórico de releases" icone={<RefreshCw className="h-4 w-4" />}
      acao={(
        <button type="button" onClick={() => setAberto((v) => !v)} className="inline-flex items-center gap-1 text-sm font-semibold text-[#012E46]">
          {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} {aberto ? "Ocultar" : "Mostrar"}
        </button>
      )}>
      {aberto && (
        itens === null ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
        : itens.length === 0 ? <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma publicação registrada ainda.</p>
        : (
          <ul className="max-h-72 divide-y divide-[var(--pp-border)] overflow-auto text-sm">
            {itens.map((r) => (
              <li key={r.releaseId} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="font-mono text-xs text-[var(--pp-text-muted)]">{curto(r.targetSha)}</span>
                <Selo tipo={r.status === "SUCCEEDED" ? "ok" : ["FAILED", "BLOCKED", "CANCELED"].includes(r.status) ? "erro" : "alerta"}>{r.status}</Selo>
                <span className="text-xs text-[var(--pp-text-muted)]">{r.requestedByEmail || "—"}</span>
                <span className="text-xs text-[var(--pp-text-muted)]">{hora(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        )
      )}
    </Cartao>
  );
}

export default function AtualizarProducaoAdmin({ onIrVersoes = null }) {
  const [preflight, setPreflight] = useState(null);
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [confirmadas, setConfirmadas] = useState(() => new Set());
  const [baixando, setBaixando] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [release, setRelease] = useState(null);
  const releaseIdRef = useRef(null);

  const carregarPreflight = useCallback(async () => {
    const { httpStatus, body } = await buscarPreflight();
    if (httpStatus === 200 && body?.ok) {
      setPreflight(body);
      setErro(null);
    } else {
      setErro(textoErro(body, httpStatus));
    }
    setCarregando(false);
  }, []);

  const acompanhar = useCallback(async () => {
    const id = releaseIdRef.current;
    const { httpStatus, body } = await buscarStatus(id);
    if (httpStatus !== 200 || !body?.ok) return;
    const atual = id ? body.release : body.activeRelease;
    if (atual) {
      releaseIdRef.current = atual.releaseId;
      setRelease(atual);
      if (STATUS_FINAIS.has(atual.status)) carregarPreflight();
    }
  }, [carregarPreflight]);

  useEffect(() => {
    const t0 = setTimeout(() => { carregarPreflight(); acompanhar(); }, 0);
    const ivPre = setInterval(carregarPreflight, INTERVALO_PREFLIGHT_MS);
    const ivSt = setInterval(() => {
      if (releaseIdRef.current) acompanhar();
    }, INTERVALO_STATUS_MS);
    return () => { clearTimeout(t0); clearInterval(ivPre); clearInterval(ivSt); };
  }, [carregarPreflight, acompanhar]);

  const emAndamento = release && !STATUS_FINAIS.has(release.status);
  const { pode, motivos } = podePublicar({ preflight, confirmadas });
  const migrations = preflight?.migrations || [];
  const prod = preflight?.prodCheck;

  function alternar(file) {
    setConfirmadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(file)) novo.delete(file); else novo.add(file);
      return novo;
    });
  }

  async function baixar(file) {
    setBaixando(file);
    const { httpStatus, body } = await buscarScriptMigration(file, preflight?.targetSha);
    setBaixando(null);
    if (httpStatus !== 200 || !body?.ok) { setErro(textoErro(body, httpStatus)); return; }
    const blob = new Blob([body.sql], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function publicar() {
    if (!pode || enviando || emAndamento) return;
    const ok = window.confirm(
      `Atualizar a produção com a versão ${curto(preflight.targetSha)} da homologação?\n\n` +
      "O GitHub roda os testes, gera o build e publica. Leva alguns minutos."
    );
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    const { httpStatus, body } = await promover({ targetSha: preflight.targetSha, migrationsConfirmed: [...confirmadas] });
    setEnviando(false);
    if (httpStatus === 202 && body?.ok) {
      releaseIdRef.current = body.releaseId;
      setRelease({ releaseId: body.releaseId, status: body.status, targetSha: body.targetSha, baseSha: body.baseSha, createdAt: new Date().toISOString() });
      acompanhar();
    } else {
      setErro(textoErro(body, httpStatus));
      carregarPreflight();
    }
  }

  const etapas = release ? etapasDaRelease(release.status) : [];

  return (
    <div className="space-y-4">
      <PageHeader
        icone={<Rocket />}
        titulo="Atualizar Produção"
        descricao="Acompanhe HML e PROD, scripts de banco pendentes e publique a versão validada na homologação."
        acao={(
          <PrimeButton variante="ghost" onClick={() => { carregarPreflight(); acompanhar(); }} disabled={enviando}>
            <RefreshCw className="h-4 w-4" /> Atualizar
          </PrimeButton>
        )}
      />

      {erro && <div role="alert"><Caixa tipo="erro">{erro}</Caixa></div>}

      <ResumoAmbientesSecao />

      {release && (
        <Cartao titulo="Andamento da atualização" icone={<Rocket className="h-4 w-4" />}>
          <ol className="space-y-2">
            {etapas.map((e) => (
              <li key={e.id} className="flex items-center gap-2 text-sm text-[var(--pp-text-body)]">
                <IconeEtapa estado={e.estado} /> {e.label}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-[var(--pp-text-muted)]">
            Versão {curto(release.targetSha)} · iniciada em {hora(release.createdAt)}
            {release.completedAt ? ` · terminou em ${hora(release.completedAt)}` : ""}
          </p>
          {release.status === "SUCCEEDED" && (
            <div className="mt-3"><Caixa tipo="ok">Produção atualizada. A Vercel publica o site em 1 ou 2 minutos.</Caixa></div>
          )}
          {["FAILED", "BLOCKED", "CANCELED"].includes(release.status) && (
            <div className="mt-3"><Caixa tipo="erro">A atualização não terminou ({release.resultCode || release.status}). A produção continua na versão anterior.</Caixa></div>
          )}
          {release.githubRunUrl && (
            <a href={release.githubRunUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#012E46] underline">
              Ver detalhes no GitHub <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </Cartao>
      )}

      <Cartao titulo="Versão" icone={<Rocket className="h-4 w-4" />}>
        {carregando ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p> : (
          <>
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <p><span className="text-[var(--pp-text-muted)]">Homologação:</span> <b>{curto(preflight?.source?.sha)}</b></p>
              <p><span className="text-[var(--pp-text-muted)]">Produção:</span> <b>{curto(preflight?.destination?.sha)}</b></p>
              <p><span className="text-[var(--pp-text-muted)]">Novidades:</span> <b>{preflight?.compare?.ahead ?? "—"}</b> alteração(ões)</p>
            </div>
            {(preflight?.commits || []).length > 0 && (
              <ul className="mt-3 max-h-56 divide-y divide-[var(--pp-border)] overflow-auto text-sm">
                {preflight.commits.slice(0, 30).map((c) => (
                  <li key={c.sha} className="py-1.5">
                    <span className="font-mono text-xs text-[var(--pp-text-muted)]">{c.shortSha}</span> {c.message}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Cartao>

      <Cartao titulo="Usuários usando a produção" icone={<Users className="h-4 w-4" />}>
        {!prod ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
          : !prod.ok ? <Caixa tipo="erro">{textoErro({ error: prod.error || "PROD_CHECK_UNAVAILABLE" }, 503)}</Caixa>
          : prod.online > 0 ? <Caixa tipo="alerta">{prod.online} usuário(s) online agora. A atualização só libera quando todos saírem.</Caixa>
          : <Caixa tipo="ok">Ninguém usando a produção agora.</Caixa>}
        {prod?.ok && (
          <p className="mt-2 text-xs text-[var(--pp-text-muted)]">
            Conferido às {hora(prod.checkedAt)} · confere de novo a cada 20 s e na hora de publicar. O administrador geral não entra na conta.
          </p>
        )}
      </Cartao>

      <Cartao titulo="Scripts de banco (migrations)">
        {migrations.length === 0 ? (
          <p className="text-sm text-[var(--pp-text-muted)]">Esta atualização não tem script de banco.</p>
        ) : (
          <>
            <p className="text-sm text-[var(--pp-text-body)]">
              Baixe cada script, rode no SQL Editor do Supabase <b>PROD</b> e marque quando terminar.
            </p>
            <ul className="mt-3 space-y-2">
              {migrations.map((m) => (
                <li key={m.file} className="flex flex-col gap-2 rounded-xl border border-[var(--pp-border)] p-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="font-mono text-sm text-[var(--pp-text)]">{m.file}{m.status === "modified" ? " (alterada)" : ""}</span>
                  <div className="flex items-center gap-3">
                    <PrimeButton variante="ghost" onClick={() => baixar(m.file)} disabled={baixando === m.file}>
                      <Download className="h-4 w-4" /> {baixando === m.file ? "Baixando…" : "Baixar script"}
                    </PrimeButton>
                    <label className="flex items-center gap-2 text-sm text-[var(--pp-text-body)]">
                      <input type="checkbox" checked={confirmadas.has(m.file)} onChange={() => alternar(m.file)} className="h-4 w-4" />
                      Já rodei no PROD
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Cartao>

      <BloqueioAcessoSecao />

      <HistoricoReleasesSecao />

      <Cartao titulo="Publicar">
        {!pode && !emAndamento && motivos.length > 0 && (
          <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-[var(--pp-text-body)]">
            {motivos.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        <PrimeButton onClick={publicar} disabled={!pode || enviando || emAndamento}>
          <Rocket className="h-4 w-4" /> {enviando ? "Enviando…" : emAndamento ? "Atualização em andamento…" : "Atualizar produção"}
        </PrimeButton>
        {onIrVersoes && (
          <button type="button" onClick={onIrVersoes} className="mt-3 block text-sm font-semibold text-[#012E46] underline">
            Ver dispositivos desatualizados (Controle de Versões) →
          </button>
        )}
      </Cartao>
    </div>
  );
}
