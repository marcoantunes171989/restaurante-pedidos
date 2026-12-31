// @vitest-environment jsdom
// "+Venda balcão" e "+Comanda" no cabeçalho (seção 3.2 da V3): abrem uma venda nova sem
// precisar escolher mesa primeiro.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const PRODUTOS = [{ id: 45, name: "Burger", price: 29.9, category: "Lanches" }];

function digitar(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
const COMANDAS = [{ codigo: "BUR-000001", lojaId: 9, ativo: true }];

async function montar({ criarPedidoCaixa } = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} products={PRODUTOS} lojaInfo={{ id: 9, nome: "Burger Station", prefixo: "BUR" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }}
    comandasRegistradas={COMANDAS} criarPedidoCaixa={criarPedidoCaixa} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
const btnContendo = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").includes(txt));
const btnTitulo = (titulo) => el.querySelector(`button[title="${titulo}"]`);

describe("PDV: +Venda balcão e +Comanda (Etapa 7 — correção da seção 3.2)", () => {
  it("+Venda balcão abre a tela cheia Nova venda; escolher o produto só monta o carrinho, e Receber cria a venda (mockup 04/12/2026)", async () => {
    const criado = { id: "PED-1", table: "Balcão", command: "BUR-123456", items: [{ name: "Burger", quantity: 1, price: 29.9 }], status: "received", paymentStatus: "open", createdAtISO: new Date().toISOString() };
    const criarPedidoCaixa = vi.fn().mockResolvedValue(criado);
    await montar({ criarPedidoCaixa });
    await act(async () => { btnTitulo("Nova venda balcão (F4)").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(el.querySelector('[data-testid="nova-venda-busca"]')).toBeTruthy();
    // Sem comanda, o produto abre a janela que pede o número; comanda não cadastrada não passa.
    await act(async () => { btnContendo("Burger").click(); });
    const campo = () => el.querySelector('[data-testid="vincular-comanda"]');
    const confirmar = () => el.querySelector('[data-testid="vincular-confirmar"]').click();
    await act(async () => { digitar(campo(), "BUR-000099"); });
    await act(async () => { confirmar(); });
    expect(campo()).toBeTruthy();
    // Escolher o produto só monta o carrinho — nada é criado ainda.
    await act(async () => { digitar(campo(), "BUR-000001"); });
    await act(async () => { confirmar(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(criarPedidoCaixa).not.toHaveBeenCalled();
    await act(async () => { el.querySelector('[data-testid="nova-venda-receber"]').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(criarPedidoCaixa).toHaveBeenCalledWith(expect.objectContaining({
      table: "Balcão",
      command: "BUR-000001",
      items: [expect.objectContaining({ name: "Burger" })],
    }));
  });

  it("+Comanda não pré-preenche — o operador digita a comanda antes de ver os produtos", async () => {
    // Reescrita do mockup (04/12/2026): "Nova comanda" não tem mais botão dedicado na
    // lista (o mockup só tem "+ Nova venda balcão") — continua disponível pela paleta
    // de funções (Ctrl+K → "Nova comanda"), sem duplicar espaço com dois botões.
    await montar({ criarPedidoCaixa: vi.fn() });
    await act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true })); });
    const itemPaleta = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Nova comanda"));
    await act(async () => { itemPaleta.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain("Nova comanda");
    const inputComanda = el.querySelector("input.uppercase");
    expect(inputComanda.value).toBe("");
    // Sem comanda válida, a lista de produtos fica desabilitada (mesmo padrão já existente).
    expect(btnContendo("Burger").disabled).toBe(true);
  });

  it("tecla F4 abre o mesmo fluxo de venda balcão", async () => {
    await montar({ criarPedidoCaixa: vi.fn() });
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F4", bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(el.querySelector('[data-testid="nova-venda-busca"]')).toBeTruthy();
  });
});

describe("Nova venda → Receber abre o pagamento da venda NOVA (achado em HML, 07/12/2026)", () => {
  it("com outra conta aberta (entrega), Receber nunca abre o pagamento dela; abre o da venda nova quando ela chega", async () => {
    const antiga = new Date(Date.now() - 3600_000).toISOString();
    const entrega = { id: "PED-ENT", table: "Externo", command: "EXT-1", customer: "Marco", items: [{ name: "Burger", quantity: 2, price: 32.9 }], status: "delivering", paymentStatus: "open", createdAtISO: antiga };
    const criado = { id: "PED-NOVO", table: "Balcão", command: "BUR-654321", items: [{ name: "Burger", quantity: 1, price: 29.9 }], status: "received", paymentStatus: "open", createdAtISO: new Date().toISOString() };
    const criarPedidoCaixa = vi.fn().mockResolvedValue(criado);
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    const render = (orders) => root.render(<CashierPdv orders={orders} products={PRODUTOS} lojaInfo={{ id: 9, nome: "Burger Station", prefixo: "BUR" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }}
      formasPagamento={[{ nome: "PIX", tipo: "pix" }]} comandasRegistradas={COMANDAS} criarPedidoCaixa={criarPedidoCaixa} />);
    await act(async () => render([entrega]));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await act(async () => { btnTitulo("Nova venda balcão (F4)").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await act(async () => { digitar(el.querySelector('[data-testid="nova-venda-comanda"]'), "BUR-000001"); });
    await act(async () => { btnContendo("Burger").click(); });
    await act(async () => { el.querySelector('[data-testid="nova-venda-receber"]').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(criarPedidoCaixa).toHaveBeenCalled();
    // A venda nova ainda não voltou do banco: o pagamento da entrega (R$ 65,80) NÃO pode abrir.
    expect(el.textContent).not.toMatch(/Total da conta/);
    expect(el.textContent).not.toMatch(/Total da conta\s*R\$\s*65,80/);
    // A venda nova chega (realtime): o Receber abre nela.
    await act(async () => render([entrega, criado]));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const total = (el.textContent.match(/Total da conta\s*R\$\s*([\d.,]+)/) || [])[1];
    expect(["29,90", "32,89"]).toContain(total); // com ou sem os 10% de serviço
  });
});

describe("Nova venda no caixa: opções do item", () => {
  it("recebe os grupos da loja e o Esc nas opções não fecha a venda", async () => {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={[]} products={PRODUTOS} lojaInfo={{ id: 9, nome: "Burger Station", prefixo: "BUR" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} comandasRegistradas={COMANDAS}
      gruposOpcoes={[{ id: 10, produtoId: 45, nome: "Ponto da carne", obrigatorio: true, maxSelect: 1 }]}
      opcoes={[{ id: 100, grupoId: 10, nome: "Ao ponto" }]} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await act(async () => { btnTitulo("Nova venda balcão (F4)").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await act(async () => { digitar(el.querySelector('[data-testid="nova-venda-comanda"]'), "BUR-000001"); });
    await act(async () => { btnContendo("Burger").click(); });
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain("Ponto da carne");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(el.querySelector('[data-testid="nova-venda-busca"]')).toBeTruthy();
  });
});
