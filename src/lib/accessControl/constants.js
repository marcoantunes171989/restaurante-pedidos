const MINUTO_MS = 60 * 1000;

// Limiares de presença do Controle de Acessos, num lugar só.
export const ACCESS_PRESENCE = { ONLINE_MS: 2 * MINUTO_MS, INATIVO_MS: 10 * MINUTO_MS };

export const ACCESS_HEARTBEAT_MS = 45 * 1000;

export const ACCESS_SESSION_KEY = "pp_access_session_token";

/** Tipos de evento de acesso: cada nome vale o próprio texto. */
const NOMES_DE_EVENTO = [
  "LOGIN",
  "LOGOUT",
  "SESSION_EXPIRED",
  "LOGIN_DENIED",
  "SESSION_TIMEOUT",
  "PASSWORD_CHANGED",
  "DEVICE_CHANGED",
  "UNUSUAL_HOUR",
  "UNUSUAL_LOCATION",
  "ADMIN_SESSION_TERMINATED",
  "DEVICE_BLOCKED",
  "DEVICE_UNBLOCKED",
  "CONTEXT_CHANGED",
];

export const ACCESS_EVENT = Object.fromEntries(NOMES_DE_EVENTO.map((nome) => [nome, nome]));

export const MSG_DISPOSITIVO_BLOQUEADO = [
  "Este dispositivo está bloqueado.",
  "Procure o canal de suporte para auxiliar com o acesso.",
].join(" ");

const doEvento = (nomes) => nomes.map((nome) => ACCESS_EVENT[nome]);

// Tipos exibidos na aba Segurança.
export const ACCESS_SECURITY_TYPES = doEvento([
  "LOGIN_DENIED", "SESSION_EXPIRED", "SESSION_TIMEOUT", "PASSWORD_CHANGED", "DEVICE_CHANGED",
  "UNUSUAL_HOUR", "UNUSUAL_LOCATION", "ADMIN_SESSION_TERMINATED", "DEVICE_BLOCKED", "DEVICE_UNBLOCKED",
]);

// Alertas "ao vivo" (banner): novo dispositivo, horário ou localização incomuns.
export const ACCESS_ALERT_TYPES = doEvento(["DEVICE_CHANGED", "UNUSUAL_HOUR", "UNUSUAL_LOCATION"]);

const ROTULOS_EVENTO = Object.fromEntries([
  [ACCESS_EVENT.LOGIN, "Login"],
  [ACCESS_EVENT.LOGOUT, "Logout"],
  [ACCESS_EVENT.SESSION_EXPIRED, "Sessão expirada"],
  [ACCESS_EVENT.LOGIN_DENIED, "Acesso negado"],
  [ACCESS_EVENT.SESSION_TIMEOUT, "Timeout por inatividade"],
  [ACCESS_EVENT.PASSWORD_CHANGED, "Senha alterada"],
  [ACCESS_EVENT.DEVICE_CHANGED, "Novo dispositivo"],
  [ACCESS_EVENT.UNUSUAL_HOUR, "Horário incomum"],
  [ACCESS_EVENT.UNUSUAL_LOCATION, "Localização incomum"],
  [ACCESS_EVENT.ADMIN_SESSION_TERMINATED, "Encerrada por admin"],
  [ACCESS_EVENT.DEVICE_BLOCKED, "Dispositivo bloqueado"],
  [ACCESS_EVENT.DEVICE_UNBLOCKED, "Dispositivo desbloqueado"],
  [ACCESS_EVENT.CONTEXT_CHANGED, "Empresa em foco alterada"],
]);

export const rotuloEventoAcesso = (tipo) => ROTULOS_EVENTO[tipo] || tipo || "—";
