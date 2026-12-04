// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCESS_SESSION_KEY } from "./accessControl/constants.js";
import { criarSessaoEntreAbas, haJwtNoNavegador, lerSessaoDaAba } from "./sessaoEntreAbas.js";

// Barramento falso: cada aba tem seu objeto de canal; uma mensagem chega às
// OUTRAS abas (como o BroadcastChannel real), de forma assíncrona.
function criarBarramento() {
  const canais = new Set();
  return function novoCanal() {
    const ouvintes = new Set();
    const canal = {
      postMessage(data) {
        for (const outro of canais) if (outro !== canal) queueMicrotask(() => outro._entregar(data));
      },
      addEventListener: (_t, fn) => ouvintes.add(fn),
      removeEventListener: (_t, fn) => ouvintes.delete(fn),
      close: () => canais.delete(canal),
      _entregar: (data) => ouvintes.forEach((fn) => fn({ data })),
    };
    canais.add(canal);
    return canal;
  };
}

function criarStorage(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
}

const JWT = { "sb-projeto-auth-token": '{"access_token":"x"}' };
const abertas = [];
function abrirAba(novoCanal, { sessao = {}, local, tempoMs = 50 } = {}) {
  const s = criarStorage(sessao);
  const aba = criarSessaoEntreAbas({ canal: novoCanal(), sessao: s, local, tempoMs });
  abertas.push(aba);
  return { aba, sessao: s };
}
const LOGADA = { pp_sessao_ativa: "1", pp_sessao_email: "dono@loja.com", [ACCESS_SESSION_KEY]: "tok-123" };

afterEach(() => { abertas.splice(0).forEach((a) => a.fechar()); vi.useRealTimers(); });

describe("sessaoEntreAbas", () => {
  it("nova aba recebe a sessão de uma aba logada", async () => {
    const novoCanal = criarBarramento();
    const local = criarStorage(JWT);
    abrirAba(novoCanal, { sessao: LOGADA, local });
    const nova = abrirAba(novoCanal, { local });

    await expect(nova.aba.recuperarSessao()).resolves.toBe(true);
    expect(nova.sessao.getItem("pp_sessao_ativa")).toBe("1");
    expect(nova.sessao.getItem("pp_sessao_email")).toBe("dono@loja.com");
    expect(nova.sessao.getItem(ACCESS_SESSION_KEY)).toBe("tok-123");
  });

  it("sem outra aba logada: não há sessão (após o tempo de espera)", async () => {
    const novoCanal = criarBarramento();
    const local = criarStorage(JWT);
    abrirAba(novoCanal, { local }); // aba aberta, mas na tela de login
    const nova = abrirAba(novoCanal, { local, tempoMs: 30 });

    await expect(nova.aba.recuperarSessao()).resolves.toBe(false);
    expect(nova.sessao.getItem("pp_sessao_ativa")).toBeNull();
  });

  it("todas as abas fechadas: nenhuma resposta, pede login", async () => {
    const novoCanal = criarBarramento();
    const local = criarStorage(JWT);
    const antiga = abrirAba(novoCanal, { sessao: LOGADA, local });
    antiga.aba.fechar();
    const nova = abrirAba(novoCanal, { local, tempoMs: 30 });
    await expect(nova.aba.recuperarSessao()).resolves.toBe(false);
  });

  it("sem JWT no navegador nem pergunta (não atrasa a landing)", async () => {
    const novoCanal = criarBarramento();
    const espiao = novoCanal();
    const post = vi.spyOn(espiao, "postMessage");
    const sessao = criarStorage();
    const aba = criarSessaoEntreAbas({ canal: espiao, sessao, local: criarStorage(), tempoMs: 10_000 });
    abertas.push(aba);
    await expect(aba.recuperarSessao()).resolves.toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it("aba que já tem marcador (F5) não depende de outras abas", async () => {
    const novoCanal = criarBarramento();
    const { aba } = abrirAba(novoCanal, { sessao: LOGADA, local: criarStorage(JWT) });
    await expect(aba.recuperarSessao()).resolves.toBe(true);
  });

  it("sem BroadcastChannel: comportamento antigo (sem sessão)", async () => {
    const aba = criarSessaoEntreAbas({ canal: null, sessao: criarStorage(), local: criarStorage(JWT) });
    await expect(aba.recuperarSessao()).resolves.toBe(false);
  });

  it("logout numa aba propaga para as outras", async () => {
    const novoCanal = criarBarramento();
    const local = criarStorage(JWT);
    const a = abrirAba(novoCanal, { sessao: LOGADA, local });
    const b = abrirAba(novoCanal, { sessao: LOGADA, local });
    const c = abrirAba(novoCanal, { sessao: LOGADA, local });
    const aoSairB = vi.fn();
    b.aba.aoSairEmOutraAba(aoSairB);

    a.aba.avisarSaida();
    await new Promise((r) => setTimeout(r, 0));

    expect(lerSessaoDaAba(b.sessao)).toBeNull();
    expect(lerSessaoDaAba(c.sessao)).toBeNull();
    expect(aoSairB).toHaveBeenCalledTimes(1);
    // A aba que saiu não recebe o próprio aviso.
    expect(lerSessaoDaAba(a.sessao)).not.toBeNull();
  });

  it("ignora resposta malformada", async () => {
    const novoCanal = criarBarramento();
    const local = criarStorage(JWT);
    const intrusa = novoCanal();
    intrusa.addEventListener("message", ({ data }) => {
      if (data.tipo === "pedido") intrusa.postMessage({ tipo: "resposta", id: data.id, sessao: { email: 42 } });
    });
    const nova = abrirAba(novoCanal, { local, tempoMs: 30 });
    await expect(nova.aba.recuperarSessao()).resolves.toBe(false);
    expect(nova.sessao.getItem("pp_sessao_ativa")).toBeNull();
  });

  it("haJwtNoNavegador reconhece só a chave do supabase-js", () => {
    expect(haJwtNoNavegador(criarStorage(JWT))).toBe(true);
    expect(haJwtNoNavegador(criarStorage({ pp_tablet_mesa: "3" }))).toBe(false);
    expect(haJwtNoNavegador(null)).toBe(false);
  });
});
