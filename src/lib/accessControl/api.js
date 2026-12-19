import { surfaceFromPathname, surfaceFromAppTab } from "./sessionSurfaces.js";
import { obterDeviceIdEstavel, coletarInfoDispositivo } from "./deviceInfo.js";
import { ACCESS_EVENT, ACCESS_SECURITY_TYPES, ACCESS_SESSION_KEY, MSG_DISPOSITIVO_BLOQUEADO } from "./constants.js";
import { supabase } from "../supabase.js";

// ── Utilidades ──────────────────────────────────────────────────

const MOLDE_UUID_V4 = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";

function novoToken() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return MOLDE_UUID_V4.replace(/[xy]/g, (marca) => {
    const sorteio = Math.floor(Math.random() * 16);
    const digito = marca === "x" ? sorteio : (sorteio & 0x3) | 0x8;
    return digito.toString(16);
  });
}

// O sessionStorage pode estar bloqueado (modo privado, política do navegador): toda
// leitura e escrita nele é à prova de falha.
const lerDoStorage = () => {
  try {
    return sessionStorage.getItem(ACCESS_SESSION_KEY);
  } catch {
    return null;
  }
};

const gravarNoStorage = (token) => {
  try {
    sessionStorage.setItem(ACCESS_SESSION_KEY, token);
  } catch { /* ignore */ }
};

/** Token da sessão desta aba, sem criar um novo (null se não houver ou o storage falhar). */
function tokenAtual() {
  return lerDoStorage();
}

/** Token da sessão desta aba; cria e guarda um se ainda não houver (sem storage, devolve um avulso). */
export function obterSessionToken() {
  try {
    const guardado = sessionStorage.getItem(ACCESS_SESSION_KEY);
    if (guardado) return guardado;
    const novo = novoToken();
    sessionStorage.setItem(ACCESS_SESSION_KEY, novo);
    return novo;
  } catch {
    return novoToken();
  }
}

/** Esquece o token da aba; falha do storage é ignorada. */
export function limparSessionToken() {
  try {
    sessionStorage.removeItem(ACCESS_SESSION_KEY);
  } catch { /* storage bloqueado: nada a limpar */ }
}

function avisar(contexto, error) {
  console.warn(`[access-control] ${contexto}:`, error.message);
}

function numeroOuNull(valor) {
  return valor != null ? Number(valor) : null;
}

/** Valor "vazio" (undefined, "", 0…) vira null, como o banco espera. */
const ouNull = (valor) => valor || null;

function erroComCodigo(code, mensagem) {
  const erro = new Error(mensagem);
  erro.code = code;
  return erro;
}

function exigirSupabase() {
  if (!supabase) throw new Error("Supabase indisponível");
}

/** RPC sem tratamento: devolve `{ data, error }` e deixa cada chamador decidir o que fazer. */
const rpcBruto = (nome, args) => supabase.rpc(nome, args);

/** Chama a RPC e devolve `data`; o erro do banco sobe como exceção. */
async function chamar(nome, args) {
  const { data, error } = await rpcBruto(nome, args);
  if (error) throw error;
  return data;
}

const TAMANHO_PADRAO_DA_PAGINA = 50;

/** Parâmetros de paginação das RPCs de listagem (50 por página, a partir do início). */
const paginacao = ({ limit, offset } = {}) => ({
  p_limit: limit ?? TAMANHO_PADRAO_DA_PAGINA,
  p_offset: offset ?? 0,
});

/** POST em JSON para as rotas da API do próprio site. */
const postarJson = (rota, corpo) => fetch(rota, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(corpo),
});

/** Ação administrativa: exige o cliente e devolve `{ ok: true }` se o banco não responder nada. */
async function acaoAdmin(nome, args) {
  exigirSupabase();
  return (await chamar(nome, args)) || { ok: true };
}

/** Lista paginada: o total vem em `total_count` repetido em cada linha. */
function comTotal(rows) {
  return { rows, total: rows[0]?.totalCount ?? rows.length };
}

/** Converte as linhas do banco para o formato da tela: { campoDaTela: "campo_do_banco" }. */
function mapearLinhas(data, campos, ajustar) {
  const pares = Object.entries(campos);
  return (data || []).map((linha) => ({
    ...Object.fromEntries(pares.map(([destino, origem]) => [destino, linha[origem]])),
    ...ajustar(linha),
  }));
}

function sufixoAleatorio() {
  return Math.random().toString(36).slice(2);
}

/** Remove o canal do Realtime; chamar de novo não faz mais nada de útil. */
function removedorDeCanal(canal) {
  let atual = canal;
  return () => {
    try { supabase.removeChannel(atual); } catch { /* ignore */ }
    atual = null;
  };
}

/** Dados de rede do cliente (IP/cidade) vindos da API; `{}` se qualquer coisa falhar. */
async function buscarMetaIp() {
  const vazio = {};
  try {
    const resposta = await fetch("/api/access-event", { method: "GET", cache: "no-store" });
    if (!resposta.ok) return vazio;
    return await resposta.json();
  } catch {
    return vazio;
  }
}

// ── Bloqueio de aparelho e admissão ─────────────────────────────

/** Sem cliente Supabase no navegador, a checagem passa pela API do servidor. */
async function checarBloqueioPelaApi(deviceId) {
  const liberado = { blocked: false };
  try {
    const resposta = await postarJson("/api/device-block-check", { deviceId });
    if (!resposta.ok) return liberado;
    return await resposta.json();
  } catch {
    return liberado;
  }
}

/** Traduz a resposta da RPC de bloqueio; `blocked` aceita boolean ou o texto "true". */
function interpretarBloqueio(data) {
  const { blocked, motivo, mensagem } = data ?? {};
  return {
    blocked: blocked === true || blocked === "true",
    motivo: motivo || null,
    mensagem: mensagem || MSG_DISPOSITIVO_BLOQUEADO,
  };
}

/** Verifica se o aparelho atual está bloqueado (antes do login). */
export async function verificarDispositivoBloqueado(deviceId = obterDeviceIdEstavel()) {
  if (!deviceId) return { blocked: false };
  if (!supabase) return checarBloqueioPelaApi(deviceId);

  const resposta = await rpcBruto("app_dispositivo_esta_bloqueado", { p_device_id: deviceId });
  if (!resposta.error) return interpretarBloqueio(resposta.data);
  avisar("check bloqueio", resposta.error);
  return { blocked: false };
}

const CODIGO_ADMISSAO_PERMITIDA = "SESSION_ADMISSION_ALLOWED";
const CODIGO_NEGADO = "SESSION_FORBIDDEN";
const CODIGO_CANONICA_INDISPONIVEL = "CANONICAL_UNAVAILABLE";

// ── Admissão canônica ausente no banco ──────────────────────────
// A produção não tem a cadeia PDB (as migrations 138 a 164 são só da homologação), então as
// RPCs `app_canonical_session_*` não existem lá. Sem este tratamento a admissão voltava
// recusada e `iniciarSessaoAcesso` nem chegava a abrir a sessão legada: a produção ficou sem
// gravar sessões de acesso desde 30/11/2026.
//
// Só vale como "ausente" o erro que o PostgREST dá para função inexistente (PGRST202) citando
// a própria função canônica. Qualquer outro erro (rede, 500, 404 vindo de dentro de uma função
// que existe) segue recusando, como antes.
const CODIGO_FUNCAO_INEXISTENTE = "PGRST202";
const VALIDADE_DA_AUSENCIA_MS = 30 * 60 * 1000;

/** Quando (ms) esta aba descobriu que a função canônica não existe; null se ainda não descobriu. */
let ausenciaDescobertaEm = null;

function ehFuncaoCanonicaInexistente(error) {
  if (error?.code !== CODIGO_FUNCAO_INEXISTENTE) return false;
  return /app_canonical_session/i.test(`${error.message || ""} ${error.details || ""}`);
}

/** Ainda vale a descoberta anterior? Passada a validade a aba tenta de novo (a produção pode ganhar a função). */
function ausenciaAindaVale() {
  return ausenciaDescobertaEm !== null && Date.now() - ausenciaDescobertaEm < VALIDADE_DA_AUSENCIA_MS;
}

/**
 * RPC canônica. Devolve `{ data, error }` como o cliente, ou `{ ausente: true }` quando a função
 * não existe no banco (sem repetir a chamada, e o 404, enquanto a descoberta ainda vale).
 */
async function rpcCanonico(nome, args) {
  if (ausenciaAindaVale()) return { ausente: true };
  const resposta = await rpcBruto(nome, args);
  if (!ehFuncaoCanonicaInexistente(resposta.error)) return resposta;
  ausenciaDescobertaEm = Date.now();
  return { ausente: true };
}

/** Erro devolvido pela RPC canônica → resultado padronizado (manutenção e aparelho bloqueado têm código próprio). */
function resultadoDeErroCanonico(error) {
  const bruto = String(error.message || error.code || "");
  if (/MAINTENANCE_LOGIN_LOCKED/i.test(bruto)) return { ok: false, code: "MAINTENANCE_LOGIN_LOCKED" };
  if (/device_blocked/i.test(bruto)) return { ok: false, code: "DEVICE_BLOCKED" };
  return { ok: false, code: CODIGO_NEGADO, error: bruto };
}

/** Linha da RPC canônica → resultado padronizado; só vale como `ok` com o código de admissão permitida. */
function resultadoDeLinhaCanonica(data) {
  const linha = data && typeof data === "object" ? data : {};
  const padrao = linha.ok ? CODIGO_ADMISSAO_PERMITIDA : CODIGO_NEGADO;
  const code = String(linha.code || padrao);
  return {
    ok: linha.ok === true && code === CODIGO_ADMISSAO_PERMITIDA,
    code,
    sessionId: linha.session_id || null,
    status: linha.status || null,
    expiresAt: linha.expires_at || null,
    surface: linha.surface || null,
  };
}

function normalizarResultadoAdmissao(data, error) {
  return error ? resultadoDeErroCanonico(error) : resultadoDeLinhaCanonica(data);
}

/** Superfície da sessão: a aba do app, senão o caminho informado, senão o da janela (ADMIN no pior caso). */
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
  if (!supabase) return { ok: false, code: CODIGO_NEGADO };
  const resposta = await rpcCanonico("app_canonical_session_start", {
    p_client_instance_id: obterSessionToken(),
    p_device_id: obterDeviceIdEstavel(),
    p_surface: surface || surfaceDaSessaoAtual({ tab }),
  });
  // Banco sem admissão canônica: segue para a sessão legada, que ainda confere aparelho bloqueado.
  if (resposta.ausente) return { ok: true, code: CODIGO_CANONICA_INDISPONIVEL, sessionId: null, status: null, expiresAt: null, surface: null };
  return normalizarResultadoAdmissao(resposta.data, resposta.error);
}

/** Token da aba, mas só quando há cliente Supabase para usá-lo. */
const tokenSeHouverCliente = () => (supabase ? tokenAtual() : null);

export async function heartbeatSessaoCanonica() {
  const token = tokenSeHouverCliente();
  if (!token) return { ok: false, code: "SESSION_NOT_FOUND" };
  const resposta = await rpcCanonico("app_canonical_session_heartbeat", { p_client_instance_id: token });
  // Sem decisão canônica: quem chama segue para o heartbeat legado.
  if (resposta.ausente) return { ok: false, code: CODIGO_CANONICA_INDISPONIVEL };
  return normalizarResultadoAdmissao(resposta.data, resposta.error);
}

export async function encerrarSessaoCanonica() {
  const token = tokenSeHouverCliente();
  if (!token) return { ok: true, code: "SESSION_CLOSED", idempotent: true };
  const { data, error, ausente } = await rpcCanonico("app_canonical_session_close", { p_client_instance_id: token });
  if (ausente) return { ok: true, code: CODIGO_CANONICA_INDISPONIVEL, idempotent: true };
  if (error) return { ok: false, code: CODIGO_NEGADO };
  const linha = data && typeof data === "object" ? data : {};
  return {
    ok: linha.ok !== false,
    code: String(linha.code || "SESSION_CLOSED"),
    sessionId: linha.session_id || null,
    idempotent: !!linha.idempotent,
  };
}

const CODIGO_MANUTENCAO = "MAINTENANCE_LOGIN_LOCKED";

export function ehBloqueioManutencao(resultOrCode) {
  const code = typeof resultOrCode === "string" ? resultOrCode : (resultOrCode?.code || "");
  return code === CODIGO_MANUTENCAO;
}

// ── Sessão de acesso (legada, depois da admissão) ───────────────

/** Admissão recusada: bloqueio de aparelho e manutenção viram exceção; o resto segue como "sem sessão". */
function erroDeAdmissaoRecusada(admissao) {
  if (admissao.code === "DEVICE_BLOCKED") return erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO);
  if (ehBloqueioManutencao(admissao)) {
    return erroComCodigo("MAINTENANCE_LOGIN_LOCKED", "Acesso temporariamente indisponível por manutenção.");
  }
  return null;
}

function parametrosSessaoLegada(token, aparelho, meta, loginMethod) {
  return {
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
  };
}

/** Inicia (ou reativa) a sessão de acesso do usuário autenticado. */
export async function iniciarSessaoAcesso({ loginMethod = "password", surface, tab } = {}) {
  if (!supabase) return null;
  const admissao = await admitirSessaoCanonica({ surface, tab });
  if (!admissao.ok) {
    const recusa = erroDeAdmissaoRecusada(admissao);
    if (recusa) throw recusa;
    return null;
  }

  const token = obterSessionToken();
  const aparelho = coletarInfoDispositivo();
  const parametros = parametrosSessaoLegada(token, aparelho, await buscarMetaIp(), loginMethod);
  const { data, error } = await rpcBruto("app_sessao_iniciar", parametros);
  if (!error) return data;
  if (/device_blocked/i.test(error.message || "")) {
    throw erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO);
  }
  avisar("iniciar sessão", error);
  return null;
}

/** Avisa o resto do app que a empresa em foco mudou; falha ao disparar o evento é ignorada. */
function anunciarMudancaDeContexto() {
  try {
    window.dispatchEvent(new CustomEvent("pp:access-context-changed"));
  } catch { /* ignore */ }
}

/**
 * Super Admin: troca a empresa em foco sem misturar o tempo das sessões.
 * O banco encerra o contexto anterior e abre um novo período no instante da seleção.
 */
export async function trocarContextoSessaoAcesso(lojaId = null) {
  if (!supabase) return null;
  const tokenAnterior = tokenAtual();
  if (!tokenAnterior) return iniciarSessaoAcesso({ loginMethod: "company_context" });

  const tokenNovo = novoToken();
  const { data, error } = await rpcBruto("app_sessao_trocar_contexto", {
    p_session_token: tokenAnterior,
    p_new_session_token: tokenNovo,
    p_loja_id: numeroOuNull(lojaId),
  });
  if (error) {
    avisar("trocar contexto", error);
    return null;
  }
  if (data?.changed) {
    gravarNoStorage(tokenNovo);
    anunciarMudancaDeContexto();
  }
  return data?.session_id || null;
}

/** Como o heartbeat canônico encerrado/ausente aparece para quem chama. */
const STATUS_CANONICO = new Map([
  ["SESSION_EXPIRED", "expired"],
  ["SESSION_CLOSED", "closed"],
  ["SESSION_NOT_FOUND", "missing"],
]);

/** Migration 098 devolvia boolean; da 099 em diante vem texto active|closed|missing. */
function statusDoHeartbeatLegado(data) {
  if (typeof data === "boolean") return data ? "active" : "missing";
  return typeof data === "string" ? data : "error";
}

/** O heartbeat canônico já encerrou a sessão (manutenção, expirada, fechada, ausente)? Devolve o resultado final ou null. */
function desfechoDoHeartbeatCanonico(canonico) {
  if (ehBloqueioManutencao(canonico)) return { status: "maintenance", alive: false, code: canonico.code };
  const status = STATUS_CANONICO.get(canonico.code);
  return status ? { status, alive: false, code: canonico.code } : null;
}

/**
 * Heartbeat de presença.
 * @returns {Promise<{ status: 'active'|'closed'|'missing'|'error', alive: boolean }>}
 */
export async function heartbeatSessaoAcesso() {
  const token = tokenSeHouverCliente();
  if (!token) return { status: "missing", alive: false };

  const encerrada = desfechoDoHeartbeatCanonico(await heartbeatSessaoCanonica());
  if (encerrada) return encerrada;

  const { data, error } = await rpcBruto("app_sessao_heartbeat", { p_session_token: token });
  if (error) {
    avisar("heartbeat", error);
    return { status: "error", alive: false };
  }
  const status = statusDoHeartbeatLegado(data);
  return { status, alive: status === "active" };
}

export async function encerrarSessaoAcesso({ eventType = ACCESS_EVENT.LOGOUT } = {}) {
  const token = tokenSeHouverCliente();
  if (!token) return false;

  try {
    await encerrarSessaoCanonica();
  } catch { /* melhor esforço: o TTL da sessão é o plano B */ }
  const resposta = await rpcBruto("app_sessao_encerrar", { p_session_token: token, p_event_type: eventType });
  limparSessionToken();
  if (!resposta.error) return !!resposta.data;
  avisar("encerrar sessão", resposta.error);
  return false;
}

// ── Ações administrativas ───────────────────────────────────────

/** Admin encerra sessão de outro usuário (ou a própria) remotamente. */
export async function encerrarSessaoRemota(sessionId) {
  exigirSupabase();
  if (!sessionId) throw new Error("Sessão inválida");
  return acaoAdmin("app_sessao_encerrar_remota", { p_session_id: sessionId });
}

/** Parâmetros da RPC de bloqueio a partir do que a tela informou. */
function argumentosDoBloqueio(params) {
  return {
    p_device_id: params.deviceId || "",
    p_motivo: ouNull(params.motivo),
    p_session_id: ouNull(params.sessionId),
    p_user_id: numeroOuNull(params.userId),
    p_loja_id: numeroOuNull(params.lojaId),
    p_device_label: ouNull(params.deviceLabel),
    p_os: ouNull(params.os),
    p_browser: ouNull(params.browser),
    p_ip: ouNull(params.ip),
  };
}

/** Admin bloqueia aparelho (derruba sessões ativas na hora). */
export async function bloquearDispositivoAcesso(params = {}) {
  exigirSupabase();
  if (!params.deviceId && !params.sessionId) throw new Error("Dispositivo inválido");
  return acaoAdmin("app_dispositivo_bloquear", argumentosDoBloqueio(params));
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

const CAMPOS_BLOQUEIO = {
  id: "id", deviceId: "device_id", lojaId: "loja_id", userId: "user_id",
  motivo: "motivo", deviceLabel: "device_label", os: "os", browser: "browser",
  ipAddress: "ip_address", blockedBy: "blocked_by", blockedAt: "blocked_at",
  unblockedAt: "unblocked_at", ativo: "ativo", usuarioNome: "usuario_nome",
  bloqueadoPorNome: "bloqueado_por_nome", lojaNome: "loja_nome",
};

const totalDaLinha = (linha) => Number(linha.total_count) || 0;

export async function listarDispositivosBloqueados(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const data = await chamar("app_listar_dispositivos_bloqueados", {
    p_loja_id: numeroOuNull(params.lojaId),
    p_somente_ativos: params.somenteAtivos !== false,
    ...paginacao(params),
  });
  const ajustes = (linha) => ({ ativo: !!linha.ativo, totalCount: totalDaLinha(linha) });
  return comTotal(mapearLinhas(data, CAMPOS_BLOQUEIO, ajustes));
}

const CAMPOS_SESSAO = {
  id: "id", userId: "user_id", lojaId: "loja_id", sessionToken: "session_token",
  loginAt: "login_at", lastActivityAt: "last_activity_at", logoutAt: "logout_at",
  status: "status", presence: "presence", ipAddress: "ip_address", city: "city",
  state: "state", country: "country", deviceType: "device_type", deviceName: "device_name",
  os: "os", browser: "browser", browserVersion: "browser_version", userAgent: "user_agent",
  loginMethod: "login_method", usuarioNome: "usuario_nome", usuarioEmail: "usuario_email",
  usuarioPerfil: "usuario_perfil", lojaNome: "loja_nome",
};

export async function listarSessoesAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const { modo = "online" } = params;
  const data = await chamar("app_listar_sessoes", {
    p_modo: modo,
    p_busca: ouNull(params.busca),
    p_status: ouNull(params.status),
    p_loja_id: numeroOuNull(params.lojaId),
    p_desde: ouNull(params.desde),
    p_ate: ouNull(params.ate),
    p_device_type: ouNull(params.deviceType),
    ...paginacao(params),
  });
  const ajustes = (linha) => ({
    isPwa: !!linha.is_pwa,
    deviceId: ouNull(linha.device_id),
    totalCount: totalDaLinha(linha),
  });
  return comTotal(mapearLinhas(data, CAMPOS_SESSAO, ajustes));
}

/** Métricas do painel: [campo da tela, campo do banco]. */
const CAMPOS_METRICAS = [
  ["online", "online"],
  ["sessoesHoje", "sessoes_hoje"],
  ["tempoMedioSeg", "tempo_medio_seg"],
  ["dispositivos", "dispositivos"],
  ["acessosNegados", "acessos_negados"],
];

function lerMetricas(origem) {
  return Object.fromEntries(
    CAMPOS_METRICAS.map(([destino, campo]) => [destino, Number(origem[campo]) || 0]),
  );
}

export async function metricasSessoesAcesso(params = {}) {
  if (!supabase) return lerMetricas({});
  const data = await chamar("app_sessoes_metricas", {
    p_desde: ouNull(params.desde),
    p_ate: ouNull(params.ate),
    p_loja_id: numeroOuNull(params.lojaId),
  });
  return lerMetricas(data || {});
}

const CAMPOS_EVENTO = {
  id: "id", sessionId: "session_id", userId: "user_id", lojaId: "loja_id",
  eventType: "event_type", route: "route", description: "description",
  metadata: "metadata", createdAt: "created_at", usuarioNome: "usuario_nome",
};

/** Antes da migration 103 a RPC não tem `p_loja_id`; nesse caso o erro cita a assinatura. */
const ERRO_RPC_SEM_LOJA = /p_loja_id|Could not find the function|schema cache/i;

/** Chama a RPC de eventos; no banco antigo repete sem `p_loja_id` e filtra a loja aqui mesmo. */
async function consultarEventos(payload, params) {
  const primeira = await rpcBruto("app_listar_eventos_acesso", payload);
  if (!primeira.error || !ERRO_RPC_SEM_LOJA.test(primeira.error.message || "")) return primeira;

  const { p_loja_id: _omitido, ...legado } = payload;
  const segunda = await rpcBruto("app_listar_eventos_acesso", legado);
  const filtrarPorLoja = !segunda.error && params.lojaId != null && !params.sessionId;
  if (!filtrarPorLoja) return segunda;

  const alvo = Number(params.lojaId);
  return { ...segunda, data: (segunda.data || []).filter((e) => Number(e.loja_id) === alvo) };
}

/** Tipos de evento filtrados: os pedidos pela tela ou, no modo segurança, o conjunto de segurança. */
function tiposDeEventoPedidos(params) {
  if (params.tipos) return params.tipos;
  return params.seguranca ? ACCESS_SECURITY_TYPES : null;
}

function payloadDeEventos(params) {
  return {
    p_session_id: ouNull(params.sessionId),
    p_tipos: tiposDeEventoPedidos(params),
    p_desde: ouNull(params.desde),
    p_ate: ouNull(params.ate),
    ...paginacao(params),
    // Empresa em foco (alertas / Segurança). Detalhe por sessionId ignora no SQL (migration 103).
    p_loja_id: numeroOuNull(params.lojaId),
  };
}

export async function listarEventosAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const { data, error } = await consultarEventos(payloadDeEventos(params), params);
  if (error) throw error;
  return comTotal(mapearLinhas(data, CAMPOS_EVENTO, (e) => ({ totalCount: totalDaLinha(e) })));
}

const CAMPOS_PAGE_STAY = {
  id: "id", sessionId: "session_id", screenKey: "screen_key", screenLabel: "screen_label",
  route: "route", deviceType: "device_type", os: "os", browser: "browser",
  startedAt: "started_at", endedAt: "ended_at",
};

export async function listarPageStaysSessao(sessionId, limit = 40) {
  if (!supabase || !sessionId) return [];
  const data = await chamar("app_listar_page_stays_sessao", { p_session_id: sessionId, p_limit: limit });
  const duracao = (linha) => ({ durationMs: Number(linha.duration_ms) || 0 });
  return mapearLinhas(data, CAMPOS_PAGE_STAY, duracao);
}

const CAMPOS_PERMANENCIA = { chave: "chave", rotulo: "rotulo" };

export async function listarPermanenciaAcesso(params = {}) {
  if (!supabase) return { rows: [], total: 0 };
  const data = await chamar("app_listar_permanencia", {
    p_agrupar: params.agrupar || "tela",
    p_desde: ouNull(params.desde),
    p_ate: ouNull(params.ate),
    p_loja_id: numeroOuNull(params.lojaId),
    ...paginacao(params),
  });
  const ajustes = (r) => ({
    tempoMs: Number(r.tempo_ms) || 0,
    visitas: Number(r.visitas) || 0,
    usuarios: Number(r.usuarios) || 0,
    detalhe: r.detalhe || "",
    totalCount: totalDaLinha(r),
  });
  return comTotal(mapearLinhas(data, CAMPOS_PERMANENCIA, ajustes));
}

// ── Permanência por tela ────────────────────────────────────────

/** Inicia registro de permanência na tela atual. */
export async function iniciarPageStay({ route, screenKey, screenLabel } = {}) {
  const token = screenKey ? tokenSeHouverCliente() : null;
  if (!token) return null;
  const resposta = await rpcBruto("app_page_stay_iniciar", {
    p_session_token: token,
    p_route: ouNull(route),
    p_screen_key: screenKey,
    p_screen_label: screenLabel || screenKey,
  });
  if (!resposta.error) return resposta.data;
  avisar("page stay iniciar", resposta.error);
  return null;
}

export async function encerrarPageStay(stayId) {
  if (!supabase || !stayId) return false;
  const resposta = await rpcBruto("app_page_stay_encerrar", { p_stay_id: stayId });
  if (!resposta.error) return !!resposta.data;
  avisar("page stay encerrar", resposta.error);
  return false;
}

// ── Tempo real ──────────────────────────────────────────────────

/**
 * Escuta a própria sessão — logout imediato quando admin encerra/bloqueia.
 * @returns {() => void} cleanup
 */
export function escutarSessaoPropria(sessionId, onClosed) {
  if (!supabase || !sessionId || typeof onClosed !== "function") return () => {};
  const filtro = { event: "UPDATE", schema: "public", table: "tab_user_sessions", filter: `id=eq.${sessionId}` };
  const avisarSeEncerrada = ({ new: linhaNova } = {}) => {
    if (linhaNova?.status === "closed") onClosed(linhaNova);
  };
  return removedorDeCanal(
    supabase
      .channel(`ch_sessao_propria_${sufixoAleatorio()}`)
      .on("postgres_changes", filtro, avisarSeEncerrada)
      .subscribe(),
  );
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
  const filtroLoja = lojaId == null ? {} : { filter: `loja_id=eq.${Number(lojaId)}` };
  const canal = TABELAS_CONTROLE_ACESSOS.reduce(
    (atual, [table, aviso]) => atual.on(
      "postgres_changes",
      { event: "*", schema: "public", table, ...filtroLoja },
      () => onChange(aviso),
    ),
    supabase.channel(`ch_controle_acessos_${sufixoAleatorio()}`),
  );
  canal.subscribe();
  return removedorDeCanal(canal);
}

/** Best-effort: registra login negado via API (service role no servidor). */
export async function registrarLoginNegado({ email, motivo } = {}) {
  try {
    const aparelho = coletarInfoDispositivo();
    await postarJson("/api/access-event", {
      eventType: ACCESS_EVENT.LOGIN_DENIED,
      email: ouNull(email),
      description: motivo || "Tentativa de login negada",
      metadata: { os: aparelho.os, browser: aparelho.browser, deviceType: aparelho.deviceType },
      userAgent: aparelho.userAgent,
    });
  } catch { /* ignore */ }
}
