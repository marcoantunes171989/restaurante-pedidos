import { describe, expect, it, vi } from "vitest";
import { acoesDeProduto, juntarItem } from "./pdvProdutos";

const smash = { id: 1, name: "Smash", price: 30 };
const linha = { name: "Smash", price: 30, quantity: 1 };

function montar(extra = {}) {
  const deps = {
    conta: { key: "Mesa 01", mesa: "Mesa 01", cliente: "Ana", telefone: "189" },
    pedidos: [
      { id: "P1", command: "HAM-2", createdAtISO: "2026-12-16T10:00:00Z", items: [linha] },
      { id: "P2", command: "HAM-3", createdAtISO: "2026-12-16T11:00:00Z", items: [] },
    ],
    produtosBloqueados: false, fidelidadeAtiva: false, clienteIdentificado: true,
    editarItensPedido: vi.fn(async () => true), criarPedidoCaixa: vi.fn(async () => ({ id: "N1", table: "Balcão", command: "HAM-9" })),
    notify: vi.fn(), setProcessando: vi.fn(), setUltimoItemLancado: vi.fn(), setModal: vi.fn(), setAvisoCliente: vi.fn(),
    setMesaLivreSel: vi.fn(), setSelecionadaKey: vi.fn(), sairDeVarios: vi.fn(), setPainelMobile: vi.fn(), ...extra,
  };
  return { deps, acoes: acoesDeProduto(deps) };
}

describe("juntar item", () => {
  it("soma na linha igual; com observação ou preço diferente, cria outra", () => {
    expect(juntarItem([linha], { ...linha, quantity: 2 })).toEqual({ itens: [{ ...linha, quantity: 3 }], index: 0 });
    expect(juntarItem([{ ...linha, observation: "sem sal" }], linha).itens).toHaveLength(2);
    expect(juntarItem([linha], { ...linha, price: 31 }).index).toBe(1);
    expect(juntarItem(undefined, linha)).toEqual({ itens: [linha], index: 0 });
  });
});

describe("incluir produto", () => {
  it("entra no pedido mais novo da conta", async () => {
    const { deps, acoes } = montar();
    expect(await acoes.incluirProduto(smash)).toBe(true);
    expect(deps.editarItensPedido).toHaveBeenCalledWith("P2", [expect.objectContaining({ name: "Smash" })]);
    expect(deps.notify).toHaveBeenCalledWith("success", "Smash incluído na conta.");
  });

  it("depois do comprovante exige a comanda e vai para ela", async () => {
    const sem = montar({ produtosBloqueados: true });
    expect(await sem.acoes.incluirProduto(smash)).toBe(false);
    const com = montar({ produtosBloqueados: true });
    await com.acoes.incluirProduto(smash, { comanda: "ham-2" });
    expect(com.deps.editarItensPedido).toHaveBeenCalledWith("P1", [expect.objectContaining({ quantity: 2 })]);
    const nova = montar({ produtosBloqueados: true });
    await nova.acoes.incluirProduto(smash, { comanda: "HAM-9" });
    expect(nova.deps.criarPedidoCaixa).toHaveBeenCalledWith(expect.objectContaining({ table: "Mesa 01", command: "HAM-9", customer: "Ana" }));
  });

  it("se o sistema recusar, não anuncia sucesso", async () => {
    const { deps, acoes } = montar({ editarItensPedido: vi.fn(async () => false) });
    expect(await acoes.incluirProduto(smash)).toBe(false);
    expect(deps.notify).not.toHaveBeenCalled();
    expect(deps.setProcessando).toHaveBeenLastCalledWith(false);
  });

  it("pede a identificação quando o cliente quer pontuar", async () => {
    const { deps, acoes } = montar({ fidelidadeAtiva: true, clienteIdentificado: false });
    await acoes.incluirProduto(smash, { pontuar: true });
    expect(deps.setModal).toHaveBeenLastCalledWith("identificar");
  });
});

describe("venda avulsa", () => {
  it("exige comanda e abre a conta criada", async () => {
    const { deps, acoes } = montar();
    expect(await acoes.criarVendaAvulsa(smash)).toBe(false);
    expect(await acoes.criarVendaAvulsa(smash, { comanda: "ham-9" })).toBe(true);
    expect(deps.criarPedidoCaixa).toHaveBeenCalledWith(expect.objectContaining({ table: "Balcão", command: "HAM-9" }));
    expect(deps.setSelecionadaKey).toHaveBeenCalled();
    expect(deps.sairDeVarios).toHaveBeenCalled();
  });
});
