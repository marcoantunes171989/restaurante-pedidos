import { describe, expect, it, vi } from "vitest";
import { acoesDaMesa, fraseDaJuntada, historicoDaMesa, itensDosPedidos, observacoesDosItens, semConta } from "./pdvAcoesMesa";

const mesa = (key, ids) => ({ key, mesa: key, comandas: [], pedidos: ids.map((id) => ({ id })), cliente: "Ana", telefone: "1" });

function montar(extra = {}) {
  const estado = { ajuste: { "Mesa 01": 1 }, bloqueio: { "Mesa 01": true }, modal: "aberta" };
  const guardar = (nome) => vi.fn((v) => { estado[nome] = typeof v === "function" ? v(estado[nome] || {}) : v; });
  const contaSel = mesa("Mesa 01", ["P1"]);
  const deps = {
    contaSel, pedidosSel: contaSel.pedidos, contasAbertas: [contaSel, mesa("Mesa 02", ["P2"]), mesa("Mesa 03", ["P3"])],
    pagamentosPorConta: {},
    atualizarClientePedidos: vi.fn(async () => true), transferirMesaPedidos: vi.fn(async () => true), separarItensPedidos: vi.fn(async () => {}),
    notify: vi.fn(), auditar: vi.fn(), setProcessando: vi.fn(),
    setModal: guardar("modal"), setSelecionadaKey: guardar("selecionada"), setAjustePorConta: guardar("ajuste"),
    setCupomPorConta: guardar("cupom"), setItensCanceladosPorConta: guardar("cancelados"), setBloqueioProdutos: guardar("bloqueio"),
    ...extra,
  };
  return { deps, estado, acoes: acoesDaMesa(deps) };
}

describe("ações da mesa", () => {
  it("transferir leva o bloqueio, limpa o que era da mesa antiga e abre o destino", async () => {
    const { deps, estado, acoes } = montar();
    await acoes.confirmarTransferencia("Mesa 09");
    expect(deps.transferirMesaPedidos).toHaveBeenCalledWith(["P1"], "Mesa 09");
    expect(estado).toMatchObject({ ajuste: {}, bloqueio: { "Mesa 09": true }, selecionada: "Mesa 09", modal: null });
  });

  it("não transfere com pagamento lançado, e mantém a janela quando o sistema recusa", async () => {
    const pago = montar({ pagamentosPorConta: { "Mesa 01": [{ valor: 5 }] } });
    await pago.acoes.confirmarTransferencia("Mesa 09");
    expect(pago.deps.transferirMesaPedidos).not.toHaveBeenCalled();
    expect(pago.deps.notify).toHaveBeenCalledWith("error", expect.stringContaining("Estorne"));

    const recusado = montar({ transferirMesaPedidos: vi.fn(async () => false) });
    await recusado.acoes.confirmarTransferencia("Mesa 09");
    expect(recusado.estado).toMatchObject({ modal: "aberta", ajuste: { "Mesa 01": 1 } });
    expect(recusado.deps.setProcessando).toHaveBeenLastCalledWith(false);
  });

  it("juntar para na primeira recusa, registra o que entrou e avisa", async () => {
    let chamada = 0;
    const { deps, acoes } = montar({ transferirMesaPedidos: vi.fn(async () => ++chamada === 1) });
    await acoes.confirmarJuntada(["Mesa 02", "Mesa 03"]);
    expect(deps.auditar).toHaveBeenCalledWith("juntar_mesas", "pedido", "P2", { destino: "Mesa 01", origens: ["Mesa 02"], pedidos: 1 });
    expect(deps.notify.mock.calls).toEqual([
      ["success", "Mesa 02 juntada na Mesa 01."],
      ["error", "Não foi possível juntar todas as mesas. Confira a conta."],
    ]);
  });

  it("não separa item já pago nem deixa a conta com menos do que já recebeu", async () => {
    const pedidos = [{ id: "P1", items: [{ name: "Pizza", price: 60, quantity: 1 }, { name: "Suco", price: 40, quantity: 1 }] }];
    const separar = async (index, jaPago) => {
      const { deps, acoes } = montar({ pedidosSel: pedidos, jaPago });
      await acoes.confirmarSeparacao({ destino: "Mesa 06", itens: [{ orderId: "P1", index }] });
      return deps.separarItensPedidos.mock.calls.length;
    };
    const pizzaPaga = { pagos: [{ nome: "Pizza", preco: 60, qtd: 1 }], pagamentos: [{ valor: 60 }] };
    const porValor = (...valores) => ({ pagos: [], pagamentos: valores.map((valor) => ({ valor })) });
    expect(await separar(0, pizzaPaga)).toBe(0);
    expect(await separar(1, pizzaPaga)).toBe(1);
    expect(await separar(0, porValor(50))).toBe(0); // sobrariam 40 com 50 recebidos
    expect(await separar(0, porValor())).toBe(1);
    // Valem os ajustes da conta: com acréscimo de 20 sobram 60; com desconto de 30, só 10.
    expect(await separar(0, { ...porValor(50), totalCom: (s) => s + 20 })).toBe(1);
    expect(await separar(0, { ...porValor(20), totalCom: (s) => s - 30 })).toBe(0);
    // Parcelas arredondadas não travam por centavo.
    expect(await separar(0, porValor(13.34, 13.34, 13.34))).toBe(1);
  });

  it("separar leva o cliente junto; salvar cliente fecha a janela", async () => {
    const { deps, estado, acoes } = montar();
    await acoes.confirmarSeparacao({ destino: "Mesa 05", itens: ["a"] });
    expect(deps.separarItensPedidos).toHaveBeenCalledWith({ origemMesa: "Mesa 01", destinoMesa: "Mesa 05", itens: ["a"], customer: "Ana", clienteTelefone: "1" });
    await acoes.salvarCliente({ customer: "Bia", clienteTelefone: "2" });
    expect(deps.atualizarClientePedidos).toHaveBeenCalledWith(["P1"], { customer: "Bia", clienteTelefone: "2" });
    expect(estado.modal).toBeNull();
  });

  it("escreve a frase com uma ou várias mesas", () => {
    expect(fraseDaJuntada(["Mesa 02", "Mesa 03", "Mesa 04"], "Mesa 01")).toBe("Mesa 02, Mesa 03 e Mesa 04 juntadas na Mesa 01.");
  });
});

describe("o que as janelas mostram", () => {
  const pedidos = [{ id: "P1", items: [{ name: "Smash", quantity: 2, observation: "sem cebola" }, { name: "Coca", quantity: 1 }] }];

  it("lista os itens com o endereço e só as observações preenchidas", () => {
    expect(itensDosPedidos(pedidos).map((i) => i.key)).toEqual(["P1-0", "P1-1"]);
    expect(observacoesDosItens(pedidos)).toEqual(["2x Smash: sem cebola"]);
  });

  it("histórico traz a mesa de hoje, do mais novo para o mais antigo", () => {
    const hoje = new Date("2026-12-16T18:00:00Z");
    const p = (id, extra) => ({ id, table: "Mesa 01", createdAtISO: "2026-12-16T10:00:00Z", ...extra });
    const lista = historicoDaMesa({ mesa: "Mesa 01" }, [
      p("1"),
      p("2", { createdAtISO: "2026-12-16T12:00:00Z" }),
      p("3", { paymentStatus: "paid", createdAtISO: "2026-12-10T10:00:00Z" }),
      p("4", { status: "cancelled" }),
      p("5", { table: "Mesa 02" }),
    ], hoje);
    expect(lista.map((o) => o.id)).toEqual(["2", "1"]);
    expect(historicoDaMesa({ externo: true }, [p("1")], hoje)).toEqual([]);
  });

  it("tirar uma conta que não está no mapa não troca o objeto", () => {
    const mapa = { a: 1 };
    expect(semConta("b")(mapa)).toBe(mapa);
    expect(semConta("a")(mapa)).toEqual({});
  });
});
