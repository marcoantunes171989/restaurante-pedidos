// @vitest-environment jsdom
// Campos que eram texto livre e passaram ao preenchimento dos centavos para os reais.
import { act } from "react";
import { botao, cleanup, clicar, digitar, porRotulo, render } from "../lib/testing/telaDeTeste.jsx";
import { afterEach, expect, it, vi } from "vitest";
import { JanelaOportunidade } from "../pages/admin/whatsapp/JanelasDeOportunidade.jsx";
import CashierCheckout from "../components/orders/checkout/CashierCheckout.jsx";

afterEach(cleanup);

it("oportunidade: reabre o valor salvo e grava o número novo", async () => {
  const salvar = vi.fn(async () => {});
  render(<JanelaOportunidade op={{ titulo: "Festa", valor: 1500.5, etapa_id: 1 }} etapas={[{ id: 1, nome: "Novo" }]} motivos={[]} lojaId={1} api={{ salvar }} onFechar={() => {}} onMudou={async () => {}} />);
  expect(porRotulo("Valor (R$)").value).toBe("1.500,50");
  digitar(porRotulo("Valor (R$)"), "25000"); expect(porRotulo("Valor (R$)").value).toBe("250,00");
  await act(async () => botao("Salvar").click());
  expect(salvar).toHaveBeenCalledWith(1, expect.objectContaining({ valor: 250 }));
});

it("Central do Caixa: o teclado da tela também entra pelos centavos", () => {
  const pedido = { id: 1, table: "5", items: [{ name: "X", price: 100, qty: 1 }], status: "entregue", createdAt: new Date().toISOString() };
  render(<CashierCheckout o={pedido} totalCom={() => 1000} indicadores={{}} opcoes={["PIX", "Dinheiro"]} taxaPercentual={0} onFechar={() => {}} onFecharConta={() => {}} />);
  clicar(botao("PIX"));
  for (const t of ["5", "7", "5", "00"]) clicar([...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t));
  expect(document.body.textContent).toMatch(/575,00/);
  clicar(porRotulo("Apagar último dígito")); expect(document.body.textContent).toMatch(/57,50/);
});
