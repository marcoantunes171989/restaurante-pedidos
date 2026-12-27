// Dois pratos de 0,642 kg a R$ 79,90 custam 51,30 cada: toda tela soma 102,60, como o caixa (sem arredondar por item dava 102,59).
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { orderTotal } from "../app/pedidoUtil";
import CardapioMeusPedidos from "../pages/cardapio/CardapioMeusPedidos";
import { CardEntrega } from "../pages/operacional/OpEntregas";
import { orderTotal as totalDoCaixa } from "../pages/pdv/pdvHelpers";
import { htmlPreConta } from "../pages/pdv/pdvCuponsTermicos";

const itens = [1, 2].map(() => ({ name: "Self-service", price: 79.9, quantity: 0.642, unidade: "kg" }));
const semNbsp = (html) => html.replace(/\u00a0|&nbsp;/g, " ");

describe("total com cada item arredondado", () => {
  it("relatórios e telas do painel somam igual ao caixa", () => {
    expect(orderTotal({ items: itens })).toBe(102.6);
    expect(orderTotal({ items: itens })).toBeCloseTo(totalDoCaixa({ items: itens }), 9);
  });

  it("subtotal por comanda na pré-conta", () => {
    const daComanda = (c) => itens.map((it) => ({ ...it, _comanda: c }));
    const html = semNbsp(htmlPreConta({ mesa: "Mesa 1", subtotal: 205.2, total: 205.2, itens: [...daComanda("BS-0001"), ...daComanda("BS-0002")] }));
    expect(html.match(/102,60/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).not.toContain("102,59");
  });

  it("app do entregador, com a taxa de entrega", () => {
    const html = semNbsp(renderToStaticMarkup(<CardEntrega pedido={{ id: "PED-1", itens, taxaEntrega: 5, tentativasRestantes: 5 }} />));
    expect(html).toContain("107,60");
  });

  it("Meus pedidos do cardápio", () => {
    const pedido = { id: "PED-0001042", status: "preparing", table: "Externo · Retirada", items: itens };
    const nada = vi.fn();
    const html = semNbsp(renderToStaticMarkup(
      <CardapioMeusPedidos loja={{ nome: "Loja" }} meusPedidos={[]} anteriores={[{ ...pedido, status: "delivered" }]} onFechar={nada} modoExterno
        setoresDoPedido={() => []} modoEntregaPedido={() => "retirada"} statusClienteLabel={() => "Entregue"} resumoMesa={{ taxa: 0 }} />,
    ));
    expect(html).toContain("102,60");
  });
});
