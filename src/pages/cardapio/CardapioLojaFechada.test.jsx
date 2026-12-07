// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioLojaFechada from "./CardapioLojaFechada";
import { linhasDeHorario } from "../../lib/horariosLegiveis";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

const noite = [{ abre: "18:00", fecha: "23:00" }];
const fds = [{ abre: "18:00", fecha: "00:30" }];
const FUNC = { externo: { seg: noite, ter: noite, qua: noite, qui: noite, sex: fds, sab: fds, dom: [] } };

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = { loja: { nome: "Burger Station" }, funcionamento: FUNC, proximaAbertura: { emDias: 0, diaRotulo: "Segunda", hora: "18:00" }, onVoltar: vi.fn(), onVerCardapio: vi.fn() };
  act(() => root.render(<CardapioLojaFechada {...base} {...props} />));
  return { ...base, ...props };
}

describe("Aviso de loja fechada (cardápio externo Premium)", () => {
  it("agrupa dias seguidos com o mesmo horário", () => {
    expect(linhasDeHorario(FUNC)).toEqual([
      { rotulo: "Segunda a quinta", texto: "18:00 – 23:00", fechado: false },
      { rotulo: "Sexta e sábado", texto: "18:00 – 00:30", fechado: false },
      { rotulo: "Domingo", texto: "Fechado", fechado: true },
    ]);
  });

  it("dia com dois turnos mostra os dois horários", () => {
    const linhas = linhasDeHorario({ externo: { seg: [{ abre: "11:00", fecha: "14:00" }, { abre: "18:00", fecha: "22:00" }] } });
    expect(linhas[0]).toEqual({ rotulo: "Segunda", texto: "11:00 – 14:00 · 18:00 – 22:00", fechado: false });
    expect(linhas[1]).toEqual({ rotulo: "Terça a domingo", texto: "Fechado", fechado: true });
  });

  it("mostra o aviso, quando abre e os horários", () => {
    montar();
    expect(container.textContent).toContain("Fechado no momento");
    expect(container.textContent).toContain("Abrimos hoje às 18:00.");
    expect(container.textContent).toContain("Horário de funcionamento");
    expect(container.textContent).toContain("Segunda a quinta");
  });

  it("próxima abertura em outro dia usa o nome do dia", () => {
    montar({ proximaAbertura: { emDias: 3, diaRotulo: "Sexta", hora: "18:00" } });
    expect(container.textContent).toContain("Abrimos sexta às 18:00.");
  });

  it("\"Ver cardápio mesmo assim\" e voltar chamam as ações", async () => {
    const p = montar();
    await act(async () => { [...container.querySelectorAll("button")].find((b) => b.textContent === "Ver cardápio mesmo assim").click(); });
    expect(p.onVerCardapio).toHaveBeenCalledTimes(1);
    await act(async () => { container.querySelector('[aria-label="Voltar"]').click(); });
    expect(p.onVoltar).toHaveBeenCalledTimes(1);
  });
});
