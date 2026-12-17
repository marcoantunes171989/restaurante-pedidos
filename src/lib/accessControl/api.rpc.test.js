// @vitest-environment jsdom
// Caracterização: nomes, parâmetros e formato de retorno das chamadas do Controle de Acessos.
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const removeChannel = vi.fn();
const assinaturas = [];
const canal = {
  on: (tipo, filtro, cb) => { assinaturas.push({ tipo, filtro, cb }); return canal; },
  subscribe: () => canal,
};

vi.mock("../supabase.js", () => ({
  supabase: { rpc: (...a) => rpc(...a), channel: () => canal, removeChannel: (c) => removeChannel(c) },
}));

const api = await import("./api.js");
const CHAVE = "pp_access_session_token";

beforeEach(() => {
  rpc.mockReset();
  removeChannel.mockReset();
  assinaturas.length = 0;
  sessionStorage.clear();
  localStorage.setItem("pp_device_id", "dev-1");
});

const ok = (data) => rpc.mockResolvedValue({ data, error: null });

describe("listagens", () => {
  it("sessões: parâmetros padrão, mapeamento e total", async () => {
    ok([{ id: 1, user_id: 2, is_pwa: 0, device_id: "", total_count: "9" }]);
    const r = await api.listarSessoesAcesso();
    expect(rpc).toHaveBeenCalledWith("app_listar_sessoes", {
      p_modo: "online", p_busca: null, p_status: null, p_loja_id: null, p_desde: null,
      p_ate: null, p_device_type: null, p_limit: 50, p_offset: 0,
    });
    expect(r.total).toBe(9);
    expect(r.rows[0]).toMatchObject({ id: 1, userId: 2, isPwa: false, deviceId: null, totalCount: 9 });
  });

  it("eventos: sem p_loja_id no banco antigo, filtra a loja no navegador", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Could not find the function" } })
      .mockResolvedValueOnce({ data: [{ id: 1, loja_id: 3, total_count: 2 }, { id: 2, loja_id: 4, total_count: 2 }], error: null });
    const r = await api.listarEventosAcesso({ lojaId: "3" });
    expect(rpc.mock.calls[1][1]).not.toHaveProperty("p_loja_id");
    expect(r.rows.map((e) => e.id)).toEqual([1]);
    // o total continua sendo o contado pelo banco, antes do filtro local
    expect(r.total).toBe(2);
  });

  it("eventos: aba de segurança manda os tipos", async () => {
    ok([]);
    await api.listarEventosAcesso({ seguranca: true });
    expect(rpc.mock.calls[0][1].p_tipos).toContain("LOGIN_DENIED");
  });

  it("bloqueados, permanência, métricas e page stays", async () => {
    ok([{ id: 1, device_id: "d", ativo: 1, total_count: 0 }]);
    const b = await api.listarDispositivosBloqueados({ lojaId: "2" });
    expect(rpc).toHaveBeenLastCalledWith("app_listar_dispositivos_bloqueados", { p_loja_id: 2, p_somente_ativos: true, p_limit: 50, p_offset: 0 });
    expect(b.rows[0]).toMatchObject({ deviceId: "d", ativo: true, totalCount: 0 });

    ok([{ chave: "k", tempo_ms: "5" }]);
    const p = await api.listarPermanenciaAcesso();
    expect(rpc).toHaveBeenLastCalledWith("app_listar_permanencia", { p_agrupar: "tela", p_desde: null, p_ate: null, p_loja_id: null, p_limit: 50, p_offset: 0 });
    expect(p.rows[0]).toMatchObject({ chave: "k", tempoMs: 5, visitas: 0, detalhe: "" });

    ok({ online: "2", tempo_medio_seg: 30 });
    expect(await api.metricasSessoesAcesso()).toEqual({ online: 2, sessoesHoje: 0, tempoMedioSeg: 30, dispositivos: 0, acessosNegados: 0 });

    ok([{ id: 1, session_id: 2, duration_ms: "10" }]);
    expect((await api.listarPageStaysSessao("s1"))[0]).toMatchObject({ sessionId: 2, durationMs: 10 });
    expect(rpc).toHaveBeenLastCalledWith("app_listar_page_stays_sessao", { p_session_id: "s1", p_limit: 40 });
  });
});

describe("ações", () => {
  it("bloquear, desbloquear, encerrar remota e excluir", async () => {
    ok(null);
    expect(await api.bloquearDispositivoAcesso({ sessionId: "s1", userId: "7" })).toEqual({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("app_dispositivo_bloquear", {
      p_device_id: "", p_motivo: null, p_session_id: "s1", p_user_id: 7, p_loja_id: null,
      p_device_label: null, p_os: null, p_browser: null, p_ip: null,
    });
    await api.desbloquearDispositivoAcesso("b1");
    expect(rpc).toHaveBeenLastCalledWith("app_dispositivo_desbloquear", { p_block_id: "b1" });
    await api.encerrarSessaoRemota("s1");
    expect(rpc).toHaveBeenLastCalledWith("app_sessao_encerrar_remota", { p_session_id: "s1" });
    await api.excluirSessaoAcesso("s1");
    expect(rpc).toHaveBeenLastCalledWith("app_sessao_excluir", { p_session_id: "s1" });
    await api.excluirEventoAcesso("e1");
    expect(rpc).toHaveBeenLastCalledWith("app_evento_acesso_excluir", { p_event_id: "e1" });
    await expect(api.encerrarSessaoRemota("")).rejects.toThrow("Sessão inválida");
    await expect(api.bloquearDispositivoAcesso()).rejects.toThrow("Dispositivo inválido");
  });

  it("troca de contexto grava o novo token e avisa a tela", async () => {
    sessionStorage.setItem(CHAVE, "antigo");
    ok({ changed: true, session_id: "s2" });
    const aviso = vi.fn();
    window.addEventListener("pp:access-context-changed", aviso);
    expect(await api.trocarContextoSessaoAcesso("5")).toBe("s2");
    const [nome, args] = rpc.mock.calls[0];
    expect(nome).toBe("app_sessao_trocar_contexto");
    expect(args).toMatchObject({ p_session_token: "antigo", p_loja_id: 5 });
    expect(sessionStorage.getItem(CHAVE)).toBe(args.p_new_session_token);
    expect(aviso).toHaveBeenCalledTimes(1);
    window.removeEventListener("pp:access-context-changed", aviso);
  });

  it("page stay só com token de sessão", async () => {
    expect(await api.iniciarPageStay({ screenKey: "k" })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    sessionStorage.setItem(CHAVE, "t");
    ok("p1");
    expect(await api.iniciarPageStay({ screenKey: "k" })).toBe("p1");
    expect(rpc).toHaveBeenCalledWith("app_page_stay_iniciar", { p_session_token: "t", p_route: null, p_screen_key: "k", p_screen_label: "k" });
    ok(true);
    expect(await api.encerrarPageStay("p1")).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("app_page_stay_encerrar", { p_stay_id: "p1" });
  });
});

describe("realtime", () => {
  it("própria sessão só avisa quando fecha", () => {
    const onClosed = vi.fn();
    const parar = api.escutarSessaoPropria("s1", onClosed);
    expect(assinaturas[0].filtro).toEqual({ event: "UPDATE", schema: "public", table: "tab_user_sessions", filter: "id=eq.s1" });
    assinaturas[0].cb({ new: { status: "active" } });
    assinaturas[0].cb({ new: { status: "closed" } });
    expect(onClosed).toHaveBeenCalledTimes(1);
    parar();
    expect(removeChannel).toHaveBeenCalledWith(canal);
  });

  it("painel escuta as quatro tabelas da loja", () => {
    const onChange = vi.fn();
    api.escutarControleAcessos(onChange, { lojaId: "4" })();
    expect(assinaturas.map((a) => a.filtro.table)).toEqual(["tab_user_sessions", "tab_access_events", "tab_access_page_stays", "tab_dispositivos_bloqueados"]);
    expect(assinaturas.every((a) => a.filtro.filter === "loja_id=eq.4")).toBe(true);
    assinaturas.forEach((a) => a.cb());
    expect(onChange.mock.calls.flat()).toEqual(["session", "event", "stay", "block"]);
  });
});
