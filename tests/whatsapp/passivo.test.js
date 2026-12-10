import { describe, it, expect } from "vitest";
import { validarPassivo } from "../../supabase/functions/whatsapp-evolution/passivo.js";

const agora = new Date("2026-12-10T12:00:00Z");
describe("validarPassivo", () => {
  it("conversa inválida ou nada para salvar → erro", () => {
    expect(validarPassivo({ conversa_id: "x", status_atendimento: "aberta" }, agora).erro).toMatch(/Conversa/);
    expect(validarPassivo({ conversa_id: 5 }, agora).erro).toMatch(/Nada/);
    expect(validarPassivo({ status_atendimento: "aberta" }, agora).erro).toMatch(/Informe a conversa/);
  });
  it("status resolvida grava resolvida_em; outro status limpa", () => {
    expect(validarPassivo({ conversa_id: 5, status_atendimento: "resolvida" }, agora).campos)
      .toEqual({ status_atendimento: "resolvida", resolvida_em: "2026-12-10T12:00:00.000Z" });
    expect(validarPassivo({ conversa_id: 5, status_atendimento: "aberta" }, agora).campos).toEqual({ status_atendimento: "aberta", resolvida_em: null });
    expect(validarPassivo({ conversa_id: 5, status_atendimento: "pausada" }, agora).erro).toMatch(/Status/);
  });
  it("motivo só aceita os conhecidos; vazio limpa", () => {
    expect(validarPassivo({ conversa_id: 5, motivo: "reclamacao" }, agora).campos).toEqual({ motivo: "reclamacao" });
    expect(validarPassivo({ conversa_id: 5, motivo: "" }, agora).campos).toEqual({ motivo: null });
    expect(validarPassivo({ conversa_id: 5, motivo: "xpto" }, agora).erro).toMatch(/Motivo/);
  });
  it("responsável é aparado, limitado e limpa com vazio", () => {
    const r = validarPassivo({ conversa_id: 5, responsavel_nome: `  Ana   Souza ${"x".repeat(100)}` }, agora).campos;
    expect(r.responsavel_nome.startsWith("Ana Souza")).toBe(true);
    expect(r.responsavel_nome.length).toBe(60);
    expect(validarPassivo({ conversa_id: 5, responsavel_nome: "  " }, agora).campos).toEqual({ responsavel_nome: null, responsavel_em: null });
  });
  it("meta de resposta (SLA) vale sem conversa e só nas opções oferecidas", () => {
    expect(validarPassivo({ sla_resposta_min: 15 }, agora)).toEqual({ conversaId: null, campos: {}, sla: 15, horario: null });
    expect(validarPassivo({ sla_resposta_min: 7 }, agora).erro).toMatch(/Meta/);
  });

  it("horário de atendimento vai junto e é validado", () => {
    const r = validarPassivo({ horario: { ativo: true, semana: { 1: [["11:00", "23:00"]] } } }, agora);
    expect(r.horario).toEqual({ horario_ativo: true, horario_semana: { 1: [["11:00", "23:00"]] } });
    expect(r.conversaId).toBeNull();
    expect(validarPassivo({ horario: { semana: { 9: [] } } }, agora).erro).toMatch(/Dia/);
  });
});
