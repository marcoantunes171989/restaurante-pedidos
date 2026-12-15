// agente.js (banco + envio) com um banco em memória: conversa completa, retomada, lembrete e opt-out.
import { describe, expect, it } from "vitest";
import { criarAgente } from "../../supabase/functions/whatsapp-evolution/agente.js";

const data = (v) => (typeof v === "string" && /^\d{4}-/.test(v) ? new Date(v).getTime() : v);
function bancoFalso(inicial = {}) {
  const tabelas = structuredClone(inicial);
  let seq = 0;
  const from = (nome) => {
    const linhas = () => (tabelas[nome] ||= []);
    const filtros = [];
    let acao = "select", carga, um = false, contar = false;
    const q = {
      select: (_c, o) => { contar = Boolean(o?.head); return q; },
      insert: (v) => { acao = "insert"; carga = v; return q; },
      update: (v) => { acao = "update"; carga = v; return q; },
      upsert: (v, o) => { acao = "upsert"; carga = { v, chaves: o.onConflict.split(",") }; return q; },
      eq: (k, v) => { filtros.push((l) => data(l[k]) === data(v)); return q; },
      neq: (k, v) => { filtros.push((l) => l[k] !== v); return q; },
      is: (k) => { filtros.push((l) => l[k] == null); return q; },
      in: (k, v) => { filtros.push((l) => v.includes(l[k])); return q; },
      gt: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) > data(v)); return q; },
      gte: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) >= data(v)); return q; },
      lte: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) <= data(v)); return q; },
      order: () => q,
      limit: () => q,
      single: () => { um = true; return q; },
      maybeSingle: () => { um = true; return q; },
      then: (ok, falha) => Promise.resolve().then(() => {
        let res;
        if (acao === "insert") {
          res = [{ id: ++seq, status: nome === "tab_agente_agendamento" ? "marcado" : undefined, estado: "a_contatar", followups: 0, opcoes: [], criado_em: "2026-12-01T10:00:00Z", ...carga }];
          linhas().push(...res);
        } else if (acao === "upsert") {
          const achada = linhas().find((l) => carga.chaves.every((k) => l[k] === carga.v[k]));
          if (achada) Object.assign(achada, carga.v); else linhas().push({ ...carga.v });
          res = [];
        } else {
          res = linhas().filter((l) => filtros.every((f) => f(l)));
          if (acao === "update") res.forEach((l) => Object.assign(l, carga));
        }
        if (contar) return { count: res.length, error: null };
        return { data: um ? res[0] ? { ...res[0] } : null : res.map((l) => ({ ...l })), error: null };
      }).then(ok, falha),
    };
    return q;
  };
  return { from, tabelas };
}

const AGORA = new Date("2026-12-14T11:00:00-03:00");
const cfg = { loja_id: 1, status: "conectado", robo_ativo: true };
const conversa = { id: 7, jid: "551896992216@s.whatsapp.net" };

function montar(extra = {}) {
  const db = bancoFalso({ tab_agente_config: [{ loja_id: 1, ativo: true, config: {} }], tab_whatsapp_config: [cfg], ...extra });
  const enviados = [];
  const agente = criarAgente({
    db, enviar: async (_c, conv, texto) => { enviados.push({ para: conv.jid, texto }); },
    conversaDe: async (_l, jid) => ({ id: 9, jid }), registrarMensagem: async () => ({ id: 1 }),
    pausaAte: () => "2026-12-14T16:00:00Z", roboPausado: () => false,
  });
  return { db, enviados, agente };
}
const falar = async (agente, texto, telefone = "18996992216") => agente.aoReceber({
  cfg, config: await agente.configDe(1), conversa, telefone, nome: "Ana", texto, agora: AGORA,
});

describe("agente no banco", () => {
  it("do 1º contato à apresentação marcada, confirmada e lembrada", async () => {
    const { db, enviados, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "papel", "1", "sim"]) await falar(agente, t);
    const [lead] = db.tabelas.tab_agente_lead;
    expect(lead).toMatchObject({ estado: "agendado", estabelecimento: "Cantina", origem: "whatsapp", proxima_acao_em: null });
    expect(db.tabelas.tab_agente_agendamento).toEqual([expect.objectContaining({ status: "confirmado", lead_id: lead.id })]);
    expect(db.tabelas.tab_whatsapp_crm_contato[0]).toMatchObject({ telefone: "18996992216", funil: "captacao", etapa_manual: "interessado" });
    const antes = enviados.length;
    const inicio = new Date(db.tabelas.tab_agente_agendamento[0].inicio);
    await agente.rotina(new Date(inicio.getTime() - 30 * 60_000));
    await agente.rotina(new Date(inicio.getTime() - 29 * 60_000));
    expect(enviados.length).toBe(antes + 1);
    expect(enviados.at(-1).texto).toContain("daqui a pouco");
  });

  it("remarcar desmarca o horário antigo", async () => {
    const { db, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "papel", "1", "remarcar", "1"]) await falar(agente, t);
    expect(db.tabelas.tab_agente_agendamento.map((a) => a.status)).toEqual(["cancelado", "marcado"]);
  });

  it("cancelar tira o aviso de apresentação marcada do Atendimento", async () => {
    const { db, agente } = montar({ tab_whatsapp_conversa: [{ id: 7 }] });
    for (const t of ["oi", "sim", "Cantina", "Prudente", "papel", "1", "cancelar"]) await falar(agente, t);
    expect(db.tabelas.tab_whatsapp_conversa[0].precisa_equipe_motivo).toBe("Apresentação desmarcada pelo cliente");
  });

  it("faz o 1º contato de quem autorizou, um por execução e dentro do teto do dia", async () => {
    const leads = [1, 2, 3].map((i) => ({ id: 100 + i, loja_id: 1, telefone: `1899999000${i}`, origem: "manual", estado: "a_contatar", followups: 0, consentimento_em: "2026-12-14T09:00:00Z", proxima_acao_em: "2026-12-14T12:00:00Z" }));
    const { enviados, agente } = montar({ tab_agente_lead: leads, tab_agente_config: [{ loja_id: 1, ativo: true, config: { limite_contato_dia: 2 } }] });
    await agente.rotina(AGORA);
    expect(enviados).toHaveLength(1);
    await agente.rotina(AGORA);
    await agente.rotina(AGORA);
    expect(enviados).toHaveLength(2);
    expect(enviados[0].para).toBe("5518999990001@s.whatsapp.net");
  });

  it("não fala com quem pediu para parar, nem pela forma sem o 9", async () => {
    const { enviados, agente } = montar({ tab_whatsapp_crm_contato: [{ loja_id: 1, telefone: "18996992216", nao_contatar: true }] });
    expect(await falar(agente, "oi", "1896992216")).toEqual({ acao: "bloqueado" });
    expect(enviados).toHaveLength(0);
  });

  it("PARAR encerra e desmarca", async () => {
    const { db, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "papel", "1"]) await falar(agente, t);
    await agente.aoSair({ lojaId: 1, telefone: "18996992216", agora: AGORA });
    expect(db.tabelas.tab_agente_lead[0].estado).toBe("encerrado");
    expect(db.tabelas.tab_agente_agendamento[0].status).toBe("cancelado");
  });

  it("desligado não assume a conversa", async () => {
    const { agente } = montar({ tab_agente_config: [{ loja_id: 1, ativo: false, config: {} }] });
    expect(await agente.configDe(1)).toBeNull();
  });
});
