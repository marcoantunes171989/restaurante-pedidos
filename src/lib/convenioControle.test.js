import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addDiasIso, datasDeFechamento, errosDoCadastro, motivoRecusaConvenio,
  pendenciasDaEmpresa, resumoDaEmpresa, situacaoDoCliente, situacaoDaEmpresa,
} from "./convenioControle";
import { mensagemDeRecusaDoCaixa } from "./parametrosCaixa";

const empresa = { id: 1, razaoSocial: "Rota Sul", ativo: true, condicaoVencimento: "dia_fixo", diaFechamento: 10, limiteCredito: 1000, bloquearAposDiasVencido: 5 };
const titulo = (valor, data, extra = {}) => ({ empresaConvenioId: 1, status: "pendente", fechamentoConvenioId: null, valor, data, ...extra });
const HOJE = "2026-12-23";

describe("datas do fechamento", () => {
  it("usa o mês corrente depois do dia de fechamento e vira o ano", () => {
    expect(datasDeFechamento(empresa, HOJE)).toEqual({ ultimo: "2026-12-10", proximo: "2027-01-10" });
    expect(datasDeFechamento(empresa, "2027-01-05")).toEqual({ ultimo: "2026-12-10", proximo: "2027-01-10" });
    expect(datasDeFechamento(empresa, "2026-12-10")).toEqual({ ultimo: "2026-11-10", proximo: "2026-12-10" });
    expect(datasDeFechamento({ ...empresa, condicaoVencimento: "prazo_dias" }, HOJE)).toBeNull();
    expect(addDiasIso("2026-12-30", 5)).toBe("2027-01-04");
  });
});

describe("posição da empresa", () => {
  it("separa o que está em uso, atrasado para faturar, a receber e vencido", () => {
    const titulos = [titulo(600, "2026-12-01"), titulo(320, "2026-12-20"), titulo(999, "2026-12-02", { fechamentoConvenioId: 7 }), titulo(50, "2026-12-02", { status: "cancelado" })];
    const fechamentos = [{ empresaConvenioId: 1, status: "faturado", valorTotal: 200, vencimento: "2026-12-20", boletoStatus: "nao_emitido" }];
    const r = resumoDaEmpresa(empresa, titulos, fechamentos, HOJE);
    expect(r).toMatchObject({ usadoCiclo: 920, disponivel: 80, percentualUsado: 92, aReceber: 200, vencido: 200, aFaturarAtrasado: 600, bloqueada: false });
    expect(situacaoDaEmpresa(empresa, r)).toBe("perto_limite");
    expect(pendenciasDaEmpresa(empresa, r).map((p) => p.tipo)).toEqual(["vencido", "a_faturar", "perto_limite"]);
  });
  it("bloqueia só com boleto vencido além da carência, e inativa vem antes de tudo", () => {
    const lote = (vencimento) => [{ empresaConvenioId: 1, status: "faturado", valorTotal: 10, vencimento, boletoStatus: "emitido" }];
    expect(resumoDaEmpresa(empresa, [], lote("2026-12-19"), HOJE).bloqueada).toBe(false);
    const r = resumoDaEmpresa(empresa, [], lote("2026-12-17"), HOJE);
    expect(situacaoDaEmpresa(empresa, r)).toBe("bloqueada");
    expect(situacaoDaEmpresa({ ...empresa, ativo: false }, r)).toBe("inativa");
  });
});

describe("recusa da venda", () => {
  const cliente = { empresaConvenioId: 1 };
  it("explica por que o cliente vinculado não pode comprar", () => {
    const motivo = (c, e = empresa) => motivoRecusaConvenio({ cliente: { ...cliente, ...c }, empresa: e, hoje: HOJE });
    expect(motivo({})).toBeNull();
    expect(motivo({}, { ...empresa, ativo: false })).toMatch(/inativo/);
    expect(motivo({ bloqueadoConvenio: true, motivoBloqueioConvenio: "desligado" })).toBe("Cliente bloqueado no convênio (desligado).");
    expect(motivo({ validadeVinculoConvenio: "2026-12-22" })).toMatch(/vencido/);
    expect(motivo({ validadeVinculoConvenio: HOJE })).toBeNull();
  });
  it("traduz as recusas novas do banco", () => {
    expect(mensagemDeRecusaDoCaixa({ message: "convenio_limite_cliente", details: "35.50" })).toBe("Venda passa do limite do cliente no convênio. Disponível: R$ 35,50.");
  });
  it("a migration 368 grava as mesmas recusas que a tela traduz", () => {
    const sql = readFileSync("supabase/migrations/368_convenio_controle_na_venda.sql", "utf8");
    const codigos = [...sql.matchAll(/raise exception '(convenio_[a-z_]+)'/g)].map((m) => m[1]);
    expect(codigos).toHaveLength(5);
    for (const codigo of codigos) expect(mensagemDeRecusaDoCaixa({ message: codigo })).toBeTruthy();
    expect(sql).toContain("-- Rollback:");
  });
});

describe("cadastro da empresa", () => {
  const base = { razaoSocial: "Rota Sul", documentoTipo: "cnpj", cnpj: "11222333000181" };
  it("exige documento válido e sem repetição", () => {
    expect(errosDoCadastro(base)).toEqual({});
    expect(errosDoCadastro({ ...base, cnpj: "11222333000100" }).cnpj).toBe("CNPJ inválido.");
    expect(errosDoCadastro({ ...base, razaoSocial: " " }).razaoSocial).toBeTruthy();
    const outras = [{ id: 9, razaoSocial: "Já existe", documentoTipo: "cnpj", cnpj: base.cnpj }];
    expect(errosDoCadastro(base, outras).cnpj).toBe('Já cadastrado em "Já existe".');
    expect(errosDoCadastro({ ...base, id: 9 }, outras)).toEqual({});
  });
});

describe("situação do cliente na lista", () => {
  const hoje = "2026-12-23";
  const resumo = { usadoCiclo: 0, limite: null };

  it("mostra vencido quando a validade já passou, e no próprio dia ainda é ativo", () => {
    expect(situacaoDoCliente({ validadeVinculoConvenio: "2026-12-22" }, resumo, hoje)).toBe("vencido");
    expect(situacaoDoCliente({ validadeVinculoConvenio: hoje }, resumo, hoje)).toBe("ativo");
    expect(situacaoDoCliente({ validadeVinculoConvenio: null }, resumo, hoje)).toBe("ativo");
  });

  it("bloqueado vem antes de vencido, e vencido antes de perto do limite", () => {
    const cheio = { usadoCiclo: 95, limite: 100 };
    expect(situacaoDoCliente({ bloqueadoConvenio: true, validadeVinculoConvenio: "2026-01-01" }, cheio, hoje)).toBe("bloqueado");
    expect(situacaoDoCliente({ validadeVinculoConvenio: "2026-01-01" }, cheio, hoje)).toBe("vencido");
    expect(situacaoDoCliente({}, cheio, hoje)).toBe("perto_limite");
  });
});
