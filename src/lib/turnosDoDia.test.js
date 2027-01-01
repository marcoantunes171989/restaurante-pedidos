import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseRollbackSql } from "../../server/release-prod-migrate.js";
import { TURNOS_PADRAO, buscarTurnos, erroDosTurnos, porTurno, rotuloDoTurno, salvarTurnos } from "./turnosDoDia.js";

const turnos = (...h) => TURNOS_PADRAO.map((t, i) => ({ ...t, inicio: h[i][0], fim: h[i][1] }));
const venda = (hora, minuto, total) => ({ createdAtISO: new Date(2026, 11, 31, hora, minuto).toISOString(), items: [], cobrado: { total, taxa: 0 } });

describe("turnos do dia", () => {
  it("o fim não entra no turno e o que sobra vai para Outros horários", () => {
    const linhas = porTurno([venda(14, 59, 10), venda(15, 0, 20), venda(23, 0, 5)], TURNOS_PADRAO);
    expect(linhas).toEqual([
      { rotulo: "Almoço, 11h às 15h", valor: 10 }, { rotulo: "Tarde, 15h às 18h", valor: 20 },
      { rotulo: "Noite, 18h às 23h", valor: 0 }, { rotulo: "Outros horários", valor: 5 },
    ]);
  });

  it("turno pode passar da meia-noite", () => {
    const noite = turnos(["11:00", "15:00"], ["15:00", "18:00"], ["18:30", "02:00"]);
    expect(erroDosTurnos(noite)).toBe("");
    expect(rotuloDoTurno(noite[2])).toBe("Noite, 18h30 às 2h");
    expect(porTurno([venda(1, 30, 9), venda(18, 30, 1)], noite)[2].valor).toBe(10);
  });

  it("recusa campo vazio, turno sem duração e horários cruzados", () => {
    expect(erroDosTurnos(turnos(["", "15:00"], ["15:00", "18:00"], ["18:00", "23:00"]))).toContain("Almoço");
    expect(erroDosTurnos(turnos(["11:00", "15:00"], ["15:00", "15:00"], ["18:00", "23:00"]))).toContain("iguais");
    expect(erroDosTurnos(turnos(["11:00", "16:00"], ["15:00", "18:00"], ["18:00", "23:00"]))).toContain("Almoço e Tarde");
    expect(erroDosTurnos(turnos(["11:00", "15:00"], ["15:00", "18:00"], ["18:00", "11:30"]))).toContain("Almoço e Noite");
  });

  it("banco sem a migration devolve null; sem gravação ou com gravação inválida, vale o padrão", async () => {
    const rpc = (data, error = null) => ({ rpc: vi.fn(async () => ({ data, error })) });
    expect(await buscarTurnos(rpc(null, { code: "PGRST202" }), 7)).toBeNull();
    expect(await buscarTurnos(rpc({ turnos: null }), 7)).toEqual(TURNOS_PADRAO);
    expect(await buscarTurnos(rpc({ turnos: [{ id: "tarde", inicio: "10:00", fim: "20:00" }] }), 7)).toEqual(TURNOS_PADRAO);
    await expect(buscarTurnos(rpc(null, { message: "Failed to fetch" }), 7)).rejects.toBeTruthy();
  });

  it("salvar os horários padrão limpa a gravação da empresa", async () => {
    const supabase = { rpc: vi.fn(async (_, { p_turnos }) => ({ data: { turnos: p_turnos }, error: null })) };
    await salvarTurnos(supabase, 7, TURNOS_PADRAO);
    expect(supabase.rpc).toHaveBeenLastCalledWith("app_salvar_turnos_do_dia", { p_loja_id: 7, p_turnos: null });
    const novos = turnos(["10:00", "14:00"], ["14:00", "18:00"], ["18:00", "00:00"]);
    expect(await salvarTurnos(supabase, 7, novos)).toEqual(novos);
  });
});

describe("migration 419", () => {
  const sql = readFileSync("supabase/migrations/419_turnos_do_dia.sql", "utf8").replace(/\r\n/g, "\n");
  const codigo = sql.replace(/--[^\n]*/g, "");
  it("é a única 419, não altera empresa ao aplicar, fecha as funções ao visitante e tem desfazer", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^419[_.]/.test(f))).toHaveLength(1);
    expect(codigo.replace(/\$\$[\s\S]*?\$\$/g, "")).not.toMatch(/\bupdate\s+public\./);
    const desfazer = parseRollbackSql(sql);
    ["app_turnos_do_dia", "app_salvar_turnos_do_dia"].forEach((f) => {
      expect(codigo).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`));
      expect(desfazer).toContain(`drop function if exists public.${f}(`);
    });
  });
});
