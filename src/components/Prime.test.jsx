// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { FilterChip } from "./Prime";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;

/** Renderiza um FilterChip dentro de uma div com as classes dadas e devolve o <button>. */
function renderizarChip(props, classesDoContainer = "") {
  container = document.createElement("div");
  container.className = classesDoContainer;
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<FilterChip {...props} />));
  return container.querySelector("button");
}

/** Lê o CSS global; os testes de CSS conferem o texto das regras que garantem o contraste. */
const lerCssGlobal = () => readFileSync("src/index.css", "utf8");

afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("FilterChip — contrato de contraste", () => {
  describe("chip selecionado", () => {
    it("no admin mantém rótulo, marcador e contador visíveis, com fill petróleo e texto branco", () => {
      document.documentElement.dataset.theme = "light";
      document.documentElement.classList.add("pp-admin-module");

      const chip = renderizarChip(
        { selected: true, label: "Todos", tone: "warning", badge: 3 },
        "tema-claro-area pp-filter-panel",
      );

      expect(chip.textContent).toContain("Todos");
      expect(chip.getAttribute("aria-selected")).toBe("true");
      expect(chip.className).toContain("bg-[var(--filter-chip-selected)]");
      expect(chip.className).toContain("pp-chip--on-petroleo");
      expect(chip.className).toContain("text-white");
      expect(chip.getAttribute("data-pp-fill")).toBe("petroleo");
    });

    it("fora do admin preserva o rótulo, também com fill petróleo e texto branco", () => {
      document.documentElement.className = "";
      document.documentElement.dataset.theme = "light";

      const chip = renderizarChip({ selected: true, label: "Novos", badge: 1 }, "tema-claro-area");

      expect(chip.textContent).toContain("Novos");
      expect(chip.className).toContain("pp-chip--on-petroleo");
      expect(chip.className).toContain("text-white");
    });
  });

  describe("regras do index.css que sustentam o contraste", () => {
    it("mantém a regra semântica do chip selecionado e a última palavra de texto branco", () => {
      const css = lerCssGlobal();

      for (const trecho of [
        '.filter-chip[aria-selected="true"]:not(:disabled)',
        "pp-chip--on-petroleo",
        "ÚLTIMA PALAVRA — texto branco em fill petróleo",
        "-webkit-text-fill-color: #FFFFFF !important",
      ]) {
        expect(css).toContain(trecho);
      }
    });

    it("no admin, o fill laranja sólido remapeado força texto branco (e text-[#012E46] não o vence)", () => {
      const css = lerCssGlobal();

      // O remap do fill laranja sólido no admin inclui cor branca.
      expect(css).toMatch(
        /\[data-theme="light"\]\.pp-admin-module \.tema-claro-area \[class~="bg-\[#F38525\]"\]\s*\{[^}]*color:\s*#FFFFFF\s*!important/,
      );
      // text-[#012E46] não pode vencer o fill laranja sólido remapeado.
      expect(css).toContain('[class~="text-[#012E46]"]:not([class~="bg-[#F38525]"])');
      // A última palavra cobre o par bg laranja + text petróleo.
      expect(css).toContain('[class~="bg-[#F38525]"][class~="text-[#012E46]"]');
    });

    it("pp-filter-panel e :root usam o par fixo petróleo + branco", () => {
      const css = lerCssGlobal();

      expect(css).toMatch(/--filter-chip-selected:\s*#012E46/);
      expect(css).toMatch(/--filter-chip-text-selected:\s*#FFFFFF/);
      const blocoRoot = css.match(/:root\s*\{[\s\S]*?--filter-chip-text-selected:\s*([^;]+);/);
      expect(blocoRoot).toBeTruthy();
      expect(blocoRoot[1].trim()).toBe("#FFFFFF");
      expect(css).not.toMatch(/\.pp-filter-panel\s*\{[^}]*--filter-chip-selected:\s*var\(--pp-primary\)/);
    });

    it("não remapeia bg-[#012E46] para superfície no tema claro", () => {
      const css = lerCssGlobal();

      // O bloco de superfícies escuras→branco não pode incluir o petróleo de ação.
      const blocoDeSuperficies = css.match(
        /Superfícies escuras de TEMA[\s\S]*?background-color:\s*var\(--pp-surface\)\s*!important;/,
      );
      expect(blocoDeSuperficies).toBeTruthy();
      expect(blocoDeSuperficies[0]).not.toContain("bg-\\[\\#012E46\\]");
    });
  });
});
