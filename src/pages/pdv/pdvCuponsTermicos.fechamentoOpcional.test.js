// @vitest-environment node
// Fita do fechamento de caixa: finalizadora sem contagem (opcional) aparece como "não inf.",
// fica fora do total e da quebra, e a nota explica — nunca vira uma falta que não existe.
import { describe, expect, it } from "vitest";
import { montarRelatorioFechamento } from "../../lib/relatorioFechamentoCaixa";
import { htmlRelatorioFechamentoCaixa } from "./pdvCuponsTermicos.js";

const FORMAS = [{ nome: "Dinheiro" }, { nome: "Pix" }];
const movimentos = [
  { tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 1" },
  { tipo: "venda", valor: 50, descricao: "Venda Pix · Mesa 2" },
];

describe("fita do fechamento — finalizadora sem contagem", () => {
  it("mostra 'não inf.' na linha, nota explicativa e quebra zerada quando só o Dinheiro foi contado", () => {
    const r = montarRelatorioFechamento({ movimentos, valorAbertura: 0, formasPagamento: FORMAS, informados: { Dinheiro: 100 } });
    const html = htmlRelatorioFechamentoCaixa(r, {});
    expect(html).toContain("não inf.");
    expect(html).toContain("Sem contagem (opcional): Pix");
    expect(html).toContain("(CONFERE)");
    expect(html).not.toContain("(FALTA)");
  });

  it("com tudo informado, não aparece nota nem 'não inf.'", () => {
    const r = montarRelatorioFechamento({ movimentos, valorAbertura: 0, formasPagamento: FORMAS, informados: { Dinheiro: 100, Pix: 50 } });
    const html = htmlRelatorioFechamentoCaixa(r, {});
    expect(html).not.toContain("não inf.");
    expect(html).not.toContain("Sem contagem");
  });
});

describe("Fita de fechamento sem supervisor (PIN dispensado)", () => {
  const r = montarRelatorioFechamento({
    movimentos: [], valorAbertura: 10, formasPagamento: [{ nome: "Dinheiro", tipo: "dinheiro" }],
    informados: { Dinheiro: 10 }, cedulasDinheiro: {}, auditoriaSessao: [], orders: [], notasFiscais: [],
  });
  it("mostra 'Fechado por' com o nome de quem fechou e não fala em Supervisor", () => {
    const html = htmlRelatorioFechamentoCaixa(r, { operadorNome: "Ana", semSupervisor: true, fechadoPorNome: "Caixa Maria" });
    expect(html).toContain("Fechado por");
    expect(html).toContain("Caixa Maria");
    expect(html).not.toContain("Supervisor");
  });
  it("com supervisor continua igual: linha Supervisor com o nome", () => {
    const html = htmlRelatorioFechamentoCaixa(r, { operadorNome: "Ana", supervisorNome: "Zé" });
    expect(html).toContain("Supervisor");
    expect(html).not.toContain("Fechado por");
  });
});
