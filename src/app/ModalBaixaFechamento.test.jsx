// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ModalBaixaFechamento } from "./ModalBaixaFechamento.jsx";

afterEach(cleanup);
const fechamento = { valorTotal: 100, periodoInicio: "2026-12-01", periodoFim: "2026-12-15" };
const abrir = (extra, aoConfirmar = vi.fn()) => {
  render(<ModalBaixaFechamento baixa={{ fechamento, data: "2026-12-20", ...extra }} aoAlterarBaixa={vi.fn()} aoConfirmar={aoConfirmar} formatarData={(d) => d} />);
  return aoConfirmar;
};

it("mostra a recusa do banco dentro da janela", () => {
  abrir({ erro: "Fechamento já pago." });
  expect(screen.getByRole("alert").textContent).toBe("Fechamento já pago.");
});

it("não confirma sem data ou com data futura", () => {
  const aoConfirmar = abrir({ data: "2999-01-01" });
  fireEvent.click(screen.getByText("Confirmar baixa"));
  expect(aoConfirmar).not.toHaveBeenCalled();
});
