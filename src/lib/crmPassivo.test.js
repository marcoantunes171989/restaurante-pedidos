import { describe, expect, it } from "vitest";
import {
  intervaloDoPeriodo, formatarDuracao, mediana, metricasConversa, enriquecer, filaAtendimento, resumoPassivo, filtrarPassivo, tomEspera,
} from "./crmPassivo";

const agora = new Date("2026-12-10T15:00:00Z");
const min = (n) => new Date(agora.getTime() - n * 60000).toISOString();
const conv = (o = {}) => ({
  conversa_id: 1, telefone: "5518999990001", nome: "Maria", status_atendimento: "aberta", entradas: 2, saidas_robo: 1, saidas_atendente: 0,
  primeira_entrada_em: min(120), primeira_resposta_em: min(119.5), primeira_resposta_humana_em: null,
  ultima_direcao: "saida", ultima_msg_em: min(100), precisa_equipe: false, ...o,
});

describe("formatarDuracao / mediana / período", () => {
  it("formata minutos", () => {
    expect(formatarDuracao(null)).toBe("—");
    expect(formatarDuracao(0.5)).toBe("30 s");
    expect(formatarDuracao(12.4)).toBe("12 min");
    expect(formatarDuracao(125)).toBe("2 h 5 min");
    expect(formatarDuracao(180)).toBe("3 h");
    expect(formatarDuracao(60 * 72)).toBe("3 dias");
  });
  it("mediana ignora vazios", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([5, null, 1, 3])).toBe(3);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
  });
  it("hoje começa à meia-noite local; 7 e 30 dias contam hoje, como nas demais telas", () => {
    const h = intervaloDoPeriodo("hoje", agora);
    expect(new Date(h.desde).getHours()).toBe(0);
    expect(new Date(h.ate).toISOString()).toBe(agora.toISOString());
    const d7 = intervaloDoPeriodo("7d", agora);
    expect((new Date(h.desde) - new Date(d7.desde)) / 86400000).toBeCloseTo(6, 0);
    const d30 = intervaloDoPeriodo("30d", agora);
    expect((new Date(h.desde) - new Date(d30.desde)) / 86400000).toBeCloseTo(29, 0);
  });
});

describe("metricasConversa", () => {
  it("robô respondeu em 30 s sem equipe → robô resolveu", () => {
    const m = metricasConversa(conv(), agora);
    expect(m.primeira).toBeCloseTo(0.5);
    expect(m).toMatchObject({ robo: true, humanoNaConversa: false, esperando: false, semResposta: false });
  });
  it("equipe respondeu → tempo humano e não conta como robô", () => {
    const m = metricasConversa(conv({ saidas_atendente: 1, primeira_resposta_humana_em: min(110) }), agora);
    expect(m.humana).toBe(10);
    expect(m).toMatchObject({ robo: false, humanoNaConversa: true });
  });
  it("última mensagem do cliente → esperando; resolvida nunca espera", () => {
    const m = metricasConversa(conv({ ultima_direcao: "entrada", ultima_msg_em: min(25) }), agora);
    expect(m).toMatchObject({ esperando: true });
    expect(m.espera).toBe(25);
    expect(metricasConversa(conv({ ultima_direcao: "entrada", status_atendimento: "resolvida" }), agora).esperando).toBe(false);
  });
  it("sem nenhuma resposta e status desconhecido", () => {
    const m = metricasConversa(conv({ primeira_resposta_em: null, saidas_robo: 0, status_atendimento: "x" }), agora);
    expect(m).toMatchObject({ semResposta: true, status: "aberta", robo: false });
  });
});

describe("fila e resumo", () => {
  const linhas = enriquecer([
    conv({ conversa_id: 1, ultima_direcao: "entrada", ultima_msg_em: min(5) }),
    conv({ conversa_id: 2, ultima_direcao: "entrada", ultima_msg_em: min(45), primeira_resposta_em: min(100), primeira_entrada_em: min(120) }),
    conv({ conversa_id: 3, status_atendimento: "resolvida", saidas_atendente: 1, primeira_resposta_humana_em: min(110), responsavel_nome: "Ana", motivo: "reclamacao" }),
    conv({ conversa_id: 4, status_atendimento: "em_atendimento", precisa_equipe: true, saidas_atendente: 2, primeira_resposta_humana_em: min(100), responsavel_nome: "Ana", motivo: "duvida" }),
  ], agora);
  it("fila: mais tempo esperando primeiro, inclui quem precisa da equipe", () => {
    expect(filaAtendimento(linhas).map((c) => c.conversa_id)).toEqual([2, 1, 4]);
  });
  it("resumo: status, SLA, robô × equipe, motivos e atendentes", () => {
    const r = resumoPassivo(linhas, { slaMin: 10 });
    expect(r).toMatchObject({ total: 4, abertas: 2, emAtendimento: 1, resolvidas: 1, aguardando: 2, foraDoSla: 1, roboResolveu: 2, equipeAtendeu: 2 });
    expect(r.dentroDoSla).toBeCloseTo(0.75); // 3 de 4 responderam em <= 10 min; a 2 levou 20 min
    expect(r.porMotivo.reclamacao).toBe(1);
    expect(r.porMotivo.duvida).toBe(1);
    expect(r.semMotivo).toBe(2);
    expect(r.porAtendente).toEqual([{ nome: "Ana", conversas: 2, resolvidas: 1, tempoMediano: 15 }]);
    expect(r.horaDePico).not.toBeNull();
  });
  it("filtros por aba e busca", () => {
    expect(filtrarPassivo(linhas, { aba: "aguardando" })).toHaveLength(2);
    expect(filtrarPassivo(linhas, { aba: "equipe" })).toHaveLength(1);
    expect(filtrarPassivo(linhas, { aba: "resolvida" })).toHaveLength(1);
    expect(filtrarPassivo(linhas, { busca: "ana" })).toHaveLength(2); // responsável Ana
    expect(filtrarPassivo(linhas, { busca: "9999" })).toHaveLength(4);
  });
  it("resumo vazio não quebra", () => {
    expect(resumoPassivo([], {})).toMatchObject({ total: 0, aguardando: 0, medianaPrimeiraResposta: null, dentroDoSla: null, roboPct: 0, horaDePico: null });
  });
  it("tom da espera em relação à meta", () => {
    expect(tomEspera(5, 10)).toBe("ok");
    expect(tomEspera(15, 10)).toBe("atencao");
    expect(tomEspera(31, 10)).toBe("critico");
    expect(tomEspera(null, 10)).toBe("ok");
  });
});

describe("fora do horário", () => {
  const horario = { ativo: true, semana: { 4: [["11:00", "23:00"]] } }; // só quinta, 11h–23h
  // agora = quinta 12:00 local; a conversa abaixo começou às 10:00 (antes de abrir) e outra às 11:30.
  const cedo = conv({ primeira_entrada_em: "2026-12-10T13:00:00Z" });
  const tarde = conv({ primeira_entrada_em: "2026-12-10T14:30:00Z" });
  it("marca quem chegou fora do expediente, só com o horário ligado", () => {
    expect(metricasConversa(cedo, agora, horario).foraHorario).toBe(true);
    expect(metricasConversa(tarde, agora, horario).foraHorario).toBe(false);
    expect(metricasConversa(cedo, agora, { ...horario, ativo: false }).foraHorario).toBe(false);
    expect(metricasConversa(cedo, agora).foraHorario).toBe(false);
  });
  it("resumo conta as conversas fora do horário", () => {
    expect(resumoPassivo(enriquecer([cedo, tarde], agora, horario), {}).foraHorario).toBe(1);
  });
});
