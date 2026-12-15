// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { lerPortal, lerSvrs, lerContingencia } from "./paginas.js";
import { monitorSefaz, URLS } from "./coleta.js";
import { processarMonitor, segredoDoAgendador } from "./servico.js";
import { autorizadorDe, autorizadoresDe, ufsDoAutorizador, contingenciaDe, UFS_SEFAZ } from "../../../src/lib/fiscal/sefazMapa.js";

// Trechos das páginas oficiais capturadas em 15/12/2026.
const fx = (n) => readFileSync(new URL(`./__fixtures__/${n}`, import.meta.url), "utf8");
const PAGINAS = {
  [URLS.nfe]: fx("nfe-disponibilidade.html"),
  [URLS.nfeInicio]: fx("nfe-contingencia.html"),
  [URLS.cte]: fx("cte-disponibilidade.html"),
  [URLS.svrsNfce]: fx("svrs-nfce.html"),
  [URLS.svrsNfe]: fx("svrs-nfe.html"),
};

describe("mapa de autorizadores", () => {
  const enderecos = JSON.parse(readFileSync(new URL("../sefaz/enderecos.json", import.meta.url), "utf8"));
  const host = (u) => new URL(u).hostname;

  it("confere com a tabela oficial de endereços usada na emissão", () => {
    for (const uf of UFS_SEFAZ) {
      const h55 = host(enderecos[uf]["55"].producao.StatusServico);
      const aut55 = autorizadorDe("nfe", uf);
      expect(aut55 === "SVRS", `nfe ${uf}`).toBe(h55 === "nfe.svrs.rs.gov.br");
      expect(aut55 === "SVAN", `nfe ${uf}`).toBe(h55 === "www.sefazvirtual.fazenda.gov.br");
      expect(autorizadorDe("nfce", uf) === "SVRS", `nfce ${uf}`).toBe(host(enderecos[uf]["65"].producao.StatusServico) === "nfce.svrs.rs.gov.br");
    }
  });

  it("contingência: NF-e igual à tabela de SVC; NFC-e sem SVC; CT-e conforme o portal do CT-e", () => {
    for (const [svc, ufs] of Object.entries(enderecos.svc)) for (const uf of ufs) expect(contingenciaDe("nfe", uf), uf).toBe(svc);
    expect(contingenciaDe("nfce", "SP")).toBeNull();
    expect(contingenciaDe("cte", "SP")).toBe("SVC-RS");
    expect(contingenciaDe("cte", "BA")).toBe("SVC-SP");
    expect(ufsDoAutorizador("cte", "SVSP")).toEqual(["AP", "PE", "RR"]);
    expect(autorizadoresDe("nfce")).toContain("SP");
  });
});

describe("leitura das páginas oficiais", () => {
  it("portal da NF-e: um status por autorizador, com o horário da verificação", () => {
    const r = lerPortal(PAGINAS[URLS.nfe]);
    expect(Object.keys(r.autorizadores)).toHaveLength(14);
    expect(r.autorizadores.SP).toEqual({ status: "operando", motivo: null });
    expect(r.autorizadores.BA.status).toBe("instavel");
    expect(r.autorizadores.BA.motivo).toContain("Autorização (amarelo)");
    expect(r.verificadoEm).toBe("2026-12-15T04:27:09.000Z");
  });

  it("bola vermelha na autorização = indisponível; só cadastro vermelho não conta", () => {
    const linha = (cores) => `<table><tr><th>Autorizador</th><th>Autorização4</th><th>Consulta Cadastro4</th></tr><tr><td>XX</td>${cores.map((c) => `<td><img src="imagens/bola_${c}_P.png"></td>`).join("")}</tr></table>`;
    expect(lerPortal(linha(["vermelho", "verde"])).autorizadores.XX.status).toBe("indisponivel");
    expect(lerPortal(linha(["verde", "vermelho"])).autorizadores.XX.status).toBe("operando");
  });

  it("CT-e e SVRS", () => {
    expect(Object.keys(lerPortal(PAGINAS[URLS.cte]).autorizadores).sort()).toEqual(["MG", "MS", "MT", "PR", "RS", "SP", "SVRS", "SVSP"]);
    const s = lerSvrs(PAGINAS[URLS.svrsNfce]);
    expect(s.autorizadores.SVRS.status).toBe("operando");
    expect(s.autorizadores.RS.status).toBe("operando");
    expect(s.manutencao).toContain("manutenção");
  });

  it("leiaute desconhecido nunca vira operando", () => {
    expect(lerPortal("<html>manutenção</html>").autorizadores).toEqual({});
    expect(lerSvrs("<html></html>").autorizadores).toEqual({});
    expect(lerContingencia("<html></html>")).toBeNull();
  });

  it("contingência SVC-AN ativada lista as UFs", () => {
    expect(lerContingencia(PAGINAS[URLS.nfeInicio])).toEqual({ ativa: [], agendada: [] });
    const c = lerContingencia("<table><caption>Contingência Ativada na SVC-AN</caption><tr><th>UF</th><th>Início</th></tr><tr><td>SP</td><td>15/12/2026 10:00</td></tr></table>");
    expect(c.ativa).toEqual([{ svc: "SVC-AN", texto: "SP · 15/12/2026 10:00", ufs: ["SP"] }]);
  });
});

function bancoFalso(coletaInicial = {}) {
  const estado = { coleta: { id: 1, ...coletaInicial }, status: new Map(), historico: [] };
  const db = {
    lerColeta: async () => ({ ...estado.coleta }),
    reservar: async (campo, antesDe, agora) => {
      if (estado.coleta[campo] && new Date(estado.coleta[campo]) >= antesDe) return false;
      estado.coleta[campo] = agora.toISOString();
      return true;
    },
    atualizarColeta: async (p) => { Object.assign(estado.coleta, p); },
    lerStatus: async () => [...estado.status.values()],
    gravarStatus: async (ls) => { for (const l of ls) estado.status.set(`${l.modelo}:${l.autorizador}`, l); },
    gravarHistorico: async (ls) => { estado.historico.push(...ls); },
    lerHistorico: async () => estado.historico,
    limparHistorico: async () => {},
    limparHoras: async () => {},
  };
  return { db, estado };
}
const baixarFixture = async (url) => PAGINAS[url];
const em = (min) => () => new Date(Date.UTC(2026, 11, 15, 12, min));

describe("coleta", () => {
  it("sem certificado: grava as páginas públicas e não consulta a SEFAZ", async () => {
    const { db, estado } = bancoFalso();
    const consultar = vi.fn();
    const r = await monitorSefaz({ db, baixar: baixarFixture, consultar, agora: em(0) });
    expect(consultar).not.toHaveBeenCalled();
    expect(estado.status.get("nfe:SP").status).toBe("operando");
    expect(estado.status.get("nfce:SVRS").fonte).toBe("svrs");
    expect(estado.status.get("cte:SVSP").status).toBe("operando");
    expect(estado.status.has("nfce:SP")).toBe(false);
    // 1ª leitura: só o que tem problema entra no histórico.
    expect(estado.historico.map((h) => `${h.modelo}:${h.autorizador}`)).toEqual(["nfe:BA"]);
    expect(r.ok).toBe(true);
  });

  it("não repete a coleta antes do intervalo", async () => {
    const { db } = bancoFalso();
    const baixar = vi.fn(baixarFixture);
    await monitorSefaz({ db, baixar, agora: em(0) });
    await monitorSefaz({ db, baixar, agora: () => new Date(Date.UTC(2026, 11, 15, 12, 0, 30)) });
    expect(baixar).toHaveBeenCalledTimes(5);
    await monitorSefaz({ db, baixar, agora: em(1) });
    expect(baixar).toHaveBeenCalledTimes(10);
  });

  it("fonte fora do ar não apaga o último dado e é informada", async () => {
    const { db, estado } = bancoFalso();
    await monitorSefaz({ db, baixar: baixarFixture, agora: em(0) });
    const antes = estado.status.get("cte:SP").coletado_em;
    const r = await monitorSefaz({ db, baixar: async (u) => { if (u === URLS.cte) throw new Error("HTTP 503"); return PAGINAS[u]; }, agora: em(5) });
    expect(estado.status.get("cte:SP").coletado_em).toBe(antes);
    expect(r.coleta.fontes.cte).toEqual({ ok: false, erro: "HTTP 503" });
  });

  const credencial = async () => ({ pfx: Buffer.from("x"), senha: "s" });

  it("com certificado: consulta só quem não tem página pública; 1 falha = instável, 2 = indisponível", async () => {
    const { db, estado } = bancoFalso({ loja_certificado_id: 7 });
    const consultar = vi.fn(async (p) => {
      if (p.autorizador === "SVC-RS") return { cStat: p.uf === "GO" ? 107 : 114 };
      if (p.uf === "SP") return { code: "TEMPO_ESGOTADO" };
      return { cStat: 107 };
    });
    const r = await monitorSefaz({ db, baixar: baixarFixture, consultar, credencial, agora: em(0) });
    const nfce = consultar.mock.calls.map(([p]) => p).filter((p) => p.modelo === 65).map((p) => p.uf).sort();
    expect(nfce).toEqual(["AM", "GO", "MG", "MS", "MT", "PR", "SP"]);
    expect(estado.status.get("nfce:SP").status).toBe("instavel");
    expect(estado.status.get("nfce:MG").status).toBe("operando");
    expect(r.contingencia.ativa).toEqual([{ svc: "SVC-RS", ufs: ["GO"], texto: "SVC-RS habilitada para GO" }]);

    await monitorSefaz({ db, baixar: baixarFixture, consultar, credencial, agora: em(6) });
    expect(estado.status.get("nfce:SP").status).toBe("indisponivel");
  });

  it("respeita o intervalo da consulta direta (consumo indevido)", async () => {
    const { db } = bancoFalso({ loja_certificado_id: 7 });
    const consultar = vi.fn(async () => ({ cStat: 107 }));
    await monitorSefaz({ db, baixar: baixarFixture, consultar, credencial, agora: em(0) });
    const n = consultar.mock.calls.length;
    await monitorSefaz({ db, baixar: baixarFixture, consultar, credencial, agora: em(2) }, { manual: true });
    expect(consultar).toHaveBeenCalledTimes(n);
  });

  it("se nada responde (certificado/rede), não marca as SEFAZ como fora do ar", async () => {
    const { db, estado } = bancoFalso({ loja_certificado_id: 7 });
    const r = await monitorSefaz({ db, baixar: baixarFixture, consultar: async () => ({ code: "CONEXAO" }), credencial, agora: em(0) });
    expect(estado.status.get("nfce:SP").status).toBe("sem_dados");
    expect(r.coleta.diretaErro).toContain("certificado");
  });
});

describe("acesso pela API", () => {
  const deps = (extra = {}) => ({ ...bancoFalso(), baixar: baixarFixture, logado: async () => true, superAdmin: async () => false, ...extra });

  it("exige login, salvo o agendador com o segredo", async () => {
    expect((await processarMonitor({ acao: "sefaz_monitor" }, deps({ logado: async () => false }))).status).toBe(401);
    expect((await processarMonitor({ acao: "sefaz_monitor" }, deps({ logado: async () => false }), { agendado: true })).status).toBe(200);
  });

  it("só o administrador geral escolhe o certificado", async () => {
    const d = deps();
    expect((await processarMonitor({ acao: "sefaz_monitor_config", lojaId: 1 }, d)).status).toBe(403);
    expect(d.estado.coleta.loja_certificado_id).toBeUndefined();
  });

  it("recusa empresa sem certificado", async () => {
    const r = await processarMonitor({ acao: "sefaz_monitor_config", lojaId: 1 }, deps({ superAdmin: async () => true, credencial: async () => ({ erro: "SEM_CERTIFICADO" }) }));
    expect(r.status).toBe(400);
  });

  it("avisa quando a migration 339 não foi aplicada", async () => {
    const d = deps();
    d.db.lerColeta = async () => { throw Object.assign(new Error("x"), { code: "MIGRACAO_PENDENTE" }); };
    const r = await processarMonitor({ acao: "sefaz_monitor" }, d);
    expect(r).toMatchObject({ status: 503, corpo: { code: "MIGRACAO_PENDENTE" } });
  });

  it("segredo do agendador: vazio ou curto nunca vale", () => {
    const req = (v) => ({ headers: { "x-sefaz-monitor-secret": v } });
    expect(segredoDoAgendador(req(""), "")).toBe(false);
    expect(segredoDoAgendador(req("abc"), "abc")).toBe(false);
    expect(segredoDoAgendador(req("a".repeat(32)), "a".repeat(32))).toBe(true);
    expect(segredoDoAgendador(req("b".repeat(32)), "a".repeat(32))).toBe(false);
  });

  it("aceita o segredo próprio do monitor ou o do agendador de releases, nunca um terceiro", () => {
    const req = (v) => ({ headers: { "x-sefaz-monitor-secret": v } });
    const dois = ["m".repeat(32), "r".repeat(40)];
    expect(segredoDoAgendador(req("m".repeat(32)), dois)).toBe(true);
    expect(segredoDoAgendador(req("r".repeat(40)), dois)).toBe(true);
    expect(segredoDoAgendador(req("x".repeat(40)), dois)).toBe(false);
    expect(segredoDoAgendador(req("r".repeat(40)), [undefined, ""])).toBe(false);
  });
});

describe("migration 339", () => {
  const sql = readFileSync("supabase/migrations/339_monitor_sefaz.sql", "utf8");
  it("é idempotente, sem transação solta e sem acesso direto do app", () => {
    expect(sql).not.toMatch(/^\s*(begin|commit)\s*;/im);
    expect(sql.match(/create table(?! if not exists)/g)).toBeNull();
    expect(sql.match(/enable row level security/g)).toHaveLength(3);
    expect(sql).not.toMatch(/to authenticated|to anon/);
  });
});

describe("leituras minuto a minuto (gráfico)", () => {
  const comHoras = () => {
    const b = bancoFalso();
    const horas = new Map();
    Object.assign(b.db, {
      lerHora: async (h) => [...horas.values()].filter((r) => r.hora === h),
      gravarHoras: async (ls) => { for (const l of ls) horas.set(`${l.modelo}:${l.autorizador}:${l.hora}`, l); },
      lerHoras: async (chaves, desde) => [...horas.values()].filter((r) => new Date(r.hora) >= desde && chaves.some((c) => c.modelo === r.modelo && c.autorizador === r.autorizador)),
      limparHoras: async () => {},
    });
    return { ...b, horas };
  };

  it("marca cada minuto na linha da hora e devolve só as da UF pedida", async () => {
    const { db, horas } = comHoras();
    await monitorSefaz({ db, baixar: baixarFixture, agora: em(0) });
    await monitorSefaz({ db, baixar: baixarFixture, agora: em(5) });
    const { minutos } = horas.get("nfe:BA:2026-12-15T12:00:00.000Z");
    expect(minutos).toBe("i....i".padEnd(60, "."));
    expect(horas.get("nfe:SP:2026-12-15T12:00:00.000Z").minutos.slice(0, 6)).toBe("o....o");
    const r = await processarMonitor({ acao: "sefaz_monitor_horas", uf: "BA" }, { db, agora: em(6), logado: async () => true });
    expect(r.status).toBe(200);
    expect(r.corpo.horas.map((h) => `${h.modelo}:${h.autorizador}`).sort()).toEqual(["cte:SVRS", "nfce:SVRS", "nfe:BA"]);
  });

  it("sem a migration 347 o monitor continua e o gráfico avisa", async () => {
    const { db } = bancoFalso();
    const falta = async () => { throw Object.assign(new Error("x"), { code: "MIGRACAO_PENDENTE", migracao: 347 }); };
    Object.assign(db, { lerHora: falta, lerHoras: falta, limparHoras: falta });
    expect((await monitorSefaz({ db, baixar: baixarFixture, agora: em(0) })).ok).toBe(true);
    const r = await processarMonitor({ acao: "sefaz_monitor_horas", uf: "SP" }, { db, logado: async () => true });
    expect(r.corpo.erro).toContain("347");
  });

  it("recusa estado inválido e exige login", async () => {
    const d = { ...bancoFalso(), logado: async () => true };
    expect((await processarMonitor({ acao: "sefaz_monitor_horas", uf: "XX" }, d)).status).toBe(400);
    expect((await processarMonitor({ acao: "sefaz_monitor_horas", uf: "SP" }, { ...d, logado: async () => false })).status).toBe(401);
  });
});

describe("migration 347", () => {
  const sql = readFileSync("supabase/migrations/347_monitor_sefaz_horas.sql", "utf8");
  it("tabela fechada para o app e coleta agendada de 1 em 1 minuto", () => {
    expect(sql).toContain("enable row level security");
    expect(sql).not.toMatch(/to authenticated|to anon/);
    expect(sql).toContain("'* * * * *'");
    expect(sql).not.toMatch(/^\s*(begin|commit)\s*;/m);
  });
});
