// @vitest-environment jsdom
// Venda balcão com produto de peso variável: a comanda do cliente (cartão) pode ser informada ANTES
// ou DEPOIS da pesagem, e a venda fica vinculada a ela (pedido do usuário, 07/12/2026).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { comandaValida, normalizarComanda } from "./pdvHelpers";

// A pesagem em si tem testes próprios (PdvPesarPrato.test.jsx): aqui ela "lança" um prato pronto.
const PRATO = { pesoBrutoKg: 0.942, taraKg: 0.3, pesoLiquidoKg: 0.642, precoKg: 79.9, total: 51.3, ok: true };
const titulosPesagem = [];
vi.mock("./PdvPesarPrato", () => ({
  default: ({ produtoFixo, contaTitulo, onLancar }) => {
    titulosPesagem.push(contaTitulo);
    return <button type="button" data-testid="pesagem-falsa" onClick={() => onLancar(produtoFixo, PRATO)}>lançar prato</button>;
  },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRODUTOS = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Buffet" },
];

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; titulosPesagem.length = 0; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const espera = (ms = 10) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function digitar(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function montar(extra = {}) {
  const { default: PdvNovaVenda } = await import("./PdvNovaVenda.jsx");
  const onCriar = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<PdvNovaVenda products={PRODUTOS} prefixoLoja="HAM" lojaId={9} onCriar={onCriar} {...extra} />));
  return { onCriar };
}
const clicar = (id) => act(async () => { q(id).click(); });
/** Responde a janela "Informe a comanda" (e mesa). */
async function vincular(comanda, mesa) {
  if (mesa !== undefined) await digitar(q("vincular-mesa"), mesa);
  await digitar(q("vincular-comanda"), comanda);
  await clicar("vincular-confirmar");
}
/** Pesa um prato; sem comanda ainda, a janela pede o número antes da balança. */
async function pesarPrato(comanda = "101") {
  await clicar("novavenda-produto-132");
  if (q("modal-vincular-comanda")) await vincular(comanda);
  await clicar("pesagem-falsa");
  await espera();
}
const abaMesa = () => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mesa");

describe("normalizarComanda / comandaValida", () => {
  it("leitor que manda só o número ganha o prefixo da loja; formato PREFIXO-NÚMERO", () => {
    expect(normalizarComanda("101", "HAM")).toBe("HAM-000101");
    expect(normalizarComanda(" ham-000101 ", "HAM")).toBe("HAM-000101");
    expect(normalizarComanda("101", "")).toBe("101");
    expect(comandaValida("HAM-000101")).toBe(true);
    expect(comandaValida("HAM000101")).toBe(false);
    expect(comandaValida("XX")).toBe(false);
  });

  it("zeros à esquerda não contam: 2, 02, 0002 e 000002 são a mesma comanda", () => {
    for (const digitado of ["2", "02", "0002", "000002", "HAM-2", "ham-0002"]) {
      expect(normalizarComanda(digitado, "HAM")).toBe("HAM-000002");
    }
  });

  it("até 4 dígitos (sem contar zeros à esquerda): 12345 e 0 não viram comanda", () => {
    expect(comandaValida(normalizarComanda("9999", "HAM"))).toBe(true);
    expect(comandaValida(normalizarComanda("12345", "HAM"))).toBe(false);
    expect(comandaValida(normalizarComanda("0", "HAM"))).toBe(false);
    expect(comandaValida("HAM-990001")).toBe(false);
  });

  it("com o cadastro, devolve o código EXATO cadastrado (mesmo com outro padrão de zeros)", () => {
    const comandas = [{ codigo: "HAM-0002", lojaId: 9, ativo: true }];
    expect(normalizarComanda("2", "HAM", { comandas, lojaId: 9 })).toBe("HAM-0002");
    expect(normalizarComanda("000002", "HAM", { comandas, lojaId: 9 })).toBe("HAM-0002");
    expect(normalizarComanda("3", "HAM", { comandas, lojaId: 9 })).toBe("HAM-000003");
  });
});

describe("Nova venda: nenhum produto entra sem comanda", () => {
  const CADASTRO = [{ codigo: "HAM-000101", lojaId: 9, ativo: true }];

  it("clicar no produto sem comanda abre a janela; só o número de uma cadastrada inclui o item", async () => {
    await montar({ comandasRegistradas: CADASTRO });
    await clicar("novavenda-produto-7");
    expect(q("modal-vincular-comanda")).toBeTruthy();
    expect(el.textContent).toContain("Nenhum item ainda");
    await clicar("vincular-confirmar"); // vazio
    expect(q("vincular-erro-comanda")).toBeTruthy();
    await vincular("999"); // não cadastrada
    expect(q("vincular-erro-comanda").textContent).toMatch(/não está cadastrada/);
    expect(el.textContent).toContain("Nenhum item ainda");
    await vincular("101");
    expect(q("modal-vincular-comanda")).toBeNull();
    expect(el.textContent).not.toContain("Nenhum item ainda");
    expect(q("nova-venda-comanda").value).toBe("HAM-000101");
    // Os próximos produtos entram direto.
    await clicar("novavenda-produto-7");
    expect(q("modal-vincular-comanda")).toBeNull();
  });

  it("Voltar na janela não inclui o produto", async () => {
    await montar();
    await clicar("novavenda-produto-7");
    await act(async () => { [...q("modal-vincular-comanda").querySelectorAll("button")].find((b) => b.textContent === "Voltar").click(); });
    expect(q("modal-vincular-comanda")).toBeNull();
    expect(el.textContent).toContain("Nenhum item ainda");
  });

  it("a comanda conferida não pode ser apagada: campo travado, só troca por outra válida", async () => {
    const { onCriar } = await montar();
    await clicar("novavenda-produto-7");
    await vincular("101");
    expect(q("nova-venda-comanda").readOnly).toBe(true);
    expect(el.querySelector('[aria-label="Tirar a comanda"]')).toBeNull();
    await clicar("nova-venda-trocar-comanda");
    await vincular("");
    expect(q("vincular-erro-comanda")).toBeTruthy();
    expect(q("nova-venda-comanda").value).toBe("HAM-000101");
    await vincular("202");
    expect(q("nova-venda-comanda").value).toBe("HAM-000202");
    await clicar("nova-venda-receber");
    expect(onCriar.mock.calls[0][0]).toMatchObject({ command: "HAM-000202" });
  });
});

describe("Nova venda em Mesa: mesa e comanda cadastradas", () => {
  const MESAS = [{ id: 1, numero: 4, active: true }];
  it("só inclui o produto com mesa cadastrada e comanda", async () => {
    const { onCriar } = await montar({ mesas: MESAS });
    await act(async () => { abaMesa().click(); });
    await clicar("novavenda-produto-7");
    await vincular("101", "9");
    expect(q("vincular-erro-mesa").textContent).toContain("não está cadastrada");
    expect(el.textContent).toContain("Nenhum item ainda");
    await vincular("101", "4");
    expect(q("modal-vincular-comanda")).toBeNull();
    await clicar("nova-venda-cozinha");
    expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Mesa 04", command: "HAM-000101" });
  });

  it("com comanda informada mas mesa inexistente, o produto não entra", async () => {
    await montar({ mesas: MESAS });
    await act(async () => { abaMesa().click(); });
    await digitar(q("nova-venda-comanda"), "101");
    await digitar(q("nova-venda-mesa"), "9");
    await clicar("novavenda-produto-7");
    expect(q("modal-vincular-comanda")).toBeTruthy();
    expect(el.textContent).toContain("Nenhum item ainda");
  });
});

describe("Nova venda balcão com peso variável e comanda", () => {
  it("pede a comanda antes da balança; o prato vai vinculado a ela", async () => {
    const { onCriar } = await montar();
    await clicar("novavenda-produto-132");
    expect(q("pesagem-falsa")).toBeNull();
    await vincular("101");
    await clicar("pesagem-falsa");
    await espera();
    expect(titulosPesagem.at(-1)).toBe("Nova venda · comanda HAM-000101");
    expect(q("prato-comanda").textContent).toBe("Comanda HAM-000101");
    await clicar("nova-venda-receber");
    expect(onCriar).toHaveBeenCalledWith(expect.objectContaining({
      table: "Balcão", command: "HAM-000101",
      items: [expect.objectContaining({ name: "Refeição por kg", unidade: "kg", quantity: 0.642 })],
    }));
  });

  it("digitar 2, 02 ou 000002 acha a mesma comanda cadastrada e a venda usa o código do cadastro", async () => {
    const comandasRegistradas = [{ codigo: "HAM-000002", lojaId: 9, ativo: true }, { codigo: "HAM-000005", lojaId: 9, ativo: true }];
    for (const digitado of ["2", "02", "000002"]) {
      const { onCriar } = await montar({ comandasRegistradas });
      await digitar(q("nova-venda-comanda"), digitado);
      await pesarPrato();
      expect(q("nova-venda-comanda-erro")).toBeNull();
      expect(q("nova-venda-comanda-vinculo").textContent).toContain("HAM-000002");
      await act(async () => { q("nova-venda-receber").click(); });
      expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Balcão", command: "HAM-000002" });
      act(() => root.unmount()); el.remove(); root = el = null;
    }
  });

  it("comanda que não existe no cadastro, com mais de 4 dígitos ou fora do formato é recusada", async () => {
    const comandasRegistradas = [{ codigo: "HAM-000002", lojaId: 9, ativo: true }];
    await montar({ comandasRegistradas });
    await clicar("novavenda-produto-132");
    await vincular("9");
    expect(q("vincular-erro-comanda").textContent).toMatch(/não está cadastrada/);
    await vincular("12345");
    expect(q("vincular-erro-comanda").textContent).toMatch(/até 4 dígitos/);
    await vincular("XX");
    expect(q("vincular-erro-comanda").textContent).toMatch(/até 4 dígitos.*HAM-000002/);
    expect(q("pesagem-falsa")).toBeNull();
  });

  it("comanda que já tem conta aberta: avisa que os itens entram nela", async () => {
    const contaDaComanda = vi.fn((cmd) => (cmd === "HAM-000101" ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null));
    await montar({ contaDaComanda });
    await digitar(q("nova-venda-comanda"), "HAM-000101");
    expect(contaDaComanda).toHaveBeenCalledWith("HAM-000101");
    expect(q("nova-venda-comanda-vinculo").textContent).toMatch(/Já tem conta aberta .*64,13.*os itens entram nela/);
  });

  it("o campo da comanda existe em todos os canais (inclusive mesa)", async () => {
    await montar();
    expect(q("nova-venda-comanda")).toBeTruthy();
    const mesa = [...el.querySelectorAll("button")].find((b) => b.textContent === "Mesa");
    await act(async () => { mesa.click(); });
    expect(q("nova-venda-comanda")).toBeTruthy();
  });
});

describe("Nova venda — comanda conferida no cadastro da loja", () => {
  const CADASTRO = [{ codigo: "HAM-000001", lojaId: 9, ativo: true }];
  it("não cadastrada bloqueia; só o número de uma cadastrada vira HAM-000001 com ✓", async () => {
    const { onCriar } = await montar({ comandasRegistradas: CADASTRO });
    const enter = () => act(async () => { q("nova-venda-comanda").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await digitar(q("nova-venda-comanda"), "HAM-000077");
    await enter();
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/não está cadastrada/);
    await digitar(q("nova-venda-comanda"), "1");
    await enter();
    expect(q("nova-venda-comanda").value).toBe("HAM-000001");
    expect(q("nova-venda-comanda-vinculo").textContent).toMatch(/Cadastrada/);
    await pesarPrato();
    await clicar("nova-venda-receber");
    expect(onCriar.mock.calls[0][0].command).toBe("HAM-000001");
  });
});

describe("Nova venda: tipos de venda e telefone do delivery", () => {
  const aba = (nome) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === nome);
  it("não oferece Retirada (quem retira no balcão é venda Balcão)", async () => {
    await montar();
    expect(aba("Retirada")).toBeUndefined();
    for (const nome of ["Balcão", "Delivery", "Mesa"]) expect(aba(nome)).toBeTruthy();
  });
  it("delivery avisa que o telefone é obrigatório e só libera com ele", async () => {
    const { onCriar } = await montar();
    await act(async () => { aba("Delivery").click(); });
    await digitar(q("nova-venda-comanda"), "101");
    await clicar("novavenda-produto-7");
    await digitar(q("nova-venda-cliente"), "Ana");
    expect(q("nova-venda-aviso-telefone").textContent).toContain("obrigatório");
    expect(q("nova-venda-cozinha").disabled).toBe(true);
    await digitar(q("nova-venda-cliente"), "Ana 18999990000");
    expect(q("nova-venda-aviso-telefone")).toBeNull();
    await clicar("nova-venda-cozinha");
    expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Externo · Entrega", clienteTelefone: "18999990000" });
  });
});
