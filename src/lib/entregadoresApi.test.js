import { describe, expect, it } from "vitest";
import { podeDespachar, mensagemDeErroEntrega } from "./entregadoresApi.js";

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
