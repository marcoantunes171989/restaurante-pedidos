/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_SESSION_KEY } from "./accessControl/constants.js";

const estado = vi.hoisted(() => ({ consultas: [], responder: () => ({ data: [], error: null }), aoInserir: null }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => {
    const canal = { on: (_t, _f, aviso) => { estado.aoInserir = aviso; return canal; }, subscribe: () => canal };
    return {
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      functions: { invoke: async () => ({ data: { ok: true }, error: null }) },
      channel: () => canal, removeChannel: () => {},
      from: (tabela) => {
        const q = { tabela, passos: [] };
        estado.consultas.push(q);
        const cadeia = new Proxy({}, { get: (_o, nome) => nome === "then"
          ? (ok, falha) => Promise.resolve(estado.responder(q)).then(ok, falha)
          : (...args) => { q.passos.push([nome, ...args]); return cadeia; } });
        return cadeia;
      },
    };
  },
}));

const linha = (id) => ({ id, loja_id: 9, acao: "x", criado_em: new Date(1767225600000 + id * 1000).toISOString() });
const passo = (q, nome) => q.passos.find(([n]) => n === nome);

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers();
  vi.stubEnv("VITE_SUPABASE_URL", "https://teste.supabase.co"); vi.stubEnv("VITE_SUPABASE_ANON_KEY", "chave-de-teste");
  estado.consultas = []; sessionStorage.setItem(ACCESS_SESSION_KEY, "sessao-a");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); sessionStorage.clear(); });

describe("auditoria ao vivo", () => {
  const abrir = async () => {
    const m = await import("./supabase.js");
    estado.responder = () => ({ data: [linha(101), linha(100)], error: null });
    let lista = await m.fetchAuditoria(null);
    m.escutarAuditoria((v) => { lista = typeof v === "function" ? v(lista) : v; });
    estado.consultas = [];
    return { ler: () => lista, avisar: async () => { estado.aoInserir(); await vi.advanceTimersByTimeAsync(1000); } };
  };
  it("registro novo baixa só o que falta e entra no topo, sem repetir", async () => {
    const tela = await abrir();
    estado.responder = () => ({ data: [linha(102), linha(101)], error: null });
    await tela.avisar();
    expect(estado.consultas).toHaveLength(1);
    expect(passo(estado.consultas[0], "gt")).toEqual(["gt", "id", 81]);
    expect(tela.ler().map((a) => a.id)).toEqual([102, 101, 100]);
  });
  it("falha na leitura mantém a lista", async () => {
    const tela = await abrir();
    estado.responder = () => ({ data: null, error: { message: "rede" } });
    await tela.avisar();
    expect(tela.ler().map((a) => a.id)).toEqual([101, 100]);
  });
  it("outra pessoa na mesma aba: relê tudo e descarta a lista anterior", async () => {
    const tela = await abrir();
    sessionStorage.setItem(ACCESS_SESSION_KEY, "sessao-b");
    estado.responder = () => ({ data: [linha(200)], error: null });
    await tela.avisar();
    expect(passo(estado.consultas[0], "gt")).toBeUndefined();
    expect(tela.ler().map((a) => a.id)).toEqual([200]);
  });
});

describe("alerta de espera do WhatsApp", () => {
  it("lê a configuração uma vez a cada 5 minutos e de novo depois de salvar", async () => {
    const { whatsappAutomaticoApi: api } = await import("./whatsappAutomatico.js");
    estado.responder = (q) => q.tabela === "tab_whatsapp_config" ? { data: { sla_resposta_min: 15, horario_ativo: false }, error: null } : { data: [], error: null };
    const lidas = () => estado.consultas.filter((q) => q.tabela === "tab_whatsapp_config").length;
    expect((await api.contarForaDaMeta(9)).sla).toBe(15);
    await api.contarForaDaMeta(9);
    expect(lidas()).toBe(2);
    expect(estado.consultas.filter((q) => q.tabela === "tab_whatsapp_conversa")).toHaveLength(2);
    await api.passivoSalvar(9, {});
    await api.contarForaDaMeta(9);
    expect(lidas()).toBe(4);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await api.contarForaDaMeta(9);
    expect(lidas()).toBe(6);
  });
});
