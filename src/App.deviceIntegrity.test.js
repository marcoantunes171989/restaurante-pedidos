// @vitest-environment jsdom
//
// Integridade do dispositivo (tablet/mesa) e do ciclo de vida do logout.
//
// Parte pura (de verdade, em execução):
//  - erroExigeNovaSelecaoMesa decide se o heartbeat deve invalidar a mesa local
//    depois de um takeover (migration 125).
//
// Parte estrutural (leitura do texto-fonte, porque o efeito mora no componente
// gigante e não compensa montá-lo aqui):
//  - logout() é idempotente, trava o heartbeat antes de qualquer await, libera
//    a mesa ANTES de encerrar a sessão de acesso e o JWT (a RPC
//    app_dispositivo_registrar precisa dessas provas) e destrava em `finally`.
//  - sessaoDispositivoPronta (state) é quem bloqueia heartbeat e revogação em
//    /login; logoutEmAndamentoRef é apenas guarda de reentrância.
//  - popstate autenticado nunca chama logout nem faz pushState.
//  - a lógica de liberarMesaDispositivoNoLogout vive em lib/deviceLifecycle.js
//    e é testada em deviceLifecycle.test.js.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: () => Promise.resolve({ data: { ok: true }, error: null }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
    }),
    storage: { from: () => ({}) },
    channel: () => ({ on: () => ({ subscribe: () => {} }) }),
    removeChannel: () => {},
  }),
}));

const { erroExigeNovaSelecaoMesa } = await import("./App.jsx");

const lerFonte = (caminho) => readFileSync(caminho, "utf8");
const appSource = lerFonte("src/App.jsx");
// logout() mora em lib/appLogin.js (o App só o recebe da fábrica criarAcoesLogin).
const loginSource = lerFonte("src/lib/appLogin.js");
// Efeitos de histórico e decisão de rota foram extraídos do App.
const hookRotas = lerFonte("src/hooks/useRotasDoApp.js");
const appRotaSource = lerFonte("src/lib/appRota.js");

/** Fatia da fonte entre dois marcadores (o fim é procurado a partir do início). */
function fatiaEntre(fonte, inicio, fim) {
  const posInicio = fonte.indexOf(inicio);
  return fonte.slice(posInicio, fonte.indexOf(fim, posInicio));
}

/** Janela de `tamanho` caracteres a partir de um marcador. */
const janelaApos = (fonte, marcador, tamanho) => {
  const pos = fonte.indexOf(marcador);
  return { pos, texto: fonte.slice(pos, pos + tamanho) };
};

const HEARTBEAT_GUARD = "if (!dbReady || !currentUser?.id || !sessaoDispositivoPronta) return;";
const REPORTAR = "const reportar = () => {";
const HOOK_DE_SESSAO = "useUserSessionHeartbeat(currentUser, {";

describe("erroExigeNovaSelecaoMesa: heartbeat após takeover (migration 125)", () => {
  it.each([
    ["servidor recusa por mesa já tomada por outro dispositivo", "mesa_em_uso_outro_dispositivo"],
    ["sessão local não bate mais (device_session_mismatch)", "device_session_mismatch"],
  ])("exige nova seleção quando %s", (_rotulo, erro) => {
    expect(erroExigeNovaSelecaoMesa(erro)).toBe(true);
  });

  it("NÃO exige nova seleção para erros transitórios comuns (rede, timeout, etc.)", () => {
    for (const erro of ["Failed to fetch", "timeout", "", undefined]) {
      expect(erroExigeNovaSelecaoMesa(erro), String(erro)).toBe(false);
    }
  });
});

describe("logout(): ordem segura e trava do heartbeat (estrutural, Gate 8.29)", () => {
  const inicioLogout = loginSource.indexOf("async function logout() {");
  const fimLogout = loginSource.indexOf("return { aplicarLogin, login, loginComSupabaseAuth, logout };");
  const corpoLogout = loginSource.slice(inicioLogout, fimLogout);
  const posicao = (trecho) => corpoLogout.indexOf(trecho);

  it("função logout() existe e foi localizada para inspeção", () => {
    expect(inicioLogout).toBeGreaterThan(-1);
    expect(fimLogout).toBeGreaterThan(inicioLogout);
  });

  it("trava o heartbeat (logoutEmAndamentoRef) ANTES de liberar a mesa", () => {
    const trava = posicao("ctx.setLogoutEmAndamento(true)");
    expect(trava).toBeGreaterThan(-1);
    expect(posicao("liberarMesaDispositivoNoLogout(")).toBeGreaterThan(trava);
  });

  it("libera a mesa ANTES de encerrarSessaoAcesso() e de logoutSupabaseAuth()", () => {
    const liberarMesa = posicao("liberarMesaDispositivoNoLogout(");
    // "encerrarSessaoAcesso({" (com a chave) é a CHAMADA real: o comentário acima
    // cita "encerrarSessaoAcesso()" sem argumento e apareceria antes por engano.
    const encerrarSessao = posicao("encerrarSessaoAcesso({");
    const logoutAuth = posicao("await s.logoutSupabaseAuth()");
    expect(liberarMesa).toBeGreaterThan(-1);
    expect(encerrarSessao).toBeGreaterThan(liberarMesa);
    expect(logoutAuth).toBeGreaterThan(liberarMesa);
  });

  it("é idempotente: guard de reentrância (return antecipado) ANTES de travar o heartbeat", () => {
    const guarda = posicao("if (ctx.logoutEmAndamento()) return;");
    expect(guarda).toBeGreaterThan(-1);
    expect(posicao("ctx.setLogoutEmAndamento(true)")).toBeGreaterThan(guarda);
  });

  it("bloqueia sessaoDispositivoPronta logo após travar o guard de reentrância, ANTES de liberar a mesa (Gate 8.36.1)", () => {
    const trava = posicao("ctx.setLogoutEmAndamento(true)");
    const bloqueioDaSessao = posicao("setSessaoDispositivoPronta(false)");
    const liberarMesa = posicao("liberarMesaDispositivoNoLogout(");
    expect(bloqueioDaSessao).toBeGreaterThan(trava);
    expect(liberarMesa).toBeGreaterThan(bloqueioDaSessao);
  });

  it("VOLTA para false em finally, incondicionalmente: não é indicador permanente de sessão (Gate 8.36.1)", () => {
    const posFinally = corpoLogout.lastIndexOf("} finally {");
    expect(posFinally).toBeGreaterThan(-1);
    expect(corpoLogout.slice(posFinally)).toContain("ctx.setLogoutEmAndamento(false)");
    // O reset fica FORA do try (dentro do finally): roda mesmo se uma etapa lançar.
    const posTry = corpoLogout.indexOf("try {");
    expect(posTry).toBeGreaterThan(-1);
    expect(posFinally).toBeGreaterThan(posTry);
  });

  it("heartbeat (reportar) ignora o tick enquanto logoutEmAndamentoRef estiver ativo, sem usuário, ou sem sessão do dispositivo pronta", () => {
    const { pos, texto } = janelaApos(appSource, REPORTAR, 500);
    expect(pos).toBeGreaterThan(-1);
    expect(texto).toMatch(
      /if\s*\(\s*logoutEmAndamentoRef\.current\s*\|\|\s*!currentUserRef\.current\s*\|\|\s*!sessaoDispositivoProntaRef\.current\s*\)\s*return;/,
    );
  });

  it("o efeito de heartbeat de tab_dispositivos também exige sessaoDispositivoPronta no guard externo e nas deps", () => {
    const posEfeito = appSource.indexOf(HEARTBEAT_GUARD);
    expect(posEfeito).toBeGreaterThan(-1);
    const posDeps = appSource.indexOf("}, [dbReady, currentUser?.id, isSuperAdmin, lojaAtual, tableNumber, sessaoDispositivoPronta]);");
    expect(posDeps).toBeGreaterThan(posEfeito);
  });

  it("heartbeat não chama app_dispositivo_registrar para super admin sem loja selecionada (evita ERROR 'loja_obrigatoria' no Postgres)", () => {
    const posEfeito = appSource.indexOf(HEARTBEAT_GUARD);
    const posGuarda = appSource.indexOf("if (isSuperAdmin && lojaAtual == null) return;", posEfeito);
    const posReportar = appSource.indexOf(REPORTAR, posEfeito);
    expect(posGuarda).toBeGreaterThan(posEfeito);
    expect(posGuarda).toBeLessThan(posReportar);
  });
});

describe("useUserSessionHeartbeat: sessaoDispositivoPronta habilitada após novo login (Gate 8.36.1)", () => {
  const posHook = appSource.indexOf(HOOK_DE_SESSAO);
  const trechoDoHook = appSource.slice(posHook, appSource.indexOf("});", posHook));

  it("App.jsx passa shouldSuppressRevocation e onSessionStarted ao hook", () => {
    // Suprime a revogação remota nas DUAS condições: logout local em andamento OU sessão ainda não pronta.
    expect(trechoDoHook).toMatch(
      /shouldSuppressRevocation:\s*\(\)\s*=>\s*logoutEmAndamentoRef\.current\s*\|\|\s*!sessaoDispositivoPronta/,
    );
    // onSessionStarted só habilita sessaoDispositivoPronta; não mexe mais em logoutEmAndamentoRef.
    expect(trechoDoHook).toMatch(/onSessionStarted:\s*\(\)\s*=>\s*\{\s*setSessaoDispositivoPronta\(true\);?\s*\}/);
    expect(trechoDoHook).not.toMatch(/onSessionStarted:[\s\S]*?logoutEmAndamentoRef\.current\s*=\s*false/);
  });

  it("onSessionRevoked tem defesa em profundidade contra logout local em andamento", () => {
    // O hook recebe `revogarSessaoRemota`, declarada logo antes dele, que só desloga
    // se não houver outro logout em andamento.
    expect(trechoDoHook).toMatch(/onSessionRevoked:\s*revogarSessaoRemota\b/);
    const posFuncao = appSource.indexOf("const revogarSessaoRemota = () => {");
    expect(posFuncao).toBeGreaterThan(-1);
    expect(posFuncao).toBeLessThan(posHook);
    expect(appSource.slice(posFuncao, posHook)).toMatch(/if\s*\(\s*logoutEmAndamentoRef\.current\s*\)\s*return;/);
  });
});

describe("popstate autenticado não encerra sessão (REL-02D-AUTH-HISTORY-A; estrutural)", () => {
  const posOnPop = hookRotas.indexOf("const aoVoltar = async () => {");
  const corpoOnPop = hookRotas.slice(posOnPop, hookRotas.indexOf('window.addEventListener("popstate", aoVoltar);'));

  it("handler do popstate existe", () => {
    expect(posOnPop).toBeGreaterThan(-1);
  });

  it("não chama logoutRef no popstate; sessão autenticada executa decisão pura", () => {
    expect(corpoOnPop).not.toMatch(/await logoutRef\.current\(\)/);
    expect(corpoOnPop).toContain("executarPopstate");
    expect(corpoOnPop).toContain("forcarUrlLogin()");
    expect(corpoOnPop).not.toMatch(/pushState/);
  });
});

describe("definirMesaTablet: troca direta permanece atômica (estrutural, Gate 8.29)", () => {
  const { texto: trechoFuncao } = janelaApos(lerFonte("src/app/TabletCliente.jsx"), "const definirMesaTablet = async (numero)", 800);

  it("setTableNumber só ocorre DEPOIS do await registrarDispositivo (nunca antes)", () => {
    const posAwait = trechoFuncao.indexOf("await registrarDispositivo(");
    expect(posAwait).toBeGreaterThan(-1);
    expect(trechoFuncao.indexOf("setTableNumber(String(numero))")).toBeGreaterThan(posAwait);
  });

  it("troca é UMA única chamada a registrarDispositivo (sem mesa:null antes de registrar a nova)", () => {
    expect(trechoFuncao.match(/registrarDispositivo\(/g) || []).toHaveLength(1);
  });
});

describe("nenhuma escrita direta em tab_dispositivos (regressão, Gate 8.29)", () => {
  it("App.jsx não chama .from('tab_dispositivos')", () => {
    expect(appSource).not.toMatch(/\.from\(\s*['"]tab_dispositivos['"]\s*\)/);
  });
});

describe("REL-02D-AUTH-HISTORY-E: wiring do App (validação + manterTela)", () => {
  it("listener valida o payload e delega a processarNavegacaoInterna", () => {
    const posInicio = hookRotas.indexOf("const aoNavegar = (evento) => {");
    const corpo = hookRotas.slice(posInicio, hookRotas.indexOf("window.addEventListener(EVENTO_NAVEGAR_INTERNA, aoNavegar);"));
    expect(posInicio).toBeGreaterThan(-1);
    expect(corpo).toContain("validarRotaNavegacaoInterna");
    expect(corpo).toContain("processarNavegacaoInterna");
    expect(corpo).not.toMatch(/pushState/);
    expect(corpo).not.toMatch(/logoutRef/);
  });

  it("aplicarRota classifica pathname exato e mapeia /app para rota segura", () => {
    for (const trecho of [
      "classificarPathname",
      'case "app_raiz":',
      "irParaFallbackSeguroDoApp(user, ctx)",
      "ADMIN_COZINHA_NAV.rota",
      "manterTela: true",
    ]) {
      expect(appRotaSource, trecho).toContain(trecho);
    }
    // Os antigos "casamentos" por regex do App não podem ter voltado.
    expect(appRotaSource).not.toContain("adminMatch");
    expect(appRotaSource).not.toContain("appMatch");
  });

  it("popstate passa pathAtualEfetivo de rotaDoEstado e nunca faz push", () => {
    const corpo = fatiaEntre(hookRotas, "const aoVoltar = async () => {", 'window.addEventListener("popstate", aoVoltar);');
    expect(corpo).toContain("pathAtualEfetivo");
    expect(corpo).toContain("caminhoDaTelaAtual()");
    expect(hookRotas).toContain("rotaDoEstado");
    expect(corpo).toContain("aplicarRotaSegura");
    expect(corpo).not.toMatch(/pushState/);
  });
});

describe("heartbeat com aparelho de outra empresa (device_loja_conflito)", () => {
  it("guarda a loja do conflito e para de tentar nela (sem erro a cada 2 min)", () => {
    expect(appSource).toMatch(
      /if \(e\?\.message === "device_loja_conflito"\) \{ dispositivoConflitoRef\.current = lojaAtual; return; \}/,
    );
    const { texto } = janelaApos(appSource, REPORTAR, 800);
    expect(texto).toMatch(/if \(dispositivoConflitoRef\.current === lojaAtual\) return;/);
  });
});
