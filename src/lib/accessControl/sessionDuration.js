import { ACCESS_PRESENCE } from "./constants.js";

/** Milissegundos de uma data; NaN quando vazia ou inválida. */
function instante(valor) {
  return valor ? new Date(valor).getTime() : NaN;
}

/** Classifica presença a partir de last_activity_at + status. */
export function classificarPresenca(sessao, agora = Date.now()) {
  if (!sessao) return "offline";
  const { presence, status } = sessao;
  // A presença calculada pelo banco manda; em sessão fechada vale qualquer valor informado.
  if (presence && (status === "closed" || ["online", "inativo", "offline"].includes(presence))) return presence;
  if (status === "closed") return "offline";

  const parado = agora - instante(sessao.last_activity_at || sessao.lastActivityAt);
  if (parado <= ACCESS_PRESENCE.ONLINE_MS) return "online";
  if (parado <= ACCESS_PRESENCE.INATIVO_MS) return "inativo";
  return "offline";
}

/** Duração humanizada: 48min | 1h 12min | 2h 18min */
export function formatarDuracao(msOuSeg, { emSegundos = false } = {}) {
  const segundos = emSegundos ? Number(msOuSeg) : Math.floor(Number(msOuSeg) / 1000);
  if (!Number.isFinite(segundos) || segundos < 0) return "—";
  const totalMin = Math.floor(Math.floor(segundos) / 60);
  const horas = Math.floor(totalMin / 60);
  const minutos = totalMin % 60;
  if (horas <= 0) return `${Math.max(1, minutos)}min`;
  return minutos ? `${horas}h ${String(minutos).padStart(2, "0")}min` : `${horas}h`;
}

export function duracaoSessaoMs(sessao, agora = Date.now()) {
  const inicio = new Date(sessao?.login_at || sessao?.loginAt || 0).getTime();
  if (!inicio) return 0;
  const saida = sessao.logout_at || sessao.logoutAt;
  const fim = saida ? new Date(saida).getTime() : agora;
  return Math.max(0, fim - inicio);
}

export function formatarTempoRelativo(iso, agora = Date.now()) {
  const quando = instante(iso);
  if (Number.isNaN(quando)) return "—";
  const seg = Math.max(0, Math.floor((agora - quando) / 1000));
  if (seg < 10) return "agora";
  if (seg < 60) return `há ${seg} segundos`;
  const min = Math.floor(seg / 60);
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 48) return `há ${horas}h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} dia${dias > 1 ? "s" : ""}`;
}

const HORA = { hour: "2-digit", minute: "2-digit" };
const DATA_HORA = { day: "2-digit", month: "2-digit", year: "numeric", ...HORA };

function formatarIso(iso, metodo, opcoes) {
  if (!iso) return "—";
  try {
    return new Date(iso)[metodo]("pt-BR", opcoes);
  } catch {
    return "—";
  }
}

export function formatarDataHora(iso) {
  return formatarIso(iso, "toLocaleString", DATA_HORA);
}

export function formatarHora(iso) {
  return formatarIso(iso, "toLocaleTimeString", HORA);
}
