import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addDiasIso, datasDeFechamento, errosDoCadastro, limiteDoConvenio, passaDoLimite, motivoRecusaConvenio,
  pendenciasDaEmpresa, resumoDaEmpresa, situacaoDoCliente, situacaoDaEmpresa,
  composicaoDasVendas, separarVendasDivididas,
  vencidoDoConvenio,
} from "./convenioControle";
import { comVencimentoDoLote, resumoDasContas } from "./contas.js";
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

describe("vencido igual ao de Contas a receber", () => {
  it("soma o que passou do vencimento, fechado ou não, e o lote manda na data da venda fechada", () => {
    const vendas = [
      titulo(58.59, "2026-11-20", { vencimento: "2026-12-10" }), // sem fechamento, vencida
      titulo(100, "2026-11-20", { vencimento: "2026-12-10", fechamentoConvenioId: 7 }), // o lote 7 vence depois
      titulo(30, "2026-12-01", { vencimento: "2027-01-10", fechamentoConvenioId: 8 }), // o lote 8 já venceu
      titulo(9, "2026-12-01", { vencimento: "2026-12-10", status: "pago" }), titulo(5, "2026-12-01", { vencimento: null }),
    ].map((t) => ({ ...t, tipo: "receita" }));
    const lista = comVencimentoDoLote(vendas, new Map([[7, "2027-01-10"], [8, "2026-12-22"]]));
    expect(vencidoDoConvenio(lista, HOJE)).toEqual({ total: 88.59, semFechamento: 58.59 });
    expect(resumoDasContas(lista, new Date(2026, 11, 23, 12)).vencidas).toEqual({ qtd: 2, valor: 88.59 });
    expect(resumoDaEmpresa(empresa, lista, [], HOJE)).toMatchObject({ vencidoTotal: 88.59, bloqueada: false }); // o bloqueio segue só pelos lotes
    expect(comVencimentoDoLote(vendas, new Map())).toEqual(vendas); // sem ler os lotes, nada muda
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
  it("bloqueia lote vencido além da carência, com ou sem boleto, e inativa vem antes de tudo", () => {
    const lote = (vencimento) => [{ empresaConvenioId: 1, status: "faturado", valorTotal: 10, vencimento, boletoStatus: "nao_emitido" }];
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

describe("limite ao escolher Convênio", () => {
  const cliente = { id: 19, empresaConvenioId: 1, limiteCicloConvenio: 27 };
  const titulos = [{ clienteId: 19, valor: 26.8 }, { clienteId: 7, valor: 47.38 }];
  const de = (extra = {}) => limiteDoConvenio({ cliente, empresa: { id: 1, limiteCredito: 5000 }, titulos, ...extra });

  it("usa o menor entre o que sobra do cliente e o que sobra da empresa", () => {
    expect(de()).toEqual({ quem: "cliente", disponivel: 0.2 });
    expect(de({ cliente: { ...cliente, limiteCicloConvenio: null }, empresa: { id: 1, limiteCredito: 75 } })).toEqual({ quem: "empresa", disponivel: 0.82 });
  });

  it("vale o limite padrão do cliente, desconta o já lançado e não fica negativo", () => {
    expect(de({ cliente: { id: 19, empresaConvenioId: 1 }, empresa: { id: 1, limiteClientePadrao: 30 } })).toEqual({ quem: "cliente", disponivel: 3.2 });
    expect(de({ jaNaConta: 0.2 }).disponivel).toBe(0);
    expect(de({ jaNaConta: 9 }).disponivel).toBe(0);
  });

  it("sem limite, ou sem saber o usado, não avisa; o valor exato do disponível passa", () => {
    expect(de({ cliente: { id: 19, empresaConvenioId: 1 }, empresa: { id: 1 } })).toBeNull();
    expect(de({ titulos: null })).toBeNull();
    expect(passaDoLimite(de(), 0.2)).toBe(false);
    expect(passaDoLimite(de(), 0.21)).toBe(true);
    expect(passaDoLimite(null, 100)).toBe(false);
  });
});

describe("NF-e do lote", () => {
  const titulos = [
    { pagamentoId: 1, valor: 90 },
    { pagamentoId: 2, valor: 60 },
    { pagamentoId: 3, valor: 20, notaIndividualId: "nota" },
  ];
  const pagamentos = [
    { id: 1, total: "90.00", composicao: { subtotal: 100, descontoManual: 4, descontoCupom: 6 } },
    { id: 2, total: 100, composicao: { subtotal: 100 } },
    { id: 3, total: 50, composicao: { subtotal: 50 } },
  ];

  it("tira do lote a venda dividida sem nota própria", () => {
    const { inteiras, divididas } = separarVendasDivididas(titulos, pagamentos);
    expect(divididas.map((t) => t.pagamentoId)).toEqual([2]);
    expect(inteiras.map((t) => t.pagamentoId)).toEqual([1, 3]);
  });

  it("soma desconto e cupom para a nota bater com o cobrado", () => {
    const c = composicaoDasVendas([titulos[0]], pagamentos);
    expect(c).toMatchObject({ subtotal: 100, descontoManual: 4, descontoCupom: 6, taxaServico: 0 });
    expect(c.subtotal - c.descontoManual - c.descontoCupom).toBe(90);
  });
});
