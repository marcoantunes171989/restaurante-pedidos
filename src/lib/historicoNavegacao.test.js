// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  aplicarEscritaHistorico,
  classificarPathname,
  decidirCorrecaoUrlAposRota,
  decidirEscritaHistorico,
  decidirHistoricoLogout,
  decidirNavegacaoNotificacao,
  decidirPopstate,
  ehRotaLogin,
  ehRotaProtegida,
  EVENTO_NAVEGAR_INTERNA,
  executarPopstate,
  pathRotaSegura,
  processarNavegacaoInterna,
  resolverResultadoAplicarRota,
  rotaDoEstado,
  solicitarNavegacaoInterna,
  validarRotaNavegacaoInterna,
} from "./historicoNavegacao.js";

// ── Código-fonte lido pelos testes estruturais ──────────────────────────────
const lerFonte = (caminho) => readFileSync(caminho, "utf8");
const appSource = lerFonte("src/App.jsx");
// Login/logout e a trava de URL de login moram nos módulos extraídos do App.
const loginSource = lerFonte("src/lib/appLogin.js");
const sessaoLoginSource = lerFonte("src/lib/appSessaoLogin.js");
// Efeitos de histórico (hook) e decisão de rota (appRota) também foram extraídos do App.
const hookRotas = lerFonte("src/hooks/useRotasDoApp.js");
const appRotaSource = lerFonte("src/lib/appRota.js");
const bellSource = lerFonte("src/components/NotificationBell.jsx");

const DASHBOARD = "/admin/dashboard";
const COZINHA = "/admin/cozinha";

// ── Ferramentas de cenário ──────────────────────────────────────────────────
/** Pilha compatível com history.pushState/replaceState, inspecionável além do jsdom. */
function criarPilha(pathInicial) {
  const entradas = [pathInicial];
  let posicao = 0;
  return {
    replaceState(_estado, _titulo, path) { entradas[posicao] = path; },
    pushState(_estado, _titulo, path) {
      entradas.splice(posicao + 1);
      entradas.push(path);
      posicao = entradas.length - 1;
    },
    back() { if (posicao > 0) posicao -= 1; },
    forward() { if (posicao < entradas.length - 1) posicao += 1; },
    get atual() { return entradas[posicao]; },
    get pathname() { return String(entradas[posicao] || "").split("?")[0]; },
    snapshot() { return { stack: [...entradas], idx: posicao, atual: entradas[posicao] }; },
  };
}

/** Decide a escrita no histórico (replace/push/noop) e a aplica na pilha. */
function escrever(pilha, pathAtual, pathNovo, { primeiraSync = false, veioDePopstate = false } = {}) {
  const decisao = decidirEscritaHistorico({ pathAtual, pathNovo, primeiraSync, veioDePopstate });
  aplicarEscritaHistorico(pilha, decisao);
  return decisao;
}

/** History falso que só anota as escritas. */
function criarEspiaoDeHistorico() {
  const historico = [];
  return {
    historico,
    replaceState(_estado, _titulo, path) { historico.push(["replace", path]); },
    pushState(_estado, _titulo, path) { historico.push(["push", path]); },
  };
}

/** Navegação a partir de um pathname, sempre autenticado e com rota segura = Dashboard (salvo override). */
function popstate(historyApi, pathname, extra = {}) {
  return executarPopstate({
    historyApi,
    pathname,
    autenticado: true,
    rotaSegura: DASHBOARD,
    ...extra,
  });
}

/** aplicarRota que aceita tudo, devolvendo o próprio path. */
const aceitarTudo = (path) => ({ aceita: true, path });
const aceita = (path, extra = {}) => () => ({ aceita: true, path, ...extra });
const nega = (path) => () => ({ aceita: false, path });

/** Mapa pathname -> resultado de aplicarRota (padrão: aceita o próprio path). */
function aplicarTela(mapa) {
  return (pathname, search = "") => {
    const chave = pathname + (search || "");
    if (typeof mapa === "function") return mapa(pathname, search);
    return mapa[chave] || mapa[pathname] || { aceita: true, path: chave };
  };
}

/** Espelha aplicarRota do App usando a classificarPathname real (sem React). */
function simularAplicarRota(pathname, search, tela) {
  const classe = classificarPathname(pathname);
  switch (classe.tipo) {
    case "admin_cozinha":
      if (tela.bloqueioPlano) {
        tela.tab = tela.temAdmin ? "admin" : "kitchen";
        return { aceita: true, path: COZINHA, bloqueadaPlano: true };
      }
      tela.tab = "kitchen";
      return { aceita: true, path: COZINHA };
    case "admin":
    case "admin_raiz": {
      const secao = classe.tipo === "admin_raiz" ? "dashboard" : classe.secao;
      tela.tab = "admin";
      tela.section = secao;
      return { aceita: true, path: `/admin/${secao}` };
    }
    case "operacional": {
      const sub = classe.sub || "central";
      tela.tab = "opmobile";
      tela.op = sub;
      return { aceita: true, path: sub === "central" ? "/operacional" : `/operacional/${sub}` };
    }
    case "app_raiz":
      tela.tab = "admin";
      tela.section = "dashboard";
      return { aceita: true, path: DASHBOARD };
    case "app":
      tela.tab = classe.seg;
      return { aceita: true, path: `/app/${classe.seg}` };
    default:
      return { aceita: false, path: null, manterTela: true };
  }
}

/** Executa `corpo` com um ouvinte do evento de navegação interna e devolve o que foi visto. */
function capturarNavegacoes(corpo, lerDetalhe = (e) => e.detail?.rota) {
  const visto = [];
  const ouvinte = (e) => visto.push(lerDetalhe(e));
  window.addEventListener(EVENTO_NAVEGAR_INTERNA, ouvinte);
  try {
    corpo();
  } finally {
    window.removeEventListener(EVENTO_NAVEGAR_INTERNA, ouvinte);
  }
  return visto;
}

/** Fonte entre dois marcadores (para inspecionar um handler/função específico). */
const trechoEntre = (fonte, inicio, fim) => fonte.slice(fonte.indexOf(inicio), fonte.indexOf(fim));

// ════════════════════════════════════════════════════════════════════════════
describe("REL-02D-AUTH-HISTORY-A: regressão do histórico (APIs de history + decisão do App)", () => {
  it("DEFEITO demonstrado: push após /login deixa /login atrás do Dashboard", () => {
    const pilha = criarPilha("/login");
    aplicarEscritaHistorico(pilha, { metodo: "push", path: DASHBOARD });
    expect(pilha.snapshot().stack).toEqual(["/login", DASHBOARD]);
    pilha.back();
    expect(pilha.atual).toBe("/login");
  });

  it("login bem-sucedido substitui /login (replace) e não a deixa atrás do Dashboard", () => {
    const pilha = criarPilha("/login");
    const decisao = escrever(pilha, "/login", DASHBOARD, { primeiraSync: true });
    expect(decisao.metodo).toBe("replace");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
    expect(pilha.snapshot().stack).not.toContain("/login");
  });

  it("jsdom: replace após login não aumenta a pilha; push deixaria /login recuperável", () => {
    window.history.replaceState({ ppApp: true }, "", "/login");
    expect(window.location.pathname).toBe("/login");
    const tamanhoAntes = window.history.length;
    const correto = decidirEscritaHistorico({ pathAtual: "/login", pathNovo: DASHBOARD, primeiraSync: true });
    expect(correto.metodo).toBe("replace");
    aplicarEscritaHistorico(window.history, correto);
    expect(window.location.pathname).toBe(DASHBOARD);
    expect(window.history.length).toBe(tamanhoAntes);

    const seFossePush = decidirEscritaHistorico({ pathAtual: "/login", pathNovo: DASHBOARD, primeiraSync: false });
    expect(seFossePush.metodo).toBe("push");
  });

  it("Dashboard → Cozinha cria navegação normal (push); Voltar retorna ao Dashboard", () => {
    const pilha = criarPilha("/login");
    escrever(pilha, "/login", DASHBOARD, { primeiraSync: true });
    const decisao = escrever(pilha, DASHBOARD, COZINHA);
    expect(decisao.metodo).toBe("push");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
    pilha.back();
    expect(pilha.atual).toBe(DASHBOARD);
    const aoVoltar = decidirPopstate({ pathname: pilha.pathname, autenticado: true, rotaSegura: DASHBOARD });
    expect(aoVoltar.encerrarSessao).toBe(false);
    expect(aoVoltar.acao).toBe("aplicar_rota");
    expect(ehRotaLogin(pilha.pathname)).toBe(false);
  });

  it("Ctrl+F5 na Cozinha não empilha entrada extra; Voltar não cai em /login", () => {
    const pilha = criarPilha("/login");
    escrever(pilha, "/login", DASHBOARD, { primeiraSync: true });
    escrever(pilha, DASHBOARD, COZINHA);
    const antesDoF5 = pilha.snapshot();
    const f5 = escrever(pilha, COZINHA, COZINHA, { primeiraSync: true });
    expect(f5.metodo).toBe("noop");
    expect(pilha.snapshot().stack).toEqual(antesDoF5.stack);
    expect(pilha.atual).toBe(COZINHA);
    pilha.back();
    expect(pilha.atual).toBe(DASHBOARD);
    const aoVoltar = decidirPopstate({ pathname: pilha.pathname, autenticado: true, rotaSegura: DASHBOARD });
    expect(aoVoltar.encerrarSessao).toBe(false);
    expect(aoVoltar.acao).toBe("aplicar_rota");
  });

  it("Avançar depois de Voltar pode retornar à Cozinha sem loop", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    pilha.back();
    expect(pilha.atual).toBe(DASHBOARD);
    pilha.forward();
    expect(pilha.atual).toBe(COZINHA);
    const aoAvancar = decidirPopstate({ pathname: pilha.pathname, search: "", autenticado: true, rotaSegura: DASHBOARD });
    expect(aoAvancar.metodo).toBe("noop");
    expect(aoAvancar.acao).toBe("aplicar_rota");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
  });

  it("popstate autenticado em /login NÃO encerra sessão e substitui pela rota segura", () => {
    window.history.replaceState({ ppApp: true }, "", "/login");
    const decisao = decidirPopstate({ pathname: "/login", autenticado: true, rotaSegura: DASHBOARD });
    expect(decisao.encerrarSessao).toBe(false);
    expect(decisao.acao).toBe("restaurar_rota_segura");
    expect(decisao.metodo).toBe("replace");
    const tamanhoAntes = window.history.length;
    aplicarEscritaHistorico(window.history, decisao);
    expect(window.location.pathname).toBe(DASHBOARD);
    expect(window.history.length).toBe(tamanhoAntes);
  });

  it("popstate não autenticado em rota protegida substitui por /login sem reabrir sessão", () => {
    const pilha = criarPilha(COZINHA);
    const decisao = decidirPopstate({ pathname: COZINHA, autenticado: false, rotaSegura: DASHBOARD });
    expect(decisao.acao).toBe("forcar_login");
    expect(decisao.encerrarSessao).toBe(false);
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.atual).toBe("/login");
    expect(pilha.snapshot().stack).toEqual(["/login"]);
  });

  it("logout substitui a rota protegida por /login; Voltar autenticado-falso não reabre painel", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    const logout = decidirHistoricoLogout(pilha.atual);
    expect(logout.metodo).toBe("replace");
    aplicarEscritaHistorico(pilha, logout);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, "/login"]);
    pilha.back();
    expect(pilha.atual).toBe(DASHBOARD);
    const aoVoltar = decidirPopstate({ pathname: pilha.pathname, autenticado: false, rotaSegura: DASHBOARD });
    aplicarEscritaHistorico(pilha, aoVoltar);
    expect(pilha.atual).toBe("/login");
  });

  it("usuário autenticado em /login: replace para rota autorizada, sem duplicar histórico", () => {
    const pilha = criarPilha("/login");
    const decisao = decidirPopstate({ pathname: "/login", autenticado: true, rotaSegura: pathRotaSegura("admin") });
    expect(decisao.path).toBe(DASHBOARD);
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.snapshot()).toEqual({ stack: [DASHBOARD], idx: 0, atual: DASHBOARD });
  });

  it("sessão inválida em /admin/cozinha vai para /login (não monta painel)", () => {
    window.history.replaceState({ ppApp: true }, "", COZINHA);
    aplicarEscritaHistorico(window.history, decidirHistoricoLogout(COZINHA));
    expect(window.location.pathname).toBe("/login");
    expect(ehRotaProtegida(window.location.pathname)).toBe(false);
  });

  it("rota segura respeita abaInicialDoUsuario (gestor/admin vs operacional)", () => {
    expect(pathRotaSegura("admin")).toBe(DASHBOARD);
    expect(pathRotaSegura("kitchen")).toBe(COZINHA);
    expect(pathRotaSegura("cashier")).toBe("/app/caixa");
    expect(pathRotaSegura("panel")).toBe("/app/painel");
    expect(pathRotaSegura("opmobile")).toBe("/operacional");
    expect(pathRotaSegura("tablet")).toBe("/app/tablet");
    expect(pathRotaSegura("blocked")).toBe("/login");
    const popGestor = decidirPopstate({ pathname: "/login", autenticado: true, rotaSegura: pathRotaSegura("cashier") });
    expect(popGestor.path).toBe("/app/caixa");
    expect(popGestor.path).not.toBe(DASHBOARD);
  });

  it("popstate repetido não faz push e não cresce a pilha", () => {
    const pilha = criarPilha("/login");
    for (let i = 0; i < 6; i += 1) {
      const decisao = decidirPopstate({ pathname: pilha.pathname, autenticado: true, rotaSegura: DASHBOARD });
      expect(decisao.metodo).not.toBe("push");
      expect(decisao.encerrarSessao).toBe(false);
      aplicarEscritaHistorico(pilha, decisao);
    }
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
  });

  it("rota pública fora de / e /login no Voltar não captura globalmente nem encerra sessão", () => {
    const decisao = decidirPopstate({ pathname: "/cardapio", autenticado: true, rotaSegura: DASHBOARD });
    expect(decisao.acao).toBe("ignorar");
    expect(decisao.encerrarSessao).toBe(false);
    expect(decisao.metodo).toBe("noop");
    expect(decisao.metodo).not.toBe("push");
  });

  it("deep-link / F5: URL já correta não gera replace+push duplicado", () => {
    expect(rotaDoEstado("kitchen")).toBe(COZINHA);
    const decisao = decidirEscritaHistorico({ pathAtual: COZINHA, pathNovo: rotaDoEstado("kitchen"), primeiraSync: true });
    expect(decisao.metodo).toBe("noop");
  });
});

describe("REL-02D-AUTH-HISTORY-A: wiring estrutural do App (não é prova isolada)", () => {
  it("App importa e chama a decisão pura de histórico", () => {
    const exigidos = [
      [sessaoLoginSource, 'from "./historicoNavegacao"'],
      [sessaoLoginSource, "decidirHistoricoLogout"],
      [appSource, "useRotasDoApp"],
      [appSource, "aplicarRotaDoApp"],
      [hookRotas, "decidirEscritaHistorico"],
      [hookRotas, "executarPopstate"],
      [hookRotas, "decidirCorrecaoUrlAposRota"],
      [hookRotas, "aplicarEscritaHistorico"],
      [hookRotas, "pathRotaSegura"],
      [hookRotas, "EVENTO_NAVEGAR_INTERNA"],
      [hookRotas, "validarRotaNavegacaoInterna"],
      [hookRotas, "processarNavegacaoInterna"],
      [appRotaSource, "classificarPathname"],
      [hookRotas, "resolverResultadoAplicarRota"],
    ];
    for (const [fonte, trecho] of exigidos) expect(fonte).toContain(trecho);
  });

  it("primeira sync autenticada não duplica a rota com replace+push", () => {
    expect(appSource).not.toMatch(
      /history\.replaceState\(\{\s*ppApp:\s*true\s*\},\s*""\s*,\s*novoPath\);\s*window\.history\.pushState/,
    );
  });

  it("popstate autenticado não chama logoutRef — sessão permanece", () => {
    const idxOnPop = hookRotas.indexOf("const aoVoltar = async () => {");
    const corpo = trechoEntre(hookRotas, "const aoVoltar = async () => {", 'window.addEventListener("popstate", aoVoltar);');
    expect(idxOnPop).toBeGreaterThan(-1);
    expect(corpo).not.toMatch(/await logoutRef\.current\(\)/);
    expect(corpo).toContain("executarPopstate");
    expect(corpo).toContain("abaInicialDoUsuario");
    expect(corpo).not.toMatch(/pushState/);
  });

  it("logout continua substituindo a rota protegida e limpando lojaContexto", () => {
    const corpo = trechoEntre(
      loginSource,
      "async function logout() {",
      "return { aplicarLogin, login, loginComSupabaseAuth, logout };",
    );
    for (const trecho of ["limparMarcadoresSessaoLocal()", "forcarUrlLogin()", "setLojaContexto(null)", "setCurrentUser(null)"]) {
      expect(corpo, trecho).toContain(trecho);
    }
  });

  it("sem currentUser o App monta LoginPage — KitchenView exige usuário", () => {
    expect(appSource).toContain("if (!currentUser)");
    expect(appSource).toContain("<LoginPage");
    expect(appSource).toContain('activeTab === "kitchen" && podeMontarPainelCozinha');
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("REL-02D-AUTH-HISTORY-C: URL, tela e sessão coerentes", () => {
  it("1-2. login substitui /login por Dashboard e não a deixa atrás", () => {
    const pilha = criarPilha("/login");
    const decisao = escrever(pilha, "/login", DASHBOARD, { primeiraSync: true });
    expect(decisao.metodo).toBe("replace");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
    expect(pilha.snapshot().stack).not.toContain("/login");
  });

  it("3. Dashboard → Cozinha faz push uma única vez", () => {
    const pilha = criarPilha(DASHBOARD);
    const decisao = escrever(pilha, DASHBOARD, COZINHA);
    expect(decisao.metodo).toBe("push");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
  });

  it("4. Ctrl+F5 em /admin/cozinha não duplica histórico", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    const antes = pilha.snapshot();
    expect(escrever(pilha, COZINHA, COZINHA, { primeiraSync: true }).metodo).toBe("noop");
    expect(pilha.snapshot().stack).toEqual(antes.stack);
  });

  it("5-6. Voltar da Cozinha abre Dashboard; Avançar retorna à Cozinha, sem logout", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    pilha.back();
    const voltar = popstate(pilha, pilha.pathname, { aplicarRota: aplicarTela({ [DASHBOARD]: aceita(DASHBOARD)() }) });
    expect(voltar.encerrarSessao).toBe(false);
    expect(pilha.atual).toBe(DASHBOARD);
    pilha.forward();
    const avancar = popstate(pilha, pilha.pathname, { aplicarRota: aplicarTela({ [COZINHA]: aceita(COZINHA)() }) });
    expect(avancar.encerrarSessao).toBe(false);
    expect(avancar.metodo).toBe("noop");
    expect(pilha.atual).toBe(COZINHA);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
  });

  it("7. popstate autenticado para /login corrige para rota segura", () => {
    const pilha = criarPilha("/login");
    const r = popstate(pilha, "/login", { aplicarRota: aplicarTela({ [DASHBOARD]: aceita(DASHBOARD)() }) });
    expect(r.acao).toBe("restaurar_rota_segura");
    expect(r.encerrarSessao).toBe(false);
    expect(r.metodo).toBe("replace");
    expect(r.metodo).not.toBe("push");
    expect(pilha.atual).toBe(DASHBOARD);
  });

  it("8-9. popstate autenticado para \"/\" corrige URL e estado; \"/\" não fica na barra", () => {
    const pilha = criarPilha("/");
    let tela = null;
    const r = popstate(pilha, "/", {
      aplicarRota: (p) => {
        tela = p;
        return aceitarTudo(p);
      },
    });
    expect(r.acao).toBe("restaurar_rota_segura");
    expect(r.encerrarSessao).toBe(false);
    expect(r.metodo).toBe("replace");
    expect(tela).toBe(DASHBOARD);
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
    expect(pilha.snapshot().stack).not.toContain("/");
  });

  it("\"/\" autenticado para perfil cozinha corrige para /admin/cozinha", () => {
    const pilha = criarPilha("/");
    const r = popstate(pilha, "/", { rotaSegura: pathRotaSegura("kitchen"), aplicarRota: aceitarTudo });
    expect(r.path).toBe(COZINHA);
    expect(pilha.atual).toBe(COZINHA);
  });

  it("10. rota protegida negada por permissão corrige URL por replace", () => {
    const pilha = criarPilha(COZINHA);
    const r = popstate(pilha, COZINHA, { aplicarRota: nega(DASHBOARD) });
    expect(r.acao).toBe("aplicar_rota");
    expect(r.correcao.metodo).toBe("replace");
    expect(r.correcao.metodo).not.toBe("push");
    expect(r.encerrarSessao).toBe(false);
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
  });

  it("11. rota bloqueada por plano mantém URL coerente com o estado bloqueado", () => {
    const pilha = criarPilha(COZINHA);
    const r = popstate(pilha, COZINHA, { aplicarRota: aceita(COZINHA, { bloqueadaPlano: true }) });
    expect(r.correcao.metodo).toBe("noop");
    expect(pilha.atual).toBe(COZINHA);
    const divergente = decidirCorrecaoUrlAposRota({ pathSolicitado: COZINHA, pathEfetivo: DASHBOARD });
    expect(divergente.metodo).toBe("replace");
  });

  it("12. NotificationBell com destino permitido mantém URL e tela iguais", () => {
    const pilha = criarPilha(DASHBOARD);
    const decisao = decidirNavegacaoNotificacao({
      rotaAtual: DASHBOARD, rotaDestino: COZINHA, destinoAceito: true, rotaSegura: DASHBOARD,
    });
    expect(decisao.metodo).toBe("push");
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.atual).toBe(COZINHA);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
  });

  it("13. NotificationBell com destino negado não deixa URL protegida na barra", () => {
    const pilha = criarPilha(DASHBOARD);
    const decisao = decidirNavegacaoNotificacao({
      rotaAtual: DASHBOARD, rotaDestino: COZINHA, destinoAceito: false, rotaSegura: DASHBOARD,
    });
    expect(decisao.metodo).toBe("noop");
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.snapshot().stack).not.toContain(COZINHA);
  });

  it("NotificationBell negada a partir da Cozinha vai ao fallback sem gravar o destino", () => {
    const pilha = criarPilha(COZINHA);
    const decisao = decidirNavegacaoNotificacao({
      rotaAtual: COZINHA, rotaDestino: "/app/caixa", destinoAceito: false, rotaSegura: DASHBOARD,
    });
    expect(decisao.metodo).toBe("push");
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.snapshot().stack).not.toContain("/app/caixa");
  });

  it("14. popstate não chama logout para usuário autenticado", () => {
    const r = popstate(criarPilha(DASHBOARD), DASHBOARD, { aplicarRota: aceita(DASHBOARD) });
    expect(r.encerrarSessao).toBe(false);
    expect(r.preservarSessao).toBe(true);
    const raiz = decidirPopstate({ pathname: "/", autenticado: true, rotaSegura: DASHBOARD });
    expect(raiz.encerrarSessao).toBe(false);
  });

  it("15-16. logout explícito vai a /login; Voltar autenticado-falso não reabre KitchenView", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    aplicarEscritaHistorico(pilha, decidirHistoricoLogout(pilha.atual));
    expect(pilha.atual).toBe("/login");
    pilha.back();
    executarPopstate({ historyApi: pilha, pathname: pilha.pathname, autenticado: false, rotaSegura: DASHBOARD });
    expect(pilha.atual).toBe("/login");
    expect(ehRotaProtegida(pilha.pathname)).toBe(false);
  });

  it("17. deep-link válido /admin/cozinha continua funcionando", () => {
    const escrita = decidirEscritaHistorico({ pathAtual: COZINHA, pathNovo: rotaDoEstado("kitchen"), primeiraSync: true });
    expect(escrita.metodo).toBe("noop");
    const r = popstate(criarPilha(COZINHA), COZINHA, { aplicarRota: aceita(COZINHA) });
    expect(r.acao).toBe("aplicar_rota");
    expect(r.correcao.metodo).toBe("noop");
  });

  it("18. deep-link inválido ou negado vai para rota segura com URL corrigida", () => {
    const pilha = criarPilha("/app/tablet");
    const r = popstate(pilha, "/app/tablet", { aplicarRota: nega(DASHBOARD) });
    expect(r.correcao.metodo).toBe("replace");
    expect(pilha.atual).toBe(DASHBOARD);
  });

  it("19. nenhum tratamento de popstate usa pushState", () => {
    const casos = [
      { pathname: "/", autenticado: true, rotaSegura: DASHBOARD },
      { pathname: "/login", autenticado: true, rotaSegura: "/app/caixa" },
      { pathname: COZINHA, autenticado: true, rotaSegura: DASHBOARD },
      { pathname: COZINHA, autenticado: false, rotaSegura: DASHBOARD },
      { pathname: "/cardapio", autenticado: true, rotaSegura: DASHBOARD },
    ];
    for (const caso of casos) expect(decidirPopstate(caso).metodo).not.toBe("push");

    const espiao = criarEspiaoDeHistorico();
    popstate(espiao, "/", { aplicarRota: aceita(DASHBOARD) });
    popstate(espiao, "/admin/relatorios", { aplicarRota: nega(DASHBOARD) });
    expect(espiao.historico.every(([metodo]) => metodo !== "push")).toBe(true);
  });

  it("20. nenhum fluxo cria loop de replace/popstate", () => {
    const pilha = criarPilha("/");
    for (let i = 0; i < 8; i += 1) {
      const r = popstate(pilha, pilha.pathname, { aplicarRota: aceitarTudo });
      expect(r.metodo).not.toBe("push");
      expect(r.encerrarSessao).toBe(false);
    }
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
  });

  it("21. rota inicial segura é correta para os perfis suportados", () => {
    expect(pathRotaSegura("admin")).toBe(DASHBOARD);
    expect(pathRotaSegura("kitchen")).toBe(COZINHA);
    expect(pathRotaSegura("cashier")).toBe("/app/caixa");
    expect(pathRotaSegura("panel")).toBe("/app/painel");
    expect(pathRotaSegura("opmobile")).toBe("/operacional");
    expect(pathRotaSegura("tablet")).toBe("/app/tablet");
    expect(pathRotaSegura("blocked")).toBe("/login");
    const r = popstate(criarPilha("/login"), "/login", { rotaSegura: pathRotaSegura("opmobile"), aplicarRota: aceitarTudo });
    expect(r.path).toBe("/operacional");
  });

  it("22. empresa Burger Station permanece no contrato de remount (título Cozinha)", () => {
    expect(lerFonte("src/app/CozinhaKds.jsx")).toContain("· {lojaInfo.nome}");
    expect(loginSource).toContain("hidratarLojaContextoPersistido(credOk, lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID })");
    expect(hookRotas).toContain("if (!currentUser || !lojaContextoHydrated || rotaInicialRef.current) return");
  });

  it("NotificationBell não dispara popstate sintético nem grava a rota crua", () => {
    expect(bellSource).toContain("solicitarNavegacaoInterna");
    expect(bellSource).not.toContain("PopStateEvent");
    expect(bellSource).not.toContain("pushState");
    expect(hookRotas).toContain("processarNavegacaoInterna");
    expect(hookRotas).toContain("validarRotaNavegacaoInterna");
  });

  it("solicitarNavegacaoInterna não escreve history — só dispara o evento do App", () => {
    const escritas = [];
    const originalPush = window.history.pushState.bind(window.history);
    const originalReplace = window.history.replaceState.bind(window.history);
    window.history.pushState = (...args) => { escritas.push(["push", ...args]); originalPush(...args); };
    window.history.replaceState = (...args) => { escritas.push(["replace", ...args]); originalReplace(...args); };
    try {
      const visto = capturarNavegacoes(() => solicitarNavegacaoInterna(COZINHA));
      expect(visto).toEqual([COZINHA]);
      expect(escritas).toEqual([]);
    } finally {
      window.history.pushState = originalPush;
      window.history.replaceState = originalReplace;
    }
  });

  it("correção após aplicarRota é replace quando diverge e noop quando coincide", () => {
    expect(decidirCorrecaoUrlAposRota({ pathSolicitado: COZINHA, pathEfetivo: DASHBOARD }))
      .toEqual({ metodo: "replace", path: DASHBOARD });
    expect(decidirCorrecaoUrlAposRota({ pathSolicitado: COZINHA, pathEfetivo: COZINHA }))
      .toEqual({ metodo: "noop" });
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("REL-02D-AUTH-HISTORY-E: validação, manterTela e URL=tela", () => {
  // Entradas que validarRotaNavegacaoInterna precisa recusar (null); `desconhecidas`
  // são paths que classificarPathname também precisa tratar como "desconhecida".
  const REJEITADAS = [
    ["1. string absoluta HTTPS", ["https://evil.example/", "https://evil.example/admin/cozinha"]],
    ["2. string absoluta HTTP", ["http://evil.example/", "http://evil.example/admin/dashboard"]],
    ["3. //evil.example", ["//evil.example/", "//evil.example/admin/cozinha"]],
    ["4. javascript:", ["javascript:alert(1)", "JAVASCRIPT:void(0)"]],
    ["5. data: e blob:", ["data:text/html,phishing", "blob:https://evil.example/x"]],
    ["6. sem / inicial", ["admin/cozinha", "admin/dashboard"]],
    ["7. string vazia", ["", "   "]],
    ["8. objeto/null/undefined", [null, undefined, { rota: COZINHA }, [COZINHA]]],
    ["9. / como navegação interna emitida", ["/"]],
    ["10. /login", ["/login"]],
    ["11. /cardapio", ["/cardapio", "/cardapio/loja-x"]],
    ["12. rota desconhecida", ["/nao-existe", "/admin/nao-existe", "/app/qualquer-coisa"]],
    [
      "13. segmento extra",
      ["/admin/dashboard/extra", "/operacional/pedidos/extra", "/admin/cozinha/invalido", "/app/caixa/extra"],
      ["/admin/dashboard/extra", "/operacional/pedidos/extra"],
    ],
    ["14. /admin//cozinha (não canonicaliza barra dupla)", ["/admin//cozinha"], ["/admin//cozinha"]],
  ];

  it.each(REJEITADAS)("%s é rejeitada", (_rotulo, entradas, desconhecidas = []) => {
    for (const entrada of entradas) expect(validarRotaNavegacaoInterna(entrada)).toBeNull();
    for (const path of desconhecidas) expect(classificarPathname(path).tipo).toBe("desconhecida");
  });

  // [entrada, saída esperada] — aceitas, com query permitida preservada ou removida.
  const ACEITAS = [
    ["15. rota autenticada conhecida", [
      ["/admin/dashboard", "/admin/dashboard"], ["/app/caixa", "/app/caixa"],
      ["/operacional", "/operacional"], ["  /admin/relatorios  ", "/admin/relatorios"],
    ]],
    ["17. destino real do NotificationBell", [
      ["/operacional/pedidos?destacar=pedido-1", "/operacional/pedidos?destacar=pedido-1"],
      ["/operacional/caixa?destacar=abc-uuid", "/operacional/caixa?destacar=abc-uuid"],
      ["/operacional", "/operacional"],
    ]],
    ["18. query permitida preservada e normalizada", [
      ["/admin/cozinha?setorId=4", "/admin/cozinha?setorId=4"],
      ["/operacional/pedidos?destacar=PED-1024", "/operacional/pedidos?destacar=PED-1024"],
    ]],
    ["19. query inesperada removida (pathname canônico permanece)", [
      ["/admin/dashboard?foo=bar", "/admin/dashboard"],
      ["/operacional/pedidos?destacar=ok&evil=1", "/operacional/pedidos?destacar=ok"],
      ["/admin/cozinha?setorId=4&foo=x", "/admin/cozinha?setorId=4"],
      ["/operacional/pedidos?destacar=../x", "/operacional/pedidos"],
    ]],
  ];

  it.each(ACEITAS)("%s", (_rotulo, pares) => {
    for (const [entrada, saida] of pares) expect(validarRotaNavegacaoInterna(entrada)).toBe(saida);
  });

  it("16. /admin/cozinha exata é aceita", () => {
    expect(validarRotaNavegacaoInterna(COZINHA)).toBe(COZINHA);
    expect(classificarPathname(COZINHA).tipo).toBe("admin_cozinha");
  });

  it("20. solicitarNavegacaoInterna não emite evento para rota inválida", () => {
    const visto = capturarNavegacoes(() => {
      expect(solicitarNavegacaoInterna("https://evil.example/")).toBeNull();
      expect(solicitarNavegacaoInterna("//evil.example/")).toBeNull();
      expect(solicitarNavegacaoInterna("/login")).toBeNull();
      expect(solicitarNavegacaoInterna("")).toBeNull();
      expect(solicitarNavegacaoInterna({ rota: COZINHA })).toBeNull();
    }, (e) => e.detail);
    expect(visto).toEqual([]);
  });

  it("21. solicitarNavegacaoInterna emite uma vez para rota válida", () => {
    const visto = capturarNavegacoes(() => {
      expect(solicitarNavegacaoInterna(COZINHA)).toBe(COZINHA);
    });
    expect(visto).toEqual([COZINHA]);
  });

  it("22-26. listener rejeita evento manual inválido: sem aplicarRota, sem history, sem mudar tela", () => {
    const aplicar = vi.fn(() => ({ aceita: true, path: DASHBOARD }));
    const aplicarSegura = vi.fn(() => DASHBOARD);
    const espiao = criarEspiaoDeHistorico();
    const tela = { tab: "kitchen" };
    const invalidos = [
      "https://evil.example/", "http://evil.example/", "//evil.example/", "javascript:alert(1)",
      { rota: COZINHA }, undefined, "/login", "/admin/dashboard/extra",
    ];
    for (const rotaBruta of invalidos) {
      const r = processarNavegacaoInterna({
        rotaBruta,
        historyApi: espiao,
        pathAtual: COZINHA,
        pathAtualEfetivo: COZINHA,
        rotaSegura: DASHBOARD,
        aplicarRota: aplicar,
        aplicarRotaSegura: aplicarSegura,
      });
      expect(r.aceito).toBe(false);
      expect(r.aplicarRotaChamada).toBe(false);
      expect(r.encerrarSessao).toBe(false);
    }
    expect(aplicar).not.toHaveBeenCalled();
    expect(aplicarSegura).not.toHaveBeenCalled();
    expect(espiao.historico).toEqual([]);
    expect(tela.tab).toBe("kitchen");
  });

  it("27-29. manterTela restaura o path da tela atual com replace, nunca push nem home silenciosa", () => {
    const tela = { tab: "kitchen" };
    const pilha = criarPilha("/admin/dashboard/extra");
    const aplicar = vi.fn(() => ({ aceita: false, path: null, manterTela: true }));
    const aplicarSegura = vi.fn(() => {
      tela.tab = "admin";
      return DASHBOARD;
    });
    const r = popstate(pilha, "/admin/dashboard/extra", {
      pathAtualEfetivo: COZINHA,
      aplicarRota: aplicar,
      aplicarRotaSegura: aplicarSegura,
    });
    expect(aplicar).toHaveBeenCalled();
    expect(aplicarSegura).not.toHaveBeenCalled();
    expect(r.resolvido.manterTela).toBe(true);
    expect(r.correcao.metodo).toBe("replace");
    expect(r.correcao.metodo).not.toBe("push");
    expect(r.encerrarSessao).toBe(false);
    expect(pilha.atual).toBe(COZINHA);
    expect(pilha.atual).not.toBe(DASHBOARD);
    expect(tela.tab).toBe("kitchen");
    expect(resolverResultadoAplicarRota({
      resultado: { aceita: false, path: null, manterTela: true },
      pathSolicitado: "/admin/foo",
      pathAtualEfetivo: COZINHA,
      rotaSegura: DASHBOARD,
    })).toMatchObject({ path: COZINHA, manterTela: true, aplicarRotaSegura: false });
  });

  it("30. popstate /app termina com URL e tela coerentes (Policy A: rota segura)", () => {
    const tela = { tab: "kitchen", section: "cozinha" };
    const pilha = criarPilha("/app");
    const r = popstate(pilha, "/app", {
      pathAtualEfetivo: COZINHA,
      aplicarRota: (p, s) => simularAplicarRota(p, s, tela),
    });
    expect(ehRotaProtegida("/app")).toBe(true);
    expect(classificarPathname("/app").tipo).toBe("app_raiz");
    expect(tela.tab).toBe("admin");
    expect(tela.section).toBe("dashboard");
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.atual).not.toBe("/app");
    expect(r.correcao.metodo).toBe("replace");
    expect(r.correcao.metodo).not.toBe("push");
    expect(r.encerrarSessao).toBe(false);
  });

  it("31. popstate /app/ termina com URL e tela coerentes", () => {
    const tela = { tab: "kitchen" };
    const pilha = criarPilha("/app/");
    const r = popstate(pilha, "/app/", {
      pathAtualEfetivo: COZINHA,
      aplicarRota: (p, s) => simularAplicarRota(p, s, tela),
    });
    expect(tela.tab).toBe("admin");
    expect(pilha.atual).toBe(DASHBOARD);
    expect(pilha.atual).not.toBe("/app/");
    expect(r.correcao.metodo).toBe("replace");
    expect(r.encerrarSessao).toBe(false);
  });

  it("32. rota negada conhecida termina com URL e tela coerentes", () => {
    const pilha = criarPilha("/app/tablet");
    const r = popstate(pilha, "/app/tablet", { pathAtualEfetivo: DASHBOARD, aplicarRota: nega(DASHBOARD) });
    expect(r.correcao.metodo).toBe("replace");
    expect(pilha.atual).toBe(DASHBOARD);
    expect(r.encerrarSessao).toBe(false);
  });

  it("33. bloqueio de plano em /admin/cozinha permanece coerente", () => {
    const tela = { tab: "admin", bloqueioPlano: true, temAdmin: true };
    const pilha = criarPilha(COZINHA);
    const r = popstate(pilha, COZINHA, {
      pathAtualEfetivo: DASHBOARD,
      aplicarRota: (p, s) => simularAplicarRota(p, s, tela),
    });
    expect(r.resultado.bloqueadaPlano).toBe(true);
    expect(r.correcao.metodo).toBe("noop");
    expect(pilha.atual).toBe(COZINHA);
    expect(tela.tab).toBe("admin");
  });

  it("34. admin_bloqueado não aceita segmento extra", () => {
    expect(classificarPathname("/admin/cozinha/invalido").tipo).toBe("desconhecida");
    const tela = { tab: "kitchen", bloqueioPlano: true, temAdmin: true };
    const pilha = criarPilha("/admin/cozinha/invalido");
    const r = popstate(pilha, "/admin/cozinha/invalido", {
      pathAtualEfetivo: COZINHA,
      aplicarRota: (p, s) => simularAplicarRota(p, s, tela),
    });
    expect(r.resultado.manterTela).toBe(true);
    expect(r.resultado.bloqueadaPlano).toBeUndefined();
    expect(tela.tab).toBe("kitchen");
    expect(pilha.atual).toBe(COZINHA);
    expect(r.correcao.metodo).toBe("replace");
  });

  it("35. NotificationBell inválido não navega", () => {
    const aplicar = vi.fn();
    const espiao = criarEspiaoDeHistorico();
    const visto = capturarNavegacoes(() => {
      expect(solicitarNavegacaoInterna("https://evil.example/admin")).toBeNull();
      expect(solicitarNavegacaoInterna("/cardapio")).toBeNull();
    });
    expect(visto).toEqual([]);
    const r = processarNavegacaoInterna({
      rotaBruta: "/admin/cozinha/invalido",
      historyApi: espiao,
      pathAtual: DASHBOARD,
      pathAtualEfetivo: DASHBOARD,
      rotaSegura: DASHBOARD,
      aplicarRota: aplicar,
    });
    expect(r.aceito).toBe(false);
    expect(aplicar).not.toHaveBeenCalled();
    expect(espiao.historico).toEqual([]);
    expect(bellSource).toContain("if (!notificacao?.rota) return");
  });

  it("36. NotificationBell permitido produz apenas um push", () => {
    const pilha = criarPilha(DASHBOARD);
    const aplicar = vi.fn(() => ({ aceita: true, path: COZINHA }));
    const r = processarNavegacaoInterna({
      rotaBruta: COZINHA,
      historyApi: pilha,
      pathAtual: DASHBOARD,
      pathAtualEfetivo: DASHBOARD,
      rotaSegura: DASHBOARD,
      aplicarRota: aplicar,
    });
    expect(aplicar).toHaveBeenCalledTimes(1);
    expect(r.metodo).toBe("push");
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
    expect(pilha.atual).toBe(COZINHA);
  });

  it("37. Voltar/Avançar Dashboard ↔ Cozinha continua funcionando", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    pilha.back();
    expect(pilha.atual).toBe(DASHBOARD);
    popstate(pilha, pilha.pathname, { aplicarRota: aceita(DASHBOARD) });
    pilha.forward();
    popstate(pilha, pilha.pathname, { aplicarRota: aceita(COZINHA) });
    expect(pilha.atual).toBe(COZINHA);
    expect(pilha.snapshot().stack).toEqual([DASHBOARD, COZINHA]);
  });

  it("38. Ctrl+F5 continua sem duplicar entrada", () => {
    const pilha = criarPilha(DASHBOARD);
    escrever(pilha, DASHBOARD, COZINHA);
    const antes = pilha.snapshot();
    expect(escrever(pilha, COZINHA, COZINHA, { primeiraSync: true }).metodo).toBe("noop");
    expect(pilha.snapshot().stack).toEqual(antes.stack);
  });

  it("39. login continua com replace", () => {
    const pilha = criarPilha("/login");
    const decisao = escrever(pilha, "/login", DASHBOARD, { primeiraSync: true });
    expect(decisao.metodo).toBe("replace");
    expect(pilha.snapshot().stack).not.toContain("/login");
  });

  it("40. logout continua com replace /login", () => {
    const pilha = criarPilha(COZINHA);
    const decisao = decidirHistoricoLogout(pilha.atual);
    expect(decisao.metodo).toBe("replace");
    expect(decisao.path).toBe("/login");
    aplicarEscritaHistorico(pilha, decisao);
    expect(pilha.atual).toBe("/login");
  });

  it("41. nenhum popstate usa push", () => {
    const espiao = criarEspiaoDeHistorico();
    const casos = ["/app", "/app/", "/admin/dashboard/extra", "/", "/login"]
      .map((pathname) => ({ pathname, autenticado: true, rotaSegura: DASHBOARD }));
    for (const caso of casos) {
      expect(decidirPopstate(caso).metodo).not.toBe("push");
      executarPopstate({
        historyApi: espiao,
        ...caso,
        pathAtualEfetivo: COZINHA,
        aplicarRota: (p, s) => simularAplicarRota(p, s, { tab: "kitchen" }),
      });
    }
    expect(espiao.historico.every(([metodo]) => metodo !== "push")).toBe(true);
  });

  it("42. nenhum caso chama logout por simples navegação", () => {
    const navegacao = processarNavegacaoInterna({
      rotaBruta: COZINHA,
      historyApi: criarEspiaoDeHistorico(),
      pathAtual: DASHBOARD,
      pathAtualEfetivo: DASHBOARD,
      rotaSegura: DASHBOARD,
      aplicarRota: aceita(COZINHA),
    });
    expect(navegacao.encerrarSessao).toBe(false);
    expect(popstate(criarPilha("/app"), "/app", { aplicarRota: aceita(DASHBOARD) }).encerrarSessao).toBe(false);
  });

  it("43. nenhuma correção cria loop", () => {
    const pilha = criarPilha("/app");
    const tela = { tab: "kitchen" };
    for (let i = 0; i < 6; i += 1) {
      const r = popstate(pilha, pilha.pathname, {
        pathAtualEfetivo: rotaDoEstado(tela.tab === "admin" ? "admin" : "kitchen"),
        aplicarRota: (p, s) => simularAplicarRota(p, s, tela),
      });
      expect(r.metodo).not.toBe("push");
      expect(r.encerrarSessao).toBe(false);
    }
    expect(pilha.snapshot().stack).toEqual([DASHBOARD]);
    expect(tela.tab).toBe("admin");
  });
});

// ════════════════════════════════════════════════════════════════════════════
describe("MICROGATE 02: /admin/relatorios/<sub>: classificação, canonicalização e histórico", () => {
  // Rotas canônicas de Relatórios: [subseção do estado, path canônico]; a raiz não tem sub.
  const SUBROTAS = [
    ["vendas", "vendas"],
    ["cupom", "cupom-mesa-comanda"],
    ["estoque", "estoque"],
    ["clientes", "clientes"],
    ["permanencia", "permanencia"],
    ["satisfacao", "satisfacao"],
  ];

  it("classifica as 7 rotas canônicas de Relatórios", () => {
    expect(classificarPathname("/admin/relatorios")).toEqual({ tipo: "admin", secao: "relatorios" });
    for (const [sub, segmento] of SUBROTAS) {
      expect(classificarPathname(`/admin/relatorios/${segmento}`)).toEqual({ tipo: "admin", secao: "relatorios", sub });
    }
  });

  it("rejeita /admin/relatorios/geral, subseções inválidas e segmentos extras", () => {
    const desconhecidas = [
      "/admin/relatorios/geral", "/admin/relatorios/invalido", "/admin/relatorios/vendas/extra",
      "/admin/dashboard/extra", "/admin/crm/qualquer", "/admin/relatorios/", "/admin/relatorios//",
      "/admin/relatorios/../dashboard",
    ];
    for (const path of desconhecidas) expect(classificarPathname(path).tipo, path).toBe("desconhecida");
  });

  it("validarRotaNavegacaoInterna aceita exatamente as 7 rotas canônicas de Relatórios", () => {
    const canonicas = ["/admin/relatorios", ...SUBROTAS.map(([, segmento]) => `/admin/relatorios/${segmento}`)];
    expect(canonicas).toHaveLength(7);
    for (const rota of canonicas) expect(validarRotaNavegacaoInterna(rota), rota).toBe(rota);
  });

  it("validarRotaNavegacaoInterna rejeita rotas não canônicas de Relatórios", () => {
    const rejeitadas = [
      "/admin/relatorios/geral", "/admin/relatorios/invalido", "/admin/relatorios/vendas/extra",
      "/admin/dashboard/extra", "/admin/crm/subrota", "/admin/relatorios//",
    ];
    for (const rota of rejeitadas) expect(validarRotaNavegacaoInterna(rota), rota).toBeNull();
  });

  it("query inesperada em subrota de Relatórios é removida (comportamento existente, sem nova política)", () => {
    expect(validarRotaNavegacaoInterna("/admin/relatorios/vendas?x=1")).toBe("/admin/relatorios/vendas");
  });

  it("deep-link de contrato: validarRotaNavegacaoInterna retorna exatamente /admin/relatorios/vendas", () => {
    expect(validarRotaNavegacaoInterna("/admin/relatorios/vendas")).toBe("/admin/relatorios/vendas");
  });

  it("rotaDoEstado cobre as 7 telas de Relatórios e faz fallback seguro para id inválido", () => {
    const rota = (sub) => rotaDoEstado("admin", "relatorios", null, null, sub);
    expect(rota(null)).toBe("/admin/relatorios");
    expect(rota("geral")).toBe("/admin/relatorios");
    for (const [sub, segmento] of SUBROTAS) expect(rota(sub)).toBe(`/admin/relatorios/${segmento}`);
    expect(rota("qualquer-coisa")).toBe("/admin/relatorios");
    expect(rota("qualquer-coisa")).not.toBe("/admin/relatorios/qualquer-coisa");
  });

  it("rotaDoEstado sem 5º argumento permanece retrocompatível (chamadas existentes do App)", () => {
    expect(rotaDoEstado("admin", "relatorios")).toBe("/admin/relatorios");
    expect(rotaDoEstado("admin", "dashboard")).toBe(DASHBOARD);
    expect(rotaDoEstado("kitchen", "dashboard", 4)).toBe("/admin/cozinha?setorId=4");
  });

  it("F5/histórico puro: mesma subrota de Relatórios em primeira sync é noop", () => {
    const decisao = decidirEscritaHistorico({
      pathAtual: "/admin/relatorios/vendas",
      pathNovo: "/admin/relatorios/vendas",
      primeiraSync: true,
    });
    expect(decisao.metodo).toBe("noop");
  });

  it("popstate em subrota válida de Relatórios: não encerra sessão, não faz push", () => {
    const pilha = criarPilha("/admin/relatorios/vendas");
    const r = popstate(pilha, "/admin/relatorios/vendas", { aplicarRota: aceita("/admin/relatorios/vendas") });
    expect(r.encerrarSessao).toBe(false);
    expect(r.preservarSessao).toBe(true);
    expect(r.acao).toBe("aplicar_rota");
    expect(r.correcao.metodo).not.toBe("push");
    expect(pilha.atual).toBe("/admin/relatorios/vendas");
  });

  it("pathnameCanonicoDaClasse (via validarRotaNavegacaoInterna) preserva admin+relatorios+sub", () => {
    expect(validarRotaNavegacaoInterna("  /admin/relatorios/permanencia  ")).toBe("/admin/relatorios/permanencia");
  });
});
