// Trava a Central de Ajuda do PDV contra o PDV real: se uma tecla fixa ou uma função da
// paleta mudar e a ajuda não acompanhar, estes testes avisam.
import { describe, expect, it } from "vitest";
import { ATALHOS_FIXOS } from "./pdvAtalhos";
import { catalogoFuncoes } from "./pdvFuncoes";
import { PDV_DOC_ATUALIZADO_EM, PDV_DOC_VERSAO, secoesDocumentacao } from "./pdvDocumentacao";

const textoDe = (secoes) => JSON.stringify(secoes);
const secoes = secoesDocumentacao({ taxaServico: 10, totalMesas: 12, fidelidadeAtiva: true, valorPorPonto: 1, formasPagamento: [{ nome: "PIX" }] });

describe("Central de Ajuda do PDV (documentação)", () => {
  it("tem versão e data e seções com id único", () => {
    expect(PDV_DOC_VERSAO).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
    expect(PDV_DOC_ATUALIZADO_EM).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    const ids = secoes.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    secoes.forEach((s) => { expect(s.titulo).toBeTruthy(); expect(s.blocos.length).toBeGreaterThan(0); });
  });

  it("não usa capturas nem ilustrações do PDV antigo", () => {
    const tipos = secoes.flatMap((s) => s.blocos.map((b) => b.tipo));
    expect(tipos).not.toContain("imagem");
    expect(tipos).not.toContain("ilustracao");
  });

  it("cita todas as teclas fixas do rodapé na seção de atalhos", () => {
    const atalhos = secoes.find((s) => s.id === "atalhos");
    const tabela = atalhos.blocos.find((b) => b.tipo === "tabela");
    const teclas = tabela.linhas.map((l) => l[0]).join(" | ");
    ATALHOS_FIXOS.forEach(({ tecla }) => {
      if (tecla === "Esc") return expect(teclas).toContain("Esc");
      expect(teclas).toMatch(new RegExp(`(^|[ |/])${tecla}([ |/]|$)`));
    });
  });

  it("os códigos da paleta (01–91) estão todos descritos na seção de funções", () => {
    const todas = catalogoFuncoes({ a: new Proxy({}, { get: () => () => {} }), e: {} });
    const funcoes = secoes.find((s) => s.id === "funcoes");
    const texto = JSON.stringify(funcoes);
    todas.forEach((f) => expect(texto).toContain(`(${f.codigo})`));
    expect(todas.length).toBeGreaterThan(30);
  });

  it("descreve o PDV de hoje e não o antigo", () => {
    const t = textoDe(secoes);
    ["Localizar pedido", "Nova venda", "Juntar mesas", "Pesagem por comanda", "Consultar preço", "PIN do supervisor", "Partes iguais"].forEach((x) => expect(t).toContain(x));
    ["Pagar vários", "Resumo do turno e análise financeira", "Cupons térmicos", "F4 Imprimir", "Fechar conta (ou F5)", "ilustracao"].forEach((x) => expect(t).not.toContain(x));
  });

  it("não promete tecla que o caixa ainda não tem", () => {
    // Ctrl+X (transferir itens) está listado em pdvAtalhos, mas não foi ligado no CashierPdv.
    expect(textoDe(secoes)).not.toContain("Ctrl+X");
  });

  it("a regra da comanda (só número, até 4 dígitos) está explicada", () => {
    const t = textoDe(secoes);
    expect(t).toContain("1 a 9999");
    expect(t).toContain("Zeros à esquerda não contam");
    expect(t).toContain("HAM-000002");
  });

  it("contextualiza com a loja: taxa, mesas, fidelidade e formas", () => {
    const t = textoDe(secoes);
    expect(t).toContain("10%");
    expect(t).toContain("12 mesas cadastradas");
    expect(t).toContain("PIX");
    expect(t).toContain("O programa de fidelidade está ativo");
  });
});
