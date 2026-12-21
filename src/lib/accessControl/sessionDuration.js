import { ACCESS_PRESENCE as LIMITES } from "./constants.js";

/** Milissegundos de uma data; NaN quando vazia ou inválida. */
function instante(valor) {
  return valor ? new Date(valor).getTime() : NaN;
}

/** Faixas de ociosidade, da mais recente para a mais antiga; passou de todas, está offline. */
const FAIXAS_PRESENCA = [
  [LIMITES.ONLINE_MS, "online"],
  [LIMITES.INATIVO_MS, "inativo"],
];

const PRESENCAS_VALIDAS = ["online", "inativo", "offline"];

// Presença da sessão a partir de last_activity_at e do status.
export function classificarPresenca(sessao, agora = Date.now()) {
  if (!sessao) { return "offline"; }
  const { presence, status } = sessao;
  const sessaoFechada = status === "closed";
  // A presença calculada pelo banco manda; em sessão fechada vale qualquer valor informado.
  if (presence && (sessaoFechada || PRESENCAS_VALIDAS.includes(presence))) return presence;
  if (sessaoFechada) return "offline";

  const ociosoMs = agora - instante(sessao.last_activity_at || sessao.lastActivityAt);
  return FAIXAS_PRESENCA.find(([limite]) => ociosoMs <= limite)?.[1] ?? "offline";
}

// Duração humanizada: 48min | 1h 12min | 2h 18min
export function formatarDuracao(msOuSeg, opcoes = {}) {
  const valor = Number(msOuSeg);
  const segundos = opcoes.emSegundos ? valor : Math.floor(valor / 1000);
  if (!Number.isFinite(segundos) || segundos < 0) return "—";

  const minutosTotais = Math.floor(segundos / 60);
  const horas = Math.floor(minutosTotais / 60);
  const minutos = minutosTotais % 60;
  if (horas === 0) return `${Math.max(1, minutos)}min`;
  return minutos ? `${horas}h ${String(minutos).padStart(2, "0")}min` : `${horas}h`;
}

// Quanto a sessão durou: até a saída, ou até agora se ainda estiver aberta.
export function duracaoSessaoMs(sessao, agora = Date.now()) {
  const inicio = new Date(sessao?.login_at || sessao?.loginAt || 0).getTime();
  if (!inicio) return 0;
  const saida = sessao.logout_at || sessao.logoutAt;
  const fim = saida ? instante(saida) : agora;
  return Math.max(0, fim - inicio);
}

// Exemplos: "agora", "há 30 segundos", "há 5 min", "há 3h", "há 2 dias".
export function formatarTempoRelativo(iso, agora = Date.now()) {
  const quando = instante(iso);
  if (Number.isNaN(quando)) return "—";

  const segundos = Math.max(0, Math.floor((agora - quando) / 1000));
  const minutos = Math.floor(segundos / 60);
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);

  if (segundos < 10) return "agora";
  if (segundos < 60) return `há ${segundos} segundos`;
  if (minutos < 60) return `há ${minutos} min`;
  return horas < 48 ? `há ${horas}h` : `há ${dias} dia${dias > 1 ? "s" : ""}`;
}

const HORA = { hour: "2-digit", minute: "2-digit" };
const DATA_HORA = { day: "2-digit", month: "2-digit", year: "numeric", ...HORA };

// Formata a data no padrão brasileiro; "—" se vazia ou se o navegador não conseguir.
function formatarIso(iso, formatar) {
  try {
    return iso ? formatar(new Date(iso)) : "—";
  } catch {
    return "—";
  }
}

export const formatarDataHora = (iso) => formatarIso(iso, (data) => data.toLocaleString("pt-BR", DATA_HORA));

export const formatarHora = (iso) => formatarIso(iso, (data) => data.toLocaleTimeString("pt-BR", HORA));
