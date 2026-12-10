import { describe, it, expect } from "vitest";
import * as srv from "../../supabase/functions/whatsapp-evolution/horario.js";
import * as fro from "../../src/lib/horarioAtendimento.js";

const { estaAberto, proximaAbertura, textoAbertura, resumoHorarios, textoForaHorario, avisoRecente, validarHorario, partesLocais, MENSAGEM_PADRAO } = srv;
// 10/12/2026 é quinta-feira. São Paulo = UTC-3 (sem horário de verão).
const quinta = (hhmmLocal) => { const [h, m] = hhmmLocal.split(":").map(Number); return new Date(Date.UTC(2026, 11, 10, h + 3, m)); };
const semana = { 1: [["11:00", "23:00"]], 2: [["11:00", "23:00"]], 3: [["11:00", "23:00"]], 4: [["11:00", "23:00"]], 5: [["11:00", "23:00"]], 6: [["12:00", "02:00"]] };

describe("partesLocais / estaAberto", () => {
  it("converte para o fuso de São Paulo", () => {
    expect(partesLocais(new Date("2026-12-10T15:00:00Z"))).toEqual({ dia: 4, minutos: 12 * 60 });
    expect(partesLocais(new Date("2026-12-10T02:30:00Z"))).toEqual({ dia: 3, minutos: 23 * 60 + 30 }); // quarta 23:30
  });
  it("dentro e fora da faixa do dia", () => {
    expect(estaAberto(semana, quinta("12:00"))).toBe(true);
    expect(estaAberto(semana, quinta("11:00"))).toBe(true);
    expect(estaAberto(semana, quinta("10:59"))).toBe(false);
    expect(estaAberto(semana, quinta("23:00"))).toBe(false);
  });
  it("faixa que vira a madrugada vale no dia seguinte", () => {
    expect(estaAberto(semana, new Date("2026-12-12T16:00:00Z"))).toBe(true);  // sáb 13:00
    expect(estaAberto(semana, new Date("2026-12-13T04:00:00Z"))).toBe(true);  // dom 01:00 (faixa de sábado)
    expect(estaAberto(semana, new Date("2026-12-13T05:30:00Z"))).toBe(false); // dom 02:30
    expect(estaAberto(semana, new Date("2026-12-12T04:00:00Z"))).toBe(false); // sáb 01:00: sexta fecha às 23h
  });
  it("sem nenhum dia configurado = sempre aberto; dia ausente = fechado", () => {
    expect(estaAberto({}, quinta("03:00"))).toBe(true);
    expect(estaAberto(undefined, quinta("03:00"))).toBe(true);
    expect(estaAberto({ 1: [["11:00", "23:00"]] }, quinta("12:00"))).toBe(false); // só abre segunda
  });
});

describe("próxima abertura e textos", () => {
  it("hoje, amanhã e dia da semana", () => {
    expect(textoAbertura(proximaAbertura(semana, quinta("10:00")))).toBe("hoje às 11:00");
    expect(textoAbertura(proximaAbertura(semana, quinta("23:30")))).toBe("amanhã às 11:00");
    expect(textoAbertura(proximaAbertura({ 1: [["11:00", "23:00"]] }, quinta("12:00")))).toBe("na segunda às 11:00");
    expect(textoAbertura(proximaAbertura({ 0: [["18:00", "22:00"]] }, quinta("12:00")))).toBe("no domingo às 18:00");
    expect(proximaAbertura(semana, quinta("12:00"))).toBeNull(); // já aberto
    expect(textoAbertura(null)).toBe("em breve");
  });
  it("resumo agrupa dias seguidos iguais", () => {
    expect(resumoHorarios(semana)).toBe("Seg a Sex, 11:00 às 23:00 · Sáb, 12:00 às 02:00");
    expect(resumoHorarios({ 1: [["11:00", "23:00"]], 2: [["11:00", "23:00"]] })).toBe("Seg e Ter, 11:00 às 23:00");
    expect(resumoHorarios({})).toBe("");
  });
  it("mensagem fora do horário: padrão e personalizada", () => {
    const t = textoForaHorario("Ana", { semana }, quinta("23:30"));
    expect(t).toContain("Oi, Ana!");
    expect(t).toContain("Seg a Sex, 11:00 às 23:00");
    expect(t).toContain("amanhã às 11:00");
    expect(textoForaHorario("", { semana, mensagem: "Fechado{nome}. Abrimos {abre}." }, quinta("10:00"))).toBe("Fechado. Abrimos hoje às 11:00.");
    expect(MENSAGEM_PADRAO).toMatch(/\{abre\}/);
  });
  it("não repete o aviso por 6 horas", () => {
    const agora = quinta("20:00");
    expect(avisoRecente(null, agora)).toBe(false);
    expect(avisoRecente(new Date(agora.getTime() - 5 * 3600_000).toISOString(), agora)).toBe(true);
    expect(avisoRecente(new Date(agora.getTime() - 7 * 3600_000).toISOString(), agora)).toBe(false);
  });
});

describe("validarHorario", () => {
  it("aceita faixas válidas e limpa dias vazios", () => {
    expect(validarHorario({ ativo: true, semana: { 1: [["11:00", "23:00"]], 2: null, 3: [] }, mensagem: "  oi " }).campos)
      .toEqual({ horario_ativo: true, horario_semana: { 1: [["11:00", "23:00"]] }, mensagem_fora_horario: "oi" });
    expect(validarHorario({ mensagem: "" }).campos).toEqual({ mensagem_fora_horario: null });
  });
  it("recusa dia, hora e quantidade inválidos", () => {
    expect(validarHorario({ semana: { 7: [["11:00", "23:00"]] } }).erro).toMatch(/Dia/);
    expect(validarHorario({ semana: { 1: [["25:00", "23:00"]] } }).erro).toMatch(/HH:MM/);
    expect(validarHorario({ semana: { 1: [["11:00", "11:00"]] } }).erro).toMatch(/iguais/);
    expect(validarHorario({ semana: { 1: [["08:00", "10:00"], ["11:00", "12:00"], ["13:00", "14:00"]] } }).erro).toMatch(/2 faixas/);
    expect(validarHorario({ semana: [] }).erro).toMatch(/inválido/);
    expect(validarHorario({}).erro).toMatch(/Nada/);
  });
});

describe("espelho do front igual ao servidor", () => {
  it("mesmos resultados em vários horários", () => {
    for (const d of ["2026-12-10T13:00:00Z", "2026-12-10T15:00:00Z", "2026-12-11T02:30:00Z", "2026-12-12T16:00:00Z", "2026-12-13T04:00:00Z", "2026-12-13T05:30:00Z"]) {
      const agora = new Date(d);
      expect(fro.estaAberto(semana, agora)).toBe(srv.estaAberto(semana, agora));
      expect(fro.proximaAbertura(semana, agora)).toEqual(srv.proximaAbertura(semana, agora));
      expect(fro.textoForaHorario("Ana", { semana }, agora)).toBe(srv.textoForaHorario("Ana", { semana }, agora));
    }
    expect(fro.resumoHorarios(semana)).toBe(srv.resumoHorarios(semana));
    expect(fro.MENSAGEM_PADRAO).toBe(srv.MENSAGEM_PADRAO);
  });
});
