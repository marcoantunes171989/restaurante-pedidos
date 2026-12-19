import { describe as grupo, expect as esperar, it as caso } from "vitest";
import { criarUrlPedidoWhatsApp as criarUrl, montarMensagemPedidoWhatsApp as montarMensagem, normalizarNumeroWhatsApp as normalizarNumero, numeroWhatsAppValido as numeroValido } from "./whatsappPedido";

grupo("envio do pedido pelo WhatsApp", () => {
  caso("telefone brasileiro ganha o DDI 55", () => {
    esperar(normalizarNumero("(11) 98765-4321")).toBe("5511987654321");
    esperar(numeroValido("5511987654321")).toBe(true);
  });

  caso("a mensagem traz cliente, itens, observações, pagamento e total", () => {
    const texto = montarMensagem({
      pedido: { id: "PED-10", customer: "Ana", clienteTelefone: "11999999999", table: "Externo · Retirada", observation: "Retirar às 19h", items: [{ name: "X-Salada", quantity: 2, price: 20, observation: "Sem cebola" }] },
      total: 40, formaPagamento: "PIX", momentoPagamento: "Na retirada",
    });
    esperar(texto).toContain("*PEDIDO PED-10*");
    esperar(texto).toContain("Cliente: Ana");
    esperar(texto).toContain("2x X-Salada");
    esperar(texto).toContain("Obs.: Sem cebola");
    esperar(texto).toContain("*OBSERVAÇÃO DO PEDIDO*");
    esperar(texto).toContain("Retirar às 19h");
    esperar(texto).toContain("*Total: R$\u00A040,00*");
    esperar(texto).toContain("Pagamento: PIX — Na retirada");
  });

  caso("na entrega com taxa, a taxa aparece logo acima do total, que já a inclui", () => {
    const texto = montarMensagem({
      pedido: { id: "PED-11", customer: "Bia", table: "Externo · Entrega", items: [{ name: "X-Salada", quantity: 1, price: 20 }] },
      total: 25.99, taxaEntrega: 5.99, formaPagamento: "Dinheiro",
    });
    // toLocaleString separa "R$" do valor com espaço não separável (U+00A0).
    esperar(texto.split(String.fromCharCode(160)).join(" ")).toContain("Taxa de entrega: R$ 5,99\n*Total: R$ 25,99*");
  });

  caso("sem taxa de entrega a linha não é exibida", () => {
    esperar(montarMensagem({ pedido: { items: [] }, total: 10 })).not.toContain("Taxa de entrega");
  });

  caso("gera o link wa.me codificado e devolve vazio para número inválido", () => {
    esperar(criarUrl("11 98765-4321", { pedido: { items: [] }, total: 0 })).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
    esperar(criarUrl("123", { pedido: { items: [] }, total: 0 })).toBe("");
  });
});
