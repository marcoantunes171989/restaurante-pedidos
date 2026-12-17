// @vitest-environment jsdom
// Barra de navegação do PDV no celular: Conta, Mesa e Pagar, com a aba ativa destacada
// e o total da conta só na aba Pagar.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import PdvMobileNav from "./PdvMobileNav.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const montados = [];

afterEach(() => {
  montados.splice(0).forEach(({ root, el }) => {
    act(() => root.unmount());
    el.remove();
  });
});

/** Renderiza a barra e devolve o <nav> e os três botões, na ordem em que aparecem. */
function renderizar(props = {}) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  montados.push({ root, el });
  act(() => root.render(<PdvMobileNav {...props} />));
  const abas = [...el.querySelectorAll("button")];
  return { nav: el.querySelector("nav"), abas, porRotulo: (rotulo) => abas.find((b) => b.textContent.includes(rotulo)) };
}

const ABAS = [
  { id: "conta", rotulo: "Conta", dica: "Produtos e cliente" },
  { id: "salao", rotulo: "Mesa", dica: "Mesas e delivery" },
  { id: "pagamento", rotulo: "Pagar", dica: "Formas e valor" },
];

describe("PdvMobileNav — estrutura", () => {
  it("é uma navegação rotulada que some a partir de md, com as três abas em ordem e suas dicas", () => {
    const { nav, abas } = renderizar();

    expect(nav.getAttribute("aria-label")).toBe("Áreas do PDV");
    expect(nav.className).toContain("md:hidden");
    expect(abas.map((b) => b.textContent)).toEqual(["Conta", "Mesa", "Pagar"]);
    expect(abas.map((b) => b.getAttribute("title"))).toEqual(ABAS.map((a) => a.dica));
    expect(abas.every((b) => b.getAttribute("type") === "button")).toBe(true);
  });
});

describe("PdvMobileNav — aba ativa", () => {
  it.each([
    [undefined, "conta"], // sem prop, a Conta vem aberta
    ["conta", "conta"],
    ["salao", "salao"],
    ["pagamento", "pagamento"],
    ["xx", null], // aba desconhecida: nenhuma fica ativa
  ])("com ativo=%s destaca só a aba %s", (ativo, idEsperado) => {
    const { abas } = renderizar({ ativo });

    abas.forEach((botao, i) => {
      const ehAtiva = ABAS[i].id === idEsperado;
      expect(botao.getAttribute("aria-current"), ABAS[i].id).toBe(ehAtiva ? "page" : null);
      expect(botao.className.includes("btn-laranja text-[#012E46]"), ABAS[i].id).toBe(ehAtiva);
      expect(botao.className.includes("bg-[var(--pp-bg)] text-[var(--pp-text-body)]"), ABAS[i].id).toBe(!ehAtiva);
    });
  });
});

describe("PdvMobileNav — total na aba Pagar", () => {
  it.each([
    ["sem conta aberta", { temConta: false, totalLabel: "R$ 10,00" }, false],
    ["conta aberta mas sem total", { temConta: true, totalLabel: "" }, false],
    ["conta aberta e total informado", { temConta: true, totalLabel: "R$ 10,00" }, true],
    ["props padrão", {}, false],
  ])("%s: o total aparece? %s", (_cenario, props, aparece) => {
    const { abas, porRotulo } = renderizar({ ativo: "salao", ...props });

    expect(porRotulo("Pagar").textContent).toBe(aparece ? "PagarR$ 10,00" : "Pagar");
    // O total nunca aparece nas outras abas.
    expect(porRotulo("Conta").textContent).toBe("Conta");
    expect(porRotulo("Mesa").textContent).toBe("Mesa");
    expect(abas).toHaveLength(3);
  });

  it.each([
    ["ativa", "pagamento", "text-[#012E46]", "text-[var(--pp-primary-text)]"],
    ["inativa", "conta", "text-[var(--pp-primary-text)]", "text-[#012E46]"],
  ])("na aba Pagar %s o total usa a cor correta", (_estado, ativo, presente, ausente) => {
    const { porRotulo } = renderizar({ ativo, temConta: true, totalLabel: "R$ 10,00" });
    const total = porRotulo("Pagar").querySelector("span:last-child");

    expect(total.textContent).toBe("R$ 10,00");
    expect(total.className).toContain(presente);
    expect(total.className).not.toContain(ausente);
    expect(total.className).toContain("truncate");
  });
});

describe("PdvMobileNav — cliques", () => {
  it("cada aba chama onChange com o seu id", () => {
    const onChange = vi.fn();
    const { porRotulo } = renderizar({ ativo: "salao", temConta: true, totalLabel: "R$ 5,00", onChange });

    for (const rotulo of ["Conta", "Mesa", "Pagar"]) act(() => porRotulo(rotulo).click());

    expect(onChange.mock.calls).toEqual([["conta"], ["salao"], ["pagamento"]]);
  });

  it("sem onChange o clique não quebra", () => {
    const { porRotulo } = renderizar();

    expect(() => act(() => porRotulo("Pagar").click())).not.toThrow();
  });
});
