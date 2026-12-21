import {
  supabase,
} from "../supabase.js";
import {
  ACCESS_EVENT,
  ACCESS_SECURITY_TYPES,
  ACCESS_SESSION_KEY,
  MSG_DISPOSITIVO_BLOQUEADO,
} from "./constants.js";
import { coletarInfoDispositivo, obterDeviceIdEstavel } from "./deviceInfo.js";
import { surfaceFromAppTab, surfaceFromPathname } from "./sessionSurfaces.js";

// ── Utilidades ──────────────────────────────────────────────────

const MOLDE_UUID_V4 = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";

// Sem cliente Supabase no navegador (ambiente sem configuração) as consultas devolvem vazio.
const semCliente = () => !supabase;

// Tolera falha de uma ação síncrona: devolve o valor de reserva se ela lançar.
const tolerar = (acao, valorDeReserva) => {
  try {
    return acao();
  } catch {
    return valorDeReserva;
  }
};

// Versão assíncrona: aguarda a ação e, se ela rejeitar, devolve o valor de reserva.
const tolerarAsync = async (acao, valorDeReserva) => {
  try {
    return await acao();
  } catch {
    return valorDeReserva;
  }
};

const novoToken = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return MOLDE_UUID_V4.replace(/[xy]/g, (marca) => {
    const sorteio = Math.floor(Math.random() * 16);
    const digito = marca === "x" ? sorteio : (sorteio & 0x3) | 0x8;
    return digito.toString(16);
  });
};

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

/**
 * Token que identifica esta aba. Se ainda não existir, é criado e guardado;
 * com o storage indisponível, devolve um token solto que não persiste.
 */
export const obterSessionToken = () => {
  const existente = lerDoStorage();
  if (existente) return existente;
  const criado = novoToken();
  gravarNoStorage(criado);
  return criado;
};

/** Apaga o token desta aba; se o storage estiver bloqueado, não há o que apagar. */
export const limparSessionToken = () => {
  tolerar(() => sessionStorage.removeItem(ACCESS_SESSION_KEY), undefined);
};

function avisar(contexto, error) {
  console.warn(`[access-control] ${contexto}:`, error.message);
}

// Avisa o erro no console e devolve o valor que o chamador deve retornar.
function avisarEDevolver(contexto, error, valor) {
  avisar(contexto, error);
  return valor;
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
  if (semCliente()) throw new Error("Supabase indisponível");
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
const CABECALHOS_JSON = {
  "content-type": "application/json",
};
const postarJson = (rota, corpo) => fetch(rota, {
  headers: CABECALHOS_JSON, method: "POST",
  body: JSON.stringify(corpo),
});

/** Ação administrativa: exige o cliente e devolve `{ ok: true }` se o banco não responder nada. */
async function acaoAdmin(nome, args) {
  exigirSupabase();
  return (await chamar(nome, args)) || { ok: true };
}

/** Lista paginada: o total vem em `total_count` repetido em cada linha. */
function comTotal(rows) {
  const total = rows[0]?.totalCount ?? rows.length;
  return { rows, total };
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

/** Pede à API o IP e a cidade do cliente; qualquer falha resulta em objeto vazio. */
function consultarMetadadosDoIp() {
  return tolerarAsync(async () => {
    const resposta = await fetch("/api/access-event", { method: "GET", cache: "no-store" });
    return resposta.ok ? await resposta.json() : {};
  }, {});
}

// ── Bloqueio de aparelho e admissão ─────────────────────────────

/** Sem cliente Supabase no navegador, a checagem passa pela API do servidor. */
async function checarBloqueioPelaApi(deviceId) {
  const liberado = { blocked: false };
  return tolerarAsync(async () => {
    const resposta = await postarJson("/api/device-block-check", { deviceId });
    if (!resposta.ok) return liberado;
    return await resposta.json();
  }, liberado);
}

/** Traduz a resposta da RPC de bloqueio; `blocked` aceita boolean ou o texto "true". */
function interpretarBloqueio(data) {
  const { blocked, motivo, mensagem } = data ?? {};
  const bloqueado = blocked === true || blocked === "true";
  return { blocked: bloqueado, motivo: motivo || null, mensagem: mensagem || MSG_DISPOSITIVO_BLOQUEADO };
}

/** Consulta se este aparelho está bloqueado, ainda antes do login. */
export const verificarDispositivoBloqueado = async (idDoAparelho = obterDeviceIdEstavel()) => {
  if (!idDoAparelho) return { blocked: false };
  if (semCliente()) return checarBloqueioPelaApi(idDoAparelho);

  const resposta = await rpcBruto("app_dispositivo_esta_bloqueado", { p_device_id: idDoAparelho });
  if (!resposta.error) return interpretarBloqueio(resposta.data);
  return avisarEDevolver("check bloqueio", resposta.error, { blocked: false });
};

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

/** Transforma a linha da RPC canônica no resultado padrão; só é `ok` com o código de admissão permitida. */
function resultadoDeLinhaCanonica(data) {
  const linha = data && typeof data === "object" ? data : {};
  const code = String(linha.code || (linha.ok ? CODIGO_ADMISSAO_PERMITIDA : CODIGO_NEGADO));
  const admitida = linha.ok === true && code === CODIGO_ADMISSAO_PERMITIDA;
  const sessionId = linha.session_id || null;
  const resultado = {
    ok: admitida, code, sessionId,
    status: linha.status || null,
    expiresAt: linha.expires_at || null,
    surface: linha.surface || null,
  };
  return resultado;
}

function normalizarResultadoAdmissao(dados, erro) {
  return erro ? resultadoDeErroCanonico(erro) : resultadoDeLinhaCanonica(dados);
}

/** Superfície da sessão: a da aba do app; na falta dela, a do caminho recebido; por fim a da janela (ADMIN se nada der certo). */
export function surfaceDaSessaoAtual(opcoes = {}) {
  const { tab, pathname } = opcoes;
  if (tab) { return surfaceFromAppTab(tab); }
  if (typeof pathname === "string") { return surfaceFromPathname(pathname); }
  return tolerar(() => surfaceFromPathname(window.location.pathname), "ADMIN");
}

// Admissão canônica decidida pelo servidor (PDB-I1B). Tem que dar certo
// ANTES de montar o currentUser.
export async function admitirSessaoCanonica(opcoes = {}) {
  const { surface, tab } = opcoes;
  if (semCliente()) return { ok: false, code: CODIGO_NEGADO };
  const instanciaDoCliente = obterSessionToken();
  const idDoAparelho = obterDeviceIdEstavel();
  const resposta = await rpcCanonico("app_canonical_session_start", {
    p_client_instance_id: instanciaDoCliente,
    p_device_id: idDoAparelho,
    p_surface: surface || surfaceDaSessaoAtual({ tab }),
  });
  if (resposta.ausente) {
    // O banco não tem admissão canônica: segue para a sessão legada, que também confere aparelho bloqueado.
    return {
      ok: true,
      code: CODIGO_CANONICA_INDISPONIVEL,
      sessionId: null,
      status: null,
      expiresAt: null,
      surface: null,
    };
  }
  return normalizarResultadoAdmissao(resposta.data, resposta.error);
}

/** Token desta aba, mas apenas se existir cliente Supabase para usá-lo. */
const tokenSeHouverCliente = () => (supabase ? tokenAtual() : null);

/** Batimento da sessão canônica; sem decisão canônica, quem chamou parte para o batimento legado. */
export const heartbeatSessaoCanonica = async () => {
  const token = tokenSeHouverCliente();
  if (!token) return { code: "SESSION_NOT_FOUND", ok: false };
  const resposta = await rpcCanonico("app_canonical_session_heartbeat", { p_client_instance_id: token });
  if (resposta.ausente) return { ok: false, code: CODIGO_CANONICA_INDISPONIVEL };
  return normalizarResultadoAdmissao(resposta.data, resposta.error);
};

/** Fecha a sessão canônica desta aba; repetir a chamada é inofensivo (idempotente). */
export const encerrarSessaoCanonica = async () => {
  const token = tokenSeHouverCliente();
  if (!token) return { ok: true, code: "SESSION_CLOSED", idempotent: true };
  const resposta = await rpcCanonico("app_canonical_session_close", { p_client_instance_id: token });
  if (resposta.ausente) return { ok: true, code: CODIGO_CANONICA_INDISPONIVEL, idempotent: true };
  if (resposta.error) return { ok: false, code: CODIGO_NEGADO };
  const linha = resposta.data && typeof resposta.data === "object" ? resposta.data : {};
  const fechada = {
    ok: linha.ok !== false,
    code: String(linha.code || "SESSION_CLOSED"),
    sessionId: linha.session_id || null,
    idempotent: !!linha.idempotent,
  };
  return fechada;
};

const CODIGO_MANUTENCAO = "MAINTENANCE_LOGIN_LOCKED";

/** Aceita o resultado inteiro ou só o código e diz se é o bloqueio por manutenção. */
export function ehBloqueioManutencao(resultadoOuCodigo) {
  const codigo = typeof resultadoOuCodigo === "string" ? resultadoOuCodigo : (resultadoOuCodigo?.code || "");
  return codigo === CODIGO_MANUTENCAO;
}

// ── Sessão de acesso (legada, depois da admissão) ───────────────

/** Admissão recusada: bloqueio de aparelho e manutenção viram exceção; o resto segue como "sem sessão". */
function erroDeAdmissaoRecusada(admissao) {
  if (ehBloqueioManutencao(admissao)) {
    return erroComCodigo("MAINTENANCE_LOGIN_LOCKED", "Acesso temporariamente indisponível por manutenção.");
  }
  return admissao.code === "DEVICE_BLOCKED" ? erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO) : null;
}

/** Admissão recusada: lança o erro que a recusa merece ou, não havendo, segue sem sessão (null). */
function recusarAdmissao(admissao) {
  const recusa = erroDeAdmissaoRecusada(admissao);
  if (recusa) throw recusa;
  return recusa ?? null;
}

/** Monta os argumentos da RPC app_sessao_iniciar com os dados da rede e do aparelho. */
function parametrosSessaoLegada(token, aparelho, rede, loginMethod) {
  const argumentos = {
    p_session_token: token, p_ip: rede.ip || null,
    p_city: rede.city || null,
    p_state: rede.region || rede.state || null,
    p_country: rede.country || null,
    p_device_type: aparelho.deviceType,
    p_device_name: aparelho.deviceName,
    p_os: aparelho.os,
    p_browser: aparelho.browser,
    p_browser_version: aparelho.browserVersion || null,
    p_is_pwa: !!aparelho.isPwa,
    p_user_agent: aparelho.userAgent,
    p_login_method: loginMethod, p_device_id: aparelho.deviceId || obterDeviceIdEstavel(),
  };
  return argumentos;
}

/** Abre (ou reativa) a sessão de acesso do usuário que acabou de autenticar. */
export async function iniciarSessaoAcesso(opcoes = {}) {
  const { loginMethod = "password", surface, tab } = opcoes;
  if (semCliente()) return null;
  const admissao = await admitirSessaoCanonica({ surface, tab });
  if (!admissao.ok) return recusarAdmissao(admissao);

  const tokenDaAba = obterSessionToken();
  const aparelho = coletarInfoDispositivo();
  const parametros = parametrosSessaoLegada(tokenDaAba, aparelho, await consultarMetadadosDoIp(), loginMethod);
  const { data, error } = await rpcBruto("app_sessao_iniciar", parametros);
  if (!error) return data;
  const aparelhoBarrado = /device_blocked/i.test(error.message || "");
  if (aparelhoBarrado) throw erroComCodigo("DEVICE_BLOCKED", MSG_DISPOSITIVO_BLOQUEADO);
  return avisarEDevolver("iniciar sessão", error, null);
}

/** Avisa o restante do app que a empresa em foco mudou; se o evento não puder ser disparado, segue sem ele. */
function anunciarMudancaDeContexto() {
  try {
    window.dispatchEvent(new CustomEvent("pp:access-context-changed"));
  } catch { /* sem window */ }
}

// Para o Super Admin: muda a empresa em foco sem misturar o tempo das
// sessões. O banco fecha o contexto anterior e abre um novo período no
// momento exato da escolha.
export const trocarContextoSessaoAcesso = async (lojaId = null) => {
  if (semCliente()) { return null; }
  const tokenAnterior = tokenAtual();
  if (!tokenAnterior) return iniciarSessaoAcesso({ loginMethod: "company_context" });

  const tokenNovo = novoToken();
  const { data, error } = await rpcBruto("app_sessao_trocar_contexto", {
    p_session_token: tokenAnterior,
    p_new_session_token: tokenNovo,
    p_loja_id: numeroOuNull(lojaId),
  });
  if (error) return avisarEDevolver("trocar contexto", error, null);
  const contextoMudou = Boolean(data?.changed);
  if (contextoMudou) {
    gravarNoStorage(tokenNovo);
    anunciarMudancaDeContexto();
  }
  return ouNull(data?.session_id);
};

/** Estado que o chamador enxerga quando o heartbeat canônico informa sessão encerrada ou inexistente. */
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

/** Se o heartbeat canônico já deu a sessão por encerrada (manutenção, expirada, fechada ou ausente), devolve o resultado final; senão, null. */
function desfechoDoHeartbeatCanonico(canonico) {
  if (ehBloqueioManutencao(canonico)) return { status: "maintenance", alive: false, code: canonico.code };
  const status = STATUS_CANONICO.get(canonico.code);
  return status ? { status, alive: false, code: canonico.code } : null;
}

// Batimento de presença da sessão.
// @returns {Promise<{ status: 'active'|'closed'|'missing'|'error', alive: boolean }>}
export const heartbeatSessaoAcesso = async () => {
  const token = tokenSeHouverCliente();
  if (!token) return { alive: false, status: "missing" };

  const encerrada = desfechoDoHeartbeatCanonico(await heartbeatSessaoCanonica());
  if (encerrada) return encerrada;

  const { data, error } = await rpcBruto("app_sessao_heartbeat", { p_session_token: token });
  if (error) return avisarEDevolver("heartbeat", error, { alive: false, status: "error" });
  const status = statusDoHeartbeatLegado(data);
  return { status, alive: status === "active" };
};

/** Encerra a sessão desta aba (canônica e legada); devolve se o banco confirmou o fechamento. */
export async function encerrarSessaoAcesso(opcoes = {}) {
  const { eventType = ACCESS_EVENT.LOGOUT } = opcoes;
  const token = tokenSeHouverCliente();
  if (!token) return false;

  try {
    await encerrarSessaoCanonica();
  } catch { /* sem garantia: a validade da sessão cobre o que faltar */ }
  const resposta = await rpcBruto("app_sessao_encerrar", { p_session_token: token, p_event_type: eventType });
  limparSessionToken();
  if (!resposta.error) return !!resposta.data;
  avisar("encerrar sessão", resposta.error);
  return false;
}

// ── Ações administrativas ───────────────────────────────────────

/** O administrador derruba a sessão de outro usuário (ou a própria) à distância. */
export async function encerrarSessaoRemota(idDaSessao) {
  exigirSupabase();
  if (!idDaSessao) { throw new Error("Sessão inválida"); }
  return acaoAdmin("app_sessao_encerrar_remota", { p_session_id: idDaSessao });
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

/** O administrador bloqueia um aparelho; as sessões ativas dele caem na hora. */
export async function bloquearDispositivoAcesso(dadosDoBloqueio = {}) {
  exigirSupabase();
  if (!dadosDoBloqueio.deviceId && !dadosDoBloqueio.sessionId) throw new Error("Dispositivo inválido");
  return acaoAdmin("app_dispositivo_bloquear", argumentosDoBloqueio(dadosDoBloqueio));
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

/** Aparelhos bloqueados da loja (por padrão só os ativos), já no formato da tela. */
export async function listarDispositivosBloqueados(filtros = {}) {
  if (semCliente()) return { rows: [], total: 0 };
  const data = await chamar("app_listar_dispositivos_bloqueados", {
    p_loja_id: numeroOuNull(filtros.lojaId), p_somente_ativos: filtros.somenteAtivos !== false,
    ...paginacao(filtros),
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

/** Sessões de acesso paginadas, filtradas pelo modo (online por padrão), busca, status, loja e período. */
export async function listarSessoesAcesso(filtros = {}) {
  if (semCliente()) return { rows: [], total: 0 };
  const data = await chamar("app_listar_sessoes", {
    p_modo: filtros.modo === undefined ? "online" : filtros.modo,
    p_busca: ouNull(filtros.busca),
    p_status: ouNull(filtros.status),
    p_loja_id: numeroOuNull(filtros.lojaId),
    p_desde: ouNull(filtros.desde),
    p_ate: ouNull(filtros.ate),
    p_device_type: ouNull(filtros.deviceType),
    ...paginacao(filtros),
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

/** Converte a linha de métricas do banco em números da tela (campo ausente vira 0). */
function lerMetricas(origem) {
  const pares = CAMPOS_METRICAS.map(([destino, campo]) => [destino, Number(origem[campo]) || 0]);
  return Object.fromEntries(pares);
}

/** Totais do painel de acessos (online, sessões do dia, tempo médio, aparelhos, negados) no período e loja pedidos. */
export async function metricasSessoesAcesso(filtros = {}) {
  if (semCliente()) return lerMetricas({});
  const data = await chamar("app_sessoes_metricas", {
    p_desde: ouNull(filtros.desde),
    p_ate: ouNull(filtros.ate),
    p_loja_id: numeroOuNull(filtros.lojaId),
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

  const lojaAlvo = Number(params.lojaId);
  const doAlvo = (evento) => Number(evento.loja_id) === lojaAlvo;
  return { ...segunda, data: (segunda.data || []).filter(doAlvo) };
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
    // Empresa em foco (alertas / Segurança); no SQL, o detalhe por sessionId desconsidera isso (migration 103).
    p_loja_id: numeroOuNull(params.lojaId),
  };
}

/** Eventos de acesso paginados; erro do banco sobe como exceção. */
export async function listarEventosAcesso(filtros = {}) {
  if (semCliente()) return { rows: [], total: 0 };
  const { data, error } = await consultarEventos(payloadDeEventos(filtros), filtros);
  if (error) { throw error; }
  return comTotal(mapearLinhas(data, CAMPOS_EVENTO, (e) => ({ totalCount: totalDaLinha(e) })));
}

const CAMPOS_PAGE_STAY = {
  id: "id", sessionId: "session_id", screenKey: "screen_key", screenLabel: "screen_label",
  route: "route", deviceType: "device_type", os: "os", browser: "browser",
  startedAt: "started_at", endedAt: "ended_at",
};

/** Telas visitadas numa sessão, da mais recente para trás, até o limite (40 por padrão). */
export async function listarPageStaysSessao(idDaSessao, limite = 40) {
  if (semCliente() || !idDaSessao) return [];
  const data = await chamar("app_listar_page_stays_sessao", { p_session_id: idDaSessao, p_limit: limite });
  const duracao = (linha) => ({ durationMs: Number(linha.duration_ms) || 0 });
  return mapearLinhas(data, CAMPOS_PAGE_STAY, duracao);
}

const CAMPOS_PERMANENCIA = { chave: "chave", rotulo: "rotulo" };

/** Tempo de permanência somado por grupo (tela por padrão), com visitas e usuários. */
export async function listarPermanenciaAcesso(filtros = {}) {
  if (semCliente()) return { rows: [], total: 0 };
  const data = await chamar("app_listar_permanencia", {
    p_agrupar: filtros.agrupar || "tela",
    p_desde: ouNull(filtros.desde),
    p_ate: ouNull(filtros.ate),
    p_loja_id: numeroOuNull(filtros.lojaId),
    ...paginacao(filtros),
  });
  const ajustes = (linha) => ({
    tempoMs: Number(linha.tempo_ms) || 0, visitas: Number(linha.visitas) || 0,
    usuarios: Number(linha.usuarios) || 0, detalhe: linha.detalhe || "",
    totalCount: totalDaLinha(linha),
  });
  return comTotal(mapearLinhas(data, CAMPOS_PERMANENCIA, ajustes));
}

// ── Permanência por tela ────────────────────────────────────────

/** Começa a contar o tempo de permanência na tela atual; devolve o id do registro ou null. */
export async function iniciarPageStay(entrada = {}) {
  const { route, screenKey, screenLabel } = entrada;
  const token = screenKey ? tokenSeHouverCliente() : null;
  if (!token) { return null; }
  const resposta = await rpcBruto("app_page_stay_iniciar", {
    p_session_token: token, p_route: ouNull(route),
    p_screen_key: screenKey, p_screen_label: screenLabel || screenKey,
  });
  if (!resposta.error) return resposta.data;
  return avisarEDevolver("page stay iniciar", resposta.error, null);
}

/** Fecha o registro de permanência; devolve se o banco confirmou. */
export async function encerrarPageStay(idDoRegistro) {
  if (semCliente() || !idDoRegistro) { return false; }
  const resposta = await rpcBruto("app_page_stay_encerrar", { p_stay_id: idDoRegistro });
  if (!resposta.error) return !!resposta.data;
  return avisarEDevolver("page stay encerrar", resposta.error, false);
}

// ── Tempo real ──────────────────────────────────────────────────

// Acompanha a própria sessão para sair na hora quando um administrador a
// encerrar ou bloquear o aparelho. Devolve a função que cancela a escuta.
export function escutarSessaoPropria(idDaSessao, aoEncerrar) {
  if (semCliente() || !idDaSessao || typeof aoEncerrar !== "function") return () => {};
  const filtro = { event: "UPDATE", schema: "public", table: "tab_user_sessions", filter: `id=eq.${idDaSessao}` };
  const avisarSeEncerrada = ({ new: linhaNova } = {}) => {
    if (linhaNova?.status === "closed") aoEncerrar(linhaNova);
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

/** Assina as mudanças de sessões, eventos, permanências e bloqueios (tela do administrador ao vivo), opcionalmente de uma só loja. */
export function escutarControleAcessos(onChange, opcoes = {}) {
  const { lojaId = null } = opcoes;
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
  canal.subscribe(); // começa a escutar
  return removedorDeCanal(canal);
}

/** Registra a tentativa negada pela API (o servidor grava com service role); sem garantia, falhas são engolidas. */
export async function registrarLoginNegado(entrada = {}) {
  const { email, motivo } = entrada;
  await tolerarAsync(async () => {
    const aparelho = coletarInfoDispositivo();
    await postarJson("/api/access-event", {
      eventType: ACCESS_EVENT.LOGIN_DENIED, email: ouNull(email),
      description: motivo || "Tentativa de login negada", // texto padrão sem motivo
      metadata: { os: aparelho.os, browser: aparelho.browser, deviceType: aparelho.deviceType },
      userAgent: aparelho.userAgent,
    });
  }, undefined);
}
