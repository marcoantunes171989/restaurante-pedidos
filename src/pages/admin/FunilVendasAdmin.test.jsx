// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import FunilVendasAdmin from "./FunilVendasAdmin";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container; let api; let leads;
beforeEach(() => {
  leads = [
    { id: 1, estado: "para_contatar", estabelecimento: "Pizzaria Exemplo", cidade: "Araçatuba", segmento: "Pizzaria", telefone: "18999990001", mensagem_inicial: "Texto pronto" },
    { id: 2, estado: "humano", estabelecimento: "Bar Modelo", telefone: "18999990002", motivo_equipe: "Perguntou o preço" },
    { id: 3, estado: "encerrado", estabelecimento: "Não Aparece", telefone: "18999990003" },
  ];
  api = {
    painel: vi.fn(async () => ({ config: {}, leads: [...leads], agenda: [] })),
    adicionar: vi.fn(async (_l, i) => ({ incluidos: i.length, repetidos: 1, bloqueados: 0, invalidos: 0 })),
    editar: vi.fn(async () => null), mover: vi.fn(async () => null), configSalvar: vi.fn(async () => null),
  };
});
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });
const montar = async () => {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<FunilVendasAdmin lojaId={5} empresas={[{ id: 5, nome: "Vendas" }, { id: 9, nome: "Burger Station" }]} api={api} />); });
};
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
const clicar = (el) => act(async () => { el.click(); });
const digitar = (rotulo, valor) => act(async () => {
  const el = document.querySelector(`[aria-label="${rotulo}"]`);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, valor);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});

describe("funil de vendas", () => {
  it("mostra cada cliente na sua coluna", async () => {
    await montar();
    expect(container.querySelector('[aria-label="Para contatar"]').textContent).toContain("Pizzaria Exemplo");
    expect(container.querySelector('[aria-label="Precisa de você"]').textContent).toContain("Perguntou o preço");
    expect(container.textContent).not.toContain("Não Aparece");
  });
  it("abre o WhatsApp com a mensagem e só anda quando a pessoa diz que enviou", async () => {
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    expect([...document.querySelectorAll("a")].find((a) => a.textContent.includes("Abrir no WhatsApp")).href).toBe("https://wa.me/5518999990001?text=Texto%20pronto");
    expect(api.mover).not.toHaveBeenCalled();
    await clicar(botao("Já enviei"));
    expect(api.mover).toHaveBeenCalledWith(5, 1, "contatado");
  });
  it("inclui um cliente já com a mensagem pronta", async () => {
    await montar();
    await clicar(botao("Captar clientes"));
    await digitar("Estabelecimento", "Lanches Teste");
    await digitar("WhatsApp com DDD", "(18) 99999-0009");
    await clicar(botao("Colocar no funil"));
    expect(api.adicionar).toHaveBeenCalledWith(5, [expect.objectContaining({ estabelecimento: "Lanches Teste", mensagem: expect.stringContaining("Sou o Marco Antônio") })]);
    expect(container.textContent).toContain("1 no funil · 1 já estavam");
  });
  it("inclui uma lista colada e mostra o que ficou de fora", async () => {
    await montar();
    await clicar(botao("Captar clientes"));
    await clicar(botao("Lista"));
    await digitar("Lista de clientes", "A; 18999990011\nB; 18999990012\nsem fone");
    expect(container.querySelector('[role="alert"]').textContent).toContain("sem fone");
    await clicar(botao("Colocar 2 no funil"));
    expect(api.adicionar.mock.calls[0][1]).toHaveLength(2);
  });
  it("escolhe o número da loja modelo e liga o robô de vendas", async () => {
    let salvo = {};
    api.configSalvar = vi.fn(async (_l, c) => { salvo = c; });
    api.painel = vi.fn(async () => ({ config: salvo, leads: [], agenda: [] }));
    await montar();
    await clicar(botao("Configuração"));
    await digitar("WhatsApp usado pelo funil", "9");
    await clicar(botao("Salvar configuração"));
    expect(salvo).toMatchObject({ numero_loja_id: 9, ativo: false });
    await clicar(botao("Ligar robô"));
    expect(salvo).toMatchObject({ numero_loja_id: 9, ativo: true });
    expect(container.textContent).toContain("Usa o número de Burger Station e responde só a quem você já iniciou");
  });
  it("a empresa de vendas vê só o WhatsApp; os restaurantes mantêm o menu completo", () => {
    const itens = (p) => montarMenuDoAdmin(p).flatMap((g) => g.itens).map((i) => i.id);
    expect(itens({ isSuperAdmin: true, prefixoLoja: "PPV" })).toEqual(["whatsapp", "whatsapp-funil", "whatsapp-config"]);
    const restaurante = itens({ isSuperAdmin: true, prefixoLoja: "HAM" });
    expect(restaurante).toEqual(expect.arrayContaining(["whatsapp-crm", "products", "mesas", "caixa"]));
    expect(restaurante).not.toContain("whatsapp-agente");
    expect(restaurante).not.toContain("whatsapp-captacao");
  });
});
