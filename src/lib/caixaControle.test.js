import { describe, expect, it } from "vitest";
import {
  controlaFinanceiroCaixa, semControleDeCaixa, politicaDefinida, vendaExigeCaixaAberto, pdvsAtivos, pdvPadraoDaLoja, pdvsLivres,
  operadorPorCodigo, validarOperador, validarPdv, validarAberturaCaixa, validarFechamentoCaixa, podeAplicarPolitica, podeInativarOuExcluirPdv, descricaoDaPolitica,
} from "./caixaControle.js";

const PDVS = [
  { id: 2, lojaId: 1, codigo: "02", nome: "Balcão", ativo: true, padrao: false },
  { id: 1, lojaId: 1, codigo: "01", nome: "Caixa", ativo: true, padrao: true },
  { id: 3, lojaId: 1, codigo: "03", nome: "Antigo", ativo: false, padrao: false },
  { id: 9, lojaId: 2, codigo: "01", nome: "Outra loja", ativo: true, padrao: true },
];

describe("política do caixa", () => {
  it("distingue Sim, Não e ainda não definido", () => {
    expect(controlaFinanceiroCaixa({ controla: true })).toBe(true);
    expect(semControleDeCaixa({ controla: false })).toBe(true);
    expect(controlaFinanceiroCaixa(null)).toBe(false);
    expect(semControleDeCaixa(null)).toBe(false);
    expect(politicaDefinida(null)).toBe(false);
    expect(politicaDefinida({ controla: false })).toBe(true);
  });
  it("só exige caixa aberto para vender quando o controle está LIGADO", () => {
    expect(vendaExigeCaixaAberto({ controla: true }, null)).toBe(true);
    expect(vendaExigeCaixaAberto({ controla: true }, { id: 1 })).toBe(false);
    expect(vendaExigeCaixaAberto({ controla: false }, null)).toBe(false);
    expect(vendaExigeCaixaAberto(null, null)).toBe(false);
  });
  it("descreve cada estado", () => {
    expect(descricaoDaPolitica(null)).toMatch(/Ainda não definido/);
    expect(descricaoDaPolitica({ controla: true })).toMatch(/senha/);
    expect(descricaoDaPolitica({ controla: false })).toMatch(/PDV padrão/);
  });
});

describe("PDVs", () => {
  it("lista só os ativos da loja, em ordem de código", () => {
    expect(pdvsAtivos(PDVS, 1).map((p) => p.id)).toEqual([1, 2]);
  });
  it("o padrão é o marcado; sem marca, o primeiro ativo; sem PDV, null", () => {
    expect(pdvPadraoDaLoja(PDVS, 1).id).toBe(1);
    expect(pdvPadraoDaLoja(PDVS.map((p) => ({ ...p, padrao: false })), 1).id).toBe(1);
    expect(pdvPadraoDaLoja([], 1)).toBeNull();
    expect(pdvPadraoDaLoja([{ id: 3, lojaId: 1, codigo: "03", ativo: false }], 1)).toBeNull();
  });
  it("PDV com caixa aberto não está livre", () => {
    expect(pdvsLivres(PDVS, [{ status: "aberto", pdvId: 1 }, { status: "fechado", pdvId: 2 }], 1).map((p) => p.id)).toEqual([2]);
  });
  it("sem controle, não deixa inativar nem excluir o último PDV ativo", () => {
    const so = [{ id: 1, lojaId: 1, codigo: "01", nome: "A", ativo: true }];
    expect(podeInativarOuExcluirPdv(so[0], { pdvs: so, politica: { controla: false } }).ok).toBe(false);
    expect(podeInativarOuExcluirPdv(so[0], { pdvs: so, politica: { controla: true } }).ok).toBe(true);
    expect(podeInativarOuExcluirPdv(PDVS[1], { pdvs: PDVS, politica: { controla: false } }).ok).toBe(true);
  });
  it("valida número, código e nome do PDV", () => {
    expect(validarPdv({ numero: "1", codigo: " ", nome: "" }).erros).toEqual({ codigo: "Informe o código.", nome: "Informe o nome." });
    expect(validarPdv({ numero: "1", codigo: "01", nome: "Caixa" }).ok).toBe(true);
    expect(validarPdv({ numero: "0", codigo: "01", nome: "Caixa" }).erros.numero).toBeTruthy();
    expect(validarPdv({ numero: "1", codigo: "02", nome: "Balcão" }, { pdvs: [{ id: 9, numero: 1 }] }).erros.numero).toBe("Já existe um PDV com este número.");
  });
});

describe("operador", () => {
  const OPS = [{ id: 1, codigo: "007", nome: "Ana", ativo: true }, { id: 2, codigo: "008", nome: "Bia", ativo: false }];
  it("acha pelo código sem diferenciar maiúscula e ignora inativos", () => {
    expect(operadorPorCodigo([{ id: 5, codigo: "ab1", nome: "X", ativo: true }], " AB1 ").id).toBe(5);
    expect(operadorPorCodigo(OPS, "008")).toBeNull();
    expect(operadorPorCodigo(OPS, "")).toBeNull();
  });
  it("cadastro novo exige código, nome e senha (4 a 40)", () => {
    expect(validarOperador({ codigo: "", nome: "", senha: "" }).erros).toMatchObject({ codigo: expect.any(String), nome: expect.any(String), senha: "Informe a senha." });
    expect(validarOperador({ codigo: "1", nome: "A", senha: "123" }).erros.senha).toMatch(/4 a 40/);
    expect(validarOperador({ codigo: "1", nome: "A", senha: "1234" }).ok).toBe(true);
  });
  it("edição pode manter a senha, mas uma nova senha também é validada", () => {
    expect(validarOperador({ codigo: "1", nome: "A", senha: "" }, { novo: false }).ok).toBe(true);
    expect(validarOperador({ codigo: "1", nome: "A", senha: "12" }, { novo: false }).ok).toBe(false);
  });
});

describe("abertura e fechamento (controle SIM)", () => {
  const op = { id: 1, nome: "Ana" };
  it("abertura exige PDV, operador reconhecido e senha", () => {
    expect(validarAberturaCaixa({ pdvId: "", operador: op, senha: "x" }).motivo).toMatch(/PDV/);
    expect(validarAberturaCaixa({ pdvId: 1, operador: null, senha: "x" }).motivo).toMatch(/Código/);
    expect(validarAberturaCaixa({ pdvId: 1, operador: op, senha: "" }).motivo).toMatch(/senha/);
    expect(validarAberturaCaixa({ pdvId: 1, operador: op, senha: "1234" }).ok).toBe(true);
  });
  it("fechamento exige operador reconhecido e senha", () => {
    expect(validarFechamentoCaixa({ operador: null, senha: "x" }).ok).toBe(false);
    expect(validarFechamentoCaixa({ operador: op, senha: "" }).ok).toBe(false);
    expect(validarFechamentoCaixa({ operador: op, senha: "1234" }).ok).toBe(true);
  });
});

describe("trocar a política", () => {
  it("Sim não tem pré-requisito", () => {
    expect(podeAplicarPolitica(true, { pdvs: [], caixaAberto: { id: 1 } }).ok).toBe(true);
  });
  it("Não exige ao menos 1 PDV ativo e nenhum caixa aberto", () => {
    expect(podeAplicarPolitica(false, { pdvs: [], lojaId: 1 }).motivo).toMatch(/ao menos 1 PDV/);
    expect(podeAplicarPolitica(false, { pdvs: PDVS, lojaId: 1, caixaAberto: { id: 3 } }).motivo).toMatch(/Feche o caixa/);
    expect(podeAplicarPolitica(false, { pdvs: PDVS, lojaId: 1 }).ok).toBe(true);
  });
});
