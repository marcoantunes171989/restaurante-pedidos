// @vitest-environment jsdom
// Setores de Produtos, Impressoras e Fila de impressão.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cupons = vi.hoisted(() => ({ imprimirFilaProducao: vi.fn(), abrirCupomTermico: vi.fn() }));
vi.mock("../../pdv/pdvCuponsTermicos", () => cupons);
vi.mock("../../../lib/fiscal/acbrEscPos", () => ({ imprimirViaAcbr: vi.fn() }));
import { imprimirViaAcbr } from "../../../lib/fiscal/acbrEscPos";
import FilaDeImpressao from "./FilaDeImpressao.jsx";
import Impressoras from "./Impressoras.jsx";
import Setores from "./Setores.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz; let el;
beforeEach(() => { cupons.imprimirFilaProducao.mockReset().mockResolvedValue(true); cupons.abrirCupomTermico.mockReset().mockResolvedValue(true); imprimirViaAcbr.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }); });
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });
async function abrir(tela) { el = document.body.appendChild(document.createElement("div")); raiz = createRoot(el); await act(async () => raiz.render(tela)); }
const botoes = (texto) => [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === texto || b.getAttribute("aria-label") === texto);
const botao = (texto) => botoes(texto)[0];
const faixa = (nome) => [...el.querySelectorAll(".op-faixas button")].find((b) => b.getAttribute("aria-label").startsWith(`${nome}:`));
const clicar = (alvo) => act(async () => alvo.click());
const campo = (rotulo) => document.getElementById([...document.querySelectorAll("label")].find((l) => l.textContent === rotulo).htmlFor);
const digitar = (alvo, v) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(alvo), "value").set.call(alvo, v); alvo.dispatchEvent(new Event("input", { bubbles: true })); });

describe("Setores de Produtos", () => {
  const setores = [{ id: 1, nome: "Cozinha", ativo: true, ordem: 1 }, { id: 2, nome: "Bar", ativo: false, ordem: 0 }];
  const produtos = [{ id: 10, name: "Burger", category: "Lanches", setorId: 1 }, { id: 11, name: "Suco", category: "Bebidas", setorId: 2 }, { id: 12, name: "Pizza", category: "Pizzas", setorId: null }];
  const categorias = [{ nome: "Lanches", impressoraId: 5 }, { nome: "Bebidas" }];
  const orders = [{ id: 1, status: "preparing", items: [{ name: "Burger" }] }, { id: 2, status: "received", items: [{ name: "Burger" }] }];
  const tela = (props) => <Setores setores={setores} produtos={produtos} categorias={categorias} orders={orders} impressoras={[{ id: 5, nome: "Chapa 80" }]} {...props} />;

  it("mostra a fila, a impressora que vem da categoria e o que falta", async () => {
    const irParaCozinha = vi.fn();
    await abrir(tela({ irParaCozinha }));
    const [bar, cozinha] = [...el.querySelectorAll("[data-setor]")].map((x) => x.textContent);
    expect(cozinha).toContain("1 produto1em preparo agora");
    expect(cozinha).toContain("Sai na impressora Chapa 80");
    expect(bar).toContain("Sem impressora");
    expect(el.querySelector(".op-alerta").textContent).toContain("1 produto sem setorPizza.");
    await clicar(botao("Ver Cozinha na cozinha"));
    expect(irParaCozinha).toHaveBeenCalledWith(1);
  });

  it("marcar produtos grava só o que mudou, e tira do setor anterior", async () => {
    const vincular = vi.fn(async () => {});
    await abrir(tela({ vincularProduto: vincular }));
    await clicar(botao("Escolher o setor"));
    const linhas = [...el.querySelectorAll(".op-marcas label")];
    expect(linhas.map((l) => l.textContent)).toEqual(["Pizzasem setor", "Burger", "SucoBar"]);
    await clicar(linhas[0].querySelector("input")); await clicar(linhas[1].querySelector("input")); await clicar(linhas[2].querySelector("input"));
    await clicar(botao("Salvar produtos"));
    expect(vincular.mock.calls).toEqual([[10, null], [11, 1], [12, 1]]);
  });

  it("escolhe a impressora do setor; o produto com a própria aparece à parte", async () => {
    const api = { editar: vi.fn(async () => {}) };
    const impressoras = [{ id: 5, nome: "Chapa 80" }, { id: 6, nome: "Bar 58" }, { id: 7, nome: "Velha", ativo: false }];
    const seus = [...produtos, { id: 13, name: "Café", category: "Bebidas", setorId: 2, impressoraId: 5 }];
    await abrir(tela({ api, impressoras, produtos: seus, setores: [setores[0], { ...setores[1], impressoraId: 6 }] }));
    expect(el.querySelector('[data-setor="Bar"]').textContent).toContain("Sai na impressora Bar 58. 1 produto sai em outra");
    await clicar(botoes("Produtos")[0]);
    expect([...el.querySelectorAll(".op-marcas label")].map((l) => l.textContent)).toContain("Caféimpressora Chapa 80");
    await clicar(botoes("Editar")[1]);
    expect([...campo("Impressora do setor").options].map((o) => o.textContent)).toEqual(["Usar a da categoria", "Chapa 80", "Bar 58"]);
    await act(async () => { const s = campo("Impressora do setor"); s.value = "6"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(botao("Salvar setor"));
    expect(api.editar).toHaveBeenCalledWith(1, { nome: "Cozinha", descricao: "", ativo: true, ordem: 1, impressoraId: 6 });
  });

  it("valida o nome, cria e edita; a falha fica no formulário", async () => {
    const api = { add: vi.fn(async () => {}), editar: vi.fn(async () => { throw new Error("x"); }) };
    await abrir(tela({ api }));
    await clicar(botao("Novo setor")); await clicar(botao("Salvar setor"));
    expect(el.querySelector('[role="alert"]').textContent).toBe("Informe o nome do setor.");
    await digitar(campo("Nome do setor"), " bar "); await clicar(botao("Salvar setor"));
    expect(el.querySelector('[role="alert"]').textContent).toBe("Já existe um setor com esse nome.");
    await digitar(campo("Nome do setor"), "Chapa"); await clicar(botao("Salvar setor"));
    expect(api.add).toHaveBeenCalledWith({ nome: "Chapa", descricao: "", ativo: true, ordem: 2 });
    await clicar(botoes("Editar")[1]); await clicar(botao("Ativo")); await clicar(botao("Salvar setor"));
    expect(api.editar).toHaveBeenCalledWith(1, { nome: "Cozinha", descricao: "", ativo: false, ordem: 1 });
    expect(el.querySelector('[role="alert"]').textContent).toBe("Não foi possível salvar o setor.");
  });
});

describe("Impressoras", () => {
  const impressoras = [{ id: 2, nome: "Bar", destino: "10.0.0.2:9100", tipo: "rede", ordem: 1, ativo: false }, { id: 1, nome: "Caixa", destino: "EPSON", tipo: "local", ordem: 0, imprimeNfce: true, observacao: "balcão" }];
  const categorias = [{ id: 1, nome: "Lanches", impressoraId: 1 }, { id: 2, nome: "Bebidas" }];
  let notify;
  const tela = (props) => { notify = vi.fn(); return <Impressoras impressoras={impressoras} categorias={categorias} produtos={[{ id: 1, impressoraId: "1" }]} lojaInfo={{ id: 9 }} notify={notify} {...props} />; };

  it("diz o que cada uma recebe, as falhas e a categoria sem impressora", async () => {
    await abrir(tela({ impressoes: [{ id: 1, impressoraId: 1, status: "erro" }] }));
    const [caixa, bar] = [...el.querySelectorAll('[aria-label="Impressoras"] .op-linha')].map((l) => l.textContent);
    expect(caixa).toContain("Caixa1 impressão com erroRecebe Lanches, 1 produto só nela e NFC-e");
    expect(bar).toContain("Inativa");
    expect(faixa("Com erro").querySelector("b").textContent).toBe("1");
    expect(el.querySelector(".op-alerta").textContent).toContain("A categoria Bebidas está sem impressora");
  });

  it("valida, cadastra e mantém o formulário aberto quando falha", async () => {
    const add = vi.fn(async () => { throw new Error("sem rede"); });
    await abrir(tela({ api: { add } }));
    await clicar(botao("Nova impressora")); await clicar(botao("Salvar impressora"));
    expect(notify).toHaveBeenLastCalledWith("error", "Informe o nome da impressora.");
    await digitar(campo("Nome"), "caixa"); await clicar(botao("Salvar impressora"));
    expect(notify.mock.lastCall[1]).toContain("Informe o endereço");
    await digitar(campo("Endereço ou nome no sistema"), " dest "); await clicar(botao("Salvar impressora"));
    expect(notify).toHaveBeenLastCalledWith("error", "Já existe uma impressora com esse nome.");
    await digitar(campo("Nome"), " Nova "); await clicar(botao("Salvar impressora"));
    expect(add).toHaveBeenCalledWith({ nome: "Nova", destino: "dest", tipo: "local", observacao: "", impressaoAuto: true, ativo: true, ordem: 2 });
    expect(notify).toHaveBeenLastCalledWith("error", "sem rede");
    expect(botao("Salvar impressora")).toBeTruthy();
  });

  it("a observação aceita 300 caracteres e avisa no limite", async () => {
    await abrir(tela());
    await clicar(botao("Nova impressora"));
    expect(campo("Observação").maxLength).toBe(300);
    await digitar(campo("Observação"), "x".repeat(300));
    expect(el.textContent).toContain("300/300, limite atingido");
  });

  it("inativa só depois de confirmar; reativa direto", async () => {
    const editar = vi.fn(async () => {});
    await abrir(tela({ api: { editar } }));
    await clicar(botao("Inativar"));
    expect(editar).not.toHaveBeenCalled();
    await clicar(botao("Confirmar"));
    expect(editar).toHaveBeenCalledWith(1, { ativo: false });
    await clicar(botao("Ativar"));
    expect(editar).toHaveBeenLastCalledWith(2, { ativo: true });
  });

  it("documento automático: marca e desmarca a impressora", async () => {
    const editar = vi.fn(async () => {});
    await abrir(tela({ api: { editar } }));
    const docs = [...el.querySelectorAll(".op-imprime button")];
    expect(docs.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]); // só as ativas aparecem
    await clicar(docs[0]); await clicar(docs[1]);
    expect(editar.mock.calls).toEqual([[1, { imprimeNfce: false }], [1, { imprimeNfe: true }]]);
  });

  it("testar: sai direto com o ACBrMonitor; sem ele, abre a janela", async () => {
    await abrir(tela());
    await clicar(botao("Testar"));
    expect(cupons.abrirCupomTermico).toHaveBeenCalledTimes(1);
    expect(notify.mock.lastCall[0]).toBe("success");
    imprimirViaAcbr.mockResolvedValue({ ok: true });
    await clicar(botao("Testar"));
    expect(cupons.abrirCupomTermico).toHaveBeenCalledTimes(1);
    expect(imprimirViaAcbr).toHaveBeenLastCalledWith(expect.any(String), { destino: "EPSON" });
  });
});

describe("Fila de impressão", () => {
  const fila = (id, extra) => ({ id, status: "pendente", setorNome: `Setor ${id}`, pedidoId: `P${id}`, impressoraNome: "Bar", mesa: "Mesa 03", itens: [{ quantity: 2, name: "Suco" }], ...extra });
  const linhas = () => el.querySelectorAll('ul[aria-label="Impressões"] > li');

  it("conta, filtra e mostra o motivo; cancelada não entra nas pendências", async () => {
    await abrir(<FilaDeImpressao impressoes={[fila(1), fila(2, { status: "erro", erroMsg: "sem papel", comanda: "H-1" }), fila(3, { status: "impresso" }), fila(4, { status: "reimpresso" }), fila(5, { status: "cancelado" })]} />);
    expect(["Precisam de você", "Com erro", "Esperando", "Impressas", "Canceladas"].map((n) => faixa(n).querySelector("b").textContent)).toEqual(["2", "1", "1", "2", "1"]);
    expect(linhas()[1].textContent).toContain("2 Sucosem papel. Comanda H-1, Mesa 3, impressora Bar");
    await clicar(faixa("Impressas"));
    expect(linhas()).toHaveLength(2);
  });

  it("reimprimir, já saiu e cancelar gravam a situação certa", async () => {
    const atualizar = vi.fn(async () => {});
    const item = fila(1, { tentativas: 1 });
    await abrir(<FilaDeImpressao impressoes={[item]} lojaInfo={{ id: 9 }} onAtualizarStatus={atualizar} />);
    await clicar(botao("Reimprimir"));
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledWith(item, { lojaInfo: { id: 9 } });
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "impresso", tentativas: 2, precisaIntervencao: false });
    cupons.imprimirFilaProducao.mockResolvedValue(false);
    await clicar(botao("Reimprimir"));
    expect(atualizar).toHaveBeenLastCalledWith(1, expect.objectContaining({ status: "erro", tentativas: 2, precisaIntervencao: true }));
    await clicar(botao("Já saiu"));
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "impresso", tentativas: 2, precisaIntervencao: false });
    await clicar(botao("Cancelar"));
    expect(atualizar).toHaveBeenLastCalledWith(1, { status: "cancelado", precisaIntervencao: false });
  });

  it("reimprimir todas vai uma por vez e para na primeira que falhar", async () => {
    cupons.imprimirFilaProducao.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await abrir(<FilaDeImpressao impressoes={[1, 2, 3].map((n) => fila(n, { status: "erro" }))} onAtualizarStatus={vi.fn(async () => {})} />);
    await clicar(botao("Reimprimir todas"));
    expect(cupons.imprimirFilaProducao).toHaveBeenCalledTimes(2);
  });

  it("sem impressora ativa, leva ao cadastro", async () => {
    const irPara = vi.fn();
    await abrir(<FilaDeImpressao irPara={irPara} />);
    await clicar(botao("Ver impressoras"));
    expect(irPara).toHaveBeenCalledWith("setor-impressoras");
  });
});
