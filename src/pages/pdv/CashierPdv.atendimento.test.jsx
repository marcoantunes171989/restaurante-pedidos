// @vitest-environment jsdom
// Layout do caixa por empresa (migration 417): completo (tela de sempre), por mesa e por comanda.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const passar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const clicar = async (alvo) => { await act(async () => alvo.click()); await passar(); };
const digitar = async (campo, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const banco = (modo) => ({
  rpc: async (nome) => (nome === "app_caixa_atendimento_config" && modo
    ? { data: { modo }, error: null }
    : { data: null, error: { code: "PGRST202", message: "could not find the function" } }),
});
const MESAS = [{ id: 1, numero: 1, lojaId: 9 }, { id: 2, numero: 2, lojaId: 9 }];
const PRODUTOS = [{ id: 1, name: "Suco", price: 8, category: "Bebidas", categoriaId: 1 }];
const CATEGORIAS = [{ id: 1, nome: "Bebidas" }];
const COMANDAS = [{ codigo: "BUR-000001", lojaId: 9, ativa: true }, { codigo: "BUR-000002", lojaId: 9, ativa: true }];
const pedido = (extra) => ({ id: "PED-1", table: "Mesa 01", command: "BUR-000002", status: "received", paymentStatus: "pending",
  createdAtISO: new Date().toISOString(), items: [{ name: "Suco", price: 8, quantity: 1 }], ...extra });

async function montar(modo, props = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} mesas={MESAS} products={PRODUTOS} categories={CATEGORIAS}
    comandasRegistradas={COMANDAS} formasPagamento={[]} lojaInfo={{ id: 9, nome: "Burger Station", prefixo: "BUR" }}
    currentUser={{ id: 2, name: "Caixa", accessIds: ["cashier"] }} caixaAberto={{ id: 1, valorAbertura: 0 }}
    supabase={banco(modo)} notify={vi.fn()} {...props} />));
  await passar(); await passar();
}

describe("PDV: layout completo", () => {
  it("sem a 417 (ou em 'completo') a tela segue como antes, com lista e conta", async () => {
    await montar(null, { orders: [pedido()] });
    expect(q("mapa-de-mesas")).toBeNull();
    expect(q("entrada-comanda")).toBeNull();
    expect(q("painel-conta")).not.toBeNull();
    expect(q("voltar-mesas")).not.toBeNull();
    expect(q("acao-nova-venda")).not.toBeNull();
  });
});

describe("PDV: controle por mesa", () => {
  it("abre no mapa; mesa livre vai para os produtos sem pedir comanda e grava na mesa", async () => {
    const criarPedidoCaixa = vi.fn(async (p) => ({ id: "PED-9", ...p }));
    await montar("mesa", { criarPedidoCaixa });
    expect(q("mapa-de-mesas")).not.toBeNull();
    expect(q("painel-conta")).toBeNull();
    expect(q("acao-nova-venda")).toBeNull();
    await clicar(q("mapa-mesa-2"));
    expect(q("nova-venda-destino").textContent).toBe("Mesa 02");
    expect(q("nova-venda-comanda")).toBeNull();
    await clicar(el.querySelector('[data-testid="novavenda-produto-1"]'));
    await clicar(q("nova-venda-cozinha"));
    expect(criarPedidoCaixa).toHaveBeenCalledTimes(1);
    const enviado = criarPedidoCaixa.mock.calls[0][0];
    expect(enviado.table).toBe("Mesa 02");
    expect(enviado.command).toMatch(/^M02-[0-9A-Z]{4}$/);
    expect(q("mapa-de-mesas")).not.toBeNull();
  });

  it("mesa ocupada abre a conta já na inclusão de produtos; Sair volta ao mapa", async () => {
    await montar("mesa", { orders: [pedido()] });
    expect(q("mapa-de-mesas")).not.toBeNull();
    await clicar(q("mapa-mesa-1"));
    expect(q("acao-nova-venda")).toBeNull();
    expect(q("campo-produto-busca")).not.toBeNull();
    expect(q("painel-conta")).not.toBeNull();
    await clicar(q("voltar-mesas"));
    expect(q("mapa-de-mesas")).not.toBeNull();
  });

  it("conta de balcão continua alcançável em 'Outras contas'", async () => {
    await montar("mesa", { orders: [pedido({ table: "Balcão" })] });
    await clicar(q("ver-outras-contas"));
    expect(q("mapa-de-mesas")).toBeNull();
    expect(q("painel-conta")).not.toBeNull();
    // Fora do mapa o botão continua: é o caminho de volta para as mesas.
    await clicar(q("acao-nova-venda"));
    expect(q("mapa-de-mesas")).not.toBeNull();
  });
});

describe("PDV: controle por comanda", () => {
  it("só avança com comanda cadastrada e leva aos produtos", async () => {
    const criarPedidoCaixa = vi.fn(async (p) => ({ id: "PED-9", ...p }));
    await montar("comanda", { criarPedidoCaixa });
    expect(q("entrada-comanda")).not.toBeNull();
    expect(q("painel-conta")).toBeNull();
    expect(q("acao-nova-venda")).toBeNull();
    await digitar(q("entrada-comanda-campo"), "BUR-999999");
    await clicar(q("entrada-comanda-confirmar"));
    expect(q("entrada-comanda-erro")).not.toBeNull();
    expect(q("nova-venda-destino")).toBeNull();
    await digitar(q("entrada-comanda-campo"), "BUR-000001");
    await clicar(q("entrada-comanda-confirmar"));
    expect(q("nova-venda-destino").textContent).toBe("Comanda BUR-000001");
    await clicar(q("novavenda-produto-1"));
    await clicar(q("nova-venda-cozinha"));
    expect(criarPedidoCaixa.mock.calls[0][0]).toMatchObject({ table: "Balcão", command: "BUR-000001" });
    expect(q("entrada-comanda")).not.toBeNull();
  });

  it("comanda com conta aberta abre a conta na inclusão de produtos", async () => {
    await montar("comanda", { orders: [pedido({ table: "Balcão" })] });
    await digitar(q("entrada-comanda-campo"), "BUR-000002");
    await clicar(q("entrada-comanda-confirmar"));
    expect(q("campo-produto-busca")).not.toBeNull();
    expect(q("painel-conta")).not.toBeNull();
    // O título é a comanda (e não "Balcão"), na conta e na janela de inclusão.
    expect(document.body.textContent).toContain("COMANDA BUR-000002");
    expect(document.body.textContent).toContain("Lançamento em Comanda BUR-000002");
  });
});
