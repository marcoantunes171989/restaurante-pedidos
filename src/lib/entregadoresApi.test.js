import { describe, expect, it } from "vitest";
import { podeDespachar, mensagemDeErroEntrega, despachoDaConta, resumoDespacho } from "./entregadoresApi.js";

describe("despacho na conta com vários pedidos (mesmo cliente, comanda EXT-…)", () => {
  const ENTREGA = "Externo · Entrega";
  const p5 = { id: "PED-5", numero: 5, table: ENTREGA, status: "ready" };
  const p6 = { id: "PED-6", numero: 6, table: ENTREGA, status: "ready" };
  const numero = (p) => `#${p.numero}`;

  it("2 pedidos prontos na mesma conta: os dois podem sair e o botão mostra quantos", () => {
    const r = despachoDaConta({ pedidos: [p5, p6], numero });
    expect(r.despachaveis.map((p) => p.id)).toEqual(["PED-5", "PED-6"]);
    expect(r.rotulo).toBe("Despachar (2)");
    expect(r.despachos).toEqual([]);
  });

  it("cada pedido mostra o seu entregador e o seu código", () => {
    const saiu = { ...p5, entregadorNome: "Carlos", codigoEntrega: "4721", saiuEntregaEmISO: "2026-12-08T23:08:00Z" };
    const r = despachoDaConta({ pedidos: [saiu, { ...p6, entregadorNome: "Bia", codigoEntrega: "1093" }], numero });
    expect(r.despachos.map((d) => [d.numero, d.entregadorNome, d.codigo])).toEqual([["#5", "Carlos", "4721"], ["#6", "Bia", "1093"]]);
    expect(r.despachos[0].saiuEm).toMatch(/^\d{2}:\d{2}$/);
  });

  it("só um pronto: igual a antes (Despachar / Trocar entregador)", () => {
    expect(despachoDaConta({ pedidos: [p5, { ...p6, status: "preparing" }] }).rotulo).toBe("Despachar");
    expect(despachoDaConta({ pedidos: [{ ...p5, entregadorNome: "Carlos" }] }).rotulo).toBe("Trocar entregador");
    expect(despachoDaConta({ pedidos: [{ ...p5, status: "preparing" }] }).despachaveis).toEqual([]);
  });

  it("em Pagar vários não há despacho", () => {
    const r = despachoDaConta({ multiPagamento: true, pedidos: [p5, p6] });
    expect(r.despachaveis).toEqual([]);
    expect(r.rotulo).toBe("");
  });

  it("pedido sem entregador não tem resumo de despacho", () => {
    expect(resumoDespacho(p5)).toBeNull();
    expect(resumoDespacho({ ...p5, entregadorNome: "Carlos" })).toMatchObject({ entregadorNome: "Carlos", codigo: "", saiuEm: "" });
  });
});

describe("despacho da entrega", () => {
  it("só pedido de entrega pronto pode ser despachado", () => {
    expect(podeDespachar({ table: "Externo · Entrega", status: "ready" })).toBe(true);
    expect(podeDespachar({ table: "Externo · Entrega", status: "preparing" })).toBe(false);
    expect(podeDespachar({ table: "Externo · Entrega", status: "delivered" })).toBe(false);
    expect(podeDespachar({ table: "Externo · Retirada", status: "ready" })).toBe(false);
    expect(podeDespachar({ table: "Mesa 05", status: "ready" })).toBe(false);
    expect(podeDespachar(null)).toBe(false);
  });
  it("erros do banco viram mensagem em português", () => {
    expect(mensagemDeErroEntrega(new Error("pedido_nao_esta_pronto"))).toBe("O pedido precisa estar pronto para ser despachado.");
    expect(mensagemDeErroEntrega(new Error("entregador_inativo"))).toBe("Este entregador está desativado.");
    expect(mensagemDeErroEntrega({ message: "Could not find the function public.app_pedido_despachar" })).toContain("ainda não está disponível");
    expect(mensagemDeErroEntrega(new Error("qualquer coisa"))).toBe("Não foi possível concluir agora. Tente de novo.");
  });
});
