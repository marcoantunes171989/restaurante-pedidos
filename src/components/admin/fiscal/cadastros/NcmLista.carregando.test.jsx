// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import FiscalNcmLista from "./NcmLista.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let container = null;
let root = null;
const montar = async (props) => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<FiscalNcmLista ncm={[]} icms={[]} api={{}} produtosPorNcm={() => 0} {...props} />));
};
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Cadastro de NCM enquanto a lista carrega", () => {
  it("avisa que está carregando, não diz que está vazia e trava o cadastro", async () => {
    await montar({ carregando: true });
    expect(container.textContent).toContain("Carregando NCMs");
    expect(container.textContent).not.toContain("Nenhum NCM cadastrado");
    const travados = [...container.querySelectorAll("button")].filter((b) => /Cadastrar NCM|Importar TIPI/.test(b.textContent));
    expect(travados.map((b) => b.disabled)).toEqual([true, true]);
  });
  it("lista vazia de verdade continua avisando que não há NCM", async () => {
    await montar({});
    expect(container.textContent).toContain("Nenhum NCM cadastrado");
  });
});
