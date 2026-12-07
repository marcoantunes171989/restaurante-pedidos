// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import SatisfactionSurvey, { PERGUNTAS_SATISFACAO } from "./SatisfactionSurvey";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => ((b.getAttribute("aria-label") || "") + " " + (b.textContent || "")).includes(txt));
const clicar = (el) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });

function montar() {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const p = { onEnviar: vi.fn(async () => {}), onPular: vi.fn(async () => {}), loja: "Burger Station" };
  act(() => root.render(<SatisfactionSurvey {...p} />));
  return p;
}

describe("Avaliação do pedido (visual Premium)", () => {
  it("as mesmas 8 perguntas continuam existindo (o que é gravado não mudou)", () => {
    expect(PERGUNTAS_SATISFACAO.map((p) => p.key)).toEqual(["exp_geral", "facilidade", "tempo", "qualidade", "cardapio", "atendimento", "status_pedido", "recomendacao"]);
  });

  it("nota geral + detalhes opcionais + comentário chegam no envio", async () => {
    const p = montar();
    expect(container.textContent).toContain("Como foi sua experiência?");
    await clicar(container.querySelectorAll('.cx-estrelas--g [role="radio"]')[3]);
    expect(container.textContent).toContain("Bom");
    expect(container.querySelectorAll(".cx-av-linha").length).toBe(0);
    await clicar(botao("Avaliar em detalhes"));
    expect(container.querySelectorAll(".cx-av-linha").length).toBe(7);
    await clicar(container.querySelector('[aria-label="Como você avalia o tempo de atendimento?"] [role="radio"]:nth-child(5)'));
    await clicar(botao("Enviar avaliação"));
    expect(p.onEnviar).toHaveBeenCalledWith({ notas: { exp_geral: 4, tempo: 5 }, comentario: "" });
  });

  it("etiquetas marcadas seguem junto das notas; sem etiqueta, nada extra é enviado", async () => {
    const p = montar();
    await clicar(botao("Sabor"));
    await clicar(botao("Embalagem"));
    await clicar(botao("Embalagem")); // desmarca
    await clicar(botao("Preço"));
    await clicar(botao("Enviar avaliação"));
    expect(p.onEnviar).toHaveBeenCalledWith({ notas: { etiquetas: ["sabor", "preco"] }, comentario: "" });
  });

  it("\"Agora não\" e a seta de voltar finalizam sem avaliar", async () => {
    const p = montar();
    await clicar(botao("Agora não"));
    await clicar(botao("Fechar sem avaliar"));
    expect(p.onPular).toHaveBeenCalledTimes(2);
    expect(p.onEnviar).not.toHaveBeenCalled();
  });
});
