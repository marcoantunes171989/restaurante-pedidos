// Serviço central de notificações push (Web Push + VAPID).
//
// Detecta o que o aparelho/navegador realmente suporta, só pede permissão
// quando o usuário clica em "Ativar notificações" (nunca ao carregar a
// página) e mantém a assinatura sincronizada com tab_push_subscriptions
// (migration 064). O envio acontece sempre no servidor (Edge Function
// notificacoes-push): este arquivo nunca fala direto com serviço de push.
import { atualizarLojaPushSubscription, desativarPushSubscription, fetchPreferenciasNotificacao, removerPushSubscription, salvarPreferenciasNotificacao, upsertPushSubscription } from "./supabase";
import { detectarPlataforma, ehStandalone } from "./pwaDetection";

const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_VAPID_PUBLIC_KEY || "");

// ── Constantes ────────────────────────────────────────────────
const CHAVE_DEVICE_ID = "pp_device_id";
const CHAVE_PREFS = "pp_notif_prefs_v1";
const NOME_CANAL_ABAS = "pp_notificacoes";
const TEMPO_SW_PADRAO_MS = 4000;
const TEMPO_SW_ATIVACAO_MS = 8000;
const TAMANHO_MAX_PLATAFORMA = 180;
export const EVENTO_PREFS_NOTIF = "pp-notif-prefs";

const PREFS_PADRAO = {
  pushAtivo: true,
  alertaNovoPedido: true,
  alertaCaixa: true,
  som: true,
  alertasVisuais: true,
};

// Os dois tons do alerta sonoro: [frequência em Hz, atraso em segundos].
const TONS_ALERTA = [
  [880, 0],
  [1175, 0.18],
];

const mensagemDoErro = (e) => e?.message || String(e);

// ── Identificação do aparelho ─────────────────────────────────
// Segue o mesmo esquema de ID de aparelho de tab_dispositivos (src/App.jsx
// `obterDeviceId`), mas com chave própria no localStorage, evitando colisão.
const gerarIdDeAparelho = () => crypto.randomUUID?.() || `${Date.now()}${Math.random().toString(36).slice(2)}`;

function buscarOuGravarIdDoAparelho() {
  const existente = localStorage.getItem(CHAVE_DEVICE_ID);
  if (existente) return existente;
  const novo = gerarIdDeAparelho();
  localStorage.setItem(CHAVE_DEVICE_ID, novo);
  return novo;
}

function lerIdDoAparelho() {
  try { return buscarOuGravarIdDoAparelho(); } catch { return null; }
}

// A chave pública VAPID chega em base64 "url-safe"; o PushManager quer bytes.
function urlBase64ParaUint8Array(base64Url) {
  const faltam = (4 - (base64Url.length % 4)) % 4;
  const base64 = (base64Url + "=".repeat(faltam)).replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base64);
  return Uint8Array.from([...binario].map((c) => c.charCodeAt(0)));
}

// ── Capacidades do aparelho ───────────────────────────────────
const temJanela = () => typeof window !== "undefined";
const janelaTem = (api) => temJanela() && api in window;
const navegadorTem = (api) => typeof navigator !== "undefined" && api in navigator;

/**
 * Levanta o que o aparelho suporta de Web Push. O sino decide com isso se vale
 * tentar e a tela de Configurações explica o status. Nunca lança: o retorno é
 * sempre um objeto.
 */
export const capacidadesPush = () => {
  const https = temJanela() && (window.location.protocol === "https:" || window.location.hostname === "localhost");
  const serviceWorker = navegadorTem("serviceWorker");
  const notification = janelaTem("Notification");
  const pushManager = janelaTem("PushManager");
  const pushSubscription = janelaTem("PushSubscription");
  const { so, navegador } = detectarPlataforma();
  const instalado = ehStandalone(); // app instalado (PWA em modo standalone)
  const vapidConfigurada = VAPID_PUBLIC_KEY !== "";
  const suportado = [https, serviceWorker, notification, pushManager, pushSubscription].every(Boolean);
  // iOS 16.4+ só libera Web Push para o app instalado na Tela de Início; nos
  // demais sistemas funciona também na aba (instalar é só recomendado).
  const instalacaoObrigatoria = so === "ios";
  return {
    https, serviceWorker, notification, pushManager, pushSubscription,
    instalado, vapidConfigurada, suportado, so, navegador, instalacaoObrigatoria,
  };
};

/** 'default' | 'granted' | 'denied' | 'unsupported' */
export const permissaoAtual = () => (janelaTem("Notification") ? Notification.permission : "unsupported");

// ── Service worker + assinatura push ──────────────────────────
export const swEstaAtivo = async () => {
  if (!("serviceWorker" in navigator)) { return false; }
  const registro = await navigator.serviceWorker.getRegistration().catch(() => null);
  return Boolean(registro && (registro.active || registro.waiting || registro.installing));
};

// `serviceWorker.ready` nunca resolve se nenhum SW foi registrado (ex.: em
// desenvolvimento); sem limite de tempo a tela ficaria eternamente "Carregando…".
function aguardarServiceWorker(limiteMs = TEMPO_SW_PADRAO_MS) {
  const estouro = new Promise((_, rejeitar) => {
    setTimeout(() => rejeitar(new Error("sw_indisponivel")), limiteMs);
  });
  return Promise.race([navigator.serviceWorker.ready, estouro]);
}

export const obterAssinaturaAtual = async () => {
  if (!("serviceWorker" in navigator)) { return null; }
  return Promise.resolve()
    .then(() => aguardarServiceWorker())
    .then((registro) => registro.pushManager.getSubscription())
    .catch(() => null);
};

// Transforma a assinatura do navegador na linha que vai para tab_push_subscriptions.
function assinaturaParaLinha(assinatura, plataforma, lojaId = null) {
  const { p256dh = "", auth = "" } = assinatura.toJSON().keys || {};
  const linha = {
    lojaId,
    endpoint: assinatura.endpoint,
    p256dh: p256dh || "",
    authChave: auth || "",
    plataforma: plataforma,
    deviceId: lerIdDoAparelho(),
  };
  return linha;
}

/**
 * Ativa as notificações deste aparelho. Só deve ser chamada a partir de um
 * clique real (gesto do usuário), nunca ao carregar a tela.
 * Retorna { ok, motivo?, erro? }.
 */
export async function ativarNotificacoes(lojaId = null) {
  const capacidades = capacidadesPush();
  const impedimento = (capacidades.instalacaoObrigatoria && !capacidades.instalado && "nao_instalado")
    || (!capacidades.suportado && "sem_suporte")
    || (!capacidades.vapidConfigurada && "vapid_ausente");
  if (impedimento) return { ok: false, motivo: impedimento };

  const permissaoNotificacao = await Notification.requestPermission();
  if (permissaoNotificacao !== "granted") {
    return { ok: false, motivo: permissaoNotificacao === "denied" ? "negada" : "cancelada" };
  }

  const opcoesDaAssinatura = () => {
    const applicationServerKey = urlBase64ParaUint8Array(VAPID_PUBLIC_KEY);
    return { userVisibleOnly: true, applicationServerKey };
  };

  const assinarEGravar = async () => {
    const registro = await aguardarServiceWorker(TEMPO_SW_ATIVACAO_MS);
    const assinatura = (await registro.pushManager.getSubscription())
      || (await registro.pushManager.subscribe(opcoesDaAssinatura()));
    const plataforma = (navigator.userAgent || "").slice(0, TAMANHO_MAX_PLATAFORMA);
    await upsertPushSubscription(assinaturaParaLinha(assinatura, plataforma, lojaId));
  };
  return assinarEGravar().then(
    () => ({ ok: true }),
    (e) => ({ ok: false, motivo: "erro_assinatura", erro: mensagemDoErro(e) }),
  );
}

/**
 * Mantém a loja em foco do aparelho em dia (chamada quando a loja muda).
 * Não faz nada se o aparelho não está registrado. Nunca lança.
 */
export async function sincronizarLojaDoAparelho(lojaId) {
  if (lojaId == null) return false;
  try {
    if (permissaoAtual() !== "granted") return false;
    const assinatura = await obterAssinaturaAtual();
    if (!assinatura) return false;
    await atualizarLojaPushSubscription(assinatura.endpoint, lojaId);
    return true;
  } catch {
    return false;
  }
}

export const desativarNotificacoes = async () => {
  const desligar = async () => {
    const assinatura = await obterAssinaturaAtual();
    if (!assinatura) return;
    await desativarPushSubscription(assinatura.endpoint);
    await assinatura.unsubscribe();
  };
  return desligar().then(
    () => ({ ok: true }),
    (e) => ({ ok: false, erro: mensagemDoErro(e) }),
  );
};

/**
 * "Remover este dispositivo": ao contrário de desativar, elimina o registro
 * inteiro (ele não volta como desativado na lista).
 */
export const removerEsteDispositivo = async () => {
  const assinatura = await obterAssinaturaAtual();
  if (!assinatura) return;
  // Cada etapa segue mesmo que a anterior falhe.
  const etapas = [() => removerPushSubscription(assinatura.endpoint), () => assinatura.unsubscribe()];
  for (const etapa of etapas) {
    await Promise.resolve().then(etapa).catch(() => {});
  }
};

// ── Preferências (cache local + banco) ────────────────────────
/** Última preferência conhecida neste aparelho: permite som/aviso offline. */
export function prefsLocais() {
  try {
    const guardadas = JSON.parse(localStorage.getItem(CHAVE_PREFS) || "{}");
    return { ...PREFS_PADRAO, ...guardadas };
  } catch {
    return { ...PREFS_PADRAO };
  }
}

function guardarPrefsLocais(prefs) {
  try { localStorage.setItem(CHAVE_PREFS, JSON.stringify(prefs)); } catch { /* sem cache local, não quebra */ }
  try { window.dispatchEvent(new CustomEvent(EVENTO_PREFS_NOTIF, { detail: prefs })); } catch { /* idem */ }
}

export const carregarPreferencias = async () =>
  Promise.resolve()
    .then(() => fetchPreferenciasNotificacao())
    .then((prefs) => {
      guardarPrefsLocais(prefs);
      return prefs;
    })
    .catch(() => prefsLocais());

export async function atualizarPreferencias(novasPreferencias) {
  await salvarPreferenciasNotificacao(novasPreferencias);
  guardarPrefsLocais(novasPreferencias);
}

/**
 * Separa o que é novo e não lido em relação aos ids já vistos. Na primeira
 * carga (vistos === null) nada é "novo": só registra o que já existia.
 */
export function avaliarNovas(vistos, lista) {
  const itens = lista || [];
  const idsDaLista = new Set(itens.map((n) => n.id));
  if (vistos === null) return { vistos: idsDaLista, novas: [] };
  const novas = itens.filter((n) => !n.lida && !vistos.has(n.id));
  return { vistos: new Set([...vistos, ...idsDaLista]), novas };
}

// ── Som dentro do app ─────────────────────────────────────────
// Dois tons curtos gerados por WebAudio (sem arquivo de áudio). O navegador
// só libera áudio após interação na página; se ainda estiver bloqueado,
// falha em silêncio e o aviso visual continua.
let contextoAudio = null;

function tocarTom(contexto, inicio, [frequencia, atraso]) {
  const oscilador = contexto.createOscillator();
  const ganho = contexto.createGain();
  const comeco = inicio + atraso;
  oscilador.type = "sine";
  oscilador.frequency.value = frequencia;
  ganho.gain.setValueAtTime(0.0001, comeco);
  ganho.gain.exponentialRampToValueAtTime(0.25, comeco + 0.02);
  ganho.gain.exponentialRampToValueAtTime(0.0001, comeco + 0.3);
  oscilador.connect(ganho);
  ganho.connect(contexto.destination);
  oscilador.start(comeco);
  oscilador.stop(comeco + 0.32);
}

export function tocarSomAlerta() {
  try {
    const ContextoAudio = window.AudioContext || window.webkitAudioContext;
    if (!ContextoAudio) return false;
    contextoAudio = contextoAudio || new ContextoAudio();
    if (contextoAudio.state === "suspended") contextoAudio.resume().catch(() => {});
    const inicio = contextoAudio.currentTime;
    TONS_ALERTA.forEach((tom) => tocarTom(contextoAudio, inicio, tom));
    return true;
  } catch {
    return false;
  }
}

// ── Guia de ativação (funções puras) ──────────────────────────
const TEXTO_INSTALAR_IOS =
  "Abra o Pedido Prime no Safari, toque em Compartilhar (quadrado com seta) e escolha “Adicionar à Tela de Início”. Depois abra o app pelo ícone novo.";
const TEXTO_INSTALAR_ANDROID =
  "No menu ⋮ do navegador, escolha “Instalar aplicativo” (ou “Adicionar à tela inicial”) e abra o Pedido Prime pelo ícone novo.";
const TEXTO_INSTALAR_DESKTOP =
  "Clique no ícone de instalar na barra de endereço (ou menu ⋮ → “Instalar Pedido Prime”) e abra o app instalado.";
const TEXTO_INSTALAR_GENERICO =
  "Use o menu do navegador para instalar ou adicionar o Pedido Prime à tela inicial.";

/** Instrução curta de "como instalar" conforme o aparelho. */
export function instrucoesInstalacao(so, navegador) {
  if (so === "ios") return TEXTO_INSTALAR_IOS;
  if (so === "android") return TEXTO_INSTALAR_ANDROID;
  if (navegador === "chrome" || navegador === "edge") return TEXTO_INSTALAR_DESKTOP;
  return TEXTO_INSTALAR_GENERICO;
}

const AVISOS = {
  iosSemInstalar: {
    tipo: "warn",
    texto: "No iPhone/iPad as notificações só funcionam com o Pedido Prime instalado na Tela de Início (iOS 16.4 ou mais novo). Instale o app e abra-o pelo ícone para continuar.",
  },
  semHttps: {
    tipo: "erro",
    texto: "As notificações exigem conexão segura (https). Abra o Pedido Prime pelo endereço oficial.",
  },
  naoSuportado: {
    tipo: "erro",
    texto: "Este navegador/aparelho não suporta notificações push. Use o Chrome, Edge ou Safari atualizado — ou instale o app.",
  },
  semVapid: {
    tipo: "erro",
    texto: "As notificações ainda não foram configuradas neste ambiente. Avise o administrador do sistema.",
  },
  bloqueada: {
    tipo: "erro",
    texto: "As notificações estão bloqueadas para o Pedido Prime. Libere nas permissões do site (cadeado na barra de endereço) ou nas configurações de notificação do aparelho e toque em “Verificar novamente”.",
  },
  tudoPronto: {
    tipo: "ok",
    texto: "Tudo pronto: este aparelho será avisado de novos pedidos. Use “Enviar notificação de teste” para conferir.",
  },
  podeAtivarSemInstalar: {
    tipo: "info",
    texto: "Você já pode ativar as notificações aqui. Para não perder avisos com o navegador fechado, recomendamos instalar o Pedido Prime.",
  },
  podeAtivar: {
    tipo: "info",
    texto: "Ative as notificações deste aparelho para ser avisado de novos pedidos mesmo com o app em segundo plano.",
  },
};

// Escolhe o aviso mais relevante, na ordem de prioridade dos bloqueios.
function escolherAviso({ c, permissao: permissaoNotificacao, inscrito, iosSemInstalar }) {
  if (iosSemInstalar) return AVISOS.iosSemInstalar;
  if (!c.https) return AVISOS.semHttps;
  if (!c.suportado) return AVISOS.naoSuportado;
  if (!c.vapidConfigurada) return AVISOS.semVapid;
  if (permissaoNotificacao === "denied") return AVISOS.bloqueada;
  if (inscrito) return AVISOS.tudoPronto;
  if (!c.instalado) return AVISOS.podeAtivarSemInstalar;
  return AVISOS.podeAtivar;
}

function montarPassos({ c, permissao: permissaoNotificacao, inscrito }) {
  const ios = c.so === "ios";
  const estadoPermissao = { granted: "ok", denied: "bloqueado" }[permissaoNotificacao] || "pendente";
  const detalhePermissao = {
    granted: "Permitido",
    denied: "Bloqueado no navegador",
  }[permissaoNotificacao] || "Será pedido ao ativar";

  return [
    {
      id: "instalar",
      titulo: "Instalar o app",
      estado: c.instalado ? "ok" : ios ? "pendente" : "opcional",
      detalhe: c.instalado ? "Instalado" : ios ? "Obrigatório no iPhone/iPad" : "Recomendado",
    },
    { id: "permissao", titulo: "Permitir notificações", estado: estadoPermissao, detalhe: detalhePermissao },
    {
      id: "ativar",
      titulo: "Ativar neste aparelho",
      estado: inscrito ? "ok" : "pendente",
      detalhe: inscrito ? "Ativo" : "Ligue a chave abaixo",
    },
    {
      id: "testar",
      titulo: "Enviar um teste",
      estado: inscrito ? "pendente" : "bloqueado",
      detalhe: inscrito ? "Confira o aviso e o som" : "Disponível após ativar",
    },
  ];
}

/**
 * Traduz o estado do aparelho em passos + um aviso claro para o usuário.
 * @returns {{ passos: {id:string, titulo:string, estado:'ok'|'pendente'|'opcional'|'bloqueado', detalhe?:string}[],
 *   aviso: {tipo:'info'|'warn'|'erro'|'ok', texto:string}|null, podeAtivar: boolean, mostrarInstalar: boolean }}
 */
export function avaliarAtivacao({ cap: capacidades, permissao: permissaoNotificacao, inscrito }) {
  const c = capacidades || {};
  const semInstalar = !c.instalado;
  const iosSemInstalar = c.so === "ios" && semInstalar;

  const podeAtivar = !!c.suportado && !!c.vapidConfigurada && permissaoNotificacao !== "denied" && !iosSemInstalar;
  const aviso = escolherAviso({ c, permissao: permissaoNotificacao, inscrito, iosSemInstalar });
  const passos = montarPassos({ c, permissao: permissaoNotificacao, inscrito });

  return { passos, aviso, podeAtivar, mostrarInstalar: semInstalar };
}

// ── Sincronização entre abas (mesma origem) ───────────────────
// Quando uma aba marca como lida ou recebe notificação, as outras
// atualizam sem ir ao banco. O Realtime cobre isso entre dispositivos; o
// O BroadcastChannel alcança as outras janelas do mesmo aparelho, sem rede.
let canalAbas = null;

function canalEntreAbas() {
  if (typeof BroadcastChannel === "undefined") { return null; }
  canalAbas ??= new BroadcastChannel(NOME_CANAL_ABAS);
  return canalAbas;
}

export function avisarOutrasAbas(tipoDoAviso) {
  const montarMensagem = () => ({ ts: Date.now(), tipo: tipoDoAviso });
  try { canalEntreAbas()?.postMessage(montarMensagem()); } catch { /* sem BroadcastChannel o Realtime ainda cobre */ }
}

export function ouvirOutrasAbas(aoReceber) {
  const canal = canalEntreAbas();
  if (canal === null) return () => {};
  const ouvinte = ({ data }) => aoReceber(data);
  canal.addEventListener("message", ouvinte);
  return () => canal.removeEventListener("message", ouvinte);
}
