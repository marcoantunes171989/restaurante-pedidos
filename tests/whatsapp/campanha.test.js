// Campanha do CRM (migration 336): limites, fila, descadastro, pausas e isolamento entre lojas.
import { describe, expect, it } from "vitest";
import {
  criarCampanhas, chaveCampanha, textoFinal, validarMensagem, limiteDoDia, dentroDoHorario, diasParaTerminar, RODAPE,
} from "../../supabase/functions/whatsapp-evolution/campanha.js";

function bancoFalso(inicial = {}, rpc = () => []) {
  const tabelas = structuredClone(inicial);
  let seq = 100;
  const from = (nome) => {
    const linhas = () => (tabelas[nome] ||= []);
    const filtros = [];
    let acao = "select", carga, um = false, contar = false, ordem = null, teto = Infinity;
    const q = {
      select: (_c, o) => { contar = Boolean(o?.head); return q; },
      insert: (v) => { acao = "insert"; carga = v; return q; },
      update: (v) => { acao = "update"; carga = v; return q; },
      delete: () => { acao = "delete"; return q; },
      eq: (k, v) => { filtros.push((l) => l[k] === v); return q; },
      not: (k) => { filtros.push((l) => l[k] != null); return q; },
      in: (k, v) => { filtros.push((l) => v.includes(l[k])); return q; },
      gte: (k, v) => { filtros.push((l) => l[k] != null && l[k] >= v); return q; },
      lte: (k, v) => { filtros.push((l) => l[k] != null && l[k] <= v); return q; },
      order: (k, o) => { ordem = [k, o?.ascending === false ? -1 : 1]; return q; },
      limit: (n) => { teto = n; return q; },
      single: () => { um = true; return q; },
      maybeSingle: () => { um = true; return q; },
      then: (ok, falha) => Promise.resolve().then(() => {
        let res;
        if (acao === "insert") {
          res = [].concat(carga).map((v) => ({ id: ++seq, criado_em: "2026-12-14T00:00:00.000Z", falhas_seguidas: 0, ...v }));
          linhas().push(...res);
        } else {
          res = linhas().filter((l) => filtros.every((f) => f(l)));
          if (acao === "update") res.forEach((l) => Object.assign(l, carga));
          if (acao === "delete") tabelas[nome] = linhas().filter((l) => !res.includes(l));
          if (ordem) res = [...res].sort((a, b) => (a[ordem[0]] > b[ordem[0]] ? ordem[1] : -ordem[1]));
          res = res.slice(0, teto);
        }
        if (contar) return { count: res.length, data: null, error: null };
        return { data: um ? res[0] ? { ...res[0] } : null : res.map((l) => ({ ...l })), error: null };
      }).then(ok, falha),
    };
    return q;
  };
  return { from, tabelas, rpc: async (nome, args) => ({ data: rpc(nome, args), error: null }) };
}

const AGORA = new Date("2026-12-14T11:00:00-03:00");
const depois = (min) => new Date(AGORA.getTime() + min * 60_000);
const loja = (id, status = "conectado") => ({ loja_id: id, status, instancia: `pp-${id}` });
const todosElegiveis = (_n, a) => a.p_telefones.map((telefone) => ({ telefone, nome: "maria silva", motivo: null }));
const fones = (n) => Array.from({ length: n }, (_, i) => `189${String(90000000 + i)}`);

function montar({ tabelas = {}, rpc = todosElegiveis, falhar = null } = {}) {
  const db = bancoFalso({ tab_whatsapp_config: [loja(1), loja(2)], ...tabelas }, rpc);
  const enviados = [];
  const campanhas = criarCampanhas({
    db, rng: () => 0, roboPausado: (c) => c.pausada === true,
    conversaDe: async (lojaId, jid, telefone) => ({ id: 1, loja_id: lojaId, jid, telefone }),
    enviar: async (cfg, conversa, texto, origem, _p, opcoes) => {
      if (falhar) throw falhar;
      enviados.push({ loja: cfg.loja_id, para: conversa.jid, texto, origem, opcoes });
    },
  });
  return { db, campanhas, enviados };
}
const criar = (c, lojaId = 1, telefones = fones(2)) => c.criar(lojaId, { mensagem: "Olá {nome}! Temos novidades.", telefones }, AGORA);

describe("regras da campanha", () => {
  it("usa um formato único de celular, com e sem o 9 e o 55", () => {
    for (const t of ["(31) 98888-7777", "5531988887777", "3188887777"]) expect(chaveCampanha(t)).toBe("31988887777");
    expect(chaveCampanha("1832223333")).toBeNull(); // fixo
    expect(chaveCampanha("123")).toBeNull();
  });
  it("personaliza o nome e sempre põe a saída no final", () => {
    expect(textoFinal("Oi {nome}!", "maria SILVA")).toBe(`Oi Maria!\n\n${RODAPE}`);
    expect(textoFinal("Oi {nome}!", "")).toContain("Oi cliente!");
    expect(validarMensagem("oi")).not.toBe("");
    expect(validarMensagem("x".repeat(901))).not.toBe("");
    expect(validarMensagem("Temos novidades hoje")).toBe("");
  });
  it("aquece o número: 10, depois 20, no máximo 30 por dia", () => {
    expect(limiteDoDia(null, AGORA)).toBe(10);
    expect(limiteDoDia("2026-12-10T12:00:00Z", AGORA)).toBe(10);
    expect(limiteDoDia("2026-12-07T12:00:00Z", AGORA)).toBe(20);
    expect(limiteDoDia("2026-06-01T12:00:00Z", AGORA)).toBe(30);
    expect(diasParaTerminar(25, 10, 10)).toBe(3);
    expect(diasParaTerminar(3, 0, 10)).toBe(2);
  });
  it("só envia entre 9h e 20h de Brasília", () => {
    expect(dentroDoHorario(new Date("2026-12-14T08:59:00-03:00"))).toBe(false);
    expect(dentroDoHorario(new Date("2026-12-14T19:59:00-03:00"))).toBe(true);
    expect(dentroDoHorario(new Date("2026-12-14T20:00:00-03:00"))).toBe(false);
  });
});

describe("fila da campanha", () => {
  it("só entra na fila quem o banco liberou", async () => {
    const rpc = (_n, a) => a.p_telefones.map((telefone, i) => ({ telefone, motivo: i === 0 ? null : "sem_compra" }));
    const { db, campanhas } = montar({ rpc });
    expect(await criar(campanhas, 1, [...fones(3), "1832223333"])).toMatchObject({ total: 1 });
    expect(db.tabelas.tab_whatsapp_campanha_envio).toHaveLength(1);
    expect(await campanhas.previa(2, [...fones(3), "1832223333"], AGORA)).toMatchObject({ elegiveis: 1, sem_compra: 2, sem_celular: 1, limite_dia: 10 });
  });
  it("manda uma por vez, com intervalo, e conclui", async () => {
    const { db, campanhas, enviados } = montar();
    await criar(campanhas);
    expect(await campanhas.rotina(AGORA)).toEqual({ enviados: 1 });
    expect(await campanhas.rotina(AGORA)).toEqual({ enviados: 0 }); // ainda no intervalo
    expect(await campanhas.rotina(depois(2))).toEqual({ enviados: 1 });
    expect(enviados[0]).toMatchObject({ loja: 1, para: "5518990000000@s.whatsapp.net", origem: "atendente", opcoes: { semReenvio: true } });
    expect(enviados[0].texto).toBe(`Olá Maria! Temos novidades.\n\n${RODAPE}`);
    expect(db.tabelas.tab_whatsapp_campanha[0].status).toBe("concluida");
  });
  it("respeita o teto do dia e o horário", async () => {
    const { campanhas, enviados } = montar();
    await criar(campanhas, 1, fones(12));
    for (let i = 0; i < 15; i += 1) await campanhas.rotina(depois(i * 3));
    expect(enviados).toHaveLength(10);
    expect(await campanhas.rotina(new Date("2026-12-15T07:00:00-03:00"))).toEqual({ enviados: 0 });
    expect(await campanhas.rotina(new Date("2026-12-15T10:00:00-03:00"))).toEqual({ enviados: 1 });
  });
  it("não manda para quem pediu para sair, mesmo salvo sem o 9", async () => {
    const { db, campanhas, enviados } = montar({ tabelas: { tab_whatsapp_crm_contato: [{ loja_id: 1, telefone: "1890000000", nao_contatar: true }] } });
    await criar(campanhas);
    await campanhas.rotina(AGORA);
    expect(enviados.map((e) => e.para)).toEqual(["5518990000001@s.whatsapp.net"]);
    expect(db.tabelas.tab_whatsapp_campanha_envio[0]).toMatchObject({ status: "ignorado", motivo: "pediu para não receber" });
  });
  it("usa a conversa que já existe (mesmo sem o 9) e pula quem está com a equipe", async () => {
    const { campanhas, enviados } = montar({ tabelas: { tab_whatsapp_conversa: [
      { id: 5, loja_id: 1, jid: "551890000000@s.whatsapp.net", telefone: "551890000000", pausada: true },
      { id: 6, loja_id: 1, jid: "551890000001@s.whatsapp.net", telefone: "551890000001" },
    ] } });
    await criar(campanhas);
    await campanhas.rotina(AGORA);
    expect(enviados.map((e) => e.para)).toEqual(["551890000001@s.whatsapp.net"]);
  });
  it("pausa com o WhatsApp desconectado", async () => {
    const { db, campanhas, enviados } = montar({ tabelas: { tab_whatsapp_config: [loja(1, "desconectado")] } });
    await criar(campanhas);
    await campanhas.rotina(AGORA);
    expect(enviados).toHaveLength(0);
    expect(db.tabelas.tab_whatsapp_campanha[0]).toMatchObject({ status: "pausada", motivo_pausa: "desconectado" });
  });
  it("pausa depois de 3 falhas seguidas; número sem WhatsApp não conta", async () => {
    const semZap = Object.assign(new Error('{"exists":false}'), { status: 400 });
    const a = montar({ falhar: semZap });
    await criar(a.campanhas, 1, fones(5));
    for (let i = 0; i < 4; i += 1) await a.campanhas.rotina(depois(i * 3));
    expect(a.db.tabelas.tab_whatsapp_campanha[0].status).toBe("ativa");

    const b = montar({ falhar: Object.assign(new Error("fora do ar"), { status: 503 }) });
    await criar(b.campanhas, 1, fones(5));
    for (let i = 0; i < 4; i += 1) await b.campanhas.rotina(depois(i * 3));
    expect(b.db.tabelas.tab_whatsapp_campanha[0]).toMatchObject({ status: "pausada", motivo_pausa: "falhas" });
    expect(b.db.tabelas.tab_whatsapp_campanha_envio.filter((e) => e.status === "falhou")).toHaveLength(3);
  });
  it("pausa quando muita gente sai, e não deixa retomar", async () => {
    const { db, campanhas, enviados } = montar({ tabelas: { tab_whatsapp_campanha_envio: [], tab_whatsapp_crm_contato: [] } });
    const { id } = await criar(campanhas, 1, fones(20));
    db.tabelas.tab_whatsapp_campanha_envio.slice(0, 15).forEach((e) => { e.status = "enviado"; });
    db.tabelas.tab_whatsapp_crm_contato.push(...["18990000000", "1890000001"].map((telefone) => ({ loja_id: 1, telefone, nao_contatar: true, atualizado_em: depois(1).toISOString() })));
    await campanhas.rotina(AGORA);
    expect(enviados).toHaveLength(0);
    expect(db.tabelas.tab_whatsapp_campanha[0]).toMatchObject({ status: "pausada", motivo_pausa: "saidas" });
    expect((await campanhas.acao(1, id, "retomar", AGORA)).erro).toContain("sair");
    expect(await campanhas.acao(1, id, "cancelar", AGORA)).toEqual({ ok: true });
  });
  it("uma campanha aberta por loja, e uma loja não mexe na campanha da outra", async () => {
    const { db, campanhas } = montar();
    const { id } = await criar(campanhas);
    expect((await criar(campanhas)).erro).toContain("andamento");
    expect((await campanhas.acao(2, id, "cancelar", AGORA)).erro).toBe("Campanha não encontrada.");
    expect((await campanhas.situacao(2, AGORA)).campanha).toBeNull();
    expect((await campanhas.situacao(1, AGORA)).campanha).toMatchObject({ pendentes: 2, enviados: 0, status: "ativa" });
    expect(await campanhas.acao(1, id, "pausar", AGORA)).toEqual({ ok: true });
    expect(await campanhas.rotina(depois(5))).toEqual({ enviados: 0 });
    expect(await campanhas.acao(1, id, "retomar", depois(6))).toEqual({ ok: true });
    expect(db.tabelas.tab_whatsapp_campanha[0].status).toBe("ativa");
  });
  it("avisa quando falta a migration 336", async () => {
    const db = { rpc: async () => ({ data: null, error: { code: "42883", message: "function app_campanha_elegiveis does not exist" } }) };
    const c = criarCampanhas({ db, enviar: async () => {}, conversaDe: async () => ({}), roboPausado: () => false });
    await expect(c.criar(1, { mensagem: "Temos novidades hoje", telefones: fones(1) })).rejects.toThrow();
  });
});
