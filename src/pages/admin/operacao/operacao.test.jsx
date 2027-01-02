// @vitest-environment jsdom
// Operação: Mesas, Comandas, Chamados e QR Code. O que a tela conta bate com a lista, e as ações chamam a função certa.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../lib/supabase", () => ({ supabase: {}, uploadImagemProduto: vi.fn(), validarImagemProduto: () => "" }));
vi.mock("../../../hooks/useParametrosCaixa", () => ({ useParametrosCaixa: () => ({ parametros: { taxaServico: { enabled: true, percent: 10, chargingRule: "mesa" } } }) }));
vi.mock("qrcode", () => ({ default: { toDataURL: async (t) => `data:image/png;base64,${t}` } }));
import Chamados from "./Chamados.jsx";
import Comandas from "./Comandas.jsx";
import ComandasQr from "./ComandasQr.jsx";
import Mesas from "./Mesas.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// Relógio parado ao meio-dia: "50 minutos atrás" precisa cair no mesmo dia, mesmo com os testes rodando de madrugada.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T12:00:00-03:00") });
let raiz; let el;
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; localStorage.clear(); vi.restoreAllMocks(); });
async function abrir(tela) { el = document.body.appendChild(document.createElement("div")); raiz = createRoot(el); await act(async () => raiz.render(tela)); }
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === texto || b.getAttribute("aria-label") === texto);
const faixa = (nome) => [...el.querySelectorAll(".op-faixas button")].find((b) => b.getAttribute("aria-label").startsWith(`${nome}:`));
const clicar = (alvo) => act(async () => alvo.click());
const digitar = (campo, v) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value").set.call(campo, v); campo.dispatchEvent(new Event("input", { bubbles: true })); });
const ha = (min) => new Date(Date.now() - min * 60000).toISOString();
const pedido = (id, status, extra = {}) => ({ id, table: "Mesa 01", command: `HAM-${String(id).padStart(6, "0")}`, status, paymentStatus: "pending", createdAtISO: ha(20), items: [{ name: "Suco", price: 10, quantity: 1 }], ...extra });

describe("Mesas", () => {
  const mesas = [{ id: 1, numero: 1, nome: "", capacidade: 4, localizacao: "Salão", active: true }, { id: 2, numero: 2, nome: "Mesa da janela", capacidade: 2, localizacao: "Varanda", active: true }, { id: 3, numero: 3, nome: "", active: false }];
  const orders = [pedido(9, "preparing", { customer: "Ana" }), pedido(8, "delivered", { table: "Mesa 02", paymentStatus: "paid" })];
  const chamados = [{ id: 5, mesa: "Mesa 1", tipo: "conta", status: "pendente", criadoEmISO: ha(11), atendidoPor: null }];

  it("junta pedido e chamado na mesa certa; pedido pago não ocupa", async () => {
    await abrir(<Mesas mesas={mesas} orders={orders} chamados={chamados} />);
    expect(["Todas as mesas", "Chamando", "Ocupadas", "Livres"].map((n) => faixa(n).querySelector("b").textContent)).toEqual(["3", "1", "1", "1"]);
    expect(faixa("Ocupadas").textContent).toContain("R$ 11,00 em aberto"); // com os 10% da taxa
    expect([...el.querySelectorAll(".op-mesa")].map((m) => m.textContent)).toEqual(["120 minPediu a contaR$ 11,00", "2LivreMesa da janela", "3Inativa"]);
    expect([...el.querySelectorAll(".op-local b")].map((b) => b.textContent)).toEqual(["Salão", "Varanda", "Sem local informado"]);
  });

  it("a mesa aberta mostra o pedido, atende o chamado e leva à comanda", async () => {
    const [assumir, verComanda] = [vi.fn(), vi.fn()];
    await abrir(<Mesas mesas={mesas} orders={orders} chamados={chamados} assumirChamado={assumir} verComanda={verComanda} />);
    await clicar(el.querySelector(".op-mesa"));
    const detalhe = el.querySelector(".op-detalhe").textContent;
    expect(detalhe).toContain("Em preparo, aberta há 20 min");
    expect(detalhe).toContain("ClienteAna");
    await clicar(botao("Atender"));
    await clicar(botao("Ver comanda"));
    expect(assumir).toHaveBeenCalledWith(5);
    expect(verComanda).toHaveBeenCalledWith("9");
  });

  it("cria, edita e inativa", async () => {
    const [add, editar, alternar] = [vi.fn(async () => true), vi.fn(), vi.fn()];
    await abrir(<Mesas mesas={mesas} addMesa={add} editarMesa={editar} toggleMesa={alternar} />);
    await clicar(botao("Nova mesa"));
    expect(botao("Salvar mesa").disabled).toBe(true);
    await digitar(el.querySelector('.op-detalhe input[type="tel"]'), "12a");
    await clicar(botao("Salvar mesa"));
    expect(add).toHaveBeenCalledWith({ numero: "12", nome: "", capacidade: "", localizacao: "" });
    await clicar(el.querySelectorAll(".op-mesa")[1]);
    await clicar(botao("Inativar"));
    expect(alternar).toHaveBeenCalledWith(2);
    await clicar(botao("Editar mesa"));
    await digitar(el.querySelector('.op-detalhe input[list]'), "Balcão");
    await clicar(botao("Salvar mesa"));
    expect(editar).toHaveBeenCalledWith(2, { numero: "2", nome: "Mesa da janela", capacidade: "2", localizacao: "Balcão" });
  });

  it("erro e cadastro vazio dizem o que houve", async () => {
    await abrir(<Mesas mesas={[]} mesasErro="sem rede" />);
    expect(el.textContent).toContain("Falha ao carregar as mesas.sem rede");
    await act(async () => raiz.render(<Mesas mesas={[]} />));
    expect(el.textContent).toContain("Nenhuma mesa cadastrada.");
  });
});

describe("Comandas", () => {
  const orders = [pedido(1, "received"), pedido(2, "preparing", { createdAtISO: ha(60 * 30) }), pedido(3, "ready"), pedido(4, "ready", { paymentStatus: "requested" }), pedido(5, "cancelled", { createdAtISO: new Date().toISOString() }), pedido(6, "delivered", { paymentStatus: "paid", createdAtISO: ha(60 * 24 * 3), cobrado: { taxa: 2, total: 12 } })];
  const linhas = () => el.querySelectorAll(".rs-tabela tbody tr").length;

  it("cada número do topo abre a mesma quantidade; aberta de outro dia continua aparecendo", async () => {
    await abrir(<Comandas orders={orders} />);
    expect(faixa("Em aberto").textContent).toContain("R$ 44,004 comandas");
    expect(linhas()).toBe(4);
    for (const nome of ["Na cozinha", "Prontas", "Esperando pagar", "Encerradas"]) {
      const quantas = Number(faixa(nome).querySelector("b").textContent);
      await clicar(faixa(nome));
      expect([nome, linhas()]).toEqual([nome, quantas]);
    }
    expect(linhas()).toBe(1); // encerradas: o período começa em hoje, e a paga é de três dias atrás
  });

  it("abre o detalhe com itens, taxa e código", async () => {
    await abrir(<Comandas orders={orders} inicial={6} />);
    const d = el.querySelector(".op-detalhe").textContent;
    expect(d).toContain("Comanda 6");
    expect(d).toContain("Taxa de serviçoR$ 2,00");
    expect(d).toContain("TotalR$ 12,00");
    expect(botao("Copiar código")).toBeTruthy();
  });
});

describe("Chamados", () => {
  const chamado = (id, min, extra) => ({ id, mesa: `Mesa 0${id}`, tipo: "conta", status: "pendente", criadoEmISO: ha(min), atendidoPor: null, ...extra });
  const lista = [chamado(1, 3), chamado(2, 12), chamado(3, 20, { atendidoPor: 7 }), chamado(4, 9, { status: "atendido", atendidoPor: 7, atendidoEmISO: ha(5) }), chamado(5, 9, { status: "cancelado" })];

  it("quem espera mais vem primeiro; atender e concluir chamam a função certa", async () => {
    const [assumir, atender] = [vi.fn(), vi.fn()];
    await abrir(<Chamados chamados={lista} usuarios={[{ id: 7, name: "Paulo" }]} assumirChamado={assumir} atenderChamado={atender} orders={[pedido(1, "preparing", { table: "Mesa 2" })]} />);
    expect([...el.querySelectorAll(".op-titulo b")].map((b) => b.textContent)).toEqual(["Mesa 2", "Mesa 1", "Mesa 3"]);
    expect(el.querySelector(".op-linha").textContent).toContain("12minutosMesa 2Ninguém assumiuPediu a contaR$ 11,00 em aberto");
    await clicar(botao("Atender")); await clicar(botao("Concluir"));
    expect(assumir).toHaveBeenCalledWith(2); expect(atender).toHaveBeenCalledWith(3);
  });

  it("atendidos: média, dentro do tempo e sem ação", async () => {
    await abrir(<Chamados chamados={lista} usuarios={[{ id: 7, name: "Paulo" }]} />);
    expect(faixa("Atendidos").textContent).toContain("1em 4 min, na média");
    await clicar(faixa("Atendidos"));
    expect(el.textContent).toContain("100,0% em até 10 min");
    expect(el.textContent).toContain("Paulo em 4 min1");
    expect(botao("Atender")).toBeUndefined();
  });
});

describe("QR Code", () => {
  const registradas = (n) => Array.from({ length: n }, (_, i) => ({ codigo: `HAM-${String(i + 1).padStart(6, "0")}`, lojaId: 9, ativo: i !== 0 }));
  const campo = (id) => el.querySelector(`#qrcomandas-${id}`);

  it("sugere o próximo número livre e respeita o que a pessoa digita", async () => {
    const tela = (n) => <ComandasQr prefixoLoja="HAM" empresa="Loja" lojaId={9} onGerar={() => {}} comandasRegistradas={registradas(n)} />;
    await abrir(tela(0));
    await clicar(botao("Mais opções"));
    expect(campo("numero-inicial").value).toBe("1");
    await act(async () => raiz.render(tela(30))); // as comandas chegam do banco depois da tela
    expect(campo("numero-inicial").value).toBe("31");
    await digitar(campo("prefixo"), "XYZ"); // outro prefixo tem numeração própria
    expect(campo("numero-inicial").value).toBe("1");
    await digitar(campo("prefixo"), "HAM");
    await digitar(campo("numero-inicial"), "5");
    await act(async () => raiz.render(tela(40)));
    expect(campo("numero-inicial").value).toBe("5");
  });

  it("gera o lote escolhido, registra e oferece a impressão", async () => {
    const onGerar = vi.fn();
    await abrir(<ComandasQr prefixoLoja="HAM" empresa="Loja" lojaId={9} onGerar={onGerar} comandasRegistradas={registradas(3)} />);
    await clicar(botao("20"));
    expect(el.textContent).toContain("Vão de HAM-000004 até HAM-000023");
    await clicar(botao("Gerar 20 comandas"));
    expect(onGerar.mock.calls[0][0]).toHaveLength(20);
    const janela = { document: { write: vi.fn(), close: vi.fn() } };
    vi.spyOn(window, "open").mockReturnValue(janela);
    await clicar(botao("Imprimir ou salvar PDF (20)"));
    expect(janela.document.write.mock.calls[0][0].match(/class="card"/g)).toHaveLength(20);
  });

  it("registradas: 20 por vez, a seleção vale para todas e a inativa volta a valer", async () => {
    const alternar = vi.fn();
    await abrir(<ComandasQr prefixoLoja="HAM" comandasRegistradas={registradas(26)} onToggleComanda={alternar} />);
    await clicar(faixa("Registradas"));
    expect(el.querySelectorAll('[aria-label^="Selecionar HAM"]')).toHaveLength(20);
    await clicar(el.querySelector('.op-marcas input[type="checkbox"]'));
    expect(botao("Reimprimir 26")).toBeTruthy();
    await clicar(botao("Ativar HAM-000001"));
    expect(alternar).toHaveBeenCalledWith("HAM-000001", true);
  });

  it("comanda com pedidos não é excluída: a saída é inativar", async () => {
    const [excluir, alternar] = [vi.fn(), vi.fn()];
    await abrir(<ComandasQr prefixoLoja="HAM" comandasRegistradas={registradas(3)} orders={[pedido(2, "preparing")]} onExcluirComanda={excluir} onToggleComanda={alternar} />);
    await clicar(faixa("Registradas"));
    await clicar(botao("Excluir HAM-000002"));
    await clicar(botao("Inativar comanda"));
    expect(excluir).not.toHaveBeenCalled();
    expect(alternar).toHaveBeenCalledWith("HAM-000002", false);
    await clicar(botao("Excluir HAM-000003"));
    await clicar([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === "Excluir"));
    expect(excluir).toHaveBeenCalledWith("HAM-000003");
  });
});
