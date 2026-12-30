import { describe, expect, it, vi } from "vitest";
import { acharPelaBusca, acoesDeSelecao, contaDoPedido, entregaJaAberta, marcarOuDesmarcar } from "./pdvSelecao";

const salao = { key: "Mesa 01", comandas: ["HAM-2"], pedidosIds: ["P1"], externo: false, pedidos: [], indiceBusca: "ana mesa" };
const entrega = { key: "EXT-1", comandas: ["EXT-1"], pedidosIds: ["P2"], externo: true, pedidos: [], indiceBusca: "bruno" };
const orders = [{ id: "P1", command: "HAM-2", table: "Mesa 01" }, { id: "P2", command: "EXT-1", table: "Externo · Entrega" }];

function montar(extra = {}) {
  const estado = {};
  const guardar = (nome) => vi.fn((v) => { estado[nome] = typeof v === "function" ? v(estado[nome] ?? []) : v; });
  const deps = {
    contasAbertas: [salao, entrega], contaSelSimples: entrega, orders, mesas: [], busca: "", selecionadaKey: "Mesa 01",
    deliveryMultiAtivo: false, deliveryIdsEfetivos: [],
    setFormaSelecionada: guardar("forma"), setAvisoCliente: guardar("aviso"), setCupomStatusUi: guardar("cupom"),
    setSelecionadaKey: guardar("selecionada"), setMesaLivreSel: guardar("mesaLivre"), setBufferEntrada: guardar("buffer"),
    setModal: guardar("modal"), setPainelMobile: guardar("painel"), setDeliveryMultiAtivo: guardar("varios"),
    setDeliveryIdsSel: guardar("ids"), ...extra,
  };
  return { deps, estado, acoes: acoesDeSelecao(deps) };
}

describe("seleção de conta", () => {
  it("abrir outra conta esquece a forma e o cupom; a mesma conta não", () => {
    const outra = montar();
    outra.acoes.selecionarConta(entrega);
    expect(outra.estado).toMatchObject({ selecionada: "EXT-1", forma: null, cupom: { status: "vazio" }, painel: "conta" });
    const mesma = montar();
    mesma.acoes.selecionarConta(salao);
    expect(mesma.deps.setFormaSelecionada).not.toHaveBeenCalled();
    expect(mesma.estado.varios).toBe(false);
  });

  it("pela lista, abrir conta do salão não desfaz o Pagar vários", () => {
    const { deps, acoes } = montar();
    acoes.selecionarConta(salao, { manterCanal: true });
    expect(deps.setDeliveryMultiAtivo).not.toHaveBeenCalled();
  });

  it("Pagar vários liga com a entrega aberta marcada e, ao desligar, abre a primeira", () => {
    const liga = montar();
    liga.acoes.toggleDeliveryMulti(true);
    expect(liga.estado).toMatchObject({ varios: true, ids: ["P2"], selecionada: null });
    const desliga = montar({ deliveryMultiAtivo: true, deliveryIdsEfetivos: ["P2"] });
    desliga.acoes.toggleDeliveryMulti(false);
    expect(desliga.estado).toMatchObject({ varios: false, ids: [], selecionada: "EXT-1" });
  });

  it("no Pagar vários, tocar marca e desmarca", () => {
    const { estado, acoes } = montar({ deliveryMultiAtivo: true });
    acoes.selecionarDelivery(orders[1]);
    expect(estado.ids).toEqual(["P2"]);
    acoes.selecionarDelivery(orders[1]);
    expect(estado.ids).toEqual([]);
  });

  it("Enter na busca abre a conta, ou a ficha da mesa livre", () => {
    const comConta = montar({ busca: "bruno" });
    comConta.acoes.executarBusca();
    expect(comConta.estado.selecionada).toBe("EXT-1");
    const livre = montar({ busca: "varanda", mesas: [{ key: "Mesa 07", status: "livre", numero: 7 }] });
    livre.acoes.executarBusca();
    expect(livre.estado).toMatchObject({ selecionada: null, mesaLivre: { label: "Mesa 07", numero: 7 } });
    expect(acharPelaBusca({ busca: "  ", contas: [salao], mesas: [] })).toBeNull();
    expect(acharPelaBusca({ busca: "nada", contas: [salao], mesas: [] })).toBeNull();
  });

  it("acha a conta do pedido e não marca entrega de conta do salão", () => {
    expect(contaDoPedido([salao, entrega], { command: "EXT-1" })).toBe(entrega);
    expect(entregaJaAberta(salao, orders)).toBeNull();
    expect(marcarOuDesmarcar(["a"], "b")).toEqual(["a", "b"]);
  });
});

describe("mesma comanda em dois lugares", () => {
  it("abre a conta onde o pedido está, não a primeira com a comanda", () => {
    const contas = [{ key: "Mesa 01", comandas: ["C1"], pedidosIds: ["1"] }, { key: "Balcão", comandas: ["C1"], pedidosIds: ["2"] }];
    expect(contaDoPedido(contas, { id: "2", command: "C1" }).key).toBe("Balcão");
    expect(contaDoPedido(contas, { id: "9", command: "C1" }).key).toBe("Mesa 01");
  });
});
