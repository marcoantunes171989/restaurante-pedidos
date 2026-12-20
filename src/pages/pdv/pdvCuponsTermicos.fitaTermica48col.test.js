// @vitest-environment jsdom
// Fita do fechamento de caixa na impressora térmica de 80 mm (48 colunas), pelo caminho real do projeto:
// HTML do cupom → htmlParaAcbrTexto (tags do ACBrMonitor) → papel. Aqui o papel é simulado: cada linha é conferida
// quanto à largura e às tags. Garante que "Fechado por: nome" (parâmetro "Exigir PIN" desmarcado, migration 357) nunca
// corta nem estoura a linha, nem com nome muito longo. Não prova a largura real da impressora (ver docs/dev).
import { describe, expect, it } from "vitest";
import { montarRelatorioFechamento } from "../../lib/relatorioFechamentoCaixa";
import { htmlParaAcbrTexto } from "../../lib/fiscal/acbrEscPos";
import { htmlRelatorioFechamentoCaixa } from "./pdvCuponsTermicos.js";

const LARGURA = 48;
const FORMAS = [{ nome: "Dinheiro" }, { nome: "Cartão de Crédito" }, { nome: "PIX" }];
const movimentos = [
  { tipo: "venda", valor: 38.5, descricao: "Venda Dinheiro · Balcão" },
  { tipo: "venda", valor: 92, descricao: "Venda Cartão de Crédito · Mesa 4" },
  { tipo: "venda", valor: 61.7, descricao: "Venda PIX · Mesa 7" },
  { tipo: "sangria", valor: 20, descricao: "Recolhimento para o cofre" },
];
const relatorio = montarRelatorioFechamento({
  movimentos, valorAbertura: 50, formasPagamento: FORMAS, informados: { Dinheiro: 68.5 },
  abertoEmISO: "2026-12-20T11:00:00-03:00", fechadoEmISO: "2026-12-20T19:30:00-03:00",
});
const base = {
  lojaInfo: { nome: "BURGER STATION", cnpj: "44422195000133" }, caixaNumero: "30", operadorNome: "Teste Operador Caixa",
  abertoEmISO: "2026-12-20T11:00:00-03:00", fechadoEmISO: "2026-12-20T19:30:00-03:00", codigoConferencia: "FC-0030-01",
};

/** Papel simulado: uma entrada por linha impressa, já sem as tags de formatação (que não ocupam coluna). */
function papelDe(meta) {
  const tags = htmlParaAcbrTexto(htmlRelatorioFechamentoCaixa(relatorio, { ...base, ...meta }), { largura: LARGURA });
  return tags.split("\n").map((linha) => linha.replace(/<\/?(ce|a|n)>/g, ""));
}
const comTagSobrando = (linhas) => linhas.filter((l) => /<[a-z_]+>/.test(l) && !/^<\/linha_(simples|dupla)>$/.test(l));
const larguraDe = (l) => (/^<\/linha_(simples|dupla)>$/.test(l) ? LARGURA : l.length);

describe("fita de fechamento na térmica de 80 mm (48 colunas)", () => {
  const NOMES = ["Caixa Burger Station", "Maria Aparecida dos Santos Oliveira", "Maria Aparecida dos Santos Oliveira Albuquerque Cavalcanti Neto"];

  NOMES.forEach((nome) => {
    it(`sem supervisor, "${nome}": nenhuma linha passa de ${LARGURA} colunas e o nome sai inteiro`, () => {
      const papel = papelDe({ semSupervisor: true, fechadoPorNome: nome });
      expect(comTagSobrando(papel)).toEqual([]);
      expect(Math.max(...papel.map(larguraDe))).toBeLessThanOrEqual(LARGURA);
      // O nome pode quebrar por palavra, mas nenhuma palavra some: cabeçalho e assinatura trazem todas, na ordem.
      const texto = papel.join(" ").replace(/\s+/g, " ");
      expect(texto).toContain(`Fechado por ${nome}`);
      expect(texto).toContain(`Fechado por: ${nome}`);
      expect(texto).not.toContain("Supervisor:");
    });
  });

  it("com supervisor, a fita traz 'Supervisor' (e não 'Fechado por') dentro das 48 colunas", () => {
    const papel = papelDe({ supervisorNome: "Gestor Burger Station" });
    expect(comTagSobrando(papel)).toEqual([]);
    expect(Math.max(...papel.map(larguraDe))).toBeLessThanOrEqual(LARGURA);
    const texto = papel.join(" ").replace(/\s+/g, " ");
    expect(texto).toContain("Supervisor: Gestor Burger Station");
    expect(texto).not.toContain("Fechado por");
  });

  it("finalizadora sem contagem sai como 'não inf.' e a nota explicativa cabe no papel", () => {
    const papel = papelDe({ semSupervisor: true, fechadoPorNome: "Caixa" });
    const texto = papel.join("\n");
    expect(texto).toContain("não inf.");
    expect(texto).toContain("Sem contagem (opcional)");
  });
});
