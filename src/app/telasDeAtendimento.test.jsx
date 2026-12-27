// @vitest-environment jsdom
// Comandas, Chamados, Fidelidade e QR de comandas no padrão clean: a quantidade do filtro bate
// com a lista, os filtros secundários ficam recolhidos e as ações chamam a mesma função de antes.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ChamadosPainel, ComandasGestaoAdmin, FidelidadeAdmin } from "../App.jsx";
import { GeradorComandas } from "../components/QRComandas.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; });
async function abrir(tela) {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(tela));
}
const botao = (inicio) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(inicio));
const clicar = (alvo) => act(async () => alvo.click());
const linhas = () => el.querySelectorAll("ul > li").length;
const escolher = (rotulo, valor) => act(async () => {
  const campo = [...el.querySelectorAll("label")].find((l) => l.textContent.startsWith(rotulo)).querySelector("select");
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("change", { bubbles: true }));
});

const agora = () => new Date().toISOString();
const pedido = (id, status, extra = {}) => ({ id, table: "Mesa 1", command: `HAM-00000${id}`, status, paymentStatus: "pending", createdAtISO: agora(), items: [{ name: "Suco", price: 10, quantity: 1 }], ...extra });

it("Comandas: cada situação mostra a quantidade que a lista abre", async () => {
  await abrir(<ComandasGestaoAdmin orders={[pedido(1, "received"), pedido(2, "preparing"), pedido(3, "preparing", { table: "", command: "" }), pedido(4, "cancelled")]} />);
  await clicar(botao("Tudo"));
  for (const nome of ["Em andamento", "Em preparo", "Canceladas", "Todas"]) {
    const filtro = botao(nome);
    await clicar(filtro);
    expect([nome, linhas()]).toEqual([nome, Number(filtro.textContent.replace(nome, ""))]);
  }
  await clicar(botao("Filtros"));
  await escolher("Origem", "externo");
  expect(botao("Filtros").textContent).toContain("(1)");
  expect(botao("Todas").textContent).toBe(`Todas${linhas()}`);
  await clicar(botao("Limpar filtros"));
  expect(linhas()).toBe(4);
});

it("Comandas: o menu da linha abre os detalhes", async () => {
  await abrir(<ComandasGestaoAdmin orders={[pedido(1, "received")]} />);
  await clicar(botao("Tudo"));
  await clicar(el.querySelector('[aria-haspopup="menu"]'));
  await clicar(botao("Ver detalhes"));
  expect(document.querySelector('[role="dialog"]').textContent).toContain("Suco");
});

it("Chamados: pendente assume, em atendimento conclui e atendido não tem ação", async () => {
  const assumir = vi.fn(), atender = vi.fn();
  const chamado = (id, extra) => ({ id, mesa: `Mesa ${id}`, tipo: "conta", status: "aberto", criadoEmISO: agora(), atendidoPor: null, ...extra });
  await abrir(<ChamadosPainel usuarios={[{ id: 7, name: "Paulo" }]} assumirChamado={assumir} atenderChamado={atender}
    chamados={[chamado(1), chamado(2, { atendidoPor: 7 }), chamado(3, { status: "atendido", atendidoPor: 7, atendidoEmISO: agora() })]} />);
  expect(botao("Em aberto").textContent).toBe("Em aberto2");
  await clicar(botao("Assumir")); await clicar(botao("Marcar atendido"));
  expect(assumir).toHaveBeenCalledWith(1); expect(atender).toHaveBeenCalledWith(2);
  await clicar(botao("Atendidos"));
  expect(botao("Assumir")).toBeUndefined();
});

it("Fidelidade: salva a regra e troca a situação da recompensa", async () => {
  const api = { salvarRegra: vi.fn(), editarRecompensa: vi.fn() };
  await abrir(<FidelidadeAdmin api={api} regra={{ id: 1, valorPorPonto: 2, pontosPorReal: 100, ativo: true, temValidade: true, validadeDias: 180 }}
    recompensas={[{ id: 5, nome: "Sobremesa", pontosNecessarios: 100, ativo: true }]} />);
  await clicar(botao("Salvar regra"));
  expect(api.salvarRegra).toHaveBeenCalledWith({ valorPorPonto: 2, pontosPorReal: 100, ativo: true, validadeDias: "180" });
  await clicar(botao("Inativar"));
  expect(api.editarRecompensa).toHaveBeenCalledWith(5, { ativo: false });
});

it("QR de comandas: 20 por página, mas a seleção vale para todas", async () => {
  const comandas = Array.from({ length: 26 }, (_, i) => ({ codigo: `HAM-${String(i + 1).padStart(6, "0")}`, ativo: true }));
  await abrir(<GeradorComandas prefixoLoja="HAM" comandasRegistradas={comandas} onToggleComanda={vi.fn()} />);
  await clicar(botao("Registradas"));
  expect(el.querySelectorAll('[aria-label^="Selecionar HAM"]').length).toBe(20);
  await act(async () => el.querySelector('ul input[type="checkbox"]').click());
  expect(botao("Reimprimir 26")).toBeTruthy();
});

it("QR de comandas: sugere o próximo número livre e respeita o que a pessoa digita", async () => {
  const registradas = (n) => Array.from({ length: n }, (_, i) => ({ codigo: `HAM-${String(i + 1).padStart(6, "0")}`, lojaId: 9, ativo: true }));
  const tela = (n) => <GeradorComandas prefixoLoja="HAM" empresa="Loja" lojaId={9} onGerar={() => {}} comandasRegistradas={registradas(n)} />;
  await abrir(tela(0));
  const campo = (id) => el.querySelector(`#qrcomandas-${id}`);
  const digitar = (alvo, valor) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(alvo, valor);
    alvo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(campo("numero-inicial").value).toBe("1");
  await act(async () => root.render(tela(30))); // as comandas chegam do banco depois da tela
  expect(campo("numero-inicial").value).toBe("31");
  await digitar(campo("prefixo"), "XYZ"); // outro prefixo tem numeração própria
  expect(campo("numero-inicial").value).toBe("1");
  await digitar(campo("prefixo"), "HAM");
  await digitar(campo("numero-inicial"), "5");
  await act(async () => root.render(tela(40)));
  expect(campo("numero-inicial").value).toBe("5");
});
