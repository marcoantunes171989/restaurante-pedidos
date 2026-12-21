// @vitest-environment jsdom
// Janela "Recuperar cupom": lista as vendas fechadas, mostra o cupom na tela e reimprime.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvRecuperarCupom from "./PdvRecuperarCupom.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montados = [];
afterEach(() => {
  montados.splice(0).forEach(({ root, el }) => { act(() => root.unmount()); el.remove(); });
});

const vendas = [
  { codigo: "B", quando: 2000, dados: { codigo: "B", mesa: "Mesa 5", total: 80 } },
  { codigo: "A", quando: 1000, dados: { codigo: "A", mesa: "Mesa 3", total: 50, externo: false } },
];

function abrir(lista = vendas) {
  const montar = vi.fn((dados, modelo) => ({ titulo: `Cupom ${dados.codigo}`, html: `<p>${dados.mesa} ${modelo}</p>` }));
  const onImprimir = vi.fn();
  const onFechar = vi.fn();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  montados.push({ root, el });
  act(() => root.render(<PdvRecuperarCupom vendas={lista} montar={montar} onImprimir={onImprimir} onFechar={onFechar} />));
  const q = (id) => el.querySelector(`[data-testid="${id}"]`);
  return { el, montar, onImprimir, onFechar, q, itens: () => [...el.querySelectorAll('[data-testid="recuperar-cupom-item"]')] };
}

describe("PdvRecuperarCupom", () => {
  it("sem vendas guardadas, explica que ainda não há cupom", () => {
    const tela = abrir([]);
    expect(tela.q("recuperar-cupom-vazio")).not.toBeNull();
    expect(tela.q("recuperar-cupom-iframe")).toBeNull();
  });

  it("abre já com a venda mais recente na prévia e reimprime a escolhida no modelo completo", () => {
    const tela = abrir();
    expect(tela.itens()).toHaveLength(2);
    expect(tela.q("recuperar-cupom-iframe").getAttribute("srcdoc")).toContain("Mesa 5 completo");
    act(() => tela.q("recuperar-cupom-imprimir").click());
    expect(tela.onImprimir).toHaveBeenCalledWith(vendas[0].dados, "completo", 2000);
  });

  it("escolher outra venda e o modelo simplificado muda a prévia e o que é reimpresso", () => {
    const tela = abrir();
    act(() => tela.itens()[1].click());
    act(() => tela.q("recuperar-cupom-modelo-simplificado").click());
    expect(tela.q("recuperar-cupom-iframe").getAttribute("srcdoc")).toContain("Mesa 3 simplificado");
    act(() => tela.q("recuperar-cupom-imprimir").click());
    expect(tela.onImprimir).toHaveBeenCalledWith(vendas[1].dados, "simplificado", 1000);
  });

  it("o X fecha a janela", () => {
    const tela = abrir();
    act(() => tela.q("recuperar-cupom-fechar").click());
    expect(tela.onFechar).toHaveBeenCalled();
  });
});
