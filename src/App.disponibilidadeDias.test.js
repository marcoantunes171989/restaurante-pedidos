// Migration 255 — disponibilidade de produto por dia da semana.
//
// App.jsx é o componente gigante (RestaurantePedidoApp); montá-lo inteiro só
// pra isto não vale o custo (mesmo padrão de App.relatoriosNavigation.test.js).
// Por isso, sentinela estrutural sobre o texto-fonte real: trava se alguém
// reverter o filtro efetivo para o campo cru, ou remover a UI/payload novos.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync("src/App.jsx", "utf8").replace(/\r\n/g, "\n");

describe("App.jsx — disponibilidade de produto por dia da semana (Migration 255)", () => {
  it("importa o SeletorDiasSemana reutilizável", () => {
    expect(appSource).toContain('import SeletorDiasSemana from "./components/common/SeletorDiasSemana.jsx";');
  });

  it("Tablet (card da grade) desabilita pelo valor EFETIVO, não pelo toggle manual cru", () => {
    expect(readFileSync("src/app/TabletCliente.jsx", "utf8")).toContain("indisponivel={item.disponivelHoje === false}");
  });

  it("ProdutoModal (compartilhado Tablet + cardápio público) usa disponivelHoje quando presente, com fallback para disponivel", () => {
    expect(readFileSync("src/app/ProdutoModal.jsx", "utf8")).toContain("const indisponivel = (produto.disponivelHoje ?? produto.disponivel) === false;");
  });

  it("ProdutoAdminModal: estado inicial lê diasDisponibilidade do produto e o seletor está ligado a ele", () => {
    expect(appSource).toContain("diasDisponibilidade: Array.isArray(produto?.diasDisponibilidade) ? produto.diasDisponibilidade : [],");
    expect(appSource).toContain("<SeletorDiasSemana\n                  selecionados={f.diasDisponibilidade}");
  });

  it("ProdutoAdminModal: payload de salvar inclui diasDisponibilidade", () => {
    expect(appSource).toContain("disponivel: f.disponivel, diasDisponibilidade: f.diasDisponibilidade, active: f.active,");
  });

  it("editarProduto e addProduct chamam a RPC dedicada atualizarDisponibilidadeDiasProduto, nunca embutido no patch de atualizarProduto/inserirProduto (write fence do PDB congelado)", () => {
    expect(appSource).toContain("fetchProdutos,  inserirProduto,  atualizarProduto,  atualizarDisponibilidadeDiasProduto,  escutarProdutos,");
    const acoesProdutos = readFileSync("src/app/acoesProdutos.js", "utf8");
    expect(acoesProdutos).toContain("if (dados.diasDisponibilidade !== undefined) await servicos.atualizarDisponibilidadeDiasProduto(pid, dados.diasDisponibilidade);");
    expect(acoesProdutos).toContain("await servicos.atualizarDisponibilidadeDiasProduto(salvo.id, novo.diasDisponibilidade);");
  });

  it("PromocaoModal foi migrado para o SeletorDiasSemana compartilhado (elimina a 3ª cópia do array de dias)", () => {
    expect(readFileSync("src/app/PromocoesAdmin.jsx", "utf8")).toContain("<SeletorDiasSemana selecionados={f.diasSemana} onToggle={alternarDia} />");
  });
});
