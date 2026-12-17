import { supabase } from "../supabase.js";
import {
  ACCESS_EVENT,
  ACCESS_SECURITY_TYPES,
  ACCESS_SESSION_KEY,
  MSG_DISPOSITIVO_BLOQUEADO,
} from "./constants.js";
import { coletarInfoDispositivo, obterDeviceIdEstavel } from "./deviceInfo.js";
import { surfaceFromAppTab, surfaceFromPathname } from "./sessionSurfaces.js";

// ── Utilidades ──────────────────────────────────────────────────

function novoToken() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Token da sessão desta aba, sem criar um novo (null se não houver ou o storage falhar). */
function tokenAtual() {
  try { return sessionStorage.getItem(ACCESS_SESSION_KEY); } catch { return null; }
}

export function obterSessionToken() {
  try {
    const existente = sessionStorage.getItem(ACCESS_SESSION_KEY);
    if (existente) return existente;
    const novo = novoToken();
    sessionStorage.setItem(ACCESS_SESSION_KEY, novo);
    return novo;
  } catch {
    return novoToken();
  }
}

export function limparSessionToken() {
  try { sessionStorage.removeItem(ACCESS_SESSION_KEY); } catch { /* ignore */ }
}

function avisar(contexto, error) {
  console.warn(`[access-control] ${contexto}:`, error.message);
}

function numeroOuNull(valor) {
  return valor != null ? Number(valor) : null;
}

function erroComCodigo(code, mensagem) {
  const erro = new Error(mensagem);
  erro.code = code;
  return erro;
}

function exigirSupabase() {
  if (!supabase) throw new Error("Supabase indisponível");
}

/** Chama a RPC e devolve `data`; o erro do banco sobe como exceção. */
async function chamar(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw error;
  return data;
}

/** Ação administrativa: exige o cliente e devolve `{ ok: true }` se o banco não responder nada. */
async function acaoAdmin(nome, args) {
  exigirSupabase();
  return (await chamar(nome, args)) || { ok: true };
}

/** Lista paginada: o total vem em `total_count` repetido em cada linha. */
function comTotal(rows) {
  return { rows, total: rows[0]?.totalCount ?? rows.length };
}

/** Converte as linhas do banco para o formato da tela: [campoDaTela, campoDoBanco]. */
function mapearLinhas(data, campos, ajustar) {
  return (data || []).map((linha) => {
    const item = {};
    for (const [destino, origem] of campos) item[destino] = linha[origem];
    return { ...item, ...ajustar(linha) };
  });
}

/** Remove o canal do Realtime; chamar de novo não faz mais nada de útil. */
function removedorDeCanal(canal) {
  let atual = canal;
  return () => {
    try { supabase.removeChannel(atual); } catch { /* ignore */ }
    atual = null;
  };
}

async function buscarMetaIp() {
  try {
    const resposta = await fetch("/api/access-event", { method: "GET", cache: "no-store" });
    if (!resposta.ok) return {};
    return await resposta.json();
  } catch {
    return {};
  }
}

// ── Bloqueio de aparelho e admissão ─────────────────────────────

/** Verifica se o aparelho atual está bloqueado (antes do login). */
export async function verificarDispositivoBloqueado(deviceId = obterDeviceIdEstavel()) {
  if (!deviceId) return { blocked: false };
  if (!supabase) {
    try {
      const resposta = await fetch("/api/device-block-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      return resposta.ok ? await resposta.json() : { blocked: false };
    } catch {
      return { blocked: false };
    }
  }
  const { data, error } = await supabase.rpc("app_dispositivo_esta_bloqueado", {
    p_device_id: deviceId,
  });
  if (error) {
    avisar("check bloqueio", error);
    return { blocked: false };
  }
  return {
    blocked: !!(data && (data.blocked === true || data.blocked === "true")),
    motivo: data?.motivo || null,
    mensagem: data?.mensagem || MSG_DISPOSITIVO_BLOQUEADO,
  };
}

function normalizarResultadoAdmissao(data, error) {
  if (error) {
    const bruto = String(error.message || error.code || "");
    if (/MAINTENANCE_LOGIN_LOCKED/i.test(bruto)) return { ok: false, code: "MAINTENANCE_LOGIN_LOCKED" };
    if (/device_blocked/i.test(bruto)) return { ok: false, code: "DEVICE_BLOCKED" };
    return { ok: false, code: "SESSION_FORBIDDEN", error: bruto };
  }
  const linha = data && typeof data === "object" ? data : {};
  const code = String(linha.code || (linha.ok ? "SESSION_ADMISSION_ALLOWED" : "SESSION_FORBIDDEN"));
  return {
    ok: linha.ok === true && code === "SESSION_ADMISSION_ALLOWED",
    code,
    sessionId: linha.session_id || null,
    status: linha.status || null,
    expiresAt: linha.expires_at || null,
    surface: linha.surface || null,
  };
}

export function surfaceDaSessaoAtual({ tab, pathname } = {}) {
  if (tab) return surfaceFromAppTab(tab);
  if (typeof pathname === "string") return surfaceFromPathname(pathname);
  try {
    return surfaceFromPathname(window.location.pathname);
  } catch {
    return "ADMIN";
  }
}

/**
 * Admissão canônica server-authoritative (PDB-I1B).
 * Precisa suceder ANTES de materializar currentUser.
 */
export async function admitirSessaoCanonica({ surface, tab } = {}) {
  if (!supabase) return { ok: false, code: "SESSION_FORBIDDEN" };
  const token = obterSessionToken();
  const surfaceEfetiva = surface || surfaceDaSessaoAtual({ tab });
  const { data, error } = await supabase.rpc("app_canonical_session_start", {
    p_client_instance_id: token,
    p_device_id: obterDeviceIdEstavel(),
    p_surface: surfaceEfetiva,
  });
  return normalizarResultadoAdmissao(data, error);
}

export async function heartbeatSessaoCanonica() {
  if (!supabase) return { ok: false, code: "SESSION_NOT_FOUND" };
  const token = tokenAtual();
  if (!token) return { ok: false, code: "SESSION_NOT_FOUND" };
  const { data, error } = await supabase.rpc("app_canonical_session_heartbeat", {
    p_client_instance_id: token,
  });
  return normalizarResultadoAdmissao(data, error);
}

export async function encerrarSessaoCanonica() {
  const jaEncerrada = { ok: true, code: "SESSION_CLOSED", idempotent: true };
  if (!supabase) return jaEncerrada;
  const token = tokenAtual();
  if (!token) return jaEncerrada;
  const { data, error } = await supabase.rpc("app_canonical_session_close", {
    p_client_instance_id: token,
  });
  if (error) return { ok: false, code: "SESSION_FORBIDDEN" };
  const linha = data && typeof data === "object" ? data : {};
  return {
    ok: linha.ok !== false,
    code: String(linha.code || "SESSION_CLOSED"),
    sessionId: linha.session_id || null,
    idempotent: !!linha.idempotent,
  };
}

export function ehBloqueioManutencao(resultOrCode) {
  const code = typeof resultOrCode === "string" ? resultOrCode : (resultOrCode?.code || "");
  return code === "MAINTENANCE_LOGIN_LOCKED";
}

// ── Sessão de acesso (legada, depois da admissão) ───────────────

/** Inicia (ou reativa) a sessão de acesso do usuário autenticado. */
export async function iniciarSessaoAcesso({ loginMethod = "password", surface, tab } = {}) {
  if (!supabase) return null;
  const admissao = await admitirSessaoCanonica({ surface, tab });
  if (!admissao.ok) {
    if (admissao.code === "DEVICE_BLOCKED") throw erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO);
    if (ehBloqueioManutencao(admissao)) {
      throw erroComCodigo("MAINTENANCE_LOGIN_LOCKED", "Acesso temporariamente indisponível por manutenção.");
    }
    return null;
  }

  const token = obterSessionToken();
  const aparelho = coletarInfoDispositivo();
  const meta = await buscarMetaIp();

  const { data, error } = await supabase.rpc("app_sessao_iniciar", {
    p_session_token: token,
    p_ip: meta.ip || null,
    p_city: meta.city || null,
    p_state: meta.region || meta.state || null,
    p_country: meta.country || null,
    p_device_type: aparelho.deviceType,
    p_device_name: aparelho.deviceName,
    p_os: aparelho.os,
    p_browser: aparelho.browser,
    p_browser_version: aparelho.browserVersion || null,
    p_is_pwa: !!aparelho.isPwa,
    p_user_agent: aparelho.userAgent,
    p_login_method: loginMethod,
    p_device_id: aparelho.deviceId || obterDeviceIdEstavel(),
  });
  if (error) {
    if (/device_blocked/i.test(error.message || "")) {
      throw erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO);
    }
    avisar("iniciar sessão", error);
    return null;
  }
  return data;
}

/**
 * Super Admin: troca a empresa em foco sem misturar o tempo das sessões.
 * O banco encerra o contexto anterior e abre um novo período no instante da seleção.
 */
export async function trocarContextoSessaoAcesso(lojaId = null) {
  if (!supabase) return null;
  const token = tokenAtual();
  if (!token) return iniciarSessaoAcesso({ loginMethod: "company_context" });

  const novoSessionToken = novoToken();
  const { data, error } = await supabase.rpc("app_sessao_trocar_contexto", {
    p_session_token: token,
    p_new_session_token: novoSessionToken,
    p_loja_id: numeroOuNull(lojaId),
  });
  if (error) {
    avisar("trocar contexto", error);
    return null;
  }
  if (data?.changed) {
    try { sessionStorage.setItem(ACCESS_SESSION_KEY, novoSessionToken); } catch { /* ignore */ }
    try { window.dispatchEvent(new CustomEvent("pp:access-context-changed")); } catch { /* ignore */ }
  }
  return data?.session_id || null;
}

/** Como o heartbeat canônico encerrado/ausente aparece para quem chama. */
const STATUS_CANONICO = new Map([
  ["SESSION_EXPIRED", "expired"],
  ["SESSION_CLOSED", "closed"],
  ["SESSION_NOT_FOUND", "missing"],
]);

/**
 * Heartbeat de presença.
 * @returns {Promise<{ status: 'active'|'closed'|'missing'|'error', alive: boolean }>}
 */
export async function heartbeatSessaoAcesso() {
  if (!supabase) return { status: "missing", alive: false };
  const token = tokenAtual();
  if (!token) return { status: "missing", alive: false };

  const canonico = await heartbeatSessaoCanonica();
  if (ehBloqueioManutencao(canonico)) return { status: "maintenance", alive: false, code: canonico.code };
  if (STATUS_CANONICO.has(canonico.code)) {
    return { status: STATUS_CANONICO.get(canonico.code), alive: false, code: canonico.code };
  }

  const { data, error } = await supabase.rpc("app_sessao_heartbeat", { p_session_token: token });
  if (error) {
    avisar("heartbeat", error);
    return { status: "error", alive: false };
  }
  // Migration 098 devolvia boolean; da 099 em diante vem texto active|closed|missing.
  if (data === true) return { status: "active", alive: true };
  if (data === false) return { status: "missing", alive: false };
  const status = typeof data === "string" ? data : "error";
  return { status, alive: status === "active" };
}

export async function encerrarSessaoAcesso({ eventType = ACCESS_EVENT.LOGOUT } = {}) {
  if (!supabase) return false;
  const token = tokenAtual();
  if (!token) return false;
  try { await encerrarSessaoCanonica(); } catch { /* best-effort — TTL é fallback */ }
  const { data, error } = await supabase.rpc("app_sessao_encerrar", {
    p_session_token: token,
    p_event_type: eventType,
  });
  limparSessionToken();
  if (error) {
    avisar("encerrar sessão", error);
    return false;
  }
  return !!data;
}

// ── Ações administrativas ───────────────────────────────────────

/** Admin encerra sessão de outro usuário (ou a própria) remotamente. */
export async function encerrarSessaoRemota(sessionId) {
  exigirSupabase();
  if (!sessionId) throw new Error("Sessão inválida");
  return acaoAdmin("app_sessao_encerrar_remota", { p_session_id: sessionId });
}

/** Admin bloqueia aparelho (derruba sessões ativas na hora). */
export async function bloquearDispositivoAcesso(params = {}) {
  exigirSupabase();
  const deviceId = params.deviceId || null;
  if (!deviceId && !params.sessionId) throw new Error("Dispositivo inválido");
  return acaoAdmin("app_dispositivo_bloquear", {
    p_device_id: deviceId || "",
    p_motivo: params.motivo || null,
    p_session_id: params.sessionId || null,
    p_user_id: numeroOuNull(params.userId),
    p_loja_id: numeroOuNull(params.lojaId),
    p_device_label: params.deviceLabel || null,
    p_os: params.os || null,
    p_browser: params.browser || null,
    p_ip: params.ip || null,
  });
}

export function desbloquearDispositivoAcesso(blockId) {
  return acaoAdmin("app_dispositivo_desbloquear", { p_block_id: blockId });
}

export function excluirSessaoAcesso(sessionId) {
  return acaoAdmin("app_sessao_excluir", { p_session_id: sessionId });
}

export function excluirEventoAcesso(eventId) {
  return acaoAdmin("app_evento_acesso_excluir", { p_event_id: eventId });
}

// ── Consultas ───────────────────────────────────────────────────

const CAMPOS_BLOQUEIO = [
  ["id", "id"], ["deviceId", "device_id"], ["lojaId", "loja_id"], ["userId", "user_id"],
  ["motivo", "motivo"], ["deviceLabel", "device_label"], ["os", "os"], ["browser", "browser"],
  ["ipAddress", "ip_address"], ["blockedBy", "blocked_by"], ["blockedAt", "blocked_at"],
  ["unblockedAt", "unblocked_at"], ["ativo", "ativo"], ["usuarioNome", "usuario_nome"],
  ["bloqueadoPorNome", "bloqueado_por_nome"], ["lojaNome", "loja_nome"],
];

export async function listarDispositivosBloqueados(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const data = await chamar("app_listar_dispositivos_bloqueados", {
    p_loja_id: numeroOuNull(params.lojaId),
    p_somente_ativos: params.somenteAtivos !== false,
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });
  return comTotal(mapearLinhas(data, CAMPOS_BLOQUEIO, (r) => ({
    ativo: !!r.ativo,
    totalCount: Number(r.total_count) || 0,
  })));
}

const CAMPOS_SESSAO = [
  ["id", "id"], ["userId", "user_id"], ["lojaId", "loja_id"], ["sessionToken", "session_token"],
  ["loginAt", "login_at"], ["lastActivityAt", "last_activity_at"], ["logoutAt", "logout_at"],
  ["status", "status"], ["presence", "presence"], ["ipAddress", "ip_address"], ["city", "city"],
  ["state", "state"], ["country", "country"], ["deviceType", "device_type"], ["deviceName", "device_name"],
  ["os", "os"], ["browser", "browser"], ["browserVersion", "browser_version"], ["userAgent", "user_agent"],
  ["loginMethod", "login_method"], ["usuarioNome", "usuario_nome"], ["usuarioEmail", "usuario_email"],
  ["usuarioPerfil", "usuario_perfil"], ["lojaNome", "loja_nome"],
];

export async function listarSessoesAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const {
    modo = "online",
    busca = null,
    status = null,
    lojaId = null,
    desde = null,
    ate = null,
    deviceType = null,
    limit = 50,
    offset = 0,
  } = params;

  const data = await chamar("app_listar_sessoes", {
    p_modo: modo,
    p_busca: busca || null,
    p_status: status || null,
    p_loja_id: numeroOuNull(lojaId),
    p_desde: desde || null,
    p_ate: ate || null,
    p_device_type: deviceType || null,
    p_limit: limit,
    p_offset: offset,
  });
  return comTotal(mapearLinhas(data, CAMPOS_SESSAO, (r) => ({
    isPwa: !!r.is_pwa,
    deviceId: r.device_id || null,
    totalCount: Number(r.total_count) || 0,
  })));
}

/** Métricas do painel: [campo da tela, campo do banco]. */
const CAMPOS_METRICAS = [
  ["online", "online"],
  ["sessoesHoje", "sessoes_hoje"],
  ["tempoMedioSeg", "tempo_medio_seg"],
  ["dispositivos", "dispositivos"],
  ["acessosNegados", "acessos_negados"],
];

export async function metricasSessoesAcesso(params = {}) {
  if (!supabase) {
    return { online: 0, sessoesHoje: 0, tempoMedioSeg: 0, dispositivos: 0, acessosNegados: 0 };
  }
  const data = await chamar("app_sessoes_metricas", {
    p_desde: params.desde || null,
    p_ate: params.ate || null,
    p_loja_id: numeroOuNull(params.lojaId),
  });
  const metricas = data || {};
  return Object.fromEntries(CAMPOS_METRICAS.map(([destino, origem]) => [destino, Number(metricas[origem]) || 0]));
}

const CAMPOS_EVENTO = [
  ["id", "id"], ["sessionId", "session_id"], ["userId", "user_id"], ["lojaId", "loja_id"],
  ["eventType", "event_type"], ["route", "route"], ["description", "description"],
  ["metadata", "metadata"], ["createdAt", "created_at"], ["usuarioNome", "usuario_nome"],
];

export async function listarEventosAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const payload = {
    p_session_id: params.sessionId || null,
    p_tipos: params.tipos || (params.seguranca ? ACCESS_SECURITY_TYPES : null),
    p_desde: params.desde || null,
    p_ate: params.ate || null,
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
    // Empresa em foco (alertas / Segurança). Detalhe por sessionId ignora no SQL (migration 103).
    p_loja_id: numeroOuNull(params.lojaId),
  };
  let { data, error } = await supabase.rpc("app_listar_eventos_acesso", payload);
  // Antes da migration 103 a assinatura antiga não tem p_loja_id — fallback + filtro local.
  if (error && /p_loja_id|Could not find the function|schema cache/i.test(error.message || "")) {
    const { p_loja_id: _omitido, ...legado } = payload;
    ({ data, error } = await supabase.rpc("app_listar_eventos_acesso", legado));
    if (!error && params.lojaId != null && !params.sessionId) {
      const alvo = Number(params.lojaId);
      data = (data || []).filter((e) => Number(e.loja_id) === alvo);
    }
  }
  if (error) throw error;
  return comTotal(mapearLinhas(data, CAMPOS_EVENTO, (e) => ({
    totalCount: Number(e.total_count) || 0,
  })));
}

const CAMPOS_PAGE_STAY = [
  ["id", "id"], ["sessionId", "session_id"], ["screenKey", "screen_key"], ["screenLabel", "screen_label"],
  ["route", "route"], ["deviceType", "device_type"], ["os", "os"], ["browser", "browser"],
  ["startedAt", "started_at"], ["endedAt", "ended_at"],
];

export async function listarPageStaysSessao(sessionId, limit = 40) {
  if (!supabase || !sessionId) return [];
  const data = await chamar("app_listar_page_stays_sessao", {
    p_session_id: sessionId,
    p_limit: limit,
  });
  return mapearLinhas(data, CAMPOS_PAGE_STAY, (r) => ({ durationMs: Number(r.duration_ms) || 0 }));
}

export async function listarPermanenciaAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const data = await chamar("app_listar_permanencia", {
    p_agrupar: params.agrupar || "tela",
    p_desde: params.desde || null,
    p_ate: params.ate || null,
    p_loja_id: numeroOuNull(params.lojaId),
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });
  return comTotal(mapearLinhas(data, [["chave", "chave"], ["rotulo", "rotulo"]], (r) => ({
    tempoMs: Number(r.tempo_ms) || 0,
    visitas: Number(r.visitas) || 0,
    usuarios: Number(r.usuarios) || 0,
    detalhe: r.detalhe || "",
    totalCount: Number(r.total_count) || 0,
  })));
}

// ── Permanência por tela ────────────────────────────────────────

/** Inicia registro de permanência na tela atual. */
export async function iniciarPageStay({ route, screenKey, screenLabel } = {}) {
  if (!supabase || !screenKey) return null;
  const token = tokenAtual();
  if (!token) return null;
  const { data, error } = await supabase.rpc("app_page_stay_iniciar", {
    p_session_token: token,
    p_route: route || null,
    p_screen_key: screenKey,
    p_screen_label: screenLabel || screenKey,
  });
  if (error) {
    avisar("page stay iniciar", error);
    return null;
  }
  return data;
}

export async function encerrarPageStay(stayId) {
  if (!supabase || !stayId) return false;
  const { data, error } = await supabase.rpc("app_page_stay_encerrar", {
    p_stay_id: stayId,
  });
  if (error) {
    avisar("page stay encerrar", error);
    return false;
  }
  return !!data;
}

// ── Tempo real ──────────────────────────────────────────────────

/**
 * Escuta a própria sessão — logout imediato quando admin encerra/bloqueia.
 * @returns {() => void} cleanup
 */
export function escutarSessaoPropria(sessionId, onClosed) {
  if (!supabase || !sessionId || typeof onClosed !== "function") return () => {};
  const nome = `ch_sessao_propria_${Math.random().toString(36).slice(2)}`;
  const canal = supabase
    .channel(nome)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "tab_user_sessions", filter: `id=eq.${sessionId}` },
      (payload) => {
        if (payload?.new?.status === "closed") onClosed(payload.new);
      },
    )
    .subscribe();
  return removedorDeCanal(canal);
}

/** Tabelas do painel ao vivo e o aviso que cada uma dispara. */
const TABELAS_CONTROLE_ACESSOS = [
  ["tab_user_sessions", "session"],
  ["tab_access_events", "event"],
  ["tab_access_page_stays", "stay"],
  ["tab_dispositivos_bloqueados", "block"],
];

/** Inscreve em mudanças de sessões/eventos/bloqueios da loja (tela admin ao vivo). */
export function escutarControleAcessos(onChange, { lojaId = null } = {}) {
  if (!supabase || typeof onChange !== "function") return () => {};
  const nome = `ch_controle_acessos_${Math.random().toString(36).slice(2)}`;
  const filtroLoja = lojaId != null ? { filter: `loja_id=eq.${Number(lojaId)}` } : {};
  const canal = TABELAS_CONTROLE_ACESSOS.reduce(
    (cadeia, [table, aviso]) => cadeia.on(
      "postgres_changes",
      { event: "*", schema: "public", table, ...filtroLoja },
      () => onChange(aviso),
    ),
    supabase.channel(nome),
  );
  canal.subscribe();
  return removedorDeCanal(canal);
}

/** Best-effort: registra login negado via API (service role no servidor). */
export async function registrarLoginNegado({ email, motivo } = {}) {
  try {
    const aparelho = coletarInfoDispositivo();
    await fetch("/api/access-event", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventType: ACCESS_EVENT.LOGIN_DENIED,
        email: email || null,
        description: motivo || "Tentativa de login negada",
        metadata: { os: aparelho.os, browser: aparelho.browser, deviceType: aparelho.deviceType },
        userAgent: aparelho.userAgent,
      }),
    });
  } catch { /* ignore */ }
}
