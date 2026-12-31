// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FiltroPeriodo from "./FiltroPeriodo.jsx";

let el, root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 31, 15));
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
});
afterEach(async () => { await act(async () => root.unmount()); el.remove(); vi.useRealTimers(); });

function Tela() {
  const [periodo, setPeriodo] = useState("7");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  return <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />;
}

it("\"Datas\" abre preenchido e não aceita campo vazio", async () => {
  await act(async () => root.render(<Tela />));
  const botoes = [...el.querySelectorAll('[role="group"] button')];
  expect(botoes.map((b) => b.textContent)).not.toContain("Tudo");
  await act(async () => botoes.find((b) => b.textContent === "Datas").click());
  const [de, ate] = el.querySelectorAll('input[type="date"]');
  expect([de.value, ate.value]).toEqual(["2026-12-02", "2026-12-31"]);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(de, "");
    de.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(de.value).toBe("2026-12-02");
});
