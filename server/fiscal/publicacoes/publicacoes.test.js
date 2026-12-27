// Leitores com trechos REAIS das páginas oficiais (baixados em 26/12/2026) e o serviço com dependências falsas.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { chaveNotaTecnica, chavePacote, lerAtosCgibs, lerAvisosSvrs, lerNcmSiscomex, lerNotasSvrs, lerPortalNfe } from "./leitores.js";
import { FONTES, processarPublicacoes } from "./servico.js";

// Trecho da página "Esquemas XML" do portal, com um pacote da nota e um só de evento (que não entra).
const PACOTES = '<p><a href="exibirArquivo.aspx?conteudo=2ZYb="><span class="tituloConteudo">Schemas XML NF-e - Pacote de Libera&ccedil;&atilde;o n&ordm; 010i v.1.03 - NT 2025.002 v.1.60 (Publicado em 21/12/2026)</span></a></p>' +
  '<p><a href="exibirArquivo.aspx?conteudo=X="><span class="tituloConteudo">Esquemas XML NF-e - Pacote de Libera&ccedil;&atilde;o Evento Canc v1.01 (30/05/2014) (ZIP)</span></a></p>';
const pagina = (n) => readFileSync(new URL(`./__fixtures__/${n}.html`, import.meta.url), "utf8");
const NFE = "https://www.nfe.fazenda.gov.br/portal/lista", SVRS = "https://dfe-portal.svrs.rs.gov.br/Nfe/Documentos", CGIBS = "https://www.cgibs.gov.br/atos-conjuntos";

describe("leitores", () => {
  it("portal da NF-e: título, data, link do PDF e ementa sem o rodapé", () => {
    const l = lerPortalNfe(pagina("nfe"), NFE);
    expect(l).toHaveLength(3);
    expect(l[0]).toEqual({ chave: "nt:2026.011:1.01", titulo: "Nota Técnica 2026.011 v1.01", publicadoEm: "2026-12-24",
      ementa: "Divulga os eventos da Reforma Tributária do Consumo para NF-e/NFC-e", link: "https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=8//E5DW4zYk=" });
    expect(l.at(-1).ementa).not.toContain("rodapé");
  });
  it("SEFAZ RS: só a seção Notas Técnicas, sem os schemas; avisos têm chave própria", () => {
    const l = lerNotasSvrs(pagina("svrs-documentos"), SVRS);
    expect(l.map((x) => [x.chave, x.publicadoEm])).toEqual([["nt:2026.007:1.12", "2026-12-24"], ["nt:2026.012:1.00", "2026-12-24"]]);
    expect(lerAvisosSvrs(pagina("svrs-avisos"), SVRS).map((x) => x.chave)).toEqual(["svrs-aviso:3023", "svrs-aviso:3022"]);
  });
  it("Comitê Gestor do IBS: número, data da publicação, ementa e PDF", () => {
    const l = lerAtosCgibs(pagina("cgibs-atos"), CGIBS, "ato");
    expect(l.map((x) => x.chave)).toEqual(["cgibs:ato:2025:1", "cgibs:ato:2026:2", "cgibs:ato:2026:27"]);
    expect(l[2]).toMatchObject({ publicadoEm: "2026-12-23", link: expect.stringMatching(/^https:\/\/www\.cgibs\.gov\.br\/upload\/.*27pdf/), ementa: expect.stringMatching(/^Altera o Ato Conjunto.*2026\.$/) });
  });
  it("pacotes de schemas: cada versão é uma novidade; pacote só de evento fica de fora", () => {
    expect(lerPortalNfe(PACOTES, NFE, chavePacote)).toEqual([{ chave: "xsd:010i:1.03", titulo: "Schemas XML NF-e - Pacote de Liberação nº 010i v.1.03 - NT 2025.002 v.1.60",
      ementa: "", publicadoEm: "2026-12-21", link: "https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=2ZYb=" }]);
    expect(chavePacote("Schemas XML NF-e/NFC-e - Pacote de Liberação 010e_v.1.02 (ZIP)")).toBe("xsd:010e:1.02");
  });
  it("a mesma nota técnica tem a mesma chave em grafias diferentes", () => {
    for (const t of ["Nota Técnica 2026.012 v1.00", "NT 2026.012 v.1.00 - Preço", "Nota Técnica 2026.12 versão 1.0"]) expect(chaveNotaTecnica(t), t).toBe("nt:2026.012:1.00");
    expect(chaveNotaTecnica("Nota Técnica 2026.001 v1.02b")).toBe("nt:2026.001:1.02b");
  });
  it("leiaute desconhecido devolve vazio e link para outro site não é aceito", () => {
    for (const f of [lerPortalNfe, lerNotasSvrs, lerAvisosSvrs, lerAtosCgibs]) expect(f("<html><p>manutenção</p></html>", NFE, "ato")).toEqual([]);
    const falso = '<p><a href="https://golpe.example/x"><span class="tituloConteudo">Nota Técnica 2027.001 v1.00 - Publicada em 02/01/2027</span></a></p>';
    expect(lerPortalNfe(falso, NFE)[0].link).toBe(NFE);
  });
});

describe("serviço", () => {
  const html = { nfe: "nfe", "svrs-avisos": "svrs-avisos", "cgibs-atos": "cgibs-atos", "cgibs-tecnicos": "cgibs-atos" };
  const porUrl = (u) => (/BMPFMBoln3w/.test(u) ? PACOTES : u === SVRS ? pagina("svrs-documentos") : pagina(html[FONTES.find((f) => f.url === u).id]));
  const deps = (extra = {}) => ({ baixar: vi.fn(async (u) => porUrl(u)), gravar: vi.fn(async () => ({ ok: true, novas: 1 })), superAdmin: async () => true, ...extra });

  it("só o administrador geral ou o agendador disparam a leitura", async () => {
    const d = deps({ superAdmin: async () => false });
    expect((await processarPublicacoes(d)).status).toBe(403);
    expect(d.baixar).not.toHaveBeenCalled();
    expect((await processarPublicacoes(d, { agendado: true })).corpo).toMatchObject({ ok: true, novas: 5 });
  });
  it("portal nacional fora do ar: usa a SEFAZ RS; fonte sem reserva grava a falha e as outras seguem", async () => {
    const d = deps({ baixar: vi.fn(async (u) => { if (/04BIflQt1aY|atos-tecnicos/.test(u)) throw new Error("Tempo esgotado."); return porUrl(u); }) });
    const r = await processarPublicacoes(d, { agendado: true });
    const gravado = Object.fromEntries(d.gravar.mock.calls.map(([p]) => [p.p_fonte, p]));
    expect(gravado.nfe).toMatchObject({ p_erro: null, p_itens: expect.arrayContaining([expect.objectContaining({ chave: "nt:2026.007:1.12" })]) });
    expect(gravado["cgibs-tecnicos"]).toEqual({ p_fonte: "cgibs-tecnicos", p_itens: [], p_erro: "Tempo esgotado." });
    expect(r.corpo.fontes.filter((f) => !f.ok).map((f) => f.fonte)).toEqual(["cgibs-tecnicos"]);
  });
  it("sem a migration 386: avisa em vez de falhar sem explicação", async () => {
    const r = await processarPublicacoes(deps({ gravar: async () => { throw new Error("RPC app_fiscal_publicacoes_gravar HTTP 404"); } }), { agendado: true });
    expect(r).toMatchObject({ status: 503, corpo: { code: "MIGRACAO_PENDENTE" } });
  });
  it("tabela de NCM: grava os códigos de 8 dígitos; falha nela não derruba as publicações", async () => {
    const json = JSON.stringify({ Nomenclaturas: [{ Codigo: "22.02", Descricao: "Águas" }, { Codigo: "2202.10.00", Descricao: "- Águas <i>gaseificadas</i>", Data_Inicio: "01/04/2022", Data_Fim: "31/12/9999" }] });
    expect(lerNcmSiscomex(json)).toEqual([{ codigo: "22021000", descricao: "Águas gaseificadas", inicio: "2022-04-01", fim: "9999-12-31" }]);
    expect(lerNcmSiscomex("<html>")).toEqual([]);
    const gravarNcm = vi.fn(async () => ({ ok: true, gravados: 1 }));
    const baixar = vi.fn(async (u) => (/siscomex/.test(u) ? json : porUrl(u)));
    expect((await processarPublicacoes(deps({ baixar, gravarNcm }), { agendado: true })).corpo).toMatchObject({ ok: true, novas: 5, ncm: { ok: true, codigos: 1 } });
    const caiu = vi.fn(async (u) => { if (/siscomex/.test(u)) throw new Error("fora"); return porUrl(u); });
    expect((await processarPublicacoes(deps({ baixar: caiu, gravarNcm }), { agendado: true })).corpo).toMatchObject({ ok: true, novas: 5, ncm: { ok: false } });
    expect(gravarNcm).toHaveBeenLastCalledWith({ p_itens: [], p_erro: "fora" });
  });
});
