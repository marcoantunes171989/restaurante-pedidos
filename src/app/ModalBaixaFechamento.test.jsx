// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ModalBaixaFechamento } from "./ModalBaixaFechamento.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz;
beforeEach(() => { document.body.innerHTML = "<div id='raiz'></div>"; raiz = createRoot(document.getElementById("raiz")); });
afterEach(() => act(() => raiz.unmount()));

const fechamento = { valorTotal: 100, periodoInicio: "2026-12-01", periodoFim: "2026-12-15" };
const abrir = (extra) => act(() => raiz.render(
  <ModalBaixaFechamento baixa={{ fechamento, data: "2026-12-20", ...extra }} aoAlterarBaixa={vi.fn()} aoConfirmar={vi.fn()} formatarData={(d) => d} />,
));
const confirmar = () => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Confirmar baixa"));

it("mostra a recusa do banco dentro da janela", () => {
  abrir({ erro: "Fechamento já pago." });
  expect(document.querySelector("[role=alert]").textContent).toBe("Fechamento já pago.");
});

it("não confirma sem data ou com data futura", () => {
  abrir({ data: "2999-01-01" });
  expect(confirmar().disabled).toBe(true);
  abrir({ data: "" });
  expect(confirmar().disabled).toBe(true);
});
