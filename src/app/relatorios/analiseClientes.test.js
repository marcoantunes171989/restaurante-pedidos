import { describe, expect, it } from "vitest";
import { chaveDoCliente, nomeDoCliente } from "../../lib/chaveDoCliente.js";
import { clientesNoPeriodo } from "../../lib/dashboard/analiseDashboard.js";
import { analisarClientes, filtrarClientes } from "./analiseClientes.js";
import { historicoDoCliente } from "./permanenciaAnalise.js";

let n = 0;
const pedido = (customer, clienteTelefone, total, dia = 10, extra = {}) => ({
  id: `PED-${n += 1}`, customer, clienteTelefone, table: "Mesa 01", status: "delivered", paymentStatus: "paid",
  createdAtISO: `2026-11-${dia}T12:00:00.000Z`, items: [{ name: "Prato", price: total, quantity: 1 }], cobrado: { total, taxa: 0 }, ...extra,
});
const analisar = (orders) => analisarClientes({ orders, products: [], filtrados: orders, periodo: "tudo", ini: "", fim: "", agora: Date.parse("2026-11-20T12:00:00Z") });
const SEM_FILTRO = { busca: "", status: "todos", classe: "todas", canal: "todos", forma: "todas" };

describe("chaveDoCliente", () => {
  it("o mesmo celular vale com ou sem 55, nono dígito e máscara", () => {
    for (const tel of ["18981234567", "1881234567", "5518981234567", "551881234567", "(18) 98123-4567"]) {
      expect(chaveDoCliente({ customer: "Ana", clienteTelefone: tel })).toBe("tel:18981234567");
    }
  });
  it("fixo não ganha nono dígito, e o DDD 55 não é confundido com o país", () => {
    expect(chaveDoCliente({ clienteTelefone: "1833221100" })).toBe("tel:1833221100");
    expect(chaveDoCliente({ clienteTelefone: "55981234567" })).toBe("tel:55981234567");
  });
  it("sem telefone válido usa o nome; sem os dois, não há cliente", () => {
    expect(chaveDoCliente({ customer: " Ana ", clienteTelefone: "123" })).toBe("nome:Ana");
    expect(chaveDoCliente({ customer: "Ana", clienteTelefone: "11999999999" })).toBe("nome:Ana"); // número de enfeite
    expect(chaveDoCliente({ customer: "", clienteTelefone: null })).toBeNull();
    expect(chaveDoCliente(undefined)).toBeNull();
  });
  it("mostra o nome mais recente e deixa o genérico por último", () => {
    expect(nomeDoCliente([pedido("Maria", "18981234567", 1, 10), pedido("Maria Souza", "18981234567", 1, 12), pedido("Cliente", "18981234567", 1, 15)])).toBe("Maria Souza");
  });
});

describe("relatório de clientes", () => {
  const orders = [
    pedido("Maria", "18981234567", 50, 10),
    pedido("Maria S.", "551881234567", 30, 12), // a mesma Maria, sem o nono dígito
    pedido("Maria", "18997654321", 200, 11), // outra Maria
    pedido("Maria", null, 20, 13),
    pedido("Maria", "18997654321", 999, 14, { status: "cancelled", paymentStatus: "open" }),
  ];
  const { ranking } = analisar(orders);

  it("separa duas pessoas com o mesmo nome e junta o mesmo telefone", () => {
    expect(ranking.map((c) => [c.chave, c.cliente, c.pedidosPeriodo, c.faturamentoTotal])).toEqual([
      ["tel:18981234567", "Maria S.", 2, 80],
      ["tel:18997654321", "Maria", 1, 200],
      ["nome:Maria", "Maria", 1, 20],
    ]);
    expect(ranking.find((c) => c.chave === "tel:18997654321").classificacao).toBe("prata"); // a de maior valor entre três
  });

  it("conta os mesmos clientes que a Análise Gerencial e o Dashboard", () => {
    expect(clientesNoPeriodo(orders)).toBe(ranking.length);
  });

  it("a busca acha o cliente por qualquer pedido dele", () => {
    const { pedidosPorCliente } = analisar(orders);
    const achados = filtrarClientes(ranking, { ...SEM_FILTRO, busca: orders[1].id }, pedidosPorCliente);
    expect(achados.map((c) => c.chave)).toEqual(["tel:18981234567"]);
  });

  it("o histórico da comanda segue a mesma identificação", () => {
    expect(historicoDoCliente(orders, chaveDoCliente(orders[2]))).toMatchObject({ nome: "Maria", totalPedidos: 1, totalGasto: 200 });
  });
});
