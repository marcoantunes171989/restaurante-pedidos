// @vitest-environment jsdom
// Página do administrativo "Minha Empresa": dados, indicadores e cadastros em abas.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../components/admin/loja/LojaCadastroModal", () => ({
  default: ({ loja, operacaoEditavel, onFechar }) => (
    <div data-testid="modal-fiscal" data-loja={loja.id} data-operacao={String(operacaoEditavel)}><button type="button" onClick={onFechar}>Fechar modal</button></div>
  ),
}));

import MinhaEmpresaAdmin from "./MinhaEmpresaAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOJA = { id: 9, nome: "Burger Station", prefixo: "HAM", nomeResponsavel: "Ana", email: "ana@exemplo.test" };
const produtos = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `Produto ${i + 1}`, category: "Lanches", price: 10, active: i !== 0 }));

let root, el;
const montar = async (props = {}) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<MinhaEmpresaAdmin lojaInfo={LOJA} {...props} />));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; });

const $ = (s) => document.querySelector(s);
const linhas = () => [...document.querySelectorAll('[data-testid="empresa-linha"]')].map((l) => l.textContent);
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
const aba = (t) => [...document.querySelectorAll('[aria-label="Cadastros da empresa"] button')].find((b) => b.textContent.startsWith(t));
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

describe("MinhaEmpresaAdmin — Minha Empresa (admin)", () => {
  it("mostra os dados preenchidos da empresa e omite os vazios", async () => {
    await montar();
    const dados = $('[data-testid="empresa-dados"]').textContent;
    expect(dados).toContain("Burger Station");
    expect(dados).toContain("Ativa");
    expect(dados).toContain("HAM");
    expect(dados).toContain("ana@exemplo.test");
    expect(dados).not.toContain("Segmento");
  });

  it("soma só pedidos pagos e não cancelados (com a taxa de serviço)", async () => {
    const item = (price) => [{ price, quantity: 1 }];
    await montar({
      produtos,
      orders: [
        { paymentStatus: "paid", status: "delivered", items: item(30) },
        { paymentStatus: "paid", status: "cancelled", items: item(100) },
        { paymentStatus: "pending", status: "new", items: item(50) },
      ],
    });
    const texto = $('[data-testid="empresa-indicadores"]').textContent;
    expect(texto).toMatch(/Faturamento totalR\$\s33,00/); // 30 do pedido pago + 10% de taxa de serviço
    expect(texto).toContain("Pedidos pagos1");
    expect(texto).toContain("Produtos ativos11 / 12");
  });

  it("abre em Usuários e mostra um cadastro por vez, com a contagem na aba", async () => {
    await montar({
      usuarios: [{ id: 1, name: "Carlos", usuario: "carlos", role: "Caixa" }],
      categoriasDb: [{ id: 1, nome: "Bebidas", active: false }],
      formasPagamento: [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", permiteTroco: true }],
      comandas: [{ codigo: "HAM-001" }, { codigo: "HAM-002", ativo: false }],
    });
    expect(aba("Usuários").getAttribute("aria-pressed")).toBe("true");
    expect(aba("Comandas").textContent).toBe("Comandas2");
    expect(linhas()).toEqual(["Carlos@carlos · CaixaAtivo"]);
    await clicar(aba("Categorias"));
    expect(linhas()).toEqual(["BebidasInativa"]);
    await clicar(aba("Pagamentos"));
    expect(linhas()).toEqual(["Dinheirodinheiro · trocoAtiva"]);
    await clicar(aba("Comandas"));
    expect([...document.querySelectorAll('[data-testid="empresa-comanda"]')].map((c) => c.textContent)).toEqual(["HAM-001", "HAM-002"]);
  });

  it("pagina os produtos de 10 em 10", async () => {
    await montar({ produtos });
    await clicar(aba("Produtos"));
    expect(linhas()).toHaveLength(10);
    expect(botao("Anterior").disabled).toBe(true);
    await clicar(botao("Próxima"));
    expect(linhas()).toHaveLength(2);
    expect($('[data-testid="produtos-pagina"]').textContent).toBe("Página 2 de 2");
    expect(botao("Próxima").disabled).toBe(true);
  });

  it("aba sem itens avisa que não há cadastro", async () => {
    await montar();
    await clicar(aba("Produtos"));
    expect(document.body.textContent).toContain("Nenhum produto cadastrado.");
  });

  it("o cadastro fiscal abre sem permitir mudar a operação", async () => {
    await montar({ emitenteFiscalApi: { salvarIdentidade: vi.fn() } });
    await clicar(botao("Cadastro fiscal da empresa"));
    expect($('[data-testid="modal-fiscal"]').dataset.loja).toBe("9");
    expect($('[data-testid="modal-fiscal"]').dataset.operacao).toBe("false");
    await clicar(botao("Fechar modal"));
    expect($('[data-testid="modal-fiscal"]')).toBeNull();
  });

  it("sem API fiscal não há botão, e sem empresa há só o aviso", async () => {
    await montar();
    expect(botao("Cadastro fiscal da empresa")).toBeUndefined();
    act(() => root.unmount()); el.remove();
    await montar({ lojaInfo: null });
    expect(document.body.textContent).toContain("ainda não está vinculado");
    expect($('[aria-label="Cadastros da empresa"]')).toBeNull();
  });
});
