// @vitest-environment jsdom
// Caracterização de useRotasDoApp: roda o hook novo e uma CÓPIA TEXTUAL dos
// efeitos que ficavam no App.jsx (commit b0bf20a1) sobre o mesmo roteiro
// (rota inicial/F5, troca de tela, popstate, navegação interna) com a History
// API do jsdom, e compara o log de escritas no histórico e chamadas.
import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aplicarEscritaHistorico, decidirCorrecaoUrlAposRota, decidirEscritaHistorico, EVENTO_NAVEGAR_INTERNA, executarPopstate,
  parseRota, pathRotaSegura, processarNavegacaoInterna, resolverResultadoAplicarRota, rotaDoEstado, validarRotaNavegacaoInterna,
} from "../lib/historicoNavegacao";
import { useRotasDoApp } from "./useRotasDoApp";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ── Referência: efeitos antigos do App.jsx, copiados ────────────────────
function useRotasAntigo({
  currentUser, lojaContextoHydrated, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub,
  aplicarRota, irParaFallbackSeguro, abaInicialDoUsuario, limparRedirectPosLogin, forcarUrlLogin,
}) {
  // ----- início da cópia -----
  const popstateRef = useRef(false);
  const primeiraSyncRef = useRef(true);
  const aplicarRotaRef = useRef(() => {});
  // eslint-disable-next-line react-hooks/refs
  aplicarRotaRef.current = aplicarRota;
  const rotaInicialRef = useRef(false);
  useEffect(() => {
    if (!currentUser || !lojaContextoHydrated || rotaInicialRef.current) return;
    rotaInicialRef.current = true;
    limparRedirectPosLogin();
    const pathname = window.location.pathname;
    const search = window.location.search;
    if (pathname === "/login") return;
    if (pathname === "/") {
      const path = pathRotaSegura(abaInicialDoUsuario(currentUser));
      popstateRef.current = true;
      aplicarEscritaHistorico(window.history, decidirCorrecaoUrlAposRota({
        pathSolicitado: "/",
        pathEfetivo: path,
      }));
      const parsed = parseRota(path);
      aplicarRota(parsed.pathname, parsed.search, currentUser);
      setTimeout(() => { popstateRef.current = false; }, 0);
      return;
    }
    if (/^\/(admin|app|operacional)(\/|$)/.test(pathname)) {
      popstateRef.current = true;
      const resultado = aplicarRota(pathname, search, currentUser) || {};
      const rotaSegura = pathRotaSegura(abaInicialDoUsuario(currentUser));
      const resolvido = resolverResultadoAplicarRota({
        resultado,
        pathSolicitado: pathname + search,
        pathAtualEfetivo: null,
        rotaSegura,
      });
      if (resolvido.aplicarRotaSegura) irParaFallbackSeguro(currentUser);
      aplicarEscritaHistorico(window.history, decidirCorrecaoUrlAposRota({
        pathSolicitado: pathname + search,
        pathEfetivo: resolvido.path,
      }));
      setTimeout(() => { popstateRef.current = false; }, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, lojaContextoHydrated]);
  useEffect(() => {
    if (!currentUser) return;
    const veioDePopstate = popstateRef.current;
    if (veioDePopstate) popstateRef.current = false;
    const primeiraSync = primeiraSyncRef.current;
    if (primeiraSync) primeiraSyncRef.current = false;
    const novoPath = rotaDoEstado(activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub);
    const atual = window.location.pathname + window.location.search;
    const decisao = decidirEscritaHistorico({ pathAtual: atual, pathNovo: novoPath, primeiraSync, veioDePopstate });
    aplicarEscritaHistorico(window.history, decisao);
  }, [activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub, currentUser]);
  const currentUserRef = useRef(null);
  const activeTabRef = useRef("tablet");
  const adminSectionRef = useRef("dashboard");
  const cozinhaSetorInicialRef = useRef(null);
  const opmobileTabRef = useRef("central");
  const relatorioSubRef = useRef("geral");
  const irParaFallbackSeguroRef = useRef(() => {});
  // eslint-disable-next-line react-hooks/refs
  irParaFallbackSeguroRef.current = irParaFallbackSeguro;
  useEffect(() => {
    currentUserRef.current = currentUser;
    activeTabRef.current = activeTab;
    adminSectionRef.current = adminSection;
    cozinhaSetorInicialRef.current = cozinhaSetorInicial;
    opmobileTabRef.current = opmobileTab;
    relatorioSubRef.current = relatorioSub;
  });
  useEffect(() => {
    const onPop = async () => {
      const user = currentUserRef.current;
      const pathname = window.location.pathname;
      const search = window.location.search;
      const autenticado = !!user && user.active !== false;
      const rotaSegura = pathRotaSegura(abaInicialDoUsuario(user));
      if (!autenticado) {
        forcarUrlLogin();
        return;
      }
      popstateRef.current = true;
      try {
        executarPopstate({
          historyApi: window.history,
          pathname,
          search,
          autenticado: true,
          rotaSegura,
          pathAtualEfetivo: rotaDoEstado(
            activeTabRef.current,
            adminSectionRef.current,
            cozinhaSetorInicialRef.current,
            opmobileTabRef.current,
            relatorioSubRef.current,
          ),
          aplicarRota: (p, s) => aplicarRotaRef.current(p, s, user),
          aplicarRotaSegura: () => irParaFallbackSeguroRef.current(user),
        });
      } finally {
        setTimeout(() => { popstateRef.current = false; }, 0);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onNav = (e) => {
      const user = currentUserRef.current;
      if (!user || user.active === false) return;
      const rota = validarRotaNavegacaoInterna(e?.detail?.rota);
      if (!rota) return;
      popstateRef.current = true;
      try {
        processarNavegacaoInterna({
          rotaBruta: rota,
          historyApi: window.history,
          pathAtual: window.location.pathname + window.location.search,
          pathAtualEfetivo: rotaDoEstado(
            activeTabRef.current,
            adminSectionRef.current,
            cozinhaSetorInicialRef.current,
            opmobileTabRef.current,
            relatorioSubRef.current,
          ),
          rotaSegura: pathRotaSegura(abaInicialDoUsuario(user)),
          aplicarRota: (p, s) => aplicarRotaRef.current(p, s, user),
          aplicarRotaSegura: () => irParaFallbackSeguroRef.current(user),
        });
      } finally {
        setTimeout(() => { popstateRef.current = false; }, 0);
      }
    };
    window.addEventListener(EVENTO_NAVEGAR_INTERNA, onNav);
    return () => window.removeEventListener(EVENTO_NAVEGAR_INTERNA, onNav);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // ----- fim da cópia -----
  return { currentUserRef, primeiraSyncRef, rotaInicialRef };
}

// ── Cenário ─────────────────────────────────────────────────────────────
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const URLS = ["/", "/login", "/admin/dashboard", "/admin/mesas", "/admin/relatorios/vendas", "/admin/cozinha?setorId=3", "/app/caixa", "/app/tablet", "/app/painel",
  "/operacional", "/operacional/bar", "/app", "/admin/x", "/qualquer", "/admin/atualizar-producao", "/app/caixa?z=1"];
const ABAS = ["admin", "kitchen", "panel", "cashier", "tablet", "opmobile", "blocked"];
const USUARIOS = [null, { id: 1, active: true, accessIds: ["admin"] }, { id: 2, active: true, accessIds: ["cashier"] }, { id: 3, active: false, accessIds: ["admin"] },
  { id: 4, active: true, accessIds: ["op_bar"] }, { id: 5, active: true, accessIds: [] }];

function gerarRoteiro(r) {
  const pick = (l) => l[Math.floor(r() * l.length)];
  const inicial = { url: pick(URLS), user: pick(USUARIOS), hydrated: r() < 0.7, tab: pick(ABAS), sec: pick(["dashboard", "mesas", "relatorios"]), setor: pick([null, 3]), op: pick(["central", "bar"]), sub: pick(["geral", "vendas"]) };
  const passos = [];
  const n = 2 + Math.floor(r() * 6);
  for (let i = 0; i < n; i++) {
    const k = r();
    if (k < 0.3) passos.push({ t: "props", p: { tab: pick(ABAS), sec: pick(["dashboard", "mesas", "relatorios"]), sub: pick(["geral", "vendas"]), op: pick(["central", "bar"]), setor: pick([null, 3]) } });
    else if (k < 0.45) passos.push({ t: "props", p: { user: pick(USUARIOS), hydrated: r() < 0.8 } });
    else if (k < 0.7) passos.push({ t: "pop", url: pick(URLS) });
    else if (k < 0.9) passos.push({ t: "nav", detail: pick([{ rota: pick(URLS) }, { rota: "https://evil.com/x" }, { rota: "//x" }, {}, null, { rota: 5 }, { rota: "/admin/mesas?a=b" }]) });
    else passos.push({ t: "tick" });
  }
  return { inicial, passos };
}

// aplicarRota fake: decide por pathname e registra; muda a "tela" só no log.
function criarApi(log) {
  return {
    aplicarRota: (p, s, u) => {
      log.push(["aplicarRota", p, s, u?.id ?? null]);
      if (p.startsWith("/admin/x") || p === "/app") return { aceita: false, path: "/admin/dashboard" };
      if (p === "/qualquer") return { aceita: false, path: null, manterTela: true };
      if (p === "/admin/atualizar-producao") return undefined;
      return { aceita: true, path: p + s };
    },
    irParaFallbackSeguro: (u) => { log.push(["fallback", u?.id ?? null]); return "/admin/dashboard"; },
    abaInicialDoUsuario: (u) => (!u || !u.active ? "blocked" : (u.accessIds.includes("admin") ? "admin" : (u.accessIds.includes("cashier") ? "cashier" : (u.accessIds.some((i) => i.startsWith("op_")) ? "opmobile" : "blocked")))),
    limparRedirectPosLogin: () => log.push(["limparRedirect"]),
    forcarUrlLogin: () => log.push(["forcarUrlLogin"]),
  };
}

async function executar(useHook, roteiro) {
  const log = [];
  const api = criarApi(log);
  const orig = { rep: window.history.replaceState.bind(window.history), push: window.history.pushState.bind(window.history) };
  window.history.replaceState = (s, t, u) => { log.push(["replaceState", u]); orig.rep(s, t, u); };
  window.history.pushState = (s, t, u) => { log.push(["pushState", u]); orig.push(s, t, u); };
  orig.rep(null, "", roteiro.inicial.url);
  let props = {
    currentUser: roteiro.inicial.user, lojaContextoHydrated: roteiro.inicial.hydrated,
    activeTab: roteiro.inicial.tab, adminSection: roteiro.inicial.sec, cozinhaSetorInicial: roteiro.inicial.setor,
    opmobileTab: roteiro.inicial.op, relatorioSub: roteiro.inicial.sub, ...api,
  };
  const guardado = {};
  function Sonda(p) { const r = useHook(p); useEffect(() => { guardado.refs = r; }); return null; }
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<Sonda {...props} />); });
  const render = async (extra) => { props = { ...props, ...extra }; await act(async () => { root.render(<Sonda {...props} />); }); };
  for (const p of roteiro.passos) {
    if (p.t === "props") {
      const e = {};
      if ("tab" in p.p) Object.assign(e, { activeTab: p.p.tab, adminSection: p.p.sec, relatorioSub: p.p.sub, opmobileTab: p.p.op, cozinhaSetorInicial: p.p.setor });
      if ("user" in p.p) Object.assign(e, { currentUser: p.p.user, lojaContextoHydrated: p.p.hydrated });
      await render(e);
    } else if (p.t === "pop") {
      orig.rep(null, "", p.url);
      await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
    } else if (p.t === "nav") {
      await act(async () => { window.dispatchEvent(new CustomEvent(EVENTO_NAVEGAR_INTERNA, { detail: p.detail })); });
    } else {
      await act(async () => { vi.advanceTimersByTime(5); });
    }
    log.push(["url", window.location.pathname + window.location.search]);
  }
  await act(async () => { vi.advanceTimersByTime(5); });
  const refs = guardado.refs;
  log.push(["refs", refs.currentUserRef.current?.id ?? null, refs.primeiraSyncRef.current, refs.rotaInicialRef.current]);
  await act(async () => { root.unmount(); });
  container.remove();
  window.history.replaceState = orig.rep; window.history.pushState = orig.push;
  return log;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useRotasDoApp x efeitos antigos do App", () => {
  it("mesmo log de histórico/chamadas em 400 roteiros", async () => {
    const r = prng(2024);
    let comEscrita = 0; let comPopstate = 0;
    for (let i = 0; i < 400; i++) {
      const roteiro = gerarRoteiro(r);
      const antigo = await executar(useRotasAntigo, roteiro);
      const novo = await executar(useRotasDoApp, roteiro);
      expect(novo, JSON.stringify(roteiro)).toEqual(antigo);
      if (antigo.some((l) => l[0] === "replaceState" || l[0] === "pushState")) comEscrita++;
      if (antigo.some((l) => l[0] === "aplicarRota")) comPopstate++;
    }
    expect(comEscrita).toBeGreaterThan(100);
    expect(comPopstate).toBeGreaterThan(100);
  }, 120000);
});
