/* ═══════════════════════════════════════════════════════════════
   Service Worker — Pedido Prime  (v8)

   ATUALIZAÇÃO MANUAL: o novo SW NÃO faz skipWaiting no install — ele
   fica "waiting" até o usuário confirmar no banner "Atualizar agora"
   (que envia SKIP_WAITING). Assim o app NUNCA se atualiza/recarrega
   sozinho enquanto está aberto, evitando perda de informação. Ao
   confirmar, o SW assume (skipWaiting → activate → clients.claim →
   controllerchange) e o app recarrega já com a versão nova.

   v7: push + notificationclick (Web Push — migration 064).
   v9: push de pedido com requireInteraction/renotify/vibração, respeita
   "som desligado" (silent) e o clique na notificação navega DENTRO do app
   (postMessage NOTIFICACAO_CLICADA, tratado em main.jsx).
   v8: remove o skipWaiting automático do install (update só por ação
   do usuário). Mantém o handler de mensagem SKIP_WAITING e o activate.
   ═══════════════════════════════════════════════════════════════ */

// __BUILD_TIME__ é substituído pelo timestamp do build (vite.config.js) a cada
// deploy → o conteúdo do sw.js MUDA, fazendo o navegador detectar a atualização
// (inclusive em PWA instalado no Windows). Sem isso, o SW fica byte-idêntico e
// o update nunca é detectado.
const BUILD_TIME    = "__BUILD_TIME__";
// Versão (commit) carimbada no build (vite.config → carimbarServiceWorker). O
// PwaUpdateBanner lê esta linha do /sw.js para exibir "qual versão será aplicada".
const APP_VERSION   = "__APP_VERSION__";
const CACHE_VERSION = "pedido-prime-" + BUILD_TIME;
const SHELL_URLS    = ["/", "/login"];

self.addEventListener("install", (e) => {
  // SEM skipWaiting: o novo SW aguarda em "waiting" até o usuário confirmar
  // a atualização no banner (mensagem SKIP_WAITING). Evita atualização
  // automática com o app aberto (e perda de dados em digitação/pagamento).
  e.waitUntil(
    caches.open(CACHE_VERSION)
      .then((c) => c.addAll(SHELL_URLS).catch(() => {}))
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    // Limpa caches antigos
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();

    // Notifica todas as abas:
    //   SW_ATIVADO  → código novo (PwaBanner)
    //   SW_UPDATED  → compatibilidade com código antigo (UpdateBanner)
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    clients.forEach((c) => {
      c.postMessage({ type: "SW_ATIVADO",  version: CACHE_VERSION, appVersion: APP_VERSION });
      c.postMessage({ type: "SW_UPDATED",  version: CACHE_VERSION, appVersion: APP_VERSION }); // backward-compat
    });
  })());
});

self.addEventListener("message", (e) => {
  if (!e.data) return;
  if (e.data.type === "SKIP_WAITING")  self.skipWaiting();
  if (e.data.type === "CHECK_UPDATE")  self.registration.update().catch(() => {});
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method !== "GET") return;
  if (url.pathname.startsWith("/api/")) return;

  e.respondWith((async () => {
    try {
      const resp = await fetch(req.clone(), { cache: "no-cache" });
      if (resp && resp.status === 200) {
        const cache = await caches.open(CACHE_VERSION);
        cache.put(req, resp.clone()).catch(() => {});
      }
      return resp;
    } catch {
      const cached = await caches.match(req);
      return cached || caches.match("/") || new Response("Offline", { status: 503 });
    }
  })());
});

self.addEventListener("sync", (e) => {
  if (e.tag === "check-update")
    e.waitUntil(self.registration.update().catch(() => {}));
});

self.addEventListener("periodicsync", (e) => {
  if (e.tag === "hourly-update")
    e.waitUntil(self.registration.update().catch(() => {}));
});
// ── Web Push: migration 064 + Edge Function notificacoes-push ──
// Formato enviado pelo servidor: { title, body, tag, eventId, data: { tipo, pedidoId, rota },
// actions: [{action,title}] }. Por padrão a notificação não é silenciosa,
// ela acompanha o som do sistema.
const TIPOS_DE_PEDIDO = ["novo_pedido", "caixa_aguardando"];
const ICONE_DA_NOTIFICACAO = "/icon-192.png";

// JSON do push no formato { legivel, payload }; legivel=false se o servidor mandou algo ilegível.
function lerPayloadDoPush(dadosDoPush) {
  try {
    return { legivel: true, payload: dadosDoPush.json() };
  } catch {
    return { legivel: false };
  }
}

function montarOpcoesDaNotificacao(dadosPush) {
  const eventId = [dadosPush.data?.eventId, dadosPush.tag].find(Boolean);
  const ehPedido = TIPOS_DE_PEDIDO.includes(dadosPush.data?.tipo);
  const semSom = dadosPush.silent === true; // "Som das notificações" desligado (preferência do usuário)
  const acoesDoServidor = Array.isArray(dadosPush.actions) && dadosPush.actions.length > 0 ? dadosPush.actions : null;
  return {
    body: dadosPush.body ? dadosPush.body : "",
    icon: ICONE_DA_NOTIFICACAO,
    badge: ICONE_DA_NOTIFICACAO,
    // O mesmo tag agrupa notificações e evita repetir o mesmo evento na tela.
    tag: dadosPush.tag || eventId,
    data: { ...dadosPush.data, eventId },
    actions: acoesDoServidor ?? (ehPedido ? [{ action: "abrir", title: "Abrir" }] : []),
    // Pedido real fica na tela até alguém tocar (não some sozinho no desktop)
    // e avisa de novo se o mesmo tag for reenviado.
    requireInteraction: ehPedido,
    renotify: ehPedido && !!(dadosPush.tag || eventId),
    silent: semSom,
    vibrate: semSom ? undefined : [200, 100, 200],
    timestamp: Date.now(),
  };
}

self.addEventListener("push", (evento) => {
  if (!evento.data) return;
  const { legivel, payload } = lerPayloadDoPush(evento.data);
  if (!legivel) return;
  const titulo = payload.title ? payload.title : "Pedido Prime";
  evento.waitUntil(self.registration.showNotification(titulo, montarOpcoesDaNotificacao(payload)));
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const rota = evento.notification.data?.rota || "/operacional/pedidos";

  evento.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });

    // Navegação direta: só é usada se o app não conseguir receber a mensagem.
    const navegarDiretamente = async (janela) => {
      if (!("navigate" in janela)) return;
      try { await janela.navigate(rota); } catch { /* sem alternativa */ }
    };

    // Foca uma janela já aberta e pede ao app para navegar internamente até a
    // tela certa (sem recarregar a página nem perder a sessão).
    for (const janela of clientList) {
      if ("focus" in janela) {
        await janela.focus();
        try { janela.postMessage({ type: "NOTIFICACAO_CLICADA", rota }); }
        catch { await navegarDiretamente(janela); }
        return undefined;
      }
    }

    if (self.clients.openWindow) { await self.clients.openWindow(rota); }
  })());
});
