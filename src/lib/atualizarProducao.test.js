import { describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

const { supabase } = await import("./supabase");
const {
  agendamentoMinimoValido, brasiliaDatetimeLocal, etapasDaRelease, podePublicar, textoDosScripts, textoErro, chamarReleases,
  AGENDAMENTO_FOLGA_MIN_MS, AGENDAMENTO_FOLGA_CLIENTE_MS,
} = await import("./atualizarProducao");

const pronto = {
  releaseReady: true,
  blockers: [],
  targetSha: "b".repeat(40),
  prodCheck: { ok: true, online: 0 },
  migrations: [{ file: "174_release_prod_status.sql", status: "added" }],
};

describe("atualizar produção — regras da tela", () => {
  it("conta só os scripts que vão para a produção e nunca diz 'sem script' quando não conferiu", () => {
    expect(textoDosScripts({ total: 40, deProducao: 35 })).toBe("35 script(s) de banco serão aplicados na produção antes da publicação. Outros 5 são só da homologação e não vão.");
    expect(textoDosScripts({ total: 2, deProducao: 2 })).toBe("2 script(s) de banco serão aplicados na produção antes da publicação.");
    expect(textoDosScripts({ total: 0, deProducao: 0 })).toBe("Sem script de banco.");
    expect(textoDosScripts({ total: 0, deProducao: 0, conferidos: false })).toBe("Scripts de banco ainda não conferidos.");
    const r = podePublicar({ preflight: { ...pronto, releaseReady: false, blockers: [{ code: "MIGRATIONS_UNAVAILABLE" }] } });
    expect(r.pode).toBe(false);
    expect(r.motivos.join(" ")).toMatch(/conferir os scripts de banco/);
  });

  it("só libera com versão pronta e ninguém usando a produção (migrations rodam sozinhas na publicação)", () => {
    expect(podePublicar({ preflight: pronto }).pode).toBe(true);
    const online = { ...pronto, prodCheck: { ok: true, online: 2 } };
    const r = podePublicar({ preflight: online });
    expect(r.pode).toBe(false);
    expect(r.motivos.join(" ")).toMatch(/2 usuário/);
  });

  it("bloqueia quando a checagem do PROD falha ou a homologação não está pronta", () => {
    expect(podePublicar({ preflight: { ...pronto, migrations: [], prodCheck: { ok: false, error: "PROD_CHECK_NOT_CONFIGURED" } } }).pode).toBe(false);
    const div = podePublicar({ preflight: { ...pronto, migrations: [], releaseReady: false, blockers: [{ code: "BRANCH_DIVERGED" }] } });
    expect(div.pode).toBe(false);
    expect(div.motivos[0]).toMatch(/não está alinhada/);
    expect(podePublicar({ preflight: null }).pode).toBe(false);
  });

  it("etapas acompanham o status da release", () => {
    expect(etapasDaRelease("RUNNING").map((e) => e.estado)).toEqual(["feito", "andando", "pendente", "pendente"]);
    expect(etapasDaRelease("SUCCEEDED").every((e) => e.estado === "feito")).toBe(true);
    expect(etapasDaRelease("FAILED")[1].estado).toBe("erro");
  });

  it("traduz erros e não chama a API sem sessão", async () => {
    expect(textoErro({ error: "USERS_ONLINE" })).toMatch(/usuários/);
    expect(textoErro({}, 403)).toMatch(/administrador geral/);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await chamarReleases({ action: "preflight" });
    expect(r.httpStatus).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  // Bug relatado: "clica em Confirmar e trava lá" — supabase.auth.getSession()
  // rejeitando (sessão expirando bem na hora) derrubava a promise sem
  // tratamento e o botão ficava preso em "Enviando…"/"Agendando…" para
  // sempre, sem erro nenhum na tela.
  it("não deixa getSession() rejeitado travar a chamada — trata como sessão ausente", async () => {
    const original = supabase.auth.getSession;
    supabase.auth.getSession = () => Promise.reject(new Error("falha ao renovar sessão"));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await chamarReleases({ action: "promote" });
    expect(r.httpStatus).toBe(401);
    expect(r.body.error).toBe("sessao_ausente");
    expect(textoErro(r.body, r.httpStatus)).toMatch(/sessão expirou/);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    supabase.auth.getSession = original;
  });

  // RELEASE-AUTO-06C: o <input type="datetime-local"> só tem precisão de
  // minuto — a folga do cliente precisa de +1min sobre a do servidor
  // (server/release-core.js → MIN_SCHEDULE_LEAD_MS), senão perto da virada
  // do minuto o horário aceito na tela cai a poucos segundos do mínimo real
  // e o servidor recusa (INVALID_SCHEDULE_TIME) mesmo com a tela validando ok.
  describe("agendamento — folga mínima (precisão de minuto)", () => {
    it("AGENDAMENTO_FOLGA_CLIENTE_MS tem pelo menos +60s sobre o mínimo do servidor", () => {
      expect(AGENDAMENTO_FOLGA_CLIENTE_MS).toBeGreaterThanOrEqual(AGENDAMENTO_FOLGA_MIN_MS + 60_000);
    });

    it("o horário mínimo aceito pelo cliente, enviado ao servidor, sempre passa na checagem do servidor", () => {
      // server/release-core.js → parseScheduledAt: ok só se date.getTime() > nowMs + MIN_SCHEDULE_LEAD_MS.
      const servidorAceita = (scheduledAtUtc, nowMs) => new Date(scheduledAtUtc).getTime() > nowMs + AGENDAMENTO_FOLGA_MIN_MS;
      // Varre todo o segundo (pior caso: agora = XX:XX:59.900, bem na virada do minuto).
      for (const seg of [0, 1, 29, 30, 59, 59.9]) {
        const agoraMs = Date.parse("2026-06-15T13:00:00.000Z") + seg * 1000; // 10:00:00 em -03:00 + seg
        const minStr = brasiliaDatetimeLocal(AGENDAMENTO_FOLGA_CLIENTE_MS, agoraMs);
        expect(agendamentoMinimoValido(minStr, agoraMs)).toBe(true);
        const scheduledAtUtc = `${minStr}:00-03:00`;
        expect(servidorAceita(scheduledAtUtc, agoraMs)).toBe(true);
      }
    });

    it("recusa um horário anterior ao mínimo e aceita um bem à frente", () => {
      const agoraMs = Date.parse("2026-06-15T13:00:00.000Z");
      const passado = brasiliaDatetimeLocal(-60_000, agoraMs);
      expect(agendamentoMinimoValido(passado, agoraMs)).toBe(false);
      const folgado = brasiliaDatetimeLocal(10 * 60_000, agoraMs);
      expect(agendamentoMinimoValido(folgado, agoraMs)).toBe(true);
      expect(agendamentoMinimoValido("", agoraMs)).toBe(false);
    });
  });
});
