// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bancoAceitaVariosCaixas, caixaDoComputador, caixasAbertosDaLoja, detalheDoCaixa, lembrarCaixa, lerCaixaLembrado, nomeCurtoDoCaixa, nomeDoCaixa, rotuloDoCaixa } from "./caixaDoComputador.js";

const cx = (id, extra = {}) => ({ id, lojaId: 3, status: "aberto", pdvId: null, ...extra });
const PDVS = [{ id: 1, numero: 1, codigo: "P1", nome: "Balcão" }, { id: 2, numero: 2, codigo: "P2", nome: "PDV 2" }];

describe("caixas abertos da loja", () => {
  it("só os abertos da loja, sem repetir, do mais antigo para o mais novo", () => {
    const lista = [cx(9), cx(4), cx(9), cx(5, { status: "fechado" }), cx(6, { lojaId: 7 })];
    expect(caixasAbertosDaLoja(lista, 3).map((c) => c.id)).toEqual([4, 9]);
  });
});

describe("caixa em uso neste computador", () => {
  it("nenhum aberto: nada a escolher", () => {
    expect(caixaDoComputador({ abertos: [], emUsoId: 1 })).toEqual({ caixa: null, precisaEscolher: false, fechouOdaqui: false });
  });
  it("um só aberto: é ele, mesmo que a lembrança seja de outro", () => {
    expect(caixaDoComputador({ abertos: [cx(1)], lembradoId: "99" })).toMatchObject({ caixa: { id: 1 }, precisaEscolher: false });
  });
  it("vários: usa o lembrado; sem lembrança válida, pergunta", () => {
    expect(caixaDoComputador({ abertos: [cx(1), cx(2)], lembradoId: "2" }).caixa.id).toBe(2);
    expect(caixaDoComputador({ abertos: [cx(1), cx(2)], lembradoId: "99" })).toEqual({ caixa: null, precisaEscolher: true, fechouOdaqui: false });
  });
  it("abrir outro caixa na loja não tira este computador do dele", () => {
    expect(caixaDoComputador({ abertos: [cx(1), cx(2)], emUsoId: 1, lembradoId: "2" }).caixa.id).toBe(1);
  });
  it("fecharam o caixa em uso: não passa sozinho para o outro", () => {
    expect(caixaDoComputador({ abertos: [cx(1)], emUsoId: 2 })).toEqual({ caixa: null, precisaEscolher: true, fechouOdaqui: true });
  });
});

describe("nomes", () => {
  it("PDV com e sem nome próprio, e caixa sem PDV", () => {
    expect(nomeDoCaixa(cx(41, { pdvId: 1 }), PDVS)).toBe("PDV 1 · Balcão");
    expect(nomeDoCaixa(cx(42, { pdvId: 2 }), PDVS)).toBe("PDV 2");
    expect(nomeCurtoDoCaixa(cx(143), PDVS)).toBe("Caixa 43");
    expect(rotuloDoCaixa("07")).toBe("Caixa 07");
    expect(rotuloDoCaixa("PDV 2")).toBe("PDV 2");
    expect(rotuloDoCaixa("")).toBe("");
  });
  it("detalhe mostra a data quando não é de hoje", () => {
    expect(detalheDoCaixa({ operadorAberturaId: 1, abertoEmISO: "2020-03-05T12:00:00Z" }, [{ id: 1, nome: "Ana" }])).toMatch(/^Ana · aberto em 05\/03 às /);
  });
});

describe("lembrança no aparelho", () => {
  beforeEach(() => localStorage.clear());
  it("é por loja", () => {
    lembrarCaixa(3, 42);
    expect(lerCaixaLembrado(3)).toBe("42");
    expect(lerCaixaLembrado(4)).toBeNull();
    expect(lerCaixaLembrado(null)).toBeNull();
  });
});

describe("o banco já tem a migration 394?", () => {
  const banco = (error) => ({ rpc: vi.fn().mockResolvedValue({ error }) });
  it("reconhece pela resposta, e na dúvida diz que não", async () => {
    expect(await bancoAceitaVariosCaixas(banco({ message: "venda_nao_encontrada" }))).toBe(true);
    expect(await bancoAceitaVariosCaixas(banco({ code: "PGRST202", message: "Could not find the function" }))).toBe(false);
    expect(await bancoAceitaVariosCaixas(banco({ message: "Failed to fetch" }))).toBe(false);
  });
});
