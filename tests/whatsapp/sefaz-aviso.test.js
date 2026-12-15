// Aviso por WhatsApp quando a SEFAZ cai (migration 349): decisão, textos, fila, limites e isolamento.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { criarSefazAvisos, decidirAviso, montarTexto, validarConfig, REGRAS, CONFIG_PADRAO } from "../../supabase/functions/whatsapp-evolution/sefazAviso.js";

const MIN = 60000;
const T0 = new Date("2026-12-15T15:00:00.000Z");
const em = (min) => new Date(T0.getTime() + min * MIN);
const iso = (d) => d.toISOString();

describe("o mapa de autorizadores da função é o mesmo da tela", () => {
  it("cópia idêntica de src/lib/fiscal/sefazMapa.js", () => {
    const norm = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
    expect(norm("supabase/functions/whatsapp-evolution/sefazMapa.js")).toBe(norm("src/lib/fiscal/sefazMapa.js"));
  });
});

describe("validarConfig", () => {
  it("normaliza números, tira repetidos e exige número para ligar", () => {
    const v = validarConfig({ ativo: true, telefones: ["(11) 99999-8888", "11999998888", ""], documentos: ["nfce", "xx"] });
    expect(v.campos).toMatchObject({ ativo: true, telefones: ["11999998888"], documentos: ["nfce"], avisar_volta: true, avisar_instavel: false });
    expect(validarConfig({ ativo: true, telefones: [], documentos: ["nfce"] }).erro).toMatch(/pelo menos um número/);
    expect(validarConfig({ ativo: true, telefones: ["11999998888"], documentos: [] }).erro).toMatch(/pelo menos um documento/);
    expect(validarConfig({ telefones: ["123"] }).erro).toMatch(/não é um celular/);
    expect(validarConfig({ telefones: Array.from({ length: 6 }, (_, i) => `1199999000${i}`) }).erro).toMatch(/No máximo 5/);
    expect(validarConfig({ minutos_instavel: 2 }).erro).toMatch(/entre 5 e 120/);
  });
  it("desligado pode ficar sem número (só guarda)", () => {
    expect(validarConfig({ ativo: false, telefones: [], documentos: [] }).campos.ativo).toBe(false);
  });
});

describe("decidirAviso", () => {
  const config = { ...CONFIG_PADRAO, ativo: true };
  const item = (status, desdeMin, coletadoMin = 0) => ({ status, desde: iso(em(desdeMin)), coletado_em: iso(em(coletadoMin)) });
  const decidir = (it, ultimo = null, cfg = config, agoraMin = 0) => decidirAviso({ config: cfg, item: it, ultimo, agora: em(agoraMin) });

  it("fora do ar há 2 min ou mais avisa; antes disso não", () => {
    expect(decidir(item("indisponivel", -1))).toBeNull();
    expect(decidir(item("indisponivel", -2))).toEqual({ tipo: "caiu" });
  });
  it("não repete o aviso da mesma queda", () => {
    expect(decidir(item("indisponivel", -10), { tipo: "caiu", criado_em: iso(em(-8)) })).toBeNull();
  });
  it("dado velho ou sem dados nunca avisa", () => {
    expect(decidir(item("indisponivel", -30, -11))).toBeNull();
    expect(decidir(item("sem_dados", -30))).toBeNull();
    expect(decidir(null)).toBeNull();
  });
  it("instável só avisa se a loja pediu e depois do tempo escolhido", () => {
    expect(decidir(item("instavel", -60))).toBeNull();
    const cfg = { ...config, avisar_instavel: true, minutos_instavel: 15 };
    expect(decidir(item("instavel", -14), null, cfg)).toBeNull();
    expect(decidir(item("instavel", -15), null, cfg)).toEqual({ tipo: "instavel" });
  });
  it("instável que piora para fora do ar avisa a queda", () => {
    expect(decidir(item("indisponivel", -5), { tipo: "instavel", criado_em: iso(em(-20)) })).toEqual({ tipo: "caiu" });
  });
  it("só avisa a volta depois de um aviso de queda e de 3 min estável", () => {
    const caiu = { tipo: "caiu", criado_em: iso(em(-30)) };
    expect(decidir(item("operando", -2), caiu)).toBeNull();
    expect(decidir(item("operando", -3), caiu)).toEqual({ tipo: "voltou" });
    expect(decidir(item("operando", -30), null)).toBeNull();
    expect(decidir(item("operando", -30), { tipo: "voltou", criado_em: iso(em(-20)) })).toBeNull();
  });
  it("sem 'avisar a volta' só encerra o episódio, em silêncio", () => {
    expect(decidir(item("operando", -5), { tipo: "caiu", criado_em: iso(em(-30)) }, { ...config, avisar_volta: false })).toEqual({ tipo: "voltou", silencioso: true });
  });
  it("oscilação: nova queda logo depois de avisar a volta espera 15 min", () => {
    expect(decidir(item("indisponivel", -3), { tipo: "voltou", criado_em: iso(em(-5)) })).toBeNull();
    expect(decidir(item("indisponivel", -3), { tipo: "voltou", criado_em: iso(em(-16)) })).toEqual({ tipo: "caiu" });
  });
});

describe("montarTexto", () => {
  const base = { desde: iso(new Date("2026-12-15T17:32:00Z")), agora: em(0) };
  it("NFC-e: tranquiliza e explica a contingência; mostra a hora de Brasília e quem atende", () => {
    const t = montarTexto({ tipo: "caiu", documento: "nfce", uf: "SP", ...base });
    expect(t).toContain("SEFAZ fora do ar · NFC-e (SP)");
    expect(t).toContain("SEFAZ-SP está indisponível desde 14:32");
    expect(t).toContain("contingência off-line");
  });
  it("UF atendida pela SVRS cita a SVRS; NF-e cita a contingência da UF", () => {
    expect(montarTexto({ tipo: "caiu", documento: "nfce", uf: "RJ", ...base })).toContain("SVRS (que atende RJ)");
    expect(montarTexto({ tipo: "caiu", documento: "nfe", uf: "SP", ...base })).toContain("SVC-AN");
    expect(montarTexto({ tipo: "caiu", documento: "nfe", uf: "BA", ...base })).toContain("SVC-RS");
  });
  it("volta traz a duração", () => {
    const t = montarTexto({ tipo: "voltou", documento: "nfce", uf: "SP", ultimoDesde: iso(em(-26)), desde: iso(em(-3)), agora: em(0) });
    expect(t).toContain("normalizada");
    expect(t).toContain("26 min");
  });
  it("teste não alarma", () => {
    expect(montarTexto({ tipo: "teste", documento: "nfce", uf: "SP", agora: em(0) })).toContain("Teste do aviso");
  });
});

// ── banco falso (mesma forma do supabase-js, só o que o módulo usa) ──
function bancoFalso(inicial = {}) {
  const tabelas = structuredClone(inicial);
  let seq = 0;
  const from = (nome) => {
    const linhas = () => (tabelas[nome] ||= []);
    const filtros = [];
    let acao = "select", carga, um = false, contar = false, ordem = null, teto = Infinity, onConflict = null;
    const q = {
      select: (_c, o) => { contar = Boolean(o?.head); return q; },
      insert: (v) => { acao = "insert"; carga = v; return q; },
      update: (v) => { acao = "update"; carga = v; return q; },
      upsert: (v, o) => { acao = "upsert"; carga = v; onConflict = o?.onConflict; return q; },
      eq: (k, v) => { filtros.push((l) => l[k] === v); return q; },
      neq: (k, v) => { filtros.push((l) => l[k] !== v); return q; },
      in: (k, v) => { filtros.push((l) => v.includes(l[k])); return q; },
      gte: (k, v) => { filtros.push((l) => l[k] != null && l[k] >= v); return q; },
      order: (k, o) => { ordem = [k, o?.ascending === false ? -1 : 1]; return q; },
      limit: (n) => { teto = n; return q; },
      maybeSingle: () => { um = true; return q; },
      then: (ok, falha) => Promise.resolve().then(() => {
        let res;
        if (acao === "insert") {
          const v = { id: ++seq, criado_em: carga.criado_em || iso(tabelas.__agora || T0), enviados: 0, falhas: 0, ...carga };
          if (nome === "tab_sefaz_aviso" && v.tipo !== "teste" && linhas().some((l) => l.loja_id === v.loja_id && l.documento === v.documento && l.tipo === v.tipo && l.desde === v.desde)) {
            return { data: null, error: { code: "23505", message: "duplicate key" } };
          }
          linhas().push(v);
          return { data: null, error: null };
        }
        if (acao === "upsert") {
          const antes = linhas().find((l) => l[onConflict] === carga[onConflict]);
          if (antes) Object.assign(antes, carga); else linhas().push({ ...carga });
          return { data: null, error: null };
        }
        res = linhas().filter((l) => filtros.every((f) => f(l)));
        if (acao === "update") { res.forEach((l) => Object.assign(l, carga)); return { data: null, error: null }; }
        if (ordem) res = [...res].sort((a, b) => (a[ordem[0]] > b[ordem[0]] ? ordem[1] : -ordem[1]));
        res = res.slice(0, teto);
        if (contar) return { count: res.length, data: null, error: null };
        return { data: um ? res[0] || null : res, error: null };
      }).then(ok, falha),
    };
    return q;
  };
  return { from, tabelas };
}

function cenario({ status, whatsapp = "conectado", config = {}, agora = T0, uf = "SP", telefones = ["11999998888", "11988887777"] } = {}) {
  const banco = bancoFalso({
    tab_sefaz_aviso_config: [{ loja_id: 1, ativo: true, telefones, documentos: ["nfce", "nfe"], avisar_instavel: false, minutos_instavel: 15, avisar_volta: true, ...config }],
    tab_sefaz_status: status,
    tab_whatsapp_config: [{ loja_id: 1, status: whatsapp, instancia: "hml-loja-1" }],
  });
  banco.tabelas.__agora = agora;
  const enviadas = [];
  const servico = criarSefazAvisos({
    db: banco, ufDaLoja: async () => uf, agora: () => banco.tabelas.__agora,
    conversaDe: async (_l, jid) => ({ id: 1, jid, telefone: jid.split("@")[0] }),
    enviar: async (_cfg, conversa, texto) => { enviadas.push({ para: conversa.telefone, texto }); },
  });
  return { banco, servico, enviadas, ir: (min) => { banco.tabelas.__agora = em(min); } };
}
const linhaStatus = (modelo, autorizador, status, desdeMin, coletadoMin = 0) => ({ modelo, autorizador, status, desde: iso(em(desdeMin)), coletado_em: iso(em(coletadoMin)) });

describe("rotina", () => {
  it("SEFAZ-SP cai: avisa todos os números uma vez só, na NFC-e e na NF-e", async () => {
    const { servico, enviadas, banco } = cenario({ status: [linhaStatus("nfce", "SP", "indisponivel", -5), linhaStatus("nfe", "SP", "operando", -300)] });
    expect((await servico.rotina(T0)).enviados).toBe(1);
    expect(enviadas.map((e) => e.para)).toEqual(["5511999998888", "5511988887777"]);
    expect(enviadas[0].texto).toContain("NFC-e (SP)");
    expect(banco.tabelas.tab_sefaz_aviso[0]).toMatchObject({ tipo: "caiu", documento: "nfce", status: "enviado", enviados: 2 });
    await servico.rotina(T0);
    expect(enviadas).toHaveLength(2); // nada repetido
  });

  it("acompanha o ciclo: cai, avisa, volta, avisa a volta", async () => {
    const c = cenario({ status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    await c.servico.rotina(T0);
    c.banco.tabelas.tab_sefaz_status = [linhaStatus("nfce", "SP", "operando", 0, 4)];
    c.ir(4);
    await c.servico.rotina(em(4));
    expect(c.banco.tabelas.tab_sefaz_aviso.map((a) => a.tipo)).toEqual(["caiu", "voltou"]);
    expect(c.enviadas.at(-1).texto).toContain("normalizada");
    expect(c.enviadas.at(-1).texto).toContain("9 min"); // do aviso de queda (-5) até a volta (+4)
  });

  it("outra UF não é afetada: SP fora do ar não avisa uma loja do RJ (SVRS)", async () => {
    const { servico, enviadas } = cenario({ uf: "RJ", status: [linhaStatus("nfce", "SP", "indisponivel", -5), linhaStatus("nfce", "SVRS", "operando", -100)] });
    await servico.rotina(T0);
    expect(enviadas).toHaveLength(0);
  });

  it("loja com aviso desligado ou sem WhatsApp conectado não envia; espera e entrega quando conectar", async () => {
    const desligada = cenario({ config: { ativo: false }, status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    expect((await desligada.servico.rotina(T0)).enviados).toBe(0);

    const sem = cenario({ whatsapp: "desconectado", status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    await sem.servico.rotina(T0);
    expect(sem.enviadas).toHaveLength(0);
    expect(sem.banco.tabelas.tab_sefaz_aviso[0].status).toBe("pendente");
    sem.banco.tabelas.tab_whatsapp_config[0].status = "conectado";
    sem.ir(10);
    sem.banco.tabelas.tab_sefaz_status = [linhaStatus("nfce", "SP", "indisponivel", -5, 10)];
    await sem.servico.rotina(em(10));
    expect(sem.enviadas).toHaveLength(2);
  });

  it("desiste de avisos pendentes com mais de 30 minutos", async () => {
    const c = cenario({ whatsapp: "desconectado", status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    await c.servico.rotina(T0);
    c.banco.tabelas.tab_whatsapp_config[0].status = "conectado";
    c.banco.tabelas.tab_sefaz_status = [linhaStatus("nfce", "SP", "indisponivel", -5, 40)];
    c.ir(40);
    await c.servico.rotina(em(40));
    expect(c.enviadas).toHaveLength(0);
  });

  it("falha de envio num número não impede o outro e não perde o aviso", async () => {
    const c = cenario({ status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    let chamadas = 0;
    const servico = criarSefazAvisos({
      db: c.banco, ufDaLoja: async () => "SP", agora: () => T0,
      conversaDe: async (_l, jid) => ({ id: 1, jid, telefone: jid.split("@")[0] }),
      enviar: async () => { chamadas += 1; if (chamadas === 1) throw new Error("sem WhatsApp"); },
    });
    await servico.rotina(T0);
    expect(c.banco.tabelas.tab_sefaz_aviso[0]).toMatchObject({ status: "enviado", enviados: 1, falhas: 1 });
  });

  it("limite de avisos por dia", async () => {
    const c = cenario({ status: [linhaStatus("nfce", "SP", "indisponivel", -5)] });
    c.banco.tabelas.tab_sefaz_aviso = Array.from({ length: REGRAS.maxPorDia }, (_, i) => ({ id: 900 + i, loja_id: 1, documento: "cte", tipo: "caiu", desde: `2026-12-15T0${i % 9}:00:00Z`, status: "enviado", criado_em: iso(em(-60)) }));
    await c.servico.rotina(T0);
    expect(c.enviadas).toHaveLength(0);
    expect(c.banco.tabelas.tab_sefaz_aviso.at(-1).status).toBe("limitado");
  });

  it("sem nenhuma loja ligada não faz nada; sem a migration avisa em vez de quebrar", async () => {
    const vazio = criarSefazAvisos({ db: bancoFalso({ tab_sefaz_aviso_config: [] }), ufDaLoja: async () => "SP", conversaDe: async () => ({}), enviar: async () => {} });
    expect(await vazio.rotina(T0)).toEqual({ enviados: 0 });
    const semTabela = criarSefazAvisos({
      db: { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { code: "42P01", message: 'relation "tab_sefaz_aviso_config" does not exist' } }) }) }) },
      ufDaLoja: async () => "SP", conversaDe: async () => ({}), enviar: async () => {},
    });
    expect(await semTabela.rotina(T0)).toMatchObject({ semMigration: true });
  });
});

describe("tela: situação, salvar e teste", () => {
  it("salvar guarda só o que o servidor validou e teste respeita o limite por hora", async () => {
    const c = cenario({ status: [] });
    const r = await c.servico.salvar(1, { ativo: true, telefones: ["(11) 99999-8888"], documentos: ["nfce"] }, "gestor@loja.com");
    expect(r.ok).toBe(true);
    expect(c.banco.tabelas.tab_sefaz_aviso_config[0]).toMatchObject({ telefones: ["11999998888"], atualizado_por: "gestor@loja.com" });
    for (let i = 0; i < REGRAS.maxTestesPorHora; i += 1) expect((await c.servico.teste(1)).ok).toBe(true);
    expect((await c.servico.teste(1)).erro).toMatch(/No máximo 3 testes/);
    const s = await c.servico.situacao(1);
    expect(s).toMatchObject({ ok: true, uf: "SP", whatsapp_conectado: true });
    expect(s.avisos).toHaveLength(3);
  });
  it("teste exige número salvo e WhatsApp conectado", async () => {
    const sem = cenario({ status: [], telefones: [] });
    expect((await sem.servico.teste(1)).erro).toMatch(/Salve pelo menos um número/);
    const off = cenario({ status: [], whatsapp: "desconectado" });
    expect((await off.servico.teste(1)).erro).toMatch(/não está conectado/);
  });
});

describe("migration 349", () => {
  const sql = readFileSync("supabase/migrations/349_sefaz_aviso_whatsapp.sql", "utf8");
  it("tabelas fechadas para o app, desligado por padrão, uma rotina por minuto só se houver loja ligada", () => {
    expect(sql.match(/enable row level security/g)).toHaveLength(2);
    expect(sql).not.toMatch(/to authenticated|to anon/);
    expect(sql).toContain("ativo            boolean not null default false");
    expect(sql).toContain("where ativo");
    expect(sql).toContain("'* * * * *'");
    expect(sql).toContain("uq_tab_sefaz_aviso_episodio");
    expect(sql).not.toMatch(/^\s*(begin|commit)\s*;/m);
  });
});
