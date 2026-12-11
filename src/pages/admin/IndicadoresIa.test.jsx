// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import IndicadoresIa from "./IndicadoresIa";
import { resumoIa } from "../../lib/iaIndicadores";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); });
const montar = (r) => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); act(() => root.render(<IndicadoresIa r={r} />)); };

describe("IndicadoresIa", () => {
  it("não aparece sem migration (null) nem sem conversas", () => {
    montar(null); expect(container.innerHTML).toBe("");
    act(() => root.unmount()); container.remove();
    montar(resumoIa({ conversas: 0 })); expect(container.innerHTML).toBe("");
  });
  it("mostra as taxas", () => {
    montar(resumoIa({ conversas: 40, com_ia: 30, ia_sozinha: 24, encaminhadas: 8, pedidos_pela_ia: 12, mediana_resposta_ia_seg: 9 }));
    const t = container.textContent;
    expect(t).toContain("80%");
    expect(t).toContain("12");
    expect(t).toContain("9 s");
    expect(container.querySelector("[role=status]")).toBeNull();
  });
  it("alerta quando a IA resolve pouco", () => {
    montar(resumoIa({ conversas: 40, com_ia: 30, ia_sozinha: 9, encaminhadas: 25, pedidos_pela_ia: 1, mediana_resposta_ia_seg: 9 }));
    expect(container.querySelector("[role=status]").textContent).toMatch(/menos da metade/);
  });
});

describe("IndicadoresIa — pedidos por conversa", () => {
  it("mais de um pedido por conversa não vira 200%", () => {
    montar(resumoIa({ conversas: 3, com_ia: 3, ia_sozinha: 2, encaminhadas: 1, pedidos_pela_ia: 6, mediana_resposta_ia_seg: 24 }));
    expect(container.textContent).toContain("2,0 por conversa da IA");
    expect(container.textContent).not.toContain("200%");
  });
});
