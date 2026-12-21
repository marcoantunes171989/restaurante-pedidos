import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight, CalendarClock, CheckCircle2, ChevronDown, ChevronUp, Circle, Clock, Copy, Download,
  ExternalLink, Info, Loader2, LockKeyhole, LockKeyholeOpen, RefreshCw, Rocket, ServerCog,
  Users, X, XCircle,
} from "lucide-react";
import { PageHeader, FilterChip } from "../../components/Prime";
import { supabase } from "../../lib/supabase.js";
import {
  agendamentoMinimoValido,
  agendar,
  brasiliaDatetimeLocal,
  AGENDAMENTO_FOLGA_CLIENTE_MS,
  buscarPreflight,
  buscarScriptMigration,
  buscarStatus,
  buscarHistorico,
  cancelarAgendamento,
  etapasDaRelease,
  INTERVALO_PREFLIGHT_MS,
  INTERVALO_STATUS_MS,
  podePublicar,
  promover,
  STATUS_FINAIS,
  textoBloqueio,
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
//  Publicar fica no topo, junto das conferências; novidades, scripts de banco,
//  ambientes, bloqueio de acesso e histórico ficam em abas. Só libera o botão de publicar quando a versão está pronta,
//  ninguém está usando a produção e os scripts de banco têm rollback — o
//  servidor repete as mesmas checagens antes de disparar.
// ════════════════════════════════════════════════════════════

const curto = (sha) => (sha ? String(sha).slice(0, 7) : "—");

function hora(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

function CopiarSha({ sha }) {
  const [copiado, setCopiado] = useState(false);
  if (!sha) return null;
  return (
    <button type="button"
      onClick={async () => { if (await copiar(sha)) { setCopiado(true); setTimeout(() => setCopiado(false), 1500); } }}
      title="Copiar SHA completo"
      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 font-mono text-[13px] font-semibold text-[var(--pp-text)] transition hover:bg-[rgba(1,46,70,0.06)]">
      {curto(sha)} <Copy className="h-3 w-3 text-[var(--pp-text-muted)]" />
      {copiado && <span className="text-[11px] font-semibold text-[#5E8C31]">copiado!</span>}
    </button>
  );
}

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";
const BTN_PRIMARIO = `${BTN} border-[#012E46] bg-[#012E46] text-white hover:border-[#0B4561] hover:bg-[#0B4561]`;
const BTN_SECUNDARIO = `${BTN} border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]`;
const BTN_PERIGO = `${BTN} border-[rgba(200,30,74,0.3)] bg-white text-[#C81E4A] hover:border-[#C81E4A]`;

function Cartao({ titulo, icone = null, children, acao = null }) {
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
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
  alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.1)] text-[var(--pp-laranja)]",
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
  if (estado === "andando") return <Loader2 className="h-5 w-5 animate-spin text-[rgba(243,133,37,1)]" />;
  if (estado === "erro") return <XCircle className="h-5 w-5 text-[#C81E4A]" />;
  return <Circle className="h-5 w-5 text-[var(--pp-text-muted)]" />;
}

// Diálogo de confirmação próprio — substitui window.confirm (feio e sem
// marca) em toda ação sensível desta tela (publicar, agendar, cancelar).
function ConfirmDialog({ aberto, titulo, children, confirmarLabel = "Confirmar", cancelarLabel = "Cancelar", perigo = false, processando = false, onConfirmar, onCancelar }) {
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#012E46]/60 p-4 backdrop-blur-sm" onClick={processando ? undefined : onCancelar}>
      <div role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[var(--pp-border)] bg-white p-5 shadow-2xl">
        <h3 className="text-base font-semibold text-[var(--pp-text)]">{titulo}</h3>
        <div className="mt-2 space-y-2 text-sm leading-6 text-[var(--pp-text-body)]">{children}</div>
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onCancelar} disabled={processando} className={`${BTN_SECUNDARIO} flex-1`}>{cancelarLabel}</button>
          <button type="button" data-testid="release-confirmar" onClick={onConfirmar} disabled={processando} className={`${perigo ? BTN_PERIGO : BTN_PRIMARIO} flex-1`}>
            {processando ? "Aguarde…" : confirmarLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Resumo dos ambientes (HML × PROD) — de /api/ambientes ──────
const HEALTH_LABEL = Object.fromEntries([["ONLINE", "Online"], ["DEGRADED", "Degradado"], ["OFFLINE", "Offline"], ["UNKNOWN", "Desconhecido"]]);
const HEALTH_TIPO = { ONLINE: "ok", DEGRADED: "alerta", OFFLINE: "erro", UNKNOWN: "neutro" };
const DEPLOY_TIPO = { READY: "ok", BUILDING: "alerta", INITIALIZING: "alerta", QUEUED: "alerta", ERROR: "erro", CANCELED: "erro", BLOCKED: "erro", UNKNOWN: "neutro" };
const RELEASE_STATUS_LABEL = {
  REQUESTED: "Solicitada", VALIDATING: "Validando", DISPATCHED: "Disparada", RUNNING: "Em andamento",
  SCHEDULED: "Agendada", SUCCEEDED: "Concluída", FAILED: "Falhou", BLOCKED: "Bloqueada",
  CANCELED: "Cancelada", UNKNOWN: "Desconhecido",
};
// Componentes cuja saúde compõe o status geral de cada ambiente: [chave, rótulo].
const COMPONENTES_DE_SAUDE = [["frontend", "Frontend"], ["api", "API"], ["supabase", "Supabase"], ["auth", "Auth"], ["realtime", "Realtime"]];
const HEALTH_ITENS = COMPONENTES_DE_SAUDE.map(([key, label]) => ({ key, label }));

// O pior estado vence: algum OFFLINE, depois algum DEGRADED, depois qualquer
// coisa diferente de ONLINE (desconhecido); só com todos ONLINE o geral é ONLINE.
function agregarHealth(ambienteHealth) {
  if (!ambienteHealth) return "UNKNOWN";
  const estados = HEALTH_ITENS.map((item) => ambienteHealth[item.key]?.status);
  if (estados.includes("OFFLINE")) return "OFFLINE";
  if (estados.includes("DEGRADED")) return "DEGRADED";
  return estados.every((estado) => estado === "ONLINE") ? "ONLINE" : "UNKNOWN";
}

/** Data e hora no formato brasileiro; vazio ou inválido vira "—". */
function formatarData(iso) {
  if (!iso) return "—";
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? "—" : data.toLocaleString("pt-BR");
}

/** Duração em segundos (até 59 s) ou minutos arredondados; sem valor vira "—". */
function formatarDuracao(milissegundos) {
  if (milissegundos == null || !Number.isFinite(milissegundos)) return "—";
  const segundos = Math.round(milissegundos / 1000);
  return segundos < 60 ? `${segundos}s` : `${Math.round(segundos / 60)}min`;
}

const LINHA_ENTRE = "flex items-center justify-between gap-2";

function AmbienteCard({ ambiente, envData, healthData }) {
  const ehProd = ambiente === "producao";
  const nome = ehProd ? "Produção" : "Homologação";
  const statusGeral = agregarHealth(healthData);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[var(--pp-border)] bg-white p-3.5">
      <div className={LINHA_ENTRE}>
        <div className="flex items-center gap-2">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${ehProd ? "bg-[#012E46] text-white" : "bg-[rgba(243,133,37,0.1)] text-[rgba(243,133,37,1)]"}`}>
            <ServerCog className="h-4 w-4" />
          </span>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{nome}</p>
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
            <dd><CopiarSha sha={envData.commit?.sha} /></dd>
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

  const carregar = useCallback(async (semAviso = false) => {
    if (!semAviso) setEstado((anterior) => ({ ...anterior, status: "loading" }));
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
    // A tela acompanha sozinha, no mesmo intervalo do preflight (20 s): commit,
    // branch e saúde de HML e PROD chegam atualizados sem clicar em "Atualizar".
    // A recarga é silenciosa para não piscar "Carregando…" sobre os cartões.
    // Aba em segundo plano não consulta (economiza egress/logs do Supabase).
    const relogio = setInterval(() => { if (!document.hidden) carregar(true); }, INTERVALO_PREFLIGHT_MS);
    return () => {
      montadoRef.current = false;
      clearTimeout(t0);
      clearInterval(relogio);
    };
  }, [carregar]);

  const envHml = Array.isArray(estado.environments) ? estado.environments.find((e) => e.environment === "homologacao") : null;
  const envProd = Array.isArray(estado.environments) ? estado.environments.find((e) => e.environment === "producao") : null;
  const deploys = estado.deployments?.items || [];

  return (
    <Cartao titulo="Ambientes" icone={<ServerCog className="h-4 w-4" />}
      acao={(
        <button type="button" className={BTN_SECUNDARIO} onClick={() => carregar()}>
          <RefreshCw className="h-4 w-4" /> Atualizar
        </button>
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
                <span className="font-semibold text-[var(--pp-text)]">{d.environment === "producao" ? "PROD" : "HML"}</span>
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
  const [confirmando, setConfirmando] = useState(false);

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
    const primeira = setTimeout(carregar, 0);
    const iv = setInterval(() => { if (!document.hidden) carregar(); }, CONTROLE_ATUALIZACAO_INTERVALO_MS);
    return () => { clearTimeout(primeira); clearInterval(iv); };
  }, [carregar]);

  const emManutencao = status?.emManutencao === true;
  const temOnline = online.length > 0;
  const podeBloquear = !carregando && !erro && !emManutencao && !temOnline && !ocupado;

  async function confirmarBloqueio() {
    setOcupado(true); setAviso(null); setConfirmando(false);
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
    <Cartao titulo="Bloqueio de acesso (operação/HML)" icone={<LockKeyhole className="h-4 w-4" />}>
      <p className="text-sm text-[var(--pp-text-muted)]">
        Bloqueio independente da publicação — trava o acesso dos usuários operacionais (não é a checagem de PROD abaixo).
      </p>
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
              <button type="button" className={BTN_SECUNDARIO} onClick={onDesbloquear} disabled={ocupado}>
                <LockKeyholeOpen className="h-4 w-4" /> Desbloquear
              </button>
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
                  className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-2 text-sm text-[var(--pp-text-body)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]" />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--pp-text-muted)]">Previsão</span>
                <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[var(--pp-border)] bg-white p-2 text-sm text-[var(--pp-text-body)] outline-none focus:border-[#012E46] sm:w-32">
                  {MINUTOS_OPCOES.map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </label>
            </div>
          )}
          {!emManutencao && (
            <button type="button" className={BTN_PRIMARIO} onClick={() => setConfirmando(true)} disabled={!podeBloquear}>
              <LockKeyhole className="h-4 w-4" /> {ocupado ? "Bloqueando…" : "Bloquear acesso"}
            </button>
          )}
        </div>
      <ConfirmDialog aberto={confirmando} titulo="Bloquear acesso dos usuários?" processando={ocupado}
        onConfirmar={confirmarBloqueio} onCancelar={() => setConfirmando(false)}>
        <p>Por até <b className="text-[var(--pp-text)]">{minutos} minutos</b>, só o administrador geral continua entrando. O cardápio do cliente não é bloqueado.</p>
      </ConfirmDialog>
    </Cartao>
  );
}

// ── Lista de commits ("Novidades"), paginada ─────────────────────
// Pagina de verdade, no mesmo visual e tamanho de página do histórico de
// releases logo abaixo, e informa quantos itens existem no total.
const COMMITS_POR_PAGINA = 10; // mesmo tamanho de página do histórico
const LISTA_DE_COMMITS = "mt-3 divide-y divide-[var(--pp-border)] text-sm";
const CLASSE_BOTAO_PAGINA = "rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40";

function ListaDeNovidades({ commits = [] }) {
  const [paginaEscolhida, definirPaginaEscolhida] = useState(1);
  const qtdCommits = commits.length;
  if (!qtdCommits) return null;
  const totalPaginas = Math.ceil(qtdCommits / COMMITS_POR_PAGINA);
  // Um preflight novo (ex.: após publicar) pode encolher a lista. O clamp aqui,
  // sem efeito, impede a página de ficar num número que não existe mais e evita
  // voltar à página 1 a cada atualização silenciosa de 20 s enquanto se lê.
  const paginaValida = Math.min(paginaEscolhida, totalPaginas);
  const primeiro = (paginaValida - 1) * COMMITS_POR_PAGINA;
  const ultimo = Math.min(paginaValida * COMMITS_POR_PAGINA, qtdCommits);
  const fimDaPagina = paginaValida * COMMITS_POR_PAGINA;
  const visiveis = commits.slice(primeiro, fimDaPagina);
  return (
    <>
      <ul className={LISTA_DE_COMMITS}>
        {visiveis.map((commit) => (
          <li key={commit.sha} className="py-1.5">
            <span className="font-mono text-xs text-[var(--pp-text-muted)]">{commit.shortSha}</span> {commit.message}
          </li>
        ))}
      </ul>
      {totalPaginas > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-3 text-xs text-[var(--pp-text-muted)]">
          <span>Mostrando {primeiro + 1}–{ultimo} de {qtdCommits} · página {paginaValida}/{totalPaginas}</span>
          <div className="flex shrink-0 gap-1.5">
            <button type="button" disabled={paginaValida <= 1} onClick={() => definirPaginaEscolhida((atual) => atual - 1)} className={CLASSE_BOTAO_PAGINA}>
              ‹ Anterior
            </button>
            <button type="button" disabled={paginaValida >= totalPaginas} onClick={() => definirPaginaEscolhida((atual) => atual + 1)} className={CLASSE_BOTAO_PAGINA}>
              Próxima ›
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Histórico de releases ───────────────────────────────────────
const HISTORICO_POR_PAGINA = 10;

function HistoricoReleasesSecao() {
  const [itens, setItens] = useState(null);
  const [paginaEscolhida, definirPaginaEscolhida] = useState(1);

  const carregar = useCallback(async () => {
    const { httpStatus, body } = await buscarHistorico(50);
    if (httpStatus === 200 && body?.ok) setItens(body.items || []);
  }, []);

  useEffect(() => {
    const t0 = setTimeout(carregar, 0);
    return () => clearTimeout(t0);
  }, [carregar]);

  const qtdRegistros = itens?.length || 0;
  const totalPaginas = Math.max(1, Math.ceil(qtdRegistros / HISTORICO_POR_PAGINA));
  const paginaValida = Math.min(paginaEscolhida, totalPaginas);
  const visiveis = (itens || []).slice((paginaValida - 1) * HISTORICO_POR_PAGINA, paginaValida * HISTORICO_POR_PAGINA);

  return (
    <Cartao titulo="Histórico de releases" icone={<RefreshCw className="h-4 w-4" />}>
      {
        itens === null ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
        : itens.length === 0 ? <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma publicação registrada ainda.</p>
        : (
          <>
            <ul className="divide-y divide-[var(--pp-border)] text-sm">
              {visiveis.map((r) => (
                <li key={`${r.releaseId}-${r.createdAt}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="font-mono text-xs text-[var(--pp-text-muted)]">{curto(r.targetSha)}</span>
                  <Selo tipo={r.status === "SUCCEEDED" ? "ok" : ["FAILED", "BLOCKED", "CANCELED"].includes(r.status) ? "erro" : "alerta"}>{RELEASE_STATUS_LABEL[r.status] || r.status}</Selo>
                  <span className="text-xs text-[var(--pp-text-muted)]">{r.requestedByEmail || "—"}</span>
                  <span className="text-xs text-[var(--pp-text-muted)]">{hora(r.createdAt)}</span>
                </li>
              ))}
            </ul>
            {totalPaginas > 1 && (
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-3 text-xs text-[var(--pp-text-muted)]">
                <span>Mostrando {(paginaValida - 1) * HISTORICO_POR_PAGINA + 1}–{Math.min(paginaValida * HISTORICO_POR_PAGINA, qtdRegistros)} de {qtdRegistros} · página {paginaValida}/{totalPaginas}</span>
                <div className="flex shrink-0 gap-1.5">
                  <button type="button" disabled={paginaValida <= 1} onClick={() => definirPaginaEscolhida((p) => p - 1)}
                    className="rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40">‹ Anterior</button>
                  <button type="button" disabled={paginaValida >= totalPaginas} onClick={() => definirPaginaEscolhida((p) => p + 1)}
                    className="rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40">Próxima ›</button>
                </div>
              </div>
            )}
          </>
        )
      }
    </Cartao>
  );
}

// Uma linha das conferências antes de publicar.
const CONFERENCIA = {
  ok: [CheckCircle2, "text-[#5E8C31]"],
  erro: [XCircle, "text-[#C81E4A]"],
  info: [Info, "text-[#012E46]"],
  andando: [Loader2, "animate-spin text-[#F38525]"],
};
function Conferencia({ estado, children }) {
  const [Icone, cor] = CONFERENCIA[estado];
  return (
    <li className="flex items-start gap-2 text-sm text-[var(--pp-text-body)]" data-estado={estado}>
      <Icone className={`mt-0.5 h-4 w-4 shrink-0 ${cor}`} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export default function AtualizarProducaoAdmin({ onIrVersoes = null }) {
  const [preflight, setPreflight] = useState(null);
  const [erroConferencia, setErroConferencia] = useState(null);
  const [erro, setErro] = useState(null); // recusa ou falha de uma ação sua: fica até fechar ou tentar de novo
  const [aba, setAba] = useState("novidades");
  const [carregando, setCarregando] = useState(true);
  const [baixando, setBaixando] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [release, setRelease] = useState(null);
  const releaseIdRef = useRef(null);

  // Publicar agora / agendar / cancelar agendamento — cada um com seu próprio diálogo.
  const [confirmarPublicar, setConfirmarPublicar] = useState(false);
  const [agendarAberto, setAgendarAberto] = useState(false);
  const [agendarQuando, setAgendarQuando] = useState("");
  const [agendarErro, setAgendarErro] = useState("");
  const [confirmarAgendar, setConfirmarAgendar] = useState(false);
  const [agendando, setAgendando] = useState(false);
  const [confirmarCancelarAgendamento, setConfirmarCancelarAgendamento] = useState(false);
  const [cancelandoAgendamento, setCancelandoAgendamento] = useState(false);

  const carregarPreflight = useCallback(async () => {
    const { httpStatus, body } = await buscarPreflight();
    if (httpStatus === 200 && body?.ok) {
      setPreflight(body);
      setErroConferencia(null);
    } else {
      setErroConferencia(textoErro(body, httpStatus));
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
    const ivPre = setInterval(() => { if (!document.hidden) carregarPreflight(); }, INTERVALO_PREFLIGHT_MS);
    const ivSt = setInterval(() => {
      if (releaseIdRef.current) acompanhar();
    }, INTERVALO_STATUS_MS);
    return () => { clearTimeout(t0); clearInterval(ivPre); clearInterval(ivSt); };
  }, [carregarPreflight, acompanhar]);

  const agendada = release?.status === "SCHEDULED" ? release : null;
  const emAndamento = release && !STATUS_FINAIS.has(release.status);
  const { pode } = podePublicar({ preflight });
  const migrations = preflight?.migrations || [];
  const temScriptDeProducao = migrations.some((m) => m.escopo !== "hml");
  const prod = preflight?.prodCheck;
  const aheadCount = preflight?.compare?.ahead ?? null;

  async function baixar(file) {
    setBaixando(file);
    setErro(null);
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

  async function confirmarPublicarAgora() {
    setConfirmarPublicar(false);
    setEnviando(true);
    setErro(null);
    try {
      const { httpStatus, body } = await promover({ targetSha: preflight.targetSha });
      if (httpStatus === 202 && body?.ok) {
        releaseIdRef.current = body.releaseId;
        setRelease({ releaseId: body.releaseId, status: body.status, targetSha: body.targetSha, baseSha: body.baseSha, createdAt: new Date().toISOString() });
        acompanhar();
      } else {
        let msg = textoErro(body, httpStatus);
        if (body?.file) msg += ` (arquivo: ${body.file}${body?.fase === "rollback" ? ", no rollback" : ""})`;
        // Motivo real vindo do banco/checagem — sem ele ninguém sabe o que corrigir.
        if (body?.detail) msg += ` Motivo: ${String(body.detail).slice(0, 300)}`;
        if (body?.rollbackOk === false) msg += " ATENÇÃO: não foi possível reverter tudo no PROD — confira manualmente no SQL Editor.";
        setErro(msg);
        await carregarPreflight();
      }
    } catch {
      // Qualquer falha inesperada (ex.: sessão expirada ao renovar o token)
      // não pode deixar o botão preso em "Enviando…" para sempre.
      setErro("Não foi possível falar com o servidor agora. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  function abrirAgendar() {
    setAgendarQuando(brasiliaDatetimeLocal(10 * 60_000)); // sugere daqui a 10 min
    setAgendarErro("");
    setAgendarAberto(true);
  }

  // Revalida a antecedência mínima no momento do clique — o atributo `min` do
  // input não impede o clique no botão, só dá a dica visual no seletor nativo.
  function pedirConfirmacaoAgendar() {
    if (!agendamentoMinimoValido(agendarQuando)) {
      setAgendarErro("Escolha um horário com pelo menos 5 minutos de antecedência.");
      return;
    }
    setAgendarErro("");
    setConfirmarAgendar(true);
  }

  async function confirmarAgendarPublicacao() {
    setConfirmarAgendar(false);
    if (!agendamentoMinimoValido(agendarQuando)) {
      setAgendarErro("Escolha um horário com pelo menos 5 minutos de antecedência.");
      return;
    }
    setAgendando(true);
    setErro(null);
    try {
      const scheduledAtUtc = `${agendarQuando}:00-03:00`;
      const { httpStatus, body } = await agendar({ targetSha: preflight.targetSha, scheduledAtUtc });
      if (httpStatus === 202 && body?.ok) {
        setAgendarAberto(false);
        releaseIdRef.current = body.releaseId;
        setRelease({ releaseId: body.releaseId, status: "SCHEDULED", targetSha: body.targetSha, baseSha: body.baseSha, scheduledAt: body.scheduledAtUtc, createdAt: new Date().toISOString() });
      } else {
        setErro(textoErro(body, httpStatus));
      }
    } catch {
      setErro("Não foi possível falar com o servidor agora. Tente novamente.");
    } finally {
      setAgendando(false);
    }
  }

  async function confirmarCancelarAgenda() {
    if (!agendada) return;
    setConfirmarCancelarAgendamento(false);
    setCancelandoAgendamento(true);
    setErro(null);
    try {
      const { httpStatus, body } = await cancelarAgendamento({ releaseId: agendada.releaseId });
      if (httpStatus === 200 && body?.ok) {
        setRelease(null);
        releaseIdRef.current = null;
        carregarPreflight();
      } else {
        setErro(textoErro(body, httpStatus));
      }
    } catch {
      setErro("Não foi possível falar com o servidor agora. Tente novamente.");
    } finally {
      setCancelandoAgendamento(false);
    }
  }

  const etapas = release && !agendada ? etapasDaRelease(release.status) : [];
  const bloqueios = preflight && !preflight.releaseReady ? (preflight.blockers || []).map((b) => b.code) : [];
  const semNovidade = bloqueios.length === 1 && bloqueios[0] === "NO_CHANGES_TO_RELEASE";
  const abas = [
    ["novidades", aheadCount === null ? "Novidades" : `Novidades (${aheadCount})`],
    ["scripts", `Scripts de banco (${migrations.length})`],
    ["ambientes", "Ambientes"],
    ["bloqueio", "Bloqueio de acesso"],
    ["historico", "Histórico"],
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        icone={<Rocket />}
        titulo="Atualizar Produção"
        descricao="Publique na produção a versão que você validou na homologação."
        acao={(
          <button type="button" className={BTN_SECUNDARIO} onClick={() => { setErro(null); carregarPreflight(); acompanhar(); }} disabled={enviando}>
            <RefreshCw className="h-4 w-4" /> Atualizar
          </button>
        )}
      />

      {release && (
        <Cartao
          titulo={agendada ? "Publicação agendada" : "Andamento da atualização"}
          icone={agendada ? <CalendarClock className="h-4 w-4" /> : <Rocket className="h-4 w-4" />}>
          {agendada ? (
            <>
              <p className="flex items-center gap-2 text-sm text-[var(--pp-text-body)]">
                <Clock className="h-4 w-4 text-[rgba(243,133,37,1)]" />
                Dispara automaticamente em <b className="text-[var(--pp-text)]">{hora(agendada.scheduledAt)}</b> (horário de Brasília).
              </p>
              <p className="mt-1 text-xs text-[var(--pp-text-muted)]">
                Versão <CopiarSha sha={agendada.targetSha} /> · o Supabase Cron do HML dispara sozinho na hora certa, sem precisar desta tela aberta.
              </p>
              <button type="button" className={`${BTN_PERIGO} mt-3`} onClick={() => setConfirmarCancelarAgendamento(true)} disabled={cancelandoAgendamento}>
                <X className="h-4 w-4" /> {cancelandoAgendamento ? "Cancelando…" : "Cancelar agendamento"}
              </button>
            </>
          ) : (
            <>
              <ol>
                {etapas.map((e, i) => (
                  <li key={e.id} className="flex gap-3">
                    <div className="flex flex-col items-center self-stretch">
                      <IconeEtapa estado={e.estado} />
                      {i < etapas.length - 1 && <span className="my-1 min-h-[14px] w-0.5 flex-1 rounded-full bg-[var(--pp-border)]" aria-hidden="true" />}
                    </div>
                    <span className="pb-5 text-sm text-[var(--pp-text-body)]">{e.label}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-xs text-[var(--pp-text-muted)]">
                Versão {curto(release.targetSha)} · iniciada em {hora(release.createdAt)}
                {release.completedAt ? ` · terminou em ${hora(release.completedAt)}` : ""}
              </p>
              {release.status === "SUCCEEDED" && (
                <div className="mt-3"><Caixa tipo="ok">Produção atualizada. A Vercel publica o site em 1 ou 2 minutos.</Caixa></div>
              )}
              {["FAILED", "BLOCKED", "CANCELED"].includes(release.status) && (
                <div className="mt-3"><Caixa tipo="erro">A atualização não terminou ({release.resultCode || RELEASE_STATUS_LABEL[release.status] || release.status}). A produção continua na versão anterior.</Caixa></div>
              )}
              {release.githubRunUrl && (
                <a href={release.githubRunUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#012E46] underline">
                  Ver detalhes no GitHub <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </>
          )}
        </Cartao>
      )}

      <Cartao titulo="Publicar" icone={<Rocket className="h-4 w-4" />}>
        {erro && (
          <div role="alert" className={`mb-3 flex items-start gap-2 rounded-xl border p-3 text-sm ${CAIXA.erro}`}>
            <span className="min-w-0 flex-1 break-words">{erro}</span>
            <button type="button" aria-label="Fechar aviso" onClick={() => setErro(null)} className="shrink-0"><X className="h-4 w-4" /></button>
          </div>
        )}
        {erroConferencia && <div role="alert" className="mb-3"><Caixa tipo="erro">{erroConferencia}</Caixa></div>}
        {carregando ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p> : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <div><p className="text-xs text-[var(--pp-text-muted)]">Homologação</p><CopiarSha sha={preflight?.source?.sha} /></div>
              <ArrowRight className="h-4 w-4 text-[var(--pp-text-muted)]" aria-hidden="true" />
              <div><p className="text-xs text-[var(--pp-text-muted)]">Produção</p><CopiarSha sha={preflight?.destination?.sha} /></div>
            </div>
            <ul className="mt-3 space-y-2" aria-label="Conferências antes de publicar">
              {preflight?.releaseReady
                ? <Conferencia estado="ok">{aheadCount === 1 ? "1 alteração pronta para publicar." : `${aheadCount ?? "—"} alterações prontas para publicar.`}</Conferencia>
                : <Conferencia estado={semNovidade ? "info" : "erro"}>{bloqueios.length ? bloqueios.map(textoBloqueio).join(" ") : "A versão não está pronta."}</Conferencia>}
              {!prod ? <Conferencia estado="andando">Conferindo quem está usando a produção…</Conferencia>
                : !prod.ok ? <Conferencia estado="erro">{textoErro({ error: prod.error || "PROD_CHECK_UNAVAILABLE" }, 503)}</Conferencia>
                : prod.online > 0 ? <Conferencia estado="erro">{prod.online} usuário(s) usando a produção agora. A atualização só libera quando todos saírem.</Conferencia>
                : <Conferencia estado="ok">Ninguém usando a produção agora (conferido às {hora(prod.checkedAt)}).</Conferencia>}
              <Conferencia estado="info">
                {migrations.length === 0 ? "Sem script de banco." : `${migrations.length} script(s) de banco serão aplicados na produção antes da publicação.`}
                {temScriptDeProducao ? " Com script de banco não dá para agendar." : ""}
              </Conferencia>
            </ul>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={BTN_PRIMARIO} onClick={() => { setErro(null); setConfirmarPublicar(true); }} disabled={!pode || enviando || emAndamento}>
            <Rocket className="h-4 w-4" /> {enviando ? "Enviando…" : emAndamento ? "Atualização em andamento…" : "Atualizar produção agora"}
          </button>
          <button type="button" className={BTN_SECUNDARIO} onClick={() => { setErro(null); abrirAgendar(); }} disabled={!pode || enviando || emAndamento || temScriptDeProducao}
            title={temScriptDeProducao ? "Com script de banco, use \"Atualizar produção agora\": o agendamento não aplica scripts." : undefined}>
            <CalendarClock className="h-4 w-4" /> Agendar para depois
          </button>
        </div>
        {onIrVersoes && (
          <button type="button" onClick={onIrVersoes} className="mt-3 block text-sm font-semibold text-[#012E46] underline">
            Ver dispositivos desatualizados (Controle de Versões) →
          </button>
        )}
      </Cartao>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Detalhes da publicação">
        {abas.map(([id, rotulo]) => <FilterChip key={id} size="sm" label={rotulo} selected={aba === id} onClick={() => setAba(id)} />)}
      </div>

      {aba === "novidades" && (
        <Cartao titulo="Novidades desta publicação">
          {(preflight?.commits || []).length === 0
            ? <p className="text-sm text-[var(--pp-text-muted)]">{carregando ? "Carregando…" : "Nada novo para publicar."}</p>
            : <ListaDeNovidades commits={preflight.commits} />}
        </Cartao>
      )}

      {aba === "scripts" && (
        <Cartao titulo="Scripts de banco (migrations)">
          {migrations.length === 0 ? (
            <p className="text-sm text-[var(--pp-text-muted)]">Esta atualização não tem script de banco.</p>
          ) : (
            <>
              <p className="text-sm text-[var(--pp-text-body)]">
                Rodam automaticamente no PROD ao publicar, em ordem, um por um. Se algum falhar, o que já tinha
                sido aplicado nesta tentativa é revertido sozinho. Baixe o script só se quiser conferir o SQL antes.
              </p>
              <ul className="mt-3 space-y-2">
                {migrations.map((m) => (
                  <li key={m.file} className="flex flex-col gap-2 rounded-xl border border-[var(--pp-border)] p-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex flex-wrap items-center gap-2 break-all font-mono text-sm text-[var(--pp-text)]">
                      {m.file}{m.status === "modified" ? " (alterada)" : ""}
                      {m.escopo === "hml" && <Selo tipo="neutro">só HML, não roda no PROD</Selo>}
                    </span>
                    <button type="button" className={BTN_SECUNDARIO} onClick={() => baixar(m.file)} disabled={baixando === m.file}>
                      <Download className="h-4 w-4" /> {baixando === m.file ? "Baixando…" : "Ver SQL"}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Cartao>
      )}

      {aba === "ambientes" && <ResumoAmbientesSecao />}
      {aba === "bloqueio" && <BloqueioAcessoSecao />}
      {aba === "historico" && <HistoricoReleasesSecao />}

      <ConfirmDialog aberto={confirmarPublicar} titulo="Atualizar a produção agora?" processando={enviando}
        onConfirmar={confirmarPublicarAgora} onCancelar={() => setConfirmarPublicar(false)}>
        <p>Versão <b className="text-[var(--pp-text)]">{curto(preflight?.targetSha)}</b> da homologação.</p>
        {migrations.length > 0 && <p><b className="text-[var(--pp-text)]">{migrations.length} script(s) de banco</b> serão aplicados no PROD automaticamente antes da publicação.</p>}
        <p>O GitHub roda os testes, gera o build e publica. Leva alguns minutos.</p>
      </ConfirmDialog>

      {agendarAberto && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#012E46]/60 p-4 backdrop-blur-sm" onClick={() => !agendando && setAgendarAberto(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-[var(--pp-border)] bg-white p-5 shadow-2xl">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--pp-text)]"><CalendarClock className="h-4 w-4 text-[rgba(243,133,37,1)]" /> Agendar publicação</h3>
            <p className="mt-1 text-sm text-[var(--pp-text-muted)]">Escolha quando a versão {curto(preflight?.targetSha)} deve ir para produção, no horário de Brasília.</p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Data e hora</span>
              <input type="datetime-local" value={agendarQuando} min={brasiliaDatetimeLocal(AGENDAMENTO_FOLGA_CLIENTE_MS)}
                onChange={(e) => { setAgendarQuando(e.target.value); setAgendarErro(""); }}
                className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]" />
              <span className="mt-1 block text-[11px] text-[var(--pp-text-muted)]">Mínimo de 5 minutos a partir de agora.</span>
              {agendarErro && <span role="alert" className="mt-1 block text-[11px] font-semibold text-[#C81E4A]">{agendarErro}</span>}
            </label>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setAgendarAberto(false)} disabled={agendando} className={`${BTN_SECUNDARIO} flex-1`}>Cancelar</button>
              <button type="button" onClick={pedirConfirmacaoAgendar} disabled={!agendarQuando || agendando} className={`${BTN_PRIMARIO} flex-1`}>
                {agendando ? "Agendando…" : "Agendar"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog aberto={confirmarAgendar} titulo="Confirmar agendamento?" processando={agendando}
        onConfirmar={confirmarAgendarPublicacao} onCancelar={() => setConfirmarAgendar(false)}>
        <p>A produção será atualizada automaticamente em <b className="text-[var(--pp-text)]">{hora(agendarQuando ? `${agendarQuando}:00-03:00` : null)}</b>, sem precisar desta tela aberta.</p>
      </ConfirmDialog>

      <ConfirmDialog aberto={confirmarCancelarAgendamento} titulo="Cancelar o agendamento?" perigo processando={cancelandoAgendamento}
        onConfirmar={confirmarCancelarAgenda} onCancelar={() => setConfirmarCancelarAgendamento(false)}>
        <p>A produção não será atualizada automaticamente. Você pode publicar agora ou agendar de novo quando quiser.</p>
      </ConfirmDialog>
    </div>
  );
}
