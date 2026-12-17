import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  RefreshCw, AlertTriangle, CheckCircle2, Circle, Clock, ShieldCheck,
  GitCommit, Timer, Megaphone, PlayCircle, Lock,
} from "lucide-react";
import { PrimeButton } from "../../../components/Prime";
import { supabase } from "../../../lib/supabase.js";
import {
  LEGACY_MAINTENANCE_CAPABILITIES,
  LEGACY_MAINTENANCE_LOCK_NOTICE,
  resolveLegacyMaintenanceCapabilities,
} from "./legacyMaintenanceCapabilities.js";

// ════════════════════════════════════════════════════════════
//  Manutenção — controle atual (B15-A2)
//  Painel LEGADO da tela Manutenção, mantido sem mudança de comportamento na
//  PDB-I3-FE2 (o cabeçalho da página subiu para o shell MaintenanceAdmin.jsx;
//  aqui ficam a barra de status e o botão "Atualizar").
//
//  Só monta, e só consulta a rede, quando a aba "Controle atual" é aberta.
//  Lê /api/maintenance?scope=admin e envia POST /api/maintenance
//  (action "start" | "notice") com o Bearer da sessão Supabase. A release
//  ativa vem de POST /api/releases action:"status" (mesmo mecanismo de
//  AmbientesAdmin.jsx): o operador nunca digita release_id/target_sha. O
//  refresh é manual e depois de cada ação; não há polling nem realtime.
//
//  PDB-I3-HML-PREVIEW-A2: START e NOTICE só executam com a capability
//  `canMutateLegacyMaintenance === true` (legacyMaintenanceCapabilities.js,
//  fonte única, falsa por padrão durante a prévia). Com ela falsa os botões
//  ficam desabilitados e as ações retornam antes de qualquer estado ou rede.
//  A leitura (Atualizar, estado, fases) não é afetada.
// ════════════════════════════════════════════════════════════

const PHASES = [
  "NORMAL", "NOTICE", "FENCING", "DRAINING", "QUIESCENT", "RELEASING",
  "SMOKE", "RECOVERING", "ABORTING", "FAILED", "CANCELED",
];

const PHASE_LABEL = {
  NORMAL: "Normal",
  NOTICE: "Aviso",
  FENCING: "Bloqueio",
  DRAINING: "Drenagem",
  QUIESCENT: "Quiescente",
  RELEASING: "Publicando",
  SMOKE: "Smoke test",
  RECOVERING: "Recuperando",
  ABORTING: "Abortando",
  FAILED: "Falhou",
  CANCELED: "Cancelado",
};

const PHASE_TOM = {
  NORMAL: "ok",
  NOTICE: "alerta",
  FENCING: "alerta",
  DRAINING: "alerta",
  QUIESCENT: "alerta",
  RELEASING: "azul",
  SMOKE: "azul",
  RECOVERING: "alerta",
  ABORTING: "erro",
  FAILED: "erro",
  CANCELED: "neutro",
};

// Apenas os errorCodes reais devolvidos por /api/maintenance (B15-A2 §10).
const ERROR_LABEL = {
  STATE_CONFLICT: "O estado da manutenção mudou desde a última leitura. Atualize e tente novamente.",
  VERSION_CONFLICT: "Os dados exibidos estão desatualizados. Atualize e tente novamente.",
  NOT_FOUND: "Release não encontrada.",
  TARGET_MISMATCH: "O commit da release não confere mais com o que foi validado. Atualize e tente novamente.",
  ACTIVE_RELEASE_CONFLICT: "Já existe uma release vinculada ao ciclo de manutenção atual.",
  RELEASE_ID_INVALIDO: "Selecione uma release válida.",
  EXPECTED_VERSION_INVALIDO: "Dados desatualizados. Atualize a tela e tente novamente.",
  MESSAGE_PUBLIC_OBRIGATORIO: "Escreva a mensagem pública do aviso.",
  SCHEDULED_FOR_INVALIDO: "Data/hora agendada inválida.",
};

// Cores de cada tom, usadas pela pílula de estado e pelo chip de fase.
const TOM_CLASSES = {
  ok: "border-[#B8DFC4] bg-[#F0FDF4] text-[#166534]",
  alerta: "border-[#F9D8AE] bg-[#FFF7ED] text-[var(--pp-laranja)]",
  erro: "border-[#F3C1CE] bg-[#FDF0F3] text-[#9F1239]",
  azul: "border-[#AFC2CC] bg-[#F0F6F8] text-[#012E46]",
  neutro: "border-[#D1D5DB] bg-[#F9FAFB] text-[#6B7280]",
};

const ICONE_DO_TOM = { ok: CheckCircle2, alerta: Clock, erro: AlertTriangle };

const PILULA_BASE = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold";

// Classes recorrentes dos formulários de START e NOTICE.
const CLASSE_BOTAO_ACAO = "min-h-11 w-full sm:w-auto";
const CLASSE_LINHA_BOTOES = "flex flex-col gap-2 sm:flex-row sm:flex-wrap";
const CLASSE_CAMPO = "min-h-11 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-base text-[#111111]";
const CLASSE_ALERTA_ACAO = "rounded-lg border border-[#F3C1CE] bg-[#FDF0F3] px-3 py-2 text-[12px] font-semibold text-[#9F1239]";

const recursoOcioso = () => ({ status: "idle", data: null, httpStatus: null, errorCode: null });
const acaoOciosa = () => ({ status: "idle", errorCode: null, httpStatus: null });

// ───────────── formatação ─────────────

function formatarData(iso) {
  if (!iso) return "—";
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? "—" : data.toLocaleString("pt-BR");
}

const formatarSha = (sha) => (sha ? sha.slice(0, 7) : "—");

// "Faltam 1h 2min 3s" ou, se já passou, "Atrasado há ...". Horas e minutos só
// aparecem quando relevantes; os segundos sempre.
function formatarContagem(diffMs) {
  const totalSeg = Math.floor(Math.abs(diffMs) / 1000);
  const horas = Math.floor(totalSeg / 3600);
  const minutos = Math.floor((totalSeg % 3600) / 60);

  const partes = [];
  if (horas > 0) partes.push(`${horas}h`);
  if (horas > 0 || minutos > 0) partes.push(`${minutos}min`);
  partes.push(`${totalSeg % 60}s`);

  return `${diffMs < 0 ? "Atrasado há" : "Faltam"} ${partes.join(" ")}`;
}

function formatarAtualizacao(segundos) {
  if (segundos == null) return "Ainda não atualizado";
  if (segundos < 5) return "Atualizado há poucos segundos";
  if (segundos < 60) return `Atualizado há ${segundos}s`;
  return `Atualizado há ${Math.round(segundos / 60)} min`;
}

// ───────────── mensagens de erro ─────────────

// Mensagem segura por recurso (nunca expõe corpo bruto, stack ou token).
function mensagemErroResource({ httpStatus }) {
  if (httpStatus === 401) return "Sessão expirada ou inválida.";
  if (httpStatus === 403) return "Acesso não autorizado para esta área.";
  if (httpStatus === 503) return "Indisponibilidade temporária do Maintenance Write Fence.";
  if (typeof httpStatus === "number" && httpStatus >= 500) return "Erro no servidor.";
  return "Não foi possível carregar estes dados.";
}

function mensagemErroAcao(errorCode, httpStatus) {
  if (httpStatus === 401) return "Sessão expirada ou inválida.";
  if (httpStatus === 403) return "Acesso não autorizado para esta ação.";
  if (errorCode && ERROR_LABEL[errorCode]) return ERROR_LABEL[errorCode];
  if (httpStatus === 400) return "Dados inválidos.";
  return "Não foi possível concluir a ação agora.";
}

// ───────────── rede ─────────────

async function obterToken() {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

// Converte a resposta HTTP no estado do recurso. `campo` é a chave do corpo
// que carrega o dado ("state" ou "activeRelease"); corpo ilegível vira null.
async function lerRecurso(response, campo) {
  let body = null;
  try { body = await response.json(); } catch { /* corpo não-JSON */ }

  if (!response.ok) {
    return { status: "error", data: null, httpStatus: response.status, errorCode: body?.error || null };
  }
  return { status: "success", data: body?.[campo] ?? null, httpStatus: response.status, errorCode: null };
}

// Aplica o resultado de uma requisição do Promise.allSettled. Abort é
// silencioso; qualquer outra falha de rede vira erro "network_error".
async function aplicarRecurso(resultado, setRecurso, campo) {
  if (resultado.status === "fulfilled") {
    setRecurso(await lerRecurso(resultado.value, campo));
  } else if (resultado.reason?.name !== "AbortError") {
    setRecurso({ status: "error", data: null, httpStatus: null, errorCode: "network_error" });
  }
}

// ───────────── peças visuais ─────────────

function StatusPill({ tom = "neutro", children }) {
  return <span className={`${PILULA_BASE} ${TOM_CLASSES[tom] || TOM_CLASSES.neutro}`}>{children}</span>;
}

function PillIcone({ tom }) {
  const Icone = ICONE_DO_TOM[tom] || Circle;
  return <Icone className="h-3.5 w-3.5" aria-hidden="true" />;
}

function PhaseChip({ phase, atual }) {
  const tom = atual ? PHASE_TOM[phase] : "neutro";
  return (
    <span className={`${PILULA_BASE} ${atual ? "" : "opacity-60"} ${TOM_CLASSES[tom]}`}>
      {atual && <PillIcone tom={tom} />}
      {PHASE_LABEL[phase] || phase}
    </span>
  );
}

function Secao({ icone, titulo, descricao, acao = null, children }) {
  return (
    <section className="rounded-2xl border border-[#D1D5DB] bg-white p-4 shadow-[0_2px_8px_rgba(15,23,42,0.05)] sm:p-5" aria-label={titulo}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {icone && (
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[rgba(1,46,70,0.30)] bg-[rgba(1,46,70,0.10)] text-[#012E46]" aria-hidden="true">
              {icone}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#111111]">{titulo}</h2>
            {descricao && <p className="mt-0.5 text-[12px] leading-5 text-[#6B7280]">{descricao}</p>}
          </div>
        </div>
        {acao}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function LinhaDado({ rotulo, valor, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#F3F4F6] py-2 text-sm last:border-0">
      <dt className="shrink-0 text-[#6B7280]">{rotulo}</dt>
      <dd className={`min-w-0 break-words text-right font-semibold text-[#111111] ${mono ? "font-mono text-[13px]" : ""}`}>{valor}</dd>
    </div>
  );
}

function RotuloCampo({ children }) {
  return <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{children}</label>;
}

function EstadoResourceInline({ resourceState, rotulo }) {
  if (resourceState.status === "loading" || resourceState.status === "idle") {
    return <p className="text-sm text-[#6B7280]">Carregando {rotulo}…</p>;
  }
  if (resourceState.status !== "error") return null;

  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#F3C1CE] bg-[#FDF0F3] px-3 py-2 text-sm font-semibold text-[#9F1239]">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      {mensagemErroResource(resourceState)}
    </div>
  );
}

// Relógio local que avança a cada segundo enquanto `ativo`; não faz rede.
function useAgoraTicking(ativo) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return undefined;
    const intervalo = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(intervalo);
  }, [ativo]);
  return agora;
}

// Contagem regressiva derivada de scheduledFor e do relógio local: nenhum
// RPC nem ticker no servidor.
function CountdownAviso({ scheduledFor }) {
  const agora = useAgoraTicking(Boolean(scheduledFor));
  if (!scheduledFor) return null;

  const alvo = new Date(scheduledFor).getTime();
  if (Number.isNaN(alvo)) return null;

  return (
    <div className="flex items-center gap-2 rounded-xl border border-[#AFC2CC] bg-[#F0F6F8] px-3 py-2.5">
      <Timer className="h-4 w-4 shrink-0 text-[#012E46]" aria-hidden="true" />
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Agendado para {formatarData(scheduledFor)}</p>
        <p className="text-sm font-semibold text-[#012E46]">{formatarContagem(alvo - agora)}</p>
      </div>
    </div>
  );
}

// Linhas opcionais da coluna da direita: só aparecem quando o campo tem valor.
const LINHAS_OPCIONAIS_DO_ESTADO = [
  ["messagePublic", "Mensagem pública", (valor) => valor],
  ["noticeStartedAt", "Aviso iniciado em", formatarData],
  ["scheduledFor", "Agendado para", formatarData],
  ["fenceEffectiveAt", "Fence efetivo em", formatarData],
  ["quiescentAt", "Quiescente em", formatarData],
  ["releaseStartedAt", "Publicação iniciada em", formatarData],
  ["completedAt", "Concluído em", formatarData],
  ["abortedAt", "Abortado em", formatarData],
  ["resultCode", "Resultado", (valor) => valor],
];

// Dados do singleton de manutenção em duas colunas.
function EstadoAtual({ state }) {
  const tom = PHASE_TOM[state.phase] || "neutro";
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div>
        <div className="mb-3 flex items-center gap-2">
          <StatusPill tom={tom}>
            <PillIcone tom={tom} />
            {PHASE_LABEL[state.phase] || state.phase}
          </StatusPill>
        </div>
        <dl>
          <LinhaDado rotulo="Versão" valor={state.version} />
          <LinhaDado rotulo="Epoch" valor={state.epoch} />
          <LinhaDado rotulo="Release vinculada" valor={state.releaseId ? formatarSha(state.releaseId) : "—"} mono />
          <LinhaDado rotulo="Commit (target_sha)" valor={formatarSha(state.targetSha)} mono />
          {state.reason && <LinhaDado rotulo="Motivo" valor={state.reason} />}
          <LinhaDado rotulo="Atualizado em" valor={formatarData(state.updatedAt)} />
          {state.updatedByEmail && <LinhaDado rotulo="Atualizado por" valor={state.updatedByEmail} />}
        </dl>
      </div>
      <div>
        <dl>
          {LINHAS_OPCIONAIS_DO_ESTADO.map(([campo, rotulo, exibir]) => (
            state[campo] && <LinhaDado key={campo} rotulo={rotulo} valor={exibir(state[campo])} />
          ))}
        </dl>
        {state.phase === "NOTICE" && state.scheduledFor && (
          <div className="mt-3">
            <CountdownAviso scheduledFor={state.scheduledFor} />
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────── painel ─────────────

export default function LegacyMaintenancePanel({ capabilities = LEGACY_MAINTENANCE_CAPABILITIES }) {
  // Fonte única do bloqueio de escrita (fail-closed): só `=== true` libera.
  const { canMutateLegacyMaintenance: podeMutar } = resolveLegacyMaintenanceCapabilities(capabilities);
  const avisoBloqueioId = useId();
  const [sessaoStatus, setSessaoStatus] = useState("checking"); // checking | ok | indisponivel
  const [adminState, setAdminState] = useState(recursoOcioso);
  const [releaseState, setReleaseState] = useState(recursoOcioso);
  const [refreshing, setRefreshing] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  const [agora, setAgora] = useState(() => Date.now());

  const montadoRef = useRef(true);
  const carregandoRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // Relógio local só para o texto "Atualizado há Xs"; não dispara rede.
  useEffect(() => {
    const intervalo = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(intervalo);
  }, []);

  // Busca o estado administrativo e a release ativa em paralelo. Ignora o
  // pedido se já houver um em curso e cancela o anterior ao desmontar.
  const carregar = useCallback(async () => {
    if (carregandoRef.current) return;
    carregandoRef.current = true;
    setRefreshing(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await obterToken();

      if (!token) {
        if (!montadoRef.current) return;
        setSessaoStatus("indisponivel");
        setAdminState(recursoOcioso());
        setReleaseState(recursoOcioso());
        return;
      }

      if (!montadoRef.current) return;
      setSessaoStatus("ok");
      setAdminState((s) => ({ ...s, status: "loading" }));
      setReleaseState((s) => ({ ...s, status: "loading" }));

      const [adminResult, releaseResult] = await Promise.allSettled([
        fetch("/api/maintenance?scope=admin", {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: "no-store",
        }),
        fetch("/api/releases", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status" }),
          signal: controller.signal,
          cache: "no-store",
        }),
      ]);

      if (!montadoRef.current || controller.signal.aborted) return;

      await aplicarRecurso(adminResult, setAdminState, "state");
      await aplicarRecurso(releaseResult, setReleaseState, "activeRelease");

      setAtualizadoEm(Date.now());
    } finally {
      carregandoRef.current = false;
      if (montadoRef.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // ── Ações START e NOTICE ────────────────────────────────────
  const [startAberto, setStartAberto] = useState(false);
  const [startReason, setStartReason] = useState("");
  const [startState, setStartState] = useState(acaoOciosa);

  const [noticeAberto, setNoticeAberto] = useState(false);
  const [noticeReason, setNoticeReason] = useState("");
  const [noticeMensagem, setNoticeMensagem] = useState("");
  const [noticeAgendamento, setNoticeAgendamento] = useState("");
  const [noticeConfirmacao, setNoticeConfirmacao] = useState("");
  const [noticeState, setNoticeState] = useState(acaoOciosa);

  // POST /api/maintenance comum a START e NOTICE. Sem a capability, retorna
  // antes de qualquer estado, token ou rede. Em erro, mostra o código; nos
  // códigos de `recarregarEm` busca o estado real de novo (nunca reenvia a
  // ação sozinho). Em sucesso, `aoConcluir` fecha o formulário e recarrega.
  async function enviarAcao({ setEstado, montarCorpo, recarregarEm, aoConcluir }) {
    if (!podeMutar) return;
    setEstado({ status: "submitting", errorCode: null, httpStatus: null });

    const token = await obterToken();
    if (!token) {
      setEstado({ status: "error", errorCode: null, httpStatus: 401 });
      return;
    }

    try {
      const response = await fetch("/api/maintenance", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(montarCorpo()),
        cache: "no-store",
      });
      let body = null;
      try { body = await response.json(); } catch { /* corpo não-JSON */ }

      if (!response.ok) {
        const errorCode = body?.error || null;
        setEstado({ status: "error", errorCode, httpStatus: response.status });
        if (recarregarEm.includes(errorCode)) await carregar();
        return;
      }

      setEstado(acaoOciosa());
      aoConcluir();
      await carregar();
    } catch {
      setEstado({ status: "error", errorCode: "network_error", httpStatus: null });
    }
  }

  const executarStart = (releaseId) => enviarAcao({
    setEstado: setStartState,
    montarCorpo: () => ({ action: "start", releaseId, reason: startReason || undefined }),
    recarregarEm: ["STATE_CONFLICT", "ACTIVE_RELEASE_CONFLICT"],
    aoConcluir: () => {
      setStartAberto(false);
      setStartReason("");
    },
  });

  const executarNotice = (expectedVersion) => enviarAcao({
    setEstado: setNoticeState,
    montarCorpo: () => ({
      action: "notice",
      expectedVersion,
      reason: noticeReason || undefined,
      messagePublic: noticeMensagem,
      scheduledFor: noticeAgendamento ? new Date(noticeAgendamento).toISOString() : undefined,
    }),
    recarregarEm: ["STATE_CONFLICT", "VERSION_CONFLICT"],
    aoConcluir: () => {
      setNoticeAberto(false);
      setNoticeReason("");
      setNoticeMensagem("");
      setNoticeAgendamento("");
      setNoticeConfirmacao("");
    },
  });

  if (sessaoStatus === "indisponivel") {
    return (
      <div className="mx-auto max-w-5xl space-y-5 pb-8">
        <div className="rounded-2xl border border-[#F3C1CE] bg-[#FDF0F3] p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[#9F1239]" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-[#9F1239]">Sessão indisponível.</p>
          <p className="mt-1 text-[12px] text-[#6B7280]">Faça login novamente para acessar a Manutenção.</p>
        </div>
      </div>
    );
  }

  const segundos = atualizadoEm == null ? null : Math.max(0, Math.round((agora - atualizadoEm) / 1000));

  const state = adminState.status === "success" ? adminState.data : null;
  const activeRelease = releaseState.status === "success" ? releaseState.data : null;

  const phase = state?.phase || null;
  const bindingCompleto = Boolean(state?.releaseId && state?.targetSha);
  const podeStart = phase === "NORMAL" && !bindingCompleto;
  const podeNotice = phase === "NORMAL" && bindingCompleto;

  const erroDeAdmin = adminState.status === "error" ? adminState.httpStatus : null;
  const avisoDeAcesso = erroDeAdmin === 401
    ? "Sessão expirada ou inválida."
    : erroDeAdmin === 403
      ? "Acesso não autorizado para esta área."
      : null;

  // Enquanto o bloqueio está ativo, descreve o porquê nos botões de ação.
  const descritoPorBloqueio = podeMutar ? undefined : avisoBloqueioId;

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D1D5DB] bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#012E46]">Controle ao vivo</p>
          <p className="text-[12px] leading-5 text-[#6B7280]">
            Orquestração do Maintenance Write Fence — início de ciclo e aviso público.{" "}
            {podeMutar ? "Esta aba consulta e pode alterar o estado real da manutenção." : "Nesta prévia a aba apenas consulta o estado real da manutenção."}
          </p>
          <p className="mt-1 text-xs font-semibold text-[#6B7280]"><b className="font-semibold text-[#111111]">●</b> {formatarAtualizacao(segundos)}</p>
        </div>
        <PrimeButton className="min-h-11" variante="ghost" onClick={carregar} disabled={refreshing} aria-busy={refreshing}>
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
          {refreshing ? "Atualizando…" : "Atualizar"}
        </PrimeButton>
      </div>

      {!podeMutar && (
        <p
          id={avisoBloqueioId}
          role="note"
          data-testid="legacy-lock-notice"
          className="flex items-start gap-2.5 rounded-xl border border-l-4 border-[#AFC2CC] border-l-[#F38525] bg-[#F0F6F8] px-3.5 py-2.5 text-[13px] leading-5 text-[#012E46]"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{LEGACY_MAINTENANCE_LOCK_NOTICE}</span>
        </p>
      )}

      {avisoDeAcesso && (
        <div className="rounded-2xl border border-[#F3C1CE] bg-[#FDF0F3] px-4 py-2.5 text-[12px] font-semibold text-[#9F1239]" role="alert">
          {avisoDeAcesso}
        </div>
      )}

      <Secao icone={<ShieldCheck className="h-4 w-4" aria-hidden="true" />} titulo="Estado atual" descricao="Singleton de manutenção (app_maintenance_state).">
        {adminState.status === "success"
          ? <EstadoAtual state={state} />
          : <EstadoResourceInline resourceState={adminState} rotulo="estado atual" />}
      </Secao>

      <Secao icone={<GitCommit className="h-4 w-4" aria-hidden="true" />} titulo="Fases do ciclo" descricao="Somente visualização — ações disponíveis apenas em NORMAL.">
        <div className="flex flex-wrap gap-2">
          {PHASES.map((p) => <PhaseChip key={p} phase={p} atual={p === phase} />)}
        </div>
      </Secao>

      {podeStart && (
        <Secao icone={<PlayCircle className="h-4 w-4" aria-hidden="true" />} titulo="Iniciar orquestração" descricao="Vincula uma release ativa ao ciclo de manutenção.">
          {releaseState.status !== "success" ? (
            <EstadoResourceInline resourceState={releaseState} rotulo="release ativa" />
          ) : !activeRelease ? (
            <p className="text-sm text-[#6B7280]">Nenhuma release ativa encontrada em Ambientes &amp; Releases. Inicie/agende uma release antes de orquestrar a manutenção.</p>
          ) : (
            <div className="flex flex-col gap-3">
              <dl className="rounded-xl border border-[rgba(1,46,70,0.16)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
                <LinhaDado rotulo="Status da release" valor={activeRelease.status} />
                <LinhaDado rotulo="Commit (target)" valor={formatarSha(activeRelease.targetSha)} mono />
                <LinhaDado rotulo="Base" valor={formatarSha(activeRelease.baseSha)} mono />
                <LinhaDado rotulo="Solicitante" valor={activeRelease.requestedBy?.email || "—"} />
              </dl>

              {!startAberto ? (
                <PrimeButton
                  className={CLASSE_BOTAO_ACAO}
                  onClick={() => setStartAberto(true)}
                  disabled={!podeMutar}
                  aria-describedby={descritoPorBloqueio}
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  Iniciar orquestração
                </PrimeButton>
              ) : (
                <div className="rounded-xl border border-[#D1D5DB] bg-white p-3">
                  <RotuloCampo>Motivo (opcional)</RotuloCampo>
                  <input
                    type="text"
                    value={startReason}
                    onChange={(e) => setStartReason(e.target.value)}
                    maxLength={300}
                    className={`mb-3 ${CLASSE_CAMPO}`}
                    placeholder="Ex.: manutenção planejada da 22h"
                  />
                  <p className="mb-3 text-[12px] text-[#6B7280]">
                    Confirma o início da orquestração vinculando a release acima ({formatarSha(activeRelease.targetSha)})? Esta ação não pode ser desfeita pela tela.
                  </p>
                  {startState.status === "error" && (
                    <p className={`mb-3 ${CLASSE_ALERTA_ACAO}`} role="alert">
                      {mensagemErroAcao(startState.errorCode, startState.httpStatus)}
                    </p>
                  )}
                  <div className={CLASSE_LINHA_BOTOES}>
                    <PrimeButton
                      className={CLASSE_BOTAO_ACAO}
                      onClick={() => executarStart(activeRelease.releaseId)}
                      disabled={!podeMutar || startState.status === "submitting"}
                      aria-describedby={descritoPorBloqueio}
                      aria-busy={startState.status === "submitting"}
                    >
                      {startState.status === "submitting" ? "Iniciando…" : "Confirmar início"}
                    </PrimeButton>
                    <PrimeButton
                      className={CLASSE_BOTAO_ACAO}
                      variante="ghost"
                      onClick={() => { setStartAberto(false); setStartState(acaoOciosa()); }}
                      disabled={startState.status === "submitting"}
                    >
                      Cancelar
                    </PrimeButton>
                  </div>
                </div>
              )}
            </div>
          )}
        </Secao>
      )}

      {podeNotice && (
        <Secao icone={<Megaphone className="h-4 w-4" aria-hidden="true" />} titulo="Iniciar aviso de manutenção" descricao="Publica a mensagem no banner público e inicia a fase NOTICE.">
          {!noticeAberto ? (
            <PrimeButton
              className={CLASSE_BOTAO_ACAO}
              onClick={() => setNoticeAberto(true)}
              disabled={!podeMutar}
              aria-describedby={descritoPorBloqueio}
            >
              <Megaphone className="h-4 w-4" aria-hidden="true" />
              Iniciar aviso de manutenção
            </PrimeButton>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-[#D1D5DB] bg-white p-3">
              <div>
                <RotuloCampo>Mensagem pública *</RotuloCampo>
                <textarea
                  value={noticeMensagem}
                  onChange={(e) => setNoticeMensagem(e.target.value)}
                  maxLength={500}
                  rows={3}
                  className="w-full rounded-lg border border-[#D1D5DB] px-3 py-2 text-base text-[#111111]"
                  placeholder="Ex.: O sistema entrará em manutenção às 22h e retornará em até 30 minutos."
                />
              </div>
              <div>
                <RotuloCampo>Agendado para (opcional)</RotuloCampo>
                <input
                  type="datetime-local"
                  value={noticeAgendamento}
                  onChange={(e) => setNoticeAgendamento(e.target.value)}
                  className={CLASSE_CAMPO}
                />
              </div>
              <div>
                <RotuloCampo>Motivo (opcional)</RotuloCampo>
                <input
                  type="text"
                  value={noticeReason}
                  onChange={(e) => setNoticeReason(e.target.value)}
                  maxLength={300}
                  className={CLASSE_CAMPO}
                  placeholder="Ex.: publicação da versão 2026.09"
                />
              </div>
              <div>
                <RotuloCampo>
                  Digite <span className="font-mono">NOTICE</span> para confirmar
                </RotuloCampo>
                <input
                  type="text"
                  value={noticeConfirmacao}
                  onChange={(e) => setNoticeConfirmacao(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-[#D1D5DB] px-3 py-2 font-mono text-base text-[#111111]"
                  placeholder="NOTICE"
                />
              </div>
              {noticeState.status === "error" && (
                <p className={CLASSE_ALERTA_ACAO} role="alert">
                  {mensagemErroAcao(noticeState.errorCode, noticeState.httpStatus)}
                </p>
              )}
              <div className={CLASSE_LINHA_BOTOES}>
                <PrimeButton
                  className={CLASSE_BOTAO_ACAO}
                  onClick={() => executarNotice(state?.version)}
                  disabled={!podeMutar || noticeState.status === "submitting" || noticeConfirmacao !== "NOTICE" || !noticeMensagem.trim()}
                  aria-describedby={descritoPorBloqueio}
                  aria-busy={noticeState.status === "submitting"}
                >
                  {noticeState.status === "submitting" ? "Enviando…" : "Confirmar aviso"}
                </PrimeButton>
                <PrimeButton
                  className={CLASSE_BOTAO_ACAO}
                  variante="ghost"
                  onClick={() => {
                    setNoticeAberto(false);
                    setNoticeState(acaoOciosa());
                  }}
                  disabled={noticeState.status === "submitting"}
                >
                  Cancelar
                </PrimeButton>
              </div>
            </div>
          )}
        </Secao>
      )}

      {phase && phase !== "NORMAL" && (
        <Secao icone={<AlertTriangle className="h-4 w-4" aria-hidden="true" />} titulo="Somente visualização" descricao="Nenhuma ação disponível fora de NORMAL nesta versão.">
          <p className="text-sm text-[#6B7280]">
            O ciclo está em <strong className="text-[#111111]">{PHASE_LABEL[phase] || phase}</strong>. Ações de bloqueio, drenagem,
            publicação, smoke test, recuperação, abortar ou reabrir ainda não estão disponíveis nesta tela.
          </p>
        </Secao>
      )}
    </div>
  );
}
