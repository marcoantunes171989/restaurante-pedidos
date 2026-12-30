// Aviso de mudança fiscal (migration 388): só aprovada e que afeta a loja, sem repetir, com limite e sem despejar histórico.
import { describe, expect, it, vi } from "vitest";
import { criarFiscalAvisos, REGRAS_FISCAL, textoAvisoFiscal, validarAvisoFiscal } from "../../supabase/functions/whatsapp-evolution/fiscalAviso.js";

const T0 = new Date("2027-01-10T12:00:00Z");
const PUB = { id: 1, status: "aprovada", titulo: "NT de teste", resumo: "Muda o campo X da nota.", link: "https://www.nfe.fazenda.gov.br/x", vigencia: "2027-04-05", regimes: ["4"], modelos: ["nfce"], ufs: [], revisado_em: "2027-01-10T11:00:00Z" };
const LOJA = { crt: "4", uf: "SP", nfce: true, nfe: false };

function banco(tabelas) {
  let seq = 0;
  const from = (nome) => {
    const linhas = (tabelas[nome] ||= []); const filtros = []; let acao = "select", carga, um = false, contar = false;
    const q = {
      select: (_c, o) => { contar = !!o?.head; return q; }, insert: (v) => { acao = "insert"; carga = v; return q; }, update: (v) => { acao = "update"; carga = v; return q; },
      eq: (k, v) => { filtros.push((l) => l[k] === v); return q; }, gte: (k, v) => { filtros.push((l) => l[k] != null && l[k] >= v); return q; }, order: () => q, maybeSingle: () => { um = true; return q; },
      then: (ok, no) => Promise.resolve().then(() => {
        if (acao === "insert") {
          if (linhas.some((l) => l.publicacao_id === carga.publicacao_id && l.loja_id === carga.loja_id && l.canal === carga.canal)) return { error: { code: "23505", message: "dup" } };
          linhas.push({ id: ++seq, status: "pendente", tentativas: 0, ...carga }); return { error: null };
        }
        const r = linhas.filter((l) => filtros.every((f) => f(l)));
        if (acao === "update") { r.forEach((l) => Object.assign(l, carga)); return { error: null }; }
        return contar ? { count: r.length, error: null } : { data: um ? r[0] || null : r, error: null };
      }).then(ok, no),
    };
    return q;
  };
  return { from, tabelas };
}
function cenario({ pubs = [PUB], config = {}, loja = LOJA, zap = true, email = null } = {}) {
  const db = banco({ tab_sefaz_aviso_config: [{ loja_id: 9, ativo: true, avisar_atualizacoes: true, telefones: ["18999990000"], emails: [], ...config }], tab_fiscal_publicacao: pubs });
  const enviarWhatsapp = vi.fn(async () => zap);
  return { db, enviarWhatsapp, servico: criarFiscalAvisos({ db, emitenteDaLoja: async () => loja, enviarWhatsapp, enviarEmail: email, agora: () => T0 }) };
}

describe("rotina do aviso fiscal", () => {
  it("manda uma vez só, com o texto aprovado, a data e o link oficial", async () => {
    const c = cenario();
    expect(await c.servico.rotina()).toEqual({ enviados: 1 });
    expect(await c.servico.rotina()).toEqual({ enviados: 0 });
    expect(c.enviarWhatsapp).toHaveBeenCalledTimes(1);
    expect(c.enviarWhatsapp.mock.calls[0][2]).toBe(textoAvisoFiscal(PUB));
    expect(textoAvisoFiscal(PUB)).toMatch(/05\/04\/2027[\s\S]*nfe\.fazenda\.gov\.br/);
  });
  it("não manda: opção desligada, aviso desligado, não aprovada, antiga, outro regime ou loja sem regime", async () => {
    const casos = [{ config: { avisar_atualizacoes: false } }, { config: { ativo: false } }, { pubs: [{ ...PUB, status: "a_revisar" }] },
      { pubs: [{ ...PUB, revisado_em: "2027-01-01T00:00:00Z" }] }, { pubs: [{ ...PUB, regimes: ["3"] }] }, { loja: { ...LOJA, crt: null } }];
    for (const caso of casos) { const c = cenario(caso); await c.servico.rotina(); expect(c.enviarWhatsapp, JSON.stringify(caso)).not.toHaveBeenCalled(); }
  });
  it("falha: tenta de novo até o limite e desiste", async () => {
    const c = cenario({ zap: false });
    for (let i = 0; i < 5; i += 1) await c.servico.rotina();
    expect(c.enviarWhatsapp).toHaveBeenCalledTimes(REGRAS_FISCAL.maxTentativas);
    expect(c.db.tabelas.tab_fiscal_aviso_envio[0]).toMatchObject({ status: "falhou" });
  });
  it("respeita o limite por dia", async () => {
    const c = cenario({ pubs: Array.from({ length: 8 }, (_, i) => ({ ...PUB, id: i + 1 })) });
    expect((await c.servico.rotina()).enviados).toBe(REGRAS_FISCAL.maxPorDia);
  });
  it("e-mail só sai com o serviço configurado e destinatário cadastrado", async () => {
    const email = vi.fn(async () => true);
    const c = cenario({ email, config: { emails: ["dono@loja.com"] } });
    expect((await c.servico.rotina()).enviados).toBe(2);
    expect(email.mock.calls[0]).toEqual([["dono@loja.com"], "Mudança fiscal: NT de teste", expect.not.stringContaining("*")]);
    const sem = cenario({ config: { emails: ["dono@loja.com"] } });
    expect((await sem.servico.rotina()).enviados).toBe(1);
  });
  it("sem a migration 388 não quebra o aviso de SEFAZ", async () => {
    const q = { select: () => q, eq: () => q, then: (ok) => ok({ data: null, error: { code: "42703" } }) };
    expect(await criarFiscalAvisos({ db: { from: () => q }, emitenteDaLoja: vi.fn(), enviarWhatsapp: vi.fn() }).rotina()).toMatchObject({ enviados: 0 });
  });
  it("valida e-mails", () => {
    expect(validarAvisoFiscal({ avisar_atualizacoes: true, emails: [" Dono@Loja.com ", "dono@loja.com"] }).campos).toEqual({ avisar_atualizacoes: true, emails: ["dono@loja.com"] });
    for (const e of ["semarroba", "a@b", "a@b.com,c@d.com"]) expect(validarAvisoFiscal({ emails: [e] }).erro, e).toBeTruthy();
  });
});
