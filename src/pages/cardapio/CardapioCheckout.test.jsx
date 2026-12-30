// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CardapioCheckout from "./CardapioCheckout";
import CardapioPedidoConfirmado from "./CardapioPedidoConfirmado";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; });

const CART = [
  { _uid: 1, name: "X-Bacon Artesanal", price: 38.9, quantity: 1, selectedOptions: [{ nome: "Ao ponto" }] },
  { _uid: 2, name: "Refrigerante lata", price: 6.5, quantity: 2 },
];
const ENTREGAS = [
  { id: "entrega", label: "Entrega", desc: "Receba no endereço informado" },
  { id: "retirada", label: "Retirada no balcão", desc: "Retire no balcão do estabelecimento" },
];
const FORMAS = [{ id: "pix", label: "PIX" }, { id: "dinheiro", label: "Dinheiro" }];
const ENDERECO = { CEP: "01001000", xLgr: "Rua Exemplo", nro: "123", xCpl: "", xBairro: "Centro", xMun: "São Paulo", UF: "SP", cMun: "" };

function montar(props = {}) {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  const base = {
    loja: { nome: "Burger Station", prefixo: "DEMO" }, modoExterno: true, onSair: vi.fn(), onEditarItens: vi.fn(),
    validarPasso: vi.fn(() => null), onErro: vi.fn(),
    opcoesEntrega: ENTREGAS, tipoPedido: "retirada", onTipoPedido: vi.fn(), endereco: ENDERECO, onEndereco: vi.fn(),
    telefone: "(11) 98765-4321", onTelefone: vi.fn(), cliente: "Ana Souza", onCliente: vi.fn(), observacao: "", onObservacao: vi.fn(),
    formasPagto: FORMAS, formaPagto: "pix", onFormaPagto: vi.fn(), exigePagamento: true, momentoPagto: "Na retirada",
    onTrocoResposta: vi.fn(), onTrocoValor: vi.fn(),
    cart: CART, subtotal: 51.9, total: 51.9, podeEnviar: true, onEnviar: vi.fn(),
  };
  act(() => root.render(<CardapioCheckout {...base} {...props} />));
  return { ...base, ...props };
}
const botao = (rotulo) => [...container.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim().startsWith(rotulo));
const clicar = (el) => act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const etapaAtual = () => container.querySelector('[aria-current="step"] .cx-etapa-nome').textContent;

describe("Fechamento do pedido em passos (cardápio externo Premium)", () => {
  it("link de entrega/retirada: Entrega → Seus dados → Pagamento", () => {
    const p = montar();
    expect([...container.querySelectorAll(".cx-etapa-nome")].map((e) => e.textContent)).toEqual(["Entrega", "Seus dados", "Pagamento"]);
    expect(etapaAtual()).toBe("Entrega");
    clicar(botao("Continuar"));
    expect(p.validarPasso).toHaveBeenCalledWith("entrega");
    expect(etapaAtual()).toBe("Seus dados");
    clicar(botao("Continuar"));
    expect(p.validarPasso).toHaveBeenCalledWith("dados");
    expect(etapaAtual()).toBe("Pagamento");
    expect(container.textContent).toContain("Você paga na retirada.");
  });

  it("não avança quando o passo tem pendência e mostra o motivo", () => {
    const p = montar({ validarPasso: vi.fn(() => "Informe o CEP da entrega (8 números).") });
    clicar(botao("Continuar"));
    expect(p.onErro).toHaveBeenCalledWith("Informe o CEP da entrega (8 números).");
    expect(etapaAtual()).toBe("Entrega");
  });

  it("escolher a forma de recebimento chama a regra de quem chamou; endereço só aparece na entrega que pede", () => {
    const p = montar();
    expect(container.querySelector('[data-testid="endereco-entrega"]')).toBeNull();
    clicar(botao("Entrega"));
    expect(p.onTipoPedido).toHaveBeenCalledWith("entrega");
    act(() => root.unmount()); container.remove();
    montar({ tipoPedido: "entrega", pedeEndereco: true });
    expect(container.querySelector('[data-testid="endereco-entrega"]')).not.toBeNull();
    expect(container.textContent).toContain("Cidade"); // exigida pelo banco e pela nota
  });

  it("dados: o erro aparece no campo, que recebe o cursor, e some ao digitar", () => {
    const p = montar({ cliente: "", validarPasso: vi.fn((passo) => (passo === "dados" ? "Informe o seu nome." : null)) });
    clicar(botao("Continuar"));
    clicar(botao("Continuar"));
    expect(etapaAtual()).toBe("Seus dados");
    const nome = container.querySelector('input[autocomplete="name"]');
    expect(nome.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(nome);
    expect(container.querySelector('[role="alert"]').textContent).toBe("Informe o seu nome.");
    expect(p.onErro).not.toHaveBeenCalled();
  });

  it("quem já escolheu retirada no topo começa em Seus dados e ainda pode voltar", () => {
    const p = montar({ recebimentoJaEscolhido: true });
    expect(etapaAtual()).toBe("Seus dados");
    clicar(botao("Voltar"));
    expect(etapaAtual()).toBe("Entrega");
    expect(p.onSair).not.toHaveBeenCalled();
  });

  it("entrega com endereço, ou recebimento com pendência, sempre passa pela primeira etapa", () => {
    montar({ recebimentoJaEscolhido: true, tipoPedido: "entrega", pedeEndereco: true });
    expect(etapaAtual()).toBe("Entrega");
    act(() => root.unmount()); container.remove();
    montar({ recebimentoJaEscolhido: true, validarPasso: vi.fn(() => "Escolha como deseja receber o pedido.") });
    expect(etapaAtual()).toBe("Entrega");
  });

  it("voltar: no primeiro passo sai; nos outros volta um passo", () => {
    const p = montar();
    clicar(botao("Continuar"));
    clicar(botao("Voltar"));
    expect(etapaAtual()).toBe("Entrega");
    expect(p.onSair).not.toHaveBeenCalled();
    clicar(botao("Voltar"));
    expect(p.onSair).toHaveBeenCalled();
  });

  it("pagamento: resumo, troco em dinheiro e envio", () => {
    const p = montar({ formaPagto: "dinheiro", trocoResposta: "sim", trocoValor: "100", trocoParaNum: 100 });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    const texto = container.textContent;
    expect(texto).toContain("Precisa de troco?");
    expect(texto).toMatch(/Seu troco será de R\$\s48,10/);
    expect(texto).toContain("X-Bacon Artesanal");
    expect(texto).toContain("Ao ponto");
    expect(texto).toContain("Ana Souza · (11) 98765-4321");
    clicar(botao("Não")); expect(p.onTrocoResposta).toHaveBeenCalledWith("nao");
    clicar(botao("PIX")); expect(p.onFormaPagto).toHaveBeenCalledWith("pix");
    clicar(botao("Editar itens")); expect(p.onEditarItens).toHaveBeenCalled();
    clicar(botao("Confirmar pedido")); expect(p.onEnviar).toHaveBeenCalledTimes(1);
  });

  it("taxa de entrega aparece como linha própria e entra no total (migration 291)", () => {
    montar({ tipoPedido: "entrega", taxaEntrega: 5, total: 56.9 });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    expect(container.textContent).toMatch(/Taxa de entrega\s*R\$\s5,00/);
    expect(container.textContent).not.toContain("cobrada à parte");
    expect(container.textContent).toMatch(/Total\s*R\$\s56,90/);
  });

  it("sem taxa de entrega, o total fica só com os itens", () => {
    montar({ tipoPedido: "retirada" });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    expect(container.textContent).not.toContain("Taxa de entrega");
    expect(container.textContent).toMatch(/Total\s*R\$\s51,90/);
  });

  it("consumo no local não pede forma de pagamento", () => {
    montar({ exigePagamento: false, tipoPedido: "local", opcoesEntrega: [{ id: "local", label: "Consumir no local" }] });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    expect(container.textContent).toContain("Pagamento após o consumo");
    expect(container.textContent).not.toContain("Forma de pagamento");
  });

  it("não envia quando não pode (mínimo, loja fechada) nem durante o envio", () => {
    montar({ podeEnviar: false, minimo: 80, minimoFalta: 28.1 });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    expect(botao("Confirmar pedido").disabled).toBe(true);
    expect(container.textContent).toMatch(/Pedido mínimo de R\$\s80,00 — faltam R\$\s28,10/);
    act(() => root.unmount()); container.remove();
    montar({ enviando: true });
    clicar(botao("Continuar")); clicar(botao("Continuar"));
    expect(botao("Enviando").disabled).toBe(true);
  });

  it("mesa (QR): Sua mesa → Confirmação, sem pagamento no aplicativo", () => {
    const p = montar({ modoExterno: false, mesaConfirmada: true, mesa: "5", comandaFixa: true, pontosGanhar: 51 });
    expect([...container.querySelectorAll(".cx-etapa-nome")].map((e) => e.textContent)).toEqual(["Sua mesa", "Confirmação"]);
    expect(container.textContent).toContain("Mesa Nº 5");
    expect(container.textContent).toContain("51 pontos");
    expect(container.querySelector('input[name="comanda"]')).toBeNull();
    clicar(botao("Continuar"));
    expect(p.validarPasso).toHaveBeenCalledWith("mesa");
    expect(container.textContent).toContain("Pagamento no caixa");
    clicar(botao("Confirmar pedido")); expect(p.onEnviar).toHaveBeenCalled();
  });
});

describe("Pedido confirmado (cardápio externo Premium)", () => {
  it("mostra número, hora, local, pagamento e total; ações funcionam", () => {
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
    const onAcompanhar = vi.fn(), onVoltar = vi.fn();
    const pedido = { nome: "Ana", numero: "1042", hora: "20:05", local: "Rua Exemplo, 123 — Centro", pagamento: "Dinheiro · na entrega · troco para R$ 100,00", total: 81.8, nota: "" };
    act(() => root.render(<CardapioPedidoConfirmado pedido={pedido} onAcompanhar={onAcompanhar} onVoltar={onVoltar} />));
    const texto = container.textContent;
    expect(texto).toContain("Pedido recebido");
    expect(texto).toContain("Obrigado, Ana! Já avisamos a cozinha.");
    expect(texto).toContain("Nº 1042");
    expect(texto).toContain("20:05");
    act(() => root.render(<CardapioPedidoConfirmado pedido={{ ...pedido, hora: "" }} onAcompanhar={onAcompanhar} onVoltar={onVoltar} />));
    expect(container.textContent).not.toContain("RECEBIDO ÀS"); // sem a hora do banco, não mostra hora nenhuma
    expect(texto).toContain("Rua Exemplo, 123 — Centro");
    expect(texto).toMatch(/Total\s*R\$\s81,80/);
    expect(container.textContent).not.toContain("pelo WhatsApp"); // loja sem avisos: não promete nada
    act(() => root.render(<CardapioPedidoConfirmado pedido={{ ...pedido, avisosWhatsapp: true }} onAcompanhar={onAcompanhar} onVoltar={onVoltar} />));
    expect(container.textContent).toContain("Você receberá as atualizações deste pedido pelo WhatsApp.");
    clicar(botao("Acompanhar pedido")); expect(onAcompanhar).toHaveBeenCalled();
    clicar(botao("Voltar ao cardápio")); expect(onVoltar).toHaveBeenCalled();
  });
});
