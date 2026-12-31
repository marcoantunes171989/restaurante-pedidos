import { describe, expect, it } from "vitest";
import { numeroPedido, numeroPedidoDigitos, numeroPedidoDia, diaDoPedido, rotuloNumeroPedido, rotuloNumeroPedidoDia, rotuloComanda, rotuloMesa, comandaVisivel, ehComandaExterna, telefoneMascarado, rotuloComandaOuContato, letraCanal, numeroComCanal, identificacaoPedido, pedidoCombinaBusca, pedidoDoWhatsapp, seloOrigem } from "./numeroPedido";
import { canalDoPedido, CANAIS, porCanal } from "./relatorios/analiseVendas";
import { rotuloPedido } from "../../supabase/functions/whatsapp-evolution/robo.js";
import { montarFilasImpressaoPedido } from "./impressaoCozinha";

describe("número curto do pedido", () => {
  it("mostra #N quando há número curto e #+4 últimos dígitos quando é pedido antigo", () => {
    expect(numeroPedido({ id: "PED-392856282", numero: 27 })).toBe("#27");
    expect(numeroPedido({ id: "PED-392856282", numero: null })).toBe("#6282");
    expect(numeroPedido({ id: "PED-1", numero: 0 })).toBe("#1");
    expect(numeroPedido({})).toBe("");
    expect(numeroPedidoDigitos({ id: "PED-020792925", numero: 1 })).toBe("1");
    expect(rotuloPedido({ id: "PED-9", numero: 3 })).toBe("#3");
    expect(rotuloPedido({ id: "PED-9" })).toBe("PED-9");
  });
  it("nunca devolve o PED- inteiro nem a comanda", () => {
    for (const p of [{ id: "PED-020792925", comanda: "EXT-992216" }, { id: "PED-020792925", numero: 1, comanda: "EXT-992216" }]) {
      expect(numeroPedido(p)).not.toMatch(/PED|EXT/);
      expect(numeroPedido(p).length).toBeLessThanOrEqual(5);
    }
  });
  it("lista que atravessa dias mostra #N · dd/mm (numero_dia vence, sem fuso)", () => {
    expect(numeroPedidoDia({ id: "PED-1", numero: 5, numeroDia: "2026-12-08" })).toBe("#5 · 08/12");
    expect(numeroPedidoDia({ id: "PED-1", numero: 5, numero_dia: "2026-12-01", createdAtISO: "2026-12-02T01:00:00Z" })).toBe("#5 · 01/12");
    expect(diaDoPedido({ createdAtISO: "nao-e-data" })).toBe("");
    expect(numeroPedidoDia({ id: "PED-3", numero: 2 })).toBe("#2");
  });
  it("busca por #27, 27 ou pelo PED-", () => {
    const p = { id: "PED-392856282", numero: 27 };
    expect(pedidoCombinaBusca(p, "#27")).toBe(true);
    expect(pedidoCombinaBusca(p, "27")).toBe(true);
    expect(pedidoCombinaBusca(p, "3928")).toBe(true);
    expect(pedidoCombinaBusca(p, "999")).toBe(false);
  });
});

describe("origem WhatsApp", () => {
  const zap = { id: "PED-1", numero: 4, origem: "whatsapp", table: "Externo · Entrega", paymentStatus: "paid", items: [{ price: 30, quantity: 1 }] };
  it("selo e canal de venda próprios", () => {
    expect(pedidoDoWhatsapp(zap)).toBe(true);
    expect(seloOrigem(zap).rotulo).toBe("WhatsApp");
    expect(seloOrigem({ origem: null })).toBeNull();
    expect(canalDoPedido(zap)).toBe(CANAIS[3]);
    expect(canalDoPedido({ table: "Externo · Entrega" })).toBe(CANAIS[1]);
    expect(porCanal([zap]).map((c) => c.rotulo)).toEqual(["WhatsApp"]);
  });
  it("cupom da cozinha sai marcado WhatsApp com o número curto", () => {
    const filas = montarFilasImpressaoPedido({ ...zap, items: [{ name: "X-Bacon", quantity: 1 }] }, { setores: [], produtos: [], categorias: [] });
    const todos = filas.length ? filas : [];
    for (const f of todos) expect(f.atendimento).toBe("WhatsApp · Delivery · Pedido Nº 4");
  });
});

describe("rótulos explícitos: Pedido Nº, Mesa Nº, Comanda Nº", () => {
  it("monta cada informação com o nome por extenso", () => {
    expect(rotuloNumeroPedido({ id: "PED-1", numero: 12 })).toBe("Pedido Nº 12");
    expect(rotuloNumeroPedido({ id: "PED-392856282" })).toBe("Pedido Nº 6282");
    expect(rotuloNumeroPedidoDia({ id: "PED-1", numero: 5, numeroDia: "2026-12-08" })).toBe("Pedido Nº 5 · 08/12");
    expect(rotuloComanda("HAM-000002")).toBe("Comanda Nº HAM-000002");
    expect(rotuloComanda("")).toBe("");
    expect(rotuloComanda("—")).toBe("");
    expect(rotuloMesa("Mesa 05")).toBe("Mesa Nº 05");
    expect(rotuloMesa("Mesa Nº 5")).toBe("Mesa Nº 5");
    expect(rotuloMesa("Externo · Retirada")).toBe("Externo · Retirada");
    expect(rotuloMesa("Balcão")).toBe("Balcão");
  });
  it("linha de identificação completa", () => {
    expect(identificacaoPedido({ id: "PED-1", numero: 12, table: "Mesa 05", command: "HAM-000002" })).toBe("Pedido Nº 12 · Mesa Nº 05 · Comanda Nº HAM-000002");
    expect(identificacaoPedido({ id: "PED-020792925", numero: 1, table: "Mesa 7", command: "HAM-000009", numeroDia: "2026-12-11" }, { dia: true }))
      .toBe("Pedido Nº 1 · 11/12 · Mesa Nº 7 · Comanda Nº HAM-000009");
    expect(identificacaoPedido({ id: "PED-1", numero: 3 })).toBe("Pedido Nº 3");
  });
});

describe("pedido externo não mostra comanda (EXT- é só chave técnica)", () => {
  it("esconde EXT-… e mantém comandas reais", () => {
    expect(ehComandaExterna("EXT-992216")).toBe(true);
    expect(ehComandaExterna("ext-1")).toBe(true);
    expect(ehComandaExterna("HAM-000002")).toBe(false);
    expect(comandaVisivel("EXT-992216")).toBe("");
    expect(comandaVisivel("HAM-000002")).toBe("HAM-000002");
    expect(comandaVisivel(null)).toBe("");
    expect(rotuloComanda("EXT-992216")).toBe("");
    expect(rotuloComanda("HAM-000002")).toBe("Comanda Nº HAM-000002");
  });
  it("linha de identificação do pedido externo fica só com Pedido e canal", () => {
    expect(identificacaoPedido({ id: "PED-020792925", numero: 1, table: "Externo · Retirada", command: "EXT-992216" })).toBe("Pedido Nº 1 · Externo · Retirada");
  });
});

describe("pedido externo identificado pelo telefone mascarado (equipe)", () => {
  it("mascara o telefone e usa no lugar da comanda externa", () => {
    expect(telefoneMascarado("18996992216")).toBe("Tel. ****-2216");
    expect(telefoneMascarado("(18) 99699-2216")).toBe("Tel. ****-2216");
    expect(telefoneMascarado("12")).toBe("");
    expect(telefoneMascarado(null)).toBe("");
    expect(rotuloComandaOuContato({ command: "EXT-992216", clienteTelefone: "18996992216" })).toBe("Tel. ****-2216");
    expect(rotuloComandaOuContato({ command: "HAM-000002", clienteTelefone: "18996992216" })).toBe("Comanda Nº HAM-000002");
    expect(rotuloComandaOuContato({ command: "EXT-1" })).toBe("");
    expect(rotuloComandaOuContato({ command: "ZZ-9", grupoCliente: "EXT-992216", clienteTelefone: "18996992216" })).toBe("Tel. ****-2216");
  });
  it("nunca expõe o telefone inteiro", () => {
    expect(rotuloComandaOuContato({ command: "EXT-992216", clienteTelefone: "18996992216" })).not.toMatch(/99699/);
  });
});

describe("letra do canal no painel TV", () => {
  it("R retirada, D entrega, M mesa, L no local, B balcão", () => {
    expect(letraCanal({ table: "Externo · Retirada" })).toBe("R");
    expect(letraCanal({ table: "Externo · Entrega" })).toBe("D");
    expect(letraCanal({ table: "Mesa 05" })).toBe("M");
    expect(letraCanal({ table: "Externo · Consumo no local" })).toBe("L");
    expect(letraCanal({ table: "Balcão" })).toBe("B");
    expect(letraCanal({ table: "Outro" })).toBe("");
  });
  it("junta letra e número; sem canal conhecido fica só o número", () => {
    expect(numeroComCanal({ id: "PED-1", numero: 3, table: "Externo · Retirada" })).toBe("R3");
    expect(numeroComCanal({ id: "PED-1", numero: 12, table: "Externo · Entrega" })).toBe("D12");
    expect(numeroComCanal({ id: "PED-1", numero: 7 })).toBe("7");
    expect(numeroComCanal({})).toBe("");
  });
});

describe("busca pelo número do pedido", () => {
  const p = { id: "PED-392856282", numero: 27, table: "Externo · Retirada" };
  it("acha por 27, #27, Nº 27, pedido 27, Pedido Nº 27 e R27", () => {
    for (const q of ["27", "#27", "Nº 27", "pedido 27", "Pedido Nº 27", "pedido nº27", "R27", "r 27"]) expect(pedidoCombinaBusca(p, q)).toBe(true);
  });
  it("não acha número errado nem letra de outro canal", () => {
    expect(pedidoCombinaBusca(p, "99")).toBe(false);
    expect(pedidoCombinaBusca(p, "D27")).toBe(false);
    expect(pedidoCombinaBusca(p, "Pedido Nº 2")).toBe(false);
  });
  it("continua achando pelo trecho do PED- e vazio mostra tudo", () => {
    expect(pedidoCombinaBusca(p, "3928")).toBe(true);
    expect(pedidoCombinaBusca(p, "")).toBe(true);
  });
});

describe("busca por número não casa dígitos soltos do id", () => {
  it("#4 e Pedido Nº 4 não acham pedido cujo id só contém o 4", () => {
    const outro = { id: "PED-111141113", numero: 3, table: "Mesa 1" };
    for (const q of ["#4", "4", "Pedido Nº 4", "Nº 4"]) expect(pedidoCombinaBusca(outro, q)).toBe(false);
    expect(pedidoCombinaBusca(outro, "11114")).toBe(true);
  });
});

describe("código interno da mesa (caixa no layout por mesa)", () => {
  it("não aparece como comanda para quem lê a tela ou o papel", () => {
    expect(comandaVisivel("M02-XRXL")).toBe("");
    expect(rotuloComanda("M105-0A1B")).toBe("");
    expect(rotuloComanda("HAM-000002")).toBe("Comanda Nº HAM-000002");
  });
});
