// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import AtualizacoesFiscais from "./AtualizacoesFiscais.jsx";
import { afetaLoja, fontesSemLeitura, lerUfs, pendenciasRevisao } from "../../../lib/fiscal/publicacoes.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz;
async function mostrar(el) { const c = document.createElement("div"); document.body.append(c); raiz = createRoot(c); await act(async () => raiz.render(el)); }
afterEach(async () => { if (raiz) await act(async () => raiz.unmount()); raiz = null; document.body.innerHTML = ""; });
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(t));
const clicar = (t) => act(async () => { botao(t).click(); });
const LOJA = { crt: "4", uf: "SP", nfce: true, nfe: false };
const PUB = { id: 1, fonte: "nfe", titulo: "NT de teste", ementa: "Texto técnico", link: "https://www.nfe.fazenda.gov.br/x", publicadoEm: "2026-12-24", status: "aprovada", resumo: "Muda o campo X da nota.", regimes: ["4"], modelos: ["nfce"], ufs: [], ciente: false };
const banco = (d) => ({ rpc: vi.fn(async (nome) => ({ data: nome === "app_fiscal_publicacoes" ? { ok: true, admin: false, loja: LOJA, leituras: [{ fonte: "nfe", sucessoEm: new Date().toISOString() }], ...d } : { ok: true } })) });

describe("afeta esta loja?", () => {
  it("cruza regime, documento e estado; sem cadastro não arrisca resposta", () => {
    expect(afetaLoja(PUB, LOJA)).toBe("afeta");
    expect(afetaLoja({ ...PUB, regimes: ["1"] }, LOJA)).toBe("nao_afeta");
    expect(afetaLoja({ ...PUB, modelos: ["nfe"] }, LOJA)).toBe("nao_afeta");
    expect(afetaLoja({ ...PUB, ufs: ["AM"] }, LOJA)).toBe("nao_afeta");
    expect(afetaLoja({ ...PUB, ufs: ["SP"] }, { ...LOJA, uf: null })).toBe("sem_cadastro");
    for (const l of [null, { ...LOJA, crt: null }]) expect(afetaLoja(PUB, l)).toBe("sem_cadastro");
  });
  it("fonte com falha ou parada há mais de 48 h é avisada", () => {
    const agora = "2027-01-10T12:00:00Z";
    expect(fontesSemLeitura([{ fonte: "nfe", sucessoEm: "2027-01-09T11:00:00Z" }], agora)).toEqual([]);
    expect(fontesSemLeitura([{ fonte: "nfe", sucessoEm: "2027-01-08T11:00:00Z" }, { fonte: "svrs-avisos", sucessoEm: "2027-01-10T11:00:00Z", comErro: true }], agora)).toHaveLength(2);
  });
  it("revisão exige resumo, regime e documento; estados em sigla", () => {
    expect(pendenciasRevisao({ resumo: "curto", regimes: [], modelos: [] })).toHaveLength(3);
    expect(lerUfs("sp, RS")).toEqual(["SP", "RS"]);
    expect(lerUfs("São Paulo")).toBeNull();
  });
});

describe("tela", () => {
  it("loja vê só o aprovado que a afeta, sem revisão, e marca como lido", async () => {
    const s = banco({ publicacoes: [PUB, { ...PUB, id: 2, titulo: "Outro regime", regimes: ["3"] }] });
    await mostrar(<AtualizacoesFiscais supabase={s} lojaId={9} />);
    expect(document.querySelectorAll("[data-testid=publicacao]")).toHaveLength(1);
    expect(document.body.textContent).toContain("Afeta você");
    expect(document.querySelector("[data-testid=publicacao] h3").textContent).toBe("Muda o campo X da nota."); // o que muda vem antes do nome técnico
    expect(botao("Revisar")).toBeUndefined();
    expect(botao("Verificar agora")).toBeUndefined();
    await clicar("Marcar como lido");
    expect(s.rpc).toHaveBeenCalledWith("app_fiscal_publicacao_ciente", { p_loja_id: 9, p_id: 1 });
  });
  it("administrador não aprova sem preencher; ignorar não exige nada", async () => {
    const s = banco({ admin: true, loja: null, publicacoes: [{ ...PUB, status: "a_revisar", resumo: null, regimes: [], modelos: [] }] });
    await mostrar(<AtualizacoesFiscais supabase={s} />);
    await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent === "Revisar").click(); });
    await clicar("Aprovar");
    expect(document.querySelector("[role=alert]").textContent).toMatch(/falta: o resumo/);
    expect(s.rpc).toHaveBeenCalledTimes(1);
    await clicar("Ignorar");
    expect(s.rpc).toHaveBeenCalledWith("app_fiscal_publicacao_revisar", { p_id: 1, p_dados: expect.objectContaining({ status: "ignorada" }) });
  });
  it("fonte não lida aparece como falha, não como ausência de novidade", async () => {
    await mostrar(<AtualizacoesFiscais supabase={banco({ publicacoes: [], leituras: [{ fonte: "nfe", sucessoEm: null, comErro: true }] })} lojaId={9} />);
    expect(document.querySelector("[data-testid=fontes-nao-lidas]").textContent).toMatch(/Alguma fonte oficial não respondeu.*Pode haver novidade/);
  });
});
