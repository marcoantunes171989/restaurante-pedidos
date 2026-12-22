import { beforeEach, describe, expect, it, vi } from "vitest";

const enviados = { abrir: vi.fn(async () => true), escrever: vi.fn(() => true), fechar: vi.fn(), acbr: vi.fn(async () => ({ ok: true })) };
vi.mock("./pdvCuponsTermicos", async (original) => ({
  ...(await original()),
  abrirCupomTermico: (...a) => enviados.abrir(...a),
  escreverCupomTermico: (...a) => enviados.escrever(...a),
}));
vi.mock("../../lib/fiscal/imprimirNota", () => ({ fecharJanelaDeImpressao: (...a) => enviados.fechar(...a) }));
vi.mock("../../lib/fiscal/acbrEscPos", () => ({ imprimirViaAcbr: (...a) => enviados.acbr(...a) }));

const { comprovanteDaVenda, enviarCupom, impressoesDaConta } = await import("./pdvImpressoes");

beforeEach(() => vi.clearAllMocks());

const venda = { codigo: "PAG-12345678", mesa: "Mesa 01", itens: [{ name: "Smash", quantity: 2, price: 30 }], total: 60, detalhes: [{ forma: "PIX", valor: 60 }] };
const gerar = (extra = {}, variante) => comprovanteDaVenda({ dados: { ...venda, ...extra }, variante, lojaInfo: { nome: "Loja" }, operador: "Bia", caixaId: 1 });

describe("comprovante da venda", () => {
  it("escolhe o modelo pelo tipo de venda", () => {
    expect(gerar().titulo).toBe("Pagamento · 345678");
    expect(gerar({}, "simplificado").titulo).toBe("Cupom · 345678");
    expect(gerar({ externo: true }, "simplificado").titulo).toBe("Retirada/Entrega · 345678");
    expect(gerar().html).toContain("Smash");
  });

  it("na entrega, item pesado na balança conta como 1 volume (não os quilos)", () => {
    const itens = [{ name: "Smash", quantity: 2, price: 30 }, { name: "Refeição por kg", quantity: 0.532, unidade: "kg", price: 79.9 }];
    const html = gerar({ externo: true, tipoEntrega: "entrega", itens }).html;
    expect(html).toMatch(/Volumes<\/span><span>3<\/span>/);
    expect(html).not.toContain("2.532");
    // sem item pesado continua somando as unidades
    expect(gerar({ externo: true, tipoEntrega: "entrega" }).html).toMatch(/Volumes<\/span><span>2<\/span>/);
  });

  it("sem impressora configurada, abre a janela sem esperar nada", () => {
    enviarCupom({ titulo: "t", html: "h" });
    expect(enviados.abrir).toHaveBeenCalledWith("t", "h"); // já no mesmo instante do clique
    expect(enviados.acbr).not.toHaveBeenCalled();
  });

  it("o que sai pelo ACBr fecha a janela; o resto é escrito nela", async () => {
    enviados.acbr.mockImplementation(async (_h, { destino }) => ({ ok: destino === "a" }));
    expect(await enviarCupom({ titulo: "t", html: "h", janela: ["J1", "J2"], destinos: ["a", "b"] })).toBe(true);
    expect(enviados.fechar).toHaveBeenCalledWith("J1");
    expect(enviados.escrever).toHaveBeenCalledWith("J2", "t", "h");
    expect(enviados.abrir).not.toHaveBeenCalled();
  });

  it("devolve falso quando nada imprime", async () => {
    enviados.abrir.mockResolvedValueOnce(false);
    expect(await enviarCupom({ titulo: "t", html: "h" })).toBe(false);
  });
});

describe("conferência da conta", () => {
  const montar = (extra = {}) => {
    let bloqueio = {};
    const deps = {
      conta: { key: "Mesa 01", mesa: "Mesa 01" }, pedidos: [{ id: "P1" }], operador: "Bia",
      montarContexto: () => ({ mesa: "Mesa 01", itens: [], total: 60, pedidos: [] }),
      setBloqueioProdutos: (f) => { bloqueio = f(bloqueio); }, notify: vi.fn(), auditar: vi.fn(), ...extra,
    };
    return { deps, acoes: impressoesDaConta(deps), bloqueio: () => bloqueio };
  };

  it("imprime, trava os itens e registra", async () => {
    const { deps, acoes, bloqueio } = montar();
    await acoes.emitirComprovanteMesa();
    expect(bloqueio()).toEqual({ "Mesa 01": true });
    expect(deps.auditar).toHaveBeenCalledWith("emitir_comprovante_mesa", "comanda", null, { mesa: "Mesa 01", total: 60, modelo: "conferencia" });
  });

  it("se a janela for bloqueada, não trava nada", async () => {
    enviados.abrir.mockResolvedValueOnce(false);
    const { deps, acoes, bloqueio } = montar();
    await acoes.emitirComprovanteMesa();
    expect(bloqueio()).toEqual({});
    expect(deps.notify).toHaveBeenCalledWith("error", expect.stringContaining("Permita pop-ups"));
  });

  it("sem conta, avisa", async () => {
    const { deps, acoes } = montar({ conta: null });
    await acoes.imprimirCuponsCozinha();
    expect(deps.notify).toHaveBeenCalledWith("error", expect.stringContaining("Selecione uma conta"));
  });
});
