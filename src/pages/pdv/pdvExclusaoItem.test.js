import { describe, expect, it, vi } from "vitest";
import { exclusaoDeItem } from "./pdvExclusaoItem";

const orders = [{ id: "P1", items: [{ name: "Burger", quantity: 2, price: 30 }, { name: "Coca", quantity: 1, price: 8 }] }];

function montar(extra = {}) {
  const estado = { cancelados: {} };
  const deps = {
    orders, produtosBloqueados: false, conta: { key: "Mesa 01", mesa: "Mesa 01", comandas: ["HAM-2"] },
    pendente: { orderId: "P1", index: 0, name: "Burger", quantity: 2, price: 30 },
    alterarQtdItem: vi.fn(async () => true), notify: vi.fn(), auditar: vi.fn(), setPendente: vi.fn(), setProcessando: vi.fn(),
    setItensCancelados: (f) => { estado.cancelados = f(estado.cancelados); }, ...extra,
  };
  return { deps, estado, acoes: exclusaoDeItem(deps) };
}

describe("cancelar item", () => {
  it("pede a confirmação com o que vai sair", () => {
    const { deps, acoes } = montar();
    acoes.pedirExclusaoItem("P1", 1);
    expect(deps.setPendente).toHaveBeenCalledWith({ orderId: "P1", index: 1, name: "Coca", quantity: 1, price: 8 });
  });

  it("não deixa a conta vazia nem mexer depois do comprovante", () => {
    const so = montar({ orders: [{ id: "P1", items: [orders[0].items[0]] }] });
    so.acoes.pedirExclusaoItem("P1", 0);
    const impressa = montar({ produtosBloqueados: true });
    impressa.acoes.pedirExclusaoItem("P1", 0);
    expect(so.deps.setPendente).not.toHaveBeenCalled();
    expect(impressa.deps.setPendente).not.toHaveBeenCalled();
    expect(impressa.deps.notify).toHaveBeenCalledWith("error", expect.stringContaining("bloqueada"));
  });

  it("confirmado, retira, registra quem autorizou e risca na tela", async () => {
    const { deps, estado, acoes } = montar();
    await acoes.confirmarExclusaoItem({ id: 2, nome: "Marco" });
    expect(deps.alterarQtdItem).toHaveBeenCalledWith("P1", 0, 0, { autorizado: true });
    expect(deps.auditar).toHaveBeenCalledWith("excluir_produto_conta", "pedido", "P1",
      expect.objectContaining({ produto: "Burger", valor: 60, autorizadoPor: "Marco", autorizadoPorId: 2 }));
    expect(estado.cancelados["Mesa 01"]).toHaveLength(1);
    expect(deps.setPendente).toHaveBeenLastCalledWith(null);
  });

  it("se o sistema recusar, não registra nada e a janela fica", async () => {
    const { deps, estado, acoes } = montar({ alterarQtdItem: vi.fn(async () => false) });
    await acoes.confirmarExclusaoItem();
    expect(deps.auditar).not.toHaveBeenCalled();
    expect(deps.setPendente).not.toHaveBeenCalled();
    expect(estado.cancelados).toEqual({});
    expect(deps.setProcessando).toHaveBeenLastCalledWith(false);
  });
});
