// @vitest-environment jsdom
//
// B15-A2 — UI administrativa de manutenção. Mocka ../../lib/supabase.js
// (sessão) e globalThis.fetch — nenhuma chamada de rede real.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const getSessionMock = vi.fn();
vi.mock("../../lib/supabase.js", () => ({
  supabase: { auth: { getSession: (...args) => getSessionMock(...args) } },
}));

const { default: MaintenanceAdmin } = await import("./MaintenanceAdmin.jsx");

const TOKEN = "token-de-teste-manutencao-abc";
const ID_RELEASE = "11111111-1111-4111-8111-111111111111";
const SHA_ALVO = "b".repeat(40);
const AGENDAMENTO_FUTURO = "2099-01-01T00:00:00.000Z";
const FASES_SOMENTE_LEITURA = [
  "NOTICE", "FENCING", "DRAINING", "QUIESCENT", "RELEASING",
  "SMOKE", "RECOVERING", "ABORTING", "FAILED", "CANCELED",
];

// ───────────── sessão e dados de exemplo ─────────────

const loginFeito = () => getSessionMock.mockResolvedValue({ data: { session: { access_token: TOKEN } } });
const loginAusente = () => getSessionMock.mockResolvedValue({ data: { session: null } });

function estadoAdmin(trocas = {}) {
  return {
    phase: "NORMAL",
    version: 3,
    epoch: 0,
    releaseId: null,
    targetSha: null,
    reason: null,
    noticeStartedAt: null,
    scheduledFor: null,
    fenceEffectiveAt: null,
    messagePublic: null,
    updatedAt: "2026-09-11T10:00:00.000Z",
    ...trocas,
  };
}

// Estado já vinculado a uma release (habilita o botão de aviso).
const estadoVinculado = (trocas = {}) => estadoAdmin({ releaseId: ID_RELEASE, targetSha: SHA_ALVO, ...trocas });

function releaseAtiva(trocas = {}) {
  return {
    releaseId: ID_RELEASE,
    status: "REQUESTED",
    targetSha: SHA_ALVO,
    baseSha: "a".repeat(40),
    requestedBy: { userId: null, email: "marco@example.com" },
    ...trocas,
  };
}

// ───────────── servidor falso ─────────────

const resposta = ({ status, body }) => ({ ok: status < 400, status, json: async () => body });
const metodoDe = (opcoes) => String(opcoes?.method || "GET").toUpperCase();
const caminhoDe = (url) => new URL(String(url), "http://localhost");

const ADMIN_PADRAO = { status: 200, body: { ok: true, state: estadoAdmin() } };
const RELEASE_PADRAO = { status: 200, body: { ok: true, action: "status", activeRelease: releaseAtiva() } };

// Instala um fetch que responde às três rotas da tela. `post` pode ser uma função
// que recebe o corpo enviado e devolve a resposta.
function instalarServidor({ admin = ADMIN_PADRAO, release = RELEASE_PADRAO, post } = {}) {
  const chamadas = [];
  globalThis.fetch = vi.fn((url, opcoes = {}) => {
    chamadas.push({ url: String(url), opts: opcoes });
    const { pathname } = caminhoDe(url);
    const metodo = metodoDe(opcoes);

    if (pathname === "/api/maintenance" && metodo === "GET") return Promise.resolve(resposta(admin));
    if (pathname === "/api/maintenance" && metodo === "POST") {
      const corpo = JSON.parse(opcoes.body || "{}");
      const definida = typeof post === "function" ? post(corpo) : post;
      return Promise.resolve(resposta(definida || { status: 200, body: { ok: true, action: corpo.action } }));
    }
    if (pathname === "/api/releases") return Promise.resolve(resposta(release));
    return Promise.resolve({ ok: false, status: 404, json: async () => ({ error: "not_found" }) });
  });
  globalThis.fetch.calls = chamadas;
  return globalThis.fetch;
}

// Respostas 409 do POST, usadas nos cenários de conflito.
const conflito = (error, action) => () => ({ status: 409, body: { ok: false, error, action } });

const chamadasPost = () => globalThis.fetch.calls.filter(
  ({ url, opts }) => caminhoDe(url).pathname === "/api/maintenance" && metodoDe(opts) === "POST",
);

const chamadasGetAdmin = () => globalThis.fetch.calls.filter(({ url, opts }) => {
  const endereco = caminhoDe(url);
  return endereco.pathname === "/api/maintenance"
    && metodoDe(opts) === "GET"
    && endereco.searchParams.get("scope") === "admin";
});

const corpoDoPost = (indice = 0) => JSON.parse(chamadasPost()[indice].opts.body);

// ───────────── interação com a tela ─────────────

const botao = (tela, texto) => [...tela.querySelectorAll("button")].find((b) => b.textContent.includes(texto));

function digitar(campo, valor) {
  const prototipo = campo.tagName === "TEXTAREA"
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototipo, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

let raiz;
let recipiente;

async function abrirTela() {
  recipiente = document.createElement("div");
  document.body.appendChild(recipiente);
  raiz = createRoot(recipiente);
  // PDB-I3-HML-PREVIEW-A2: estes testes cobrem o CONTRATO LEGADO de START/NOTICE,
  // então liberam a capability de escrita explicitamente (o padrão da prévia é
  // bloqueado — ver MaintenanceLegacyGuard.test.jsx).
  await act(async () => {
    raiz.render(<MaintenanceAdmin legacyCapabilities={{ canMutateLegacyMaintenance: true }} />);
  });
  // PDB-I3-FE2: a aba padrão é a Visão operacional (prévia, sem rede). O painel
  // ao vivo que estes testes cobrem vive na aba "Controle atual" e só consulta
  // a rede ao abrir.
  const abas = [...recipiente.querySelectorAll('[role="tab"]')];
  const abaAoVivo = abas.find((aba) => aba.textContent.includes("Controle atual"));
  await act(async () => {
    abaAoVivo.click();
  });
  return recipiente;
}

async function aguardar(rodadas = 4) {
  for (let i = 0; i < rodadas; i += 1) {
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0));
    });
  }
}

const clicar = (tela, texto) => act(async () => {
  botao(tela, texto).click();
});

// Abre a tela com os servidores falsos e espera o carregamento inicial.
async function abrirComServidor(opcoes) {
  loginFeito();
  instalarServidor(opcoes);
  const tela = await abrirTela();
  await aguardar();
  return tela;
}

// Fluxo START: abrir o painel e confirmar.
async function confirmarInicio(tela) {
  await clicar(tela, "Iniciar orquestração");
  await aguardar();
  await clicar(tela, "Confirmar início");
  await aguardar(8);
}

// Fluxo NOTICE: abrir, preencher mensagem e palavra de confirmação, confirmar.
async function confirmarAviso(tela) {
  await clicar(tela, "Iniciar aviso de manutenção");
  await aguardar();
  await act(async () => {
    digitar(tela.querySelector("textarea"), "Manutenção às 22h");
    const campoConfirmacao = [...tela.querySelectorAll("input")].find((campo) => campo.placeholder === "NOTICE");
    digitar(campoConfirmacao, "NOTICE");
  });
  await aguardar();
  await clicar(tela, "Confirmar aviso");
  await aguardar(8);
}

beforeEach(() => {
  getSessionMock.mockReset();
});

afterEach(() => {
  if (raiz) act(() => raiz.unmount());
  recipiente?.remove();
  raiz = null;
  recipiente = null;
  delete globalThis.fetch;
  vi.restoreAllMocks();
});

describe("tela de manutenção — sessão e token", () => {
  it("sem sessão: nenhum fetch e estado seguro", async () => {
    loginAusente();
    instalarServidor();
    const tela = await abrirTela();
    await aguardar();

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(tela.textContent).toContain("Sessão indisponível");
    expect(tela.textContent).not.toContain("undefined");
  });

  it("com sessão: o GET admin e o status da release usam o Bearer da sessão", async () => {
    await abrirComServidor();

    expect(globalThis.fetch.calls.length).toBeGreaterThan(0);
    for (const { opts } of globalThis.fetch.calls) {
      expect(opts.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    }
    expect(chamadasGetAdmin().length).toBeGreaterThan(0);
  });

  it("o token nunca aparece no HTML", async () => {
    const tela = await abrirComServidor();
    expect(tela.innerHTML).not.toContain(TOKEN);
  });
});

describe("tela de manutenção — carregamento e erro", () => {
  it("durante o carregamento inicial a página continua visível", async () => {
    loginFeito();
    let liberarResposta;
    globalThis.fetch = vi.fn(() => new Promise((resolver) => {
      liberarResposta = resolver;
    }));

    const tela = await abrirTela();
    await act(async () => {
      await Promise.resolve();
    });

    expect(tela.textContent).toContain("Manutenção");
    expect(tela.textContent).toMatch(/Carregando/i);

    liberarResposta?.(resposta({ status: 200, body: { ok: true, state: estadoAdmin() } }));
    await aguardar();
  });

  it("500 no GET admin mostra o erro sem repetir mutação", async () => {
    const tela = await abrirComServidor({
      admin: { status: 500, body: { error: "Erro no servidor." } },
    });

    expect(tela.textContent).toContain("Erro no servidor.");
    expect(chamadasPost()).toHaveLength(0);
  });
});

describe("tela de manutenção — START e NOTICE conforme o vínculo", () => {
  it("NORMAL sem vínculo: START visível, NOTICE oculto", async () => {
    const tela = await abrirComServidor();

    expect(botao(tela, "Iniciar orquestração")).toBeTruthy();
    expect(botao(tela, "Iniciar aviso de manutenção")).toBeFalsy();
  });

  it("NORMAL vinculado: NOTICE visível, START oculto", async () => {
    const tela = await abrirComServidor({
      admin: { status: 200, body: { ok: true, state: estadoVinculado() } },
    });

    expect(botao(tela, "Iniciar aviso de manutenção")).toBeTruthy();
    expect(botao(tela, "Iniciar orquestração")).toBeFalsy();
  });
});

describe("tela de manutenção — fases futuras são somente leitura", () => {
  it.each(FASES_SOMENTE_LEITURA)("%s: sem START/NOTICE e sem ações posteriores", async (fase) => {
    const agendadoPara = fase === "NOTICE" ? AGENDAMENTO_FUTURO : null;
    const tela = await abrirComServidor({
      admin: {
        status: 200,
        body: { ok: true, state: estadoVinculado({ phase: fase, scheduledFor: agendadoPara }) },
      },
    });

    expect(botao(tela, "Iniciar orquestração")).toBeFalsy();
    expect(botao(tela, "Iniciar aviso de manutenção")).toBeFalsy();
    const rotulos = [...tela.querySelectorAll("button")].map((b) => b.textContent).join(" ");
    expect(rotulos).not.toMatch(/fence|drain|quiesce|smoke|abort|reabrir|release_start/i);
    expect(tela.textContent).toContain("Somente visualização");
  });
});

describe("tela de manutenção — contagem regressiva", () => {
  const adminAgendado = {
    status: 200,
    body: { ok: true, state: estadoVinculado({ phase: "NOTICE", scheduledFor: AGENDAMENTO_FUTURO }) },
  };

  it("NOTICE com scheduledFor mostra a contagem no cliente", async () => {
    const tela = await abrirComServidor({ admin: adminAgendado });

    expect(tela.textContent).toMatch(/Agendado para/);
    expect(tela.textContent).toMatch(/Faltam|Atrasado/);
    expect(chamadasPost()).toHaveLength(0);
  });

  it("desmontar limpa o intervalo da contagem", async () => {
    loginFeito();
    const limpezas = vi.spyOn(window, "clearInterval");
    instalarServidor({ admin: adminAgendado });
    await abrirTela();
    await aguardar();

    const antes = limpezas.mock.calls.length;
    await act(async () => {
      raiz.unmount();
    });
    raiz = null;

    expect(limpezas.mock.calls.length).toBeGreaterThan(antes);
  });
});

describe("tela de manutenção — conflito recarrega o estado sem reenviar", () => {
  it("START com STATE_CONFLICT: mostra o erro, recarrega por GET e não reenvia", async () => {
    const tela = await abrirComServidor({ post: conflito("STATE_CONFLICT", "start") });
    const leiturasAntes = chamadasGetAdmin().length;

    await confirmarInicio(tela);

    expect(tela.textContent).toContain("O estado da manutenção mudou");
    expect(chamadasPost()).toHaveLength(1);
    expect(chamadasGetAdmin().length).toBeGreaterThan(leiturasAntes);
    expect(corpoDoPost().action).toBe("start");
  });

  it("START com ACTIVE_RELEASE_CONFLICT: mostra o erro e não reenvia", async () => {
    const tela = await abrirComServidor({ post: conflito("ACTIVE_RELEASE_CONFLICT", "start") });

    await confirmarInicio(tela);

    expect(tela.textContent).toContain("Já existe uma release vinculada");
    expect(chamadasPost()).toHaveLength(1);
  });

  it("NOTICE com VERSION_CONFLICT: mostra o erro, recarrega por GET e não reenvia", async () => {
    const tela = await abrirComServidor({
      admin: { status: 200, body: { ok: true, state: estadoVinculado() } },
      post: conflito("VERSION_CONFLICT", "notice"),
    });
    const leiturasAntes = chamadasGetAdmin().length;

    await confirmarAviso(tela);

    expect(tela.textContent).toContain("Os dados exibidos estão desatualizados");
    expect(chamadasPost()).toHaveLength(1);
    expect(chamadasGetAdmin().length).toBeGreaterThan(leiturasAntes);
    expect(corpoDoPost().action).toBe("notice");
    expect(corpoDoPost().expectedVersion).toBe(3);
  });

  it("NOTICE com STATE_CONFLICT: mostra o erro e não reenvia", async () => {
    const tela = await abrirComServidor({
      admin: { status: 200, body: { ok: true, state: estadoVinculado() } },
      post: conflito("STATE_CONFLICT", "notice"),
    });

    await confirmarAviso(tela);

    expect(tela.textContent).toContain("O estado da manutenção mudou");
    expect(chamadasPost()).toHaveLength(1);
  });

  it("falha de rede no START: avisa o usuário sem tentar de novo", async () => {
    loginFeito();
    const chamadas = [];
    globalThis.fetch = vi.fn((url, opcoes = {}) => {
      chamadas.push({ url: String(url), opts: opcoes });
      const { pathname } = caminhoDe(url);
      if (pathname === "/api/maintenance" && metodoDe(opcoes) === "POST") {
        return Promise.reject(new Error("network down"));
      }
      if (pathname === "/api/maintenance") {
        return Promise.resolve(resposta({ status: 200, body: { ok: true, state: estadoAdmin() } }));
      }
      return Promise.resolve(resposta(RELEASE_PADRAO));
    });
    globalThis.fetch.calls = chamadas;

    const tela = await abrirTela();
    await aguardar();
    await confirmarInicio(tela);

    expect(tela.textContent).toContain("Não foi possível concluir a ação agora.");
    expect(chamadasPost()).toHaveLength(1);
  });
});

describe("tela de manutenção — linha do tempo", () => {
  it("mostra as fases do ciclo, inclusive a fase atual", async () => {
    const tela = await abrirComServidor({
      admin: { status: 200, body: { ok: true, state: estadoVinculado({ phase: "DRAINING" }) } },
    });

    for (const texto of ["Fases do ciclo", "Drenagem", "Normal", "Aviso"]) {
      expect(tela.textContent).toContain(texto);
    }
  });
});
