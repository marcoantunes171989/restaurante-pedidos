// @vitest-environment jsdom
// Caracterização de useRotasDoApp.
//
// O hook real e uma "referência" (os efeitos que moravam no App.jsx, commit
// b0bf20a1) rodam sobre o mesmo roteiro (rota inicial/F5, troca de tela,
// popstate, navegação interna) usando a History API do jsdom. O que precisa
// ser idêntico é o diário de bordo: escritas no histórico, chamadas às
// funções injetadas, URL após cada passo e estado final das refs.
import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aplicarEscritaHistorico, decidirCorrecaoUrlAposRota, decidirEscritaHistorico,
  EVENTO_NAVEGAR_INTERNA, executarPopstate, parseRota, pathRotaSegura,
  processarNavegacaoInterna, resolverResultadoAplicarRota, rotaDoEstado,
  validarRotaNavegacaoInterna,
} from '../lib/historicoNavegacao';
import { useRotasDoApp } from "./useRotasDoApp";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// ── Referência: os efeitos como eram no App.jsx ─────────────────────────
function useRotasReferencia(props) {
  const {
    currentUser, lojaContextoHydrated, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub,
    aplicarRota, irParaFallbackSeguro, abaInicialDoUsuario, limparRedirectPosLogin, forcarUrlLogin,
  } = props;

  const veioDeRotaRef = useRef(false);
  const primeiraSyncRef = useRef(true);
  const rotaInicialRef = useRef(false);
  const aplicarRotaRef = useRef(() => {});
  const fallbackRef = useRef(() => {});
  // Espelho das props para os handlers de evento (que não enxergam o state).
  const atualRef = useRef({});

  const soltarDepois = () => setTimeout(() => { veioDeRotaRef.current = false; }, 0);
  const rotaSeguraDe = (user) => pathRotaSegura(abaInicialDoUsuario(user));
  const pathDaTela = () => {
    const a = atualRef.current;
    return rotaDoEstado(a.activeTab ?? "tablet", a.adminSection ?? "dashboard", a.cozinhaSetorInicial ?? null, a.opmobileTab ?? "central", a.relatorioSub ?? "geral");
  };

  // Efeito 1: rota inicial / F5. Roda uma única vez, depois de autenticar e de hidratar a empresa.
  useEffect(() => {
    const prontoParaRotear = Boolean(currentUser) && lojaContextoHydrated;
    if (!prontoParaRotear || rotaInicialRef.current) {
      return;
    }
    rotaInicialRef.current = true;
    limparRedirectPosLogin();
    const caminhoNaEntrada = window.location.pathname;
    const buscaNaEntrada = window.location.search;
    if (caminhoNaEntrada === '/login') {
      return;
    }
    if (caminhoNaEntrada === '/') {
      const destino = rotaSeguraDe(currentUser);
      veioDeRotaRef.current = true;
      aplicarEscritaHistorico(window.history, decidirCorrecaoUrlAposRota({ pathSolicitado: '/', pathEfetivo: destino }));
      const { pathname: p, search: s } = parseRota(destino);
      aplicarRota(p, s, currentUser);
      soltarDepois();
      return;
    }
    if (/^\/(admin|app|operacional)(\/|$)/.test(caminhoNaEntrada)) {
      veioDeRotaRef.current = true;
      const retornoDaRota = aplicarRota(caminhoNaEntrada, buscaNaEntrada, currentUser) || {};
      const pathPedido = caminhoNaEntrada + buscaNaEntrada;
      const desfecho = resolverResultadoAplicarRota({
        resultado: retornoDaRota,
        pathSolicitado: pathPedido,
        pathAtualEfetivo: null,
        rotaSegura: rotaSeguraDe(currentUser),
      });
      if (desfecho.aplicarRotaSegura) {
        irParaFallbackSeguro(currentUser);
      }
      const correcao = decidirCorrecaoUrlAposRota({
        pathSolicitado: pathPedido,
        pathEfetivo: desfecho.path,
      });
      aplicarEscritaHistorico(window.history, correcao);
      soltarDepois();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, lojaContextoHydrated]);

  // Efeito 2: espelha a tela atual na URL.
  useEffect(() => {
    if (!currentUser) {
      return;
    }
    const veioDePopstate = veioDeRotaRef.current;
    if (veioDePopstate) {
      veioDeRotaRef.current = false;
    }
    const ehPrimeiraSincronizacao = primeiraSyncRef.current;
    if (ehPrimeiraSincronizacao) {
      primeiraSyncRef.current = false;
    }
    const pathNovo = rotaDoEstado(activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub);
    const pathAtual = window.location.pathname + window.location.search;
    const escrita = decidirEscritaHistorico({
      pathAtual,
      pathNovo,
      primeiraSync: ehPrimeiraSincronizacao,
      veioDePopstate,
    });
    aplicarEscritaHistorico(window.history, escrita);
  }, [currentUser, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub]);

  // Efeito 3: refs com os valores atuais (roda a cada render).
  useEffect(() => {
    aplicarRotaRef.current = aplicarRota;
    fallbackRef.current = irParaFallbackSeguro;
    atualRef.current = { currentUser, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub };
  });

  // Efeito 4: botão voltar/avançar do navegador (popstate).
  useEffect(() => {
    const aoVoltar = async () => {
      const user = atualRef.current.currentUser;
      const caminhoAtual = window.location.pathname;
      const buscaAtual = window.location.search;
      const rotaSegura = rotaSeguraDe(user);
      if (!user || user.active === false) {
        forcarUrlLogin();
        return;
      }
      veioDeRotaRef.current = true;
      try {
        executarPopstate({
          historyApi: window.history,
          pathname: caminhoAtual,
          search: buscaAtual,
          autenticado: true,
          rotaSegura,
          pathAtualEfetivo: pathDaTela(),
          aplicarRota: (caminho, busca) => aplicarRotaRef.current(caminho, busca, user),
          aplicarRotaSegura: () => fallbackRef.current(user),
        });
      } finally {
        soltarDepois();
      }
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Efeito 5: navegação interna (o sino de notificações dispara o evento).
  useEffect(() => {
    const aoNavegar = (evento) => {
      const user = atualRef.current.currentUser;
      if (!user || user.active === false) {
        return;
      }
      const rota = validarRotaNavegacaoInterna(evento?.detail?.rota);
      if (!rota) {
        return;
      }
      veioDeRotaRef.current = true;
      try {
        processarNavegacaoInterna({
          rotaBruta: rota,
          historyApi: window.history,
          pathAtual: window.location.pathname + window.location.search,
          pathAtualEfetivo: pathDaTela(),
          rotaSegura: rotaSeguraDe(user),
          aplicarRota: (caminho, busca) => aplicarRotaRef.current(caminho, busca, user),
          aplicarRotaSegura: () => fallbackRef.current(user),
        });
      } finally {
        soltarDepois();
      }
    };
    window.addEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);
    return () => window.removeEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // As refs de usuário e flags iniciais que o App também lê.
  const currentUserRef = {
    get current() { return atualRef.current.currentUser ?? null; },
  };
  return { currentUserRef, primeiraSyncRef, rotaInicialRef };
}

// ── Gerador de roteiros ─────────────────────────────────────────────────
function criarSorteador(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6D2B79F5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const URLS = [
  "/", "/login", "/admin/dashboard", "/admin/mesas", "/admin/relatorios/vendas", "/admin/cozinha?setorId=3",
  "/app/caixa", "/app/tablet", "/app/painel", "/operacional", "/operacional/bar", "/app", "/admin/x",
  "/qualquer", "/admin/atualizar-producao", "/app/caixa?z=1",
];
const ABAS = ["admin", "kitchen", "panel", "cashier", "tablet", "opmobile", "blocked"];
const SECOES = ["dashboard", "mesas", "relatorios"];
const SUBS = ["geral", "vendas"];
const OPS = ["central", "bar"];
const SETORES = [null, 3];
const USUARIOS = [
  null,
  { id: 1, active: true, accessIds: ["admin"] },
  { id: 2, active: true, accessIds: ["cashier"] },
  { id: 3, active: false, accessIds: ["admin"] },
  { id: 4, active: true, accessIds: ["op_bar"] },
  { id: 5, active: true, accessIds: [] },
];
const DETALHES_DE_NAVEGACAO = (sortear) => [
  { rota: sortear(URLS) }, { rota: "https://evil.com/x" }, { rota: "//x" }, {}, null, { rota: 5 }, { rota: "/admin/mesas?a=b" },
];

function gerarRoteiro(sorteio) {
  const sortear = (lista) => lista[Math.floor(sorteio() * lista.length)];
  const inicial = {
    url: sortear(URLS), user: sortear(USUARIOS), hydrated: sorteio() < 0.7,
    tab: sortear(ABAS), sec: sortear(SECOES), setor: sortear(SETORES), op: sortear(OPS), sub: sortear(SUBS),
  };
  const passos = [];
  const quantidade = 2 + Math.floor(sorteio() * 6);
  for (let i = 0; i < quantidade; i++) {
    const faixa = sorteio();
    if (faixa < 0.3) {
      passos.push({ t: "props", p: { tab: sortear(ABAS), sec: sortear(SECOES), sub: sortear(SUBS), op: sortear(OPS), setor: sortear(SETORES) } });
    } else if (faixa < 0.45) {
      passos.push({ t: "props", p: { user: sortear(USUARIOS), hydrated: sorteio() < 0.8 } });
    } else if (faixa < 0.7) {
      passos.push({ t: "pop", url: sortear(URLS) });
    } else if (faixa < 0.9) {
      passos.push({ t: "nav", detail: sortear(DETALHES_DE_NAVEGACAO(sortear)) });
    } else {
      passos.push({ t: "tick" });
    }
  }
  return { inicial, passos };
}

/** Funções injetadas: registram tudo no diário e decidem por pathname. */
function criarFuncoesInjetadas(diario) {
  return {
    aplicarRota: (pathname, search, user) => {
      diario.push(["aplicarRota", pathname, search, user?.id ?? null]);
      if (pathname.startsWith("/admin/x") || pathname === "/app") return { aceita: false, path: "/admin/dashboard" };
      if (pathname === "/qualquer") return { aceita: false, path: null, manterTela: true };
      if (pathname === "/admin/atualizar-producao") return undefined;
      return { aceita: true, path: pathname + search };
    },
    irParaFallbackSeguro: (user) => {
      diario.push(["fallback", user?.id ?? null]);
      return "/admin/dashboard";
    },
    abaInicialDoUsuario: (user) => {
      if (!user || !user.active) return "blocked";
      if (user.accessIds.includes("admin")) return "admin";
      if (user.accessIds.includes("cashier")) return "cashier";
      return user.accessIds.some((id) => id.startsWith("op_")) ? "opmobile" : "blocked";
    },
    limparRedirectPosLogin: () => diario.push(["limparRedirect"]),
    forcarUrlLogin: () => diario.push(["forcarUrlLogin"]),
  };
}

function propsDoRoteiroInicial({ inicial }, funcoes) {
  return {
    currentUser: inicial.user, lojaContextoHydrated: inicial.hydrated,
    activeTab: inicial.tab, adminSection: inicial.sec, cozinhaSetorInicial: inicial.setor,
    opmobileTab: inicial.op, relatorioSub: inicial.sub, ...funcoes,
  };
}

/** Executa um roteiro com o hook dado e devolve o diário de bordo. */
async function executarRoteiro(useHook, roteiro) {
  const diario = [];
  const funcoes = criarFuncoesInjetadas(diario);
  const originais = {
    replace: window.history.replaceState.bind(window.history),
    push: window.history.pushState.bind(window.history),
  };
  window.history.replaceState = (estado, titulo, url) => { diario.push(["replaceState", url]); originais.replace(estado, titulo, url); };
  window.history.pushState = (estado, titulo, url) => { diario.push(["pushState", url]); originais.push(estado, titulo, url); };
  originais.replace(null, "", roteiro.inicial.url);

  let props = propsDoRoteiroInicial(roteiro, funcoes);
  const capturado = {};
  function Sonda(p) {
    const refs = useHook(p);
    useEffect(() => { capturado.refs = refs; });
    return null;
  }
  const container = document.createElement("div");
  document.body.appendChild(container);
  const raiz = createRoot(container);
  const renderizar = async (extra = {}) => {
    props = { ...props, ...extra };
    await act(async () => { raiz.render(<Sonda {...props} />); });
  };
  const avancarRelogio = () => act(async () => { vi.advanceTimersByTime(5); });

  await renderizar();
  for (const passo of roteiro.passos) {
    if (passo.t === "props") {
      const mudanca = {};
      if ("tab" in passo.p) {
        Object.assign(mudanca, {
          activeTab: passo.p.tab, adminSection: passo.p.sec, relatorioSub: passo.p.sub,
          opmobileTab: passo.p.op, cozinhaSetorInicial: passo.p.setor,
        });
      }
      if ("user" in passo.p) Object.assign(mudanca, { currentUser: passo.p.user, lojaContextoHydrated: passo.p.hydrated });
      await renderizar(mudanca);
    } else if (passo.t === "pop") {
      originais.replace(null, "", passo.url);
      await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
    } else if (passo.t === "nav") {
      await act(async () => { window.dispatchEvent(new CustomEvent(EVENTO_NAVEGAR_INTERNA, { detail: passo.detail })); });
    } else {
      await avancarRelogio();
    }
    diario.push(["url", window.location.pathname + window.location.search]);
  }
  await avancarRelogio();
  const { currentUserRef, primeiraSyncRef, rotaInicialRef } = capturado.refs;
  diario.push(["refs", currentUserRef.current?.id ?? null, primeiraSyncRef.current, rotaInicialRef.current]);

  await act(async () => { raiz.unmount(); });
  container.remove();
  window.history.replaceState = originais.replace;
  window.history.pushState = originais.push;
  return diario;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useRotasDoApp contra os efeitos originais do App", () => {
  it("gera o mesmo diário de histórico e chamadas em 400 roteiros sorteados", async () => {
    const sorteio = criarSorteador(2024);
    let roteirosComEscrita = 0;
    let roteirosComAplicarRota = 0;

    for (let n = 0; n < 400; n++) {
      const roteiro = gerarRoteiro(sorteio);
      const esperado = await executarRoteiro(useRotasReferencia, roteiro);
      const obtido = await executarRoteiro(useRotasDoApp, roteiro);
      expect(obtido, JSON.stringify(roteiro)).toEqual(esperado);
      if (esperado.some(([tipo]) => tipo === "replaceState" || tipo === "pushState")) roteirosComEscrita++;
      if (esperado.some(([tipo]) => tipo === "aplicarRota")) roteirosComAplicarRota++;
    }

    // Sanidade: o sorteio precisa ter exercitado escrita no histórico e rotas aplicadas.
    expect(roteirosComEscrita).toBeGreaterThan(100);
    expect(roteirosComAplicarRota).toBeGreaterThan(100);
  }, 120000);

  it("deep-link autenticado com empresa hidratada limpa o redirect legado e aplica a rota da URL", async () => {
    const roteiro = {
      inicial: { url: "/admin/mesas", user: USUARIOS[1], hydrated: true, tab: "tablet", sec: "dashboard", setor: null, op: "central", sub: "geral" },
      passos: [],
    };
    const diario = await executarRoteiro(useRotasDoApp, roteiro);
    expect(diario).toContainEqual(["limparRedirect"]);
    expect(diario).toContainEqual(["aplicarRota", "/admin/mesas", "", 1]);
  });

  it("popstate sem usuário só força a URL de login", async () => {
    const roteiro = {
      inicial: { url: "/admin/mesas", user: null, hydrated: true, tab: "tablet", sec: "dashboard", setor: null, op: "central", sub: "geral" },
      passos: [{ t: "pop", url: "/admin/dashboard" }],
    };
    const diario = await executarRoteiro(useRotasDoApp, roteiro);
    expect(diario).toContainEqual(["forcarUrlLogin"]);
    expect(diario.some(([tipo]) => tipo === "aplicarRota")).toBe(false);
  });
});
