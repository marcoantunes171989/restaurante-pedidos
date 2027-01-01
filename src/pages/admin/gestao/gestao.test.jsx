// @vitest-environment jsdom
// Telas de Gestão: números que filtram, o que cada formulário grava e o que impede de gravar.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const entregas = vi.hoisted(() => ({ listarEntregadores: vi.fn(), salvarEntregador: vi.fn(), vincularUsuarioEntregador: vi.fn(), minhasEntregas: vi.fn(async () => []), mapaEntregas: vi.fn(async () => []), trajetoDaEntrega: vi.fn(async () => ({ ok: false })) }));
vi.mock("../../../lib/entregadoresApi", async (original) => ({ ...(await original()), ...entregas }));
const ifood = vi.hoisted(() => ({ chamarIfood: vi.fn() }));
vi.mock("../../../lib/ifood", async (original) => ({ ...(await original()), ...ifood }));
vi.mock("../../../lib/notificacoes", async (original) => ({ ...(await original()), tocarSomAlerta: vi.fn() }));
vi.mock("./qrDasMesas.js", () => ({ gerarQr: vi.fn(async () => "data:image/png;base64,AA"), imprimirQrDasMesas: vi.fn(() => true) }));
import { criarAcoesProdutos } from "../../../app/acoesProdutos.js";
import CardapioExterno from "./CardapioExterno.jsx";
import CardapioQr from "./CardapioQr.jsx";
import Categorias from "./Categorias.jsx";
import Clientes from "./Clientes.jsx";
import Cupons from "./Cupons.jsx";
import Entregadores from "./Entregadores.jsx";
import Fidelidade from "./Fidelidade.jsx";
import Ifood from "./Ifood.jsx";
import Produtos from "./Produtos.jsx";
import Promocoes from "./Promocoes.jsx";
import { montarClientes, resumoDosClientes } from "./clientes.js";
import { erroDaPromocao, situacaoDaPromocao } from "./promocoes.js";
import { imprimirQrDasMesas } from "./qrDasMesas.js";
import { montarProduto, vendasPorProduto } from "./vendas.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz; let el;
beforeEach(() => { Object.values(entregas).forEach((f) => f.mockClear()); ifood.chamarIfood.mockReset(); });
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; document.body.innerHTML = ""; });
async function abrir(tela) { el = document.body.appendChild(document.createElement("div")); raiz = createRoot(el); await act(async () => raiz.render(tela)); }
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t || b.getAttribute("aria-label") === t);
const faixa = (nome) => [...el.querySelectorAll(".op-faixas button")].find((b) => b.getAttribute("aria-label").startsWith(`${nome}:`));
const numeros = () => [...el.querySelectorAll(".op-faixas button")].map((b) => `${b.querySelector("span").textContent} ${b.querySelector("b").textContent}`);
const clicar = (alvo) => act(async () => alvo.click());
const linhas = () => [...el.querySelectorAll(".op-linhas > .op-linha")].map((l) => l.textContent.replace(/\s/g, " "));
const campo = (rotulo) => document.getElementById([...document.querySelectorAll("label")].find((l) => l.textContent === rotulo).htmlFor);
const mudar = (alvo, v) => act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(alvo), "value").set.call(alvo, v); alvo.dispatchEvent(new Event(alvo.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
const ha = (dias, h = 0) => new Date(Date.now() - dias * 864e5 - h * 36e5).toISOString();
const pedido = (id, dias, itens, extra = {}) => ({ id, status: "delivered", paymentStatus: "paid", createdAtISO: ha(dias, 1), items: itens.map(([nome, quantity, price, pid]) => ({ id: pid, name: nome, quantity, price })), ...extra });

describe("Produtos", () => {
  const produtos = [
    { id: 1, name: "X-Tudo", category: "Lanches", price: 30, cost: 12, active: true, setorId: 1, imageUrl: "x.jpg" }, { id: 2, name: "Coca-Cola", category: "Bebidas", price: 7, cost: 5, active: true, controlaEstoque: true, estoque: 3, estoqueMinimo: 1, imageUrl: "x.jpg" },
    { id: 3, name: "Pudim", category: "Doces", price: 10, active: false },
  ];
  const orders = Array.from({ length: 10 }, (_, i) => pedido(i, i, [["X-Tudo", 1, 30, 1], ["Coca-Cola", 2, 7, 2]]));
  const tela = (props) => <Produtos produtos={produtos} orders={orders} setores={[{ id: 1, nome: "Cozinha", ativo: true, impressoraId: 5 }]} impressoras={[{ id: 5, nome: "Chapa", ativo: true }]} {...props} />;

  it("separa o que está acabando, com margem baixa e pausado", async () => {
    await abrir(tela());
    expect(numeros()).toEqual(["No cardápio 2", "Estoque acabando 1", "Margem baixa 1", "Sem foto 0", "Pausados 1"]);
    expect(el.querySelector(".op-alerta").textContent).toContain("Coca-Cola");
    await clicar(faixa("Pausados"));
    expect(el.querySelector("tbody").textContent).toContain("Pudim");
  });
  it("o ajuste grava só o campo que mudou e recusa preço zerado", async () => {
    const ajustar = vi.fn(async () => true);
    await abrir(tela({ ajustar }));
    await clicar(botao("Ajustar estoque"));
    expect(botao("Salvar").disabled).toBe(true);
    await mudar(campo("Estoque"), "40");
    await clicar(botao("Salvar"));
    expect(ajustar).toHaveBeenCalledWith(2, { estoque: 40 });
    expect(el.textContent).toContain("Coca-Cola atualizado.");
    await clicar(botao("X-Tudo"));
    expect(campo("Impressora").options[0].textContent).toBe("Seguir o setor (Chapa)");
    await mudar(campo("Preço de venda"), "0");
    await clicar(botao("Salvar"));
    expect(ajustar).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain("maior que zero");
  });
  it("venda cancelada não conta e a margem usa o preço promocional", () => {
    const v = vendasPorProduto([pedido(1, 1, [["X-Tudo", 2, 30, 1]]), pedido(2, 1, [["X-Tudo", 9, 30, 1]], { status: "cancelled" })]);
    const x = montarProduto({ ...produtos[0], precoPromocional: 24 }, v);
    expect([x.vendidos, x.vendeu, x.preco, x.margem]).toEqual([2, 60, 24, 50]);
  });
  it("gravar: só as colunas mudadas vão ao banco; sem permissão ou com erro nada muda na tela", async () => {
    const servicos = { atualizarProduto: vi.fn(async () => {}) }, setProducts = vi.fn(), notify = vi.fn();
    const ctx = { canAccess: () => true, currentUser: {}, notify, auditar: vi.fn(), dbReady: true, products: produtos, setProducts, servicos };
    expect(await criarAcoesProdutos(ctx).ajustarProduto(2, { price: 8, impressoraId: null })).toBe(true);
    expect(servicos.atualizarProduto).toHaveBeenCalledWith(2, { preco: 8, impressora_id: null });
    expect(setProducts.mock.calls[0][0](produtos)[1]).toMatchObject({ price: 8, estoque: 3 });
    servicos.atualizarProduto.mockRejectedValueOnce(new Error("rede"));
    expect(await criarAcoesProdutos(ctx).ajustarProduto(2, { price: 9 })).toBe(false);
    expect(await criarAcoesProdutos({ ...ctx, canAccess: () => false }).ajustarProduto(2, { price: 9 })).toBe(false);
    expect(setProducts).toHaveBeenCalledTimes(1);
  });
});

describe("Categorias", () => {
  const props = { categoriasDb: [{ id: 1, nome: "Lanches", active: true, setorId: 1, impressoraId: 5 }, { id: 2, nome: "Bebidas", active: true }, { id: 3, nome: "Vazia", active: false }], produtos: [{ id: 1, name: "X-Tudo", categoriaId: 1, price: 30, active: true }, { id: 2, name: "Suco", category: "Bebidas", price: 8, active: true }], setores: [{ id: 1, nome: "Cozinha", ativo: true }], impressoras: [{ id: 5, nome: "Chapa", ativo: true }] };
  it("conta os produtos, não exclui categoria com produto e exclui a vazia", async () => {
    const removerCategoria = vi.fn();
    await abrir(<Categorias {...props} removerCategoria={removerCategoria} />);
    expect(numeros()).toEqual(["Categorias 3", "Sem setor 1", "Inativas 1"]);
    expect(linhas()[1]).toContain("LanchesAtiva1 produtoSetor Cozinha, impressora Chapa");
    await clicar(botao("Excluir Bebidas"));
    expect(el.textContent).toContain("Bebidas tem 1 produto.");
    await clicar(botao("Excluir Vazia"));
    await clicar([...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent === "Excluir"));
    expect(removerCategoria.mock.calls).toEqual([[3]]);
  });
  it("a impressora é obrigatória; criar e editar gravam nome, setor e impressora", async () => {
    const addCategoria = vi.fn(async () => true), editarCategoriaCampos = vi.fn(async () => true);
    await abrir(<Categorias {...props} addCategoria={addCategoria} editarCategoriaCampos={editarCategoriaCampos} />);
    await clicar(botao("Nova categoria"));
    await mudar(campo("Nome da categoria"), "Porções");
    await clicar(botao("Salvar categoria"));
    expect(el.textContent).toContain("Escolha a impressora da categoria.");
    await mudar(campo("Impressora"), "5");
    await clicar(botao("Salvar categoria"));
    expect(addCategoria).toHaveBeenCalledWith("Porções", { setorId: "", impressoraId: 5 });
    await clicar(botao("Editar Lanches"));
    await mudar(campo("Setor"), "");
    await clicar(botao("Salvar categoria"));
    expect(editarCategoriaCampos).toHaveBeenCalledWith(1, { nome: "Lanches", setorId: "", impressoraId: 5 });
  });
});

describe("Promoções", () => {
  const promocoes = [{ id: 1, nome: "Sempre", tipo: "percentual", descontoPercent: 10, ativo: true, mostrarCardapio: true }, { id: 2, nome: "Passada", tipo: "combo", descontoValor: 40, ativo: true, dataInicio: "2020-01-01", dataFim: "2020-01-02" }, { id: 3, nome: "Parada", tipo: "percentual", descontoPercent: 5, ativo: false }];
  it("separa valendo, agendada e parada, e pausa pela linha", async () => {
    const togglePromocao = vi.fn();
    await abrir(<Promocoes promocoes={promocoes} togglePromocao={togglePromocao} />);
    expect(numeros()).toEqual(["No calendário 1", "Valendo agora 1", "Agendadas 0", "Paradas 2"]);
    await clicar(botao("Pausar Sempre"));
    expect(togglePromocao).toHaveBeenCalledWith(1);
    await clicar(faixa("Paradas"));
    expect(linhas().find((l) => l.startsWith("Passada"))).toContain("Encerrada");
  });
  it("cria com produtos, dias e onde aparece", async () => {
    const addPromocao = vi.fn(async () => true);
    await abrir(<Promocoes promocoes={[]} produtos={[{ id: 7, name: "X-Tudo" }]} addPromocao={addPromocao} />);
    await clicar(botao("Nova promoção"));
    await clicar(botao("Salvar promoção"));
    expect(el.textContent).toContain("Informe o nome da promoção.");
    await mudar(campo("Nome"), "Terça"); await mudar(campo("Desconto (%)"), "12,5"); await mudar(campo("Produtos"), "7");
    await clicar([...el.querySelectorAll("button")].find((b) => /^Ter/.test(b.textContent)));
    await clicar(botao("Tablet"));
    await clicar(botao("Salvar promoção"));
    expect(addPromocao.mock.calls[0][0]).toMatchObject({ nome: "Terça", tipo: "percentual", descontoPercent: "12.5", produtoIds: [7], diasSemana: [2], mostrarCardapio: true, mostrarTablet: false, ativo: true });
  });
  it("datas e horas: o que trava e o que passa", () => {
    const f = { nome: "A", tipo: "percentual", descontoPercent: "10" };
    expect(erroDaPromocao({ ...f, descontoPercent: "101" }, null, "2026-12-10", "12:00")).toContain("entre 1% e 100%");
    expect(erroDaPromocao({ ...f, dataInicio: "2026-12-01" }, null, "2026-12-10", "12:00")).toContain("antes de hoje");
    expect(erroDaPromocao({ ...f, dataInicio: "2026-12-01" }, { dataInicio: "2026-12-01" }, "2026-12-10", "12:00")).toBe("");
    expect(erroDaPromocao({ ...f, dataInicio: "2026-12-12", dataFim: "2026-12-11" }, null, "2026-12-10", "12:00")).toContain("antes do início");
    expect(situacaoDaPromocao({ ativo: true, dataFim: "2020-01-01" }, new Date())).toBe("fim");
  });
});

describe("Cupons", () => {
  const cupons = [
    { id: 1, codigo: "PRIME10", tipo: "percentual", valor: 10, minimoCompra: 50, quantidadeTotal: 100, quantidadeUsada: 30, horaInicio: "10:00", horaFim: "22:00", canal: "interno", ativo: true }, { id: 2, codigo: "FIXO5", tipo: "valor", valor: 5, quantidadeTotal: 10, quantidadeUsada: 10, canal: "externo", ativo: true },
    { id: 3, codigo: "LIVRE", tipo: "valor", valor: 2.5, quantidadeTotal: null, quantidadeUsada: 4, ativo: false }, { id: 4, codigo: "VELHO", tipo: "valor", valor: 5, fimEm: "2020-12-31T23:59:59", ativo: true },
  ];
  it("mostra uso, validade e situação", async () => {
    await abrir(<Cupons cupons={cupons} />);
    expect(numeros()).toEqual(["Cupons 4", "Ativos 1", "Acabaram 2", "Desligados 1"]);
    expect(linhas()[0]).toContain("PRIME10Ativo10% de desconto em pedidos a partir de R$ 50,0030 de 100 usos. Sem vencimento. Das 10:00 às 22:00. Só na loja");
    expect(linhas()[1]).toContain("Esgotado"); expect(linhas()[2]).toContain("4 usos, sem limite"); expect(linhas()[3]).toContain("Vencido");
  });
  it("valida, grava com as datas do dia inteiro e mostra o erro do servidor", async () => {
    const addCupom = vi.fn().mockResolvedValueOnce({ ok: false, erro: "Código repetido" }).mockResolvedValueOnce({ ok: true });
    await abrir(<Cupons cupons={cupons} addCupom={addCupom} />);
    await clicar(botao("Novo cupom"));
    await mudar(campo("Código"), "vo lta"); expect(campo("Código").value).toBe("VOLTA");
    await mudar(campo("Desconto (%)"), "120"); await clicar(botao("Salvar cupom"));
    expect(el.textContent).toContain("não pode passar de 100%"); expect(addCupom).not.toHaveBeenCalled();
    await mudar(campo("Desconto (%)"), "15"); await mudar(campo("Vale de"), "2026-12-01"); await mudar(campo("Vale até"), "2026-12-31"); await mudar(campo("Limite de usos"), "50");
    await clicar(botao("Salvar cupom"));
    expect(addCupom.mock.calls[0][0]).toMatchObject({ codigo: "VOLTA", tipo: "percentual", valor: "15", quantidadeTotal: "50", inicioEm: "2026-12-01T00:00:00", fimEm: "2026-12-31T23:59:59", canal: "ambos", ativo: true });
    expect(el.textContent).toContain("Código repetido");
    await clicar(botao("Salvar cupom"));
    expect(el.textContent).toContain("VOLTA criado.");
  });
  it("ligar, desligar e excluir; a recusa aparece na janela", async () => {
    const toggleCupom = vi.fn(), removerCupom = vi.fn().mockResolvedValueOnce({ ok: false, erro: "Cupom em uso" }).mockResolvedValueOnce({ ok: true });
    await abrir(<Cupons cupons={cupons} toggleCupom={toggleCupom} removerCupom={removerCupom} />);
    await clicar(botao("Ligar LIVRE")); expect(toggleCupom).toHaveBeenCalledWith(3);
    await clicar(botao("Excluir PRIME10"));
    const confirmar = () => [...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent === "Excluir");
    await clicar(confirmar()); expect(document.querySelector("[role=alertdialog]").textContent).toContain("Cupom em uso");
    await clicar(confirmar()); expect(document.querySelector("[role=alertdialog]")).toBeNull();
  });
});

describe("Cardápio QR", () => {
  it("conta, filtra e grava a chave e o setor", async () => {
    const salvar = vi.fn();
    await abrir(<CardapioQr products={[{ id: 1, name: "Suco", category: "Bebidas", price: 8, setorId: 2 }, { id: 2, name: "Burger", price: 30, visivelQr: false }]} setores={[{ id: 2, nome: "Bar" }]} salvarProdutoQr={salvar} />);
    expect(numeros()).toEqual(["No QR Code 1", "Fora do QR Code 1", "Sem setor próprio 1"]);
    await clicar(botao("Mostrar Suco no QR Code")); expect(salvar).toHaveBeenLastCalledWith(1, { visivelQr: false });
    await clicar(faixa("Fora do QR Code")); expect(linhas()).toHaveLength(1);
    await mudar(el.querySelector('[aria-label="Setor de Burger"]'), "2"); expect(salvar).toHaveBeenLastCalledWith(2, { setorId: 2 });
  });
});

describe("Clientes", () => {
  const agora = new Date("2026-12-31T20:00:00Z").getTime(), em = (d) => new Date(agora - d * 864e5).toISOString();
  const cli = (id, nome) => ({ id, nome, telefone: `1899999000${id}` });
  const compra = (id, tel, d, total, extra) => ({ id, numero: id, clienteTelefone: `1899999000${tel}`, status: "delivered", createdAtISO: em(d), items: [{ name: "X-Tudo", quantity: 1, price: total }], ...extra });
  const clientes = [cli(1, "Ana"), cli(2, "Bia"), cli(3, "Caio"), cli(4, "Davi"), cli(5, "Eva")];
  const orders = [compra(1, 1, 1, 150), compra(2, 1, 5, 60), compra(3, 2, 45, 80), compra(4, 2, 60, 80), compra(5, 3, 2, 30), compra(6, 4, 20, 40), compra(7, 4, 24, 40), compra(8, 4, 3, 500, { status: "cancelled" })];
  it("fiel, sumido, demorando, novo e quem nunca comprou", () => {
    vi.useFakeTimers({ now: agora });
    const lista = montarClientes({ clientes, orders, transacoes: [{ clienteId: 1, pontos: 50 }, { clienteId: 1, pontos: -20 }], agora });
    vi.useRealTimers();
    expect(Object.fromEntries(lista.map((c) => [c.nome, c.grupo]))).toEqual({ Ana: "fiel", Bia: "sumiu", Caio: "novo", Davi: "risco", Eva: "nunca" });
    expect(lista[0]).toMatchObject({ nome: "Ana", gasto: 210, quantos: 2, intervalo: 4, pontos: 30, costuma: "X-Tudo" });
    expect(resumoDosClientes(lista)).toMatchObject({ compraram: 3, voltaram: 2, gasto: 320 });
  });
  it("abre a ficha, troca pontos por recompensa e muda as regras", async () => {
    const lancarPontos = vi.fn(), salvarConfigCrm = vi.fn(async () => true);
    await abrir(<Clientes clientes={[cli(1, "Ana")]} orders={[{ ...compra(1, 1, 0, 150), createdAtISO: ha(1) }]} fidTransacoes={[{ clienteId: 1, pontos: 120 }]} fidRecompensas={[{ id: 9, nome: "Batata", pontosNecessarios: 100 }, { id: 10, nome: "Combo", pontosNecessarios: 300 }]} lancarPontos={lancarPontos} salvarConfigCrm={salvarConfigCrm} />);
    await clicar(botao("Ana"));
    const trocar = [...el.querySelectorAll("button")].filter((b) => b.textContent === "Trocar");
    expect(trocar.map((b) => b.disabled)).toEqual([false, true]);
    await clicar(trocar[0]); expect(lancarPontos).toHaveBeenCalledWith(1, -100, "redeem", "Resgate: Batata", 9);
    await mudar(el.querySelector('[aria-label="Quantidade de pontos"]'), "500"); expect(botao("Usar").disabled).toBe(true);
    await clicar(botao("Dar")); expect(lancarPontos).toHaveBeenLastCalledWith(1, 500, "adjust", "Ajuste manual", undefined);
    await clicar(botao("Mudar as regras")); await mudar(campo("Sumiu depois de quantos dias sem comprar"), "45"); await clicar(botao("Salvar regras"));
    expect(salvarConfigCrm).toHaveBeenCalledWith({ vipPedidos: 5, vipValor: 200, inatividadeDias: 45 });
  });
});

describe("Fidelidade", () => {
  const regra = { id: 1, valorPorPonto: 2, pontosPorReal: 100, ativo: true, temValidade: true, validadeDias: 180 };
  it("salva a regra, desliga o programa e cuida das recompensas", async () => {
    const api = { salvarRegra: vi.fn(), editarRecompensa: vi.fn(), addRecompensa: vi.fn(), removerRecompensa: vi.fn() };
    await abrir(<Fidelidade api={api} regra={regra} recompensas={[{ id: 5, nome: "Sobremesa", pontosNecessarios: 100, ativo: true }]} />);
    await clicar(botao("Salvar regra")); expect(api.salvarRegra).toHaveBeenLastCalledWith({ valorPorPonto: 2, pontosPorReal: 100, ativo: true, validadeDias: "180" });
    await clicar(botao("Programa ligado")); expect(api.salvarRegra).toHaveBeenLastCalledWith(expect.objectContaining({ ativo: false }));
    await clicar(botao("Pausar Sobremesa")); expect(api.editarRecompensa).toHaveBeenCalledWith(5, { ativo: false });
    await clicar(botao("Nova recompensa")); await mudar(campo("O que o cliente ganha"), "Suco"); await clicar(botao("Salvar recompensa"));
    expect(el.textContent).toContain("Informe quantos pontos custa."); expect(api.addRecompensa).not.toHaveBeenCalled();
    await mudar(campo("Quantos pontos"), "80"); await clicar(botao("Salvar recompensa"));
    expect(api.addRecompensa).toHaveBeenCalledWith({ nome: "Suco", descricao: "", pontosNecessarios: 80 });
  });
  it("valor quebrado por ponto continua o mesmo ao salvar", async () => {
    const salvarRegra = vi.fn();
    await abrir(<Fidelidade api={{ salvarRegra }} regra={{ ...regra, valorPorPonto: 1.5, temValidade: false }} />);
    await clicar(botao("Salvar regra")); expect(salvarRegra).toHaveBeenCalledWith({ valorPorPonto: 1.5, pontosPorReal: 100, ativo: true });
  });
  it("a tela passa o código da recompensa ao banco", () => expect(readFileSync("src/pages/admin/gestao/Clientes.jsx", "utf8")).toContain("`Resgate: ${r.nome}`, r.id)"));
});

describe("Cardápio Externo", () => {
  const loja = { id: 9, nome: "Casa", prefixo: "HAM", modoUso: "ambos", configExterno: { areaAtendimento: "Centro, Vila Nova", taxaEntrega: 6 } };
  it("telefone só com números; grava as regiões na lista e no texto antigo", async () => {
    const salvar = vi.fn(async () => true);
    await abrir(<CardapioExterno lojaInfo={loja} salvarConfigExterno={salvar} />);
    await clicar(faixa("Entrega"));
    await mudar(campo("Telefone da loja"), "(18) 99999-0001 Dona D ramal 77"); expect(campo("Telefone da loja").value).toBe("(18) 99999-0001");
    await clicar(botao("Tirar Centro")); await mudar(campo("Bairros ou regiões atendidas"), "Jardim"); await clicar(botao("Adicionar"));
    await clicar(botao("Salvar"));
    expect(salvar).toHaveBeenCalledWith(9, expect.objectContaining({ telefoneLoja: "18999990001", areasAtendimento: ["Vila Nova", "Jardim"], areaAtendimento: "Vila Nova, Jardim", taxaEntrega: "6,00" }));
    expect(el.textContent).toContain("Cardápio externo atualizado.");
  });
  it("se o banco recusar, avisa; modo interno desliga o link", async () => {
    await abrir(<CardapioExterno lojaInfo={loja} salvarConfigExterno={async () => false} />);
    await clicar(faixa("Pedido")); await clicar(botao("Entrega")); await clicar(botao("Salvar")); expect(el.textContent).toContain("Não foi possível salvar.");
    act(() => raiz.unmount()); el.remove();
    await abrir(<CardapioExterno lojaInfo={{ ...loja, modoUso: "interno" }} />);
    expect(el.textContent).toContain("O cardápio externo está desligado"); expect(el.querySelector('input[aria-label="Link do cardápio"]')).toBeNull();
  });
  it("imprime o QR só das mesas ativas", async () => {
    await abrir(<CardapioExterno lojaInfo={loja} mesas={[{ id: 31, numero: 2, ativo: true }, { id: 30, numero: 1 }, { id: 32, numero: 3, ativo: false }]} />);
    await clicar(faixa("Mesas")); await clicar(botao("Escolher todas")); await clicar(botao("Imprimir 2 mesas"));
    expect(imprimirQrDasMesas.mock.calls[0][0]).toMatchObject({ mesas: [1, 2], nomeLoja: "Casa" });
  });
});

describe("Entregadores", () => {
  const equipe = [{ id: 1, lojaId: 9, nome: "Diego", telefone: "", ativo: true, usuarioId: 7 }, { id: 2, lojaId: 9, nome: "Paulo", telefone: "", ativo: true, usuarioId: null }, { id: 3, lojaId: 9, nome: "Marcos", ativo: false }];
  const orders = [pedido("P-1", 0, [["X-Tudo", 1, 30]], { numero: 1, customer: "Ana", status: "ready", entregadorId: 1, entregadorNome: "Diego", saiuEntregaEmISO: ha(0, 0.9) }), pedido("P-2", 2, [["X-Tudo", 1, 30]], { numero: 2, customer: "Bia", entregadorId: 1, entregadorNome: "Diego", saiuEntregaEmISO: ha(2, 0.5), entregueClienteEmISO: ha(2, 0.1) })];
  const usuarios = [{ id: 7, name: "Diego", email: "d@x", lojaId: 9, active: true, accessIds: ["op_entregas", "cashier"] }, { id: 8, name: "Novo", email: "n@x", lojaId: 9, active: true, accessIds: [] }, { id: 9, name: "Outra loja", email: "o@x", lojaId: 10, active: true }];
  beforeEach(() => entregas.listarEntregadores.mockResolvedValue(equipe));
  it("na rua, livres, equipe e desempenho", async () => {
    await abrir(<Entregadores lojaInfo={{ id: 9 }} orders={orders} />);
    expect(numeros()).toEqual(["Na rua agora 1", "Livres 1", "Equipe 2", "Desempenho 2"]);
    expect(linhas()[0]).toContain("Ana, pedido 1Diego"); expect(el.querySelector(".op-lado").className).toContain("dp-ruim");
    await clicar(botao("Ver itens do pedido 1")); expect(el.textContent).toContain("1 X-Tudo");
    await clicar(faixa("Livres")); expect(linhas()).toHaveLength(1); expect(linhas()[0]).toContain("Paulo");
    await clicar(faixa("Desempenho")); expect(el.querySelector("tbody").textContent).toContain("Diego21");
  });
  it("trocar o usuário do aplicativo muda a ligação e os acessos dos dois", async () => {
    entregas.salvarEntregador.mockResolvedValue({ id: 1 }); entregas.vincularUsuarioEntregador.mockResolvedValue();
    const definirAcessos = vi.fn(async () => {});
    await abrir(<Entregadores lojaInfo={{ id: 9 }} orders={orders} usuarios={usuarios} definirAcessos={definirAcessos} />);
    await clicar(faixa("Equipe")); await clicar(botao("Editar Diego"));
    expect([...campo("Usuário do aplicativo").options].map((o) => o.value)).toEqual(["", "7", "8"]);
    await mudar(campo("Usuário do aplicativo"), "8"); await clicar(botao("Salvar entregador"));
    expect(entregas.salvarEntregador).toHaveBeenCalledWith({ id: 1, lojaId: 9, nome: "Diego", telefone: "", ativo: true });
    expect(entregas.vincularUsuarioEntregador).toHaveBeenCalledWith(1, 8);
    expect(definirAcessos.mock.calls).toEqual([[7, ["cashier"]], [8, ["op_entregas"]]]);
  });
});

describe("iFood", () => {
  const p = (id, status, extra) => ({ id, numero_ifood: String(id), status, cliente: "Ana", total: 50, criado_em: ha(0, 0.1), tipo: "DELIVERY", entregue_por: "MERCHANT", pagamento_tipo: "online", itens: [{ quantity: 1, name: "X-Tudo" }], ...extra });
  const painel = { ok: true, podeConfigurar: true, podeReceber: true, credenciaisNoServidor: true, config: { merchantId: "m", ativo: true, confirmado: true }, pedidos: [p(1, "novo", { confirmar_ate: ha(0, -0.1), itens: [{ quantity: 2, name: "Suco", semVinculo: true }] }), p(2, "preparando", { pedido_id: 22 }), p(3, "pronto"), p(4, "cancelado", { estorno_pendente: true })] };
  const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), order: () => ({ limit: async () => ({ data: [] }) }) }) }) }), rpc: async () => ({ data: null }) };
  beforeEach(() => ifood.chamarIfood.mockImplementation(async (_s, acao) => (acao === "painel" ? painel : acao === "motivos" ? { ok: true, motivos: [{ codigo: "501", descricao: "Sem item" }] } : { ok: true })));
  const acoes = () => ifood.chamarIfood.mock.calls.filter((c) => c[1] !== "painel").map((c) => [c[1], c[3]]);
  it("cada situação mostra a ação certa e chama o servidor", async () => {
    const onMarcarPronto = vi.fn();
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
    await abrir(<Ifood supabase={supabase} lojaInfo={{ id: 9 }} produtos={[{ id: 5, name: "Suco natural" }]} onMarcarPronto={onMarcarPronto} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    vi.useRealTimers();
    expect(numeros()).toEqual(["Em andamento 3", "Esperando aceite 1", "Na cozinha 1", "Prontos 1", "Finalizados 1"]);
    expect(el.textContent).toContain("Conectado");
    await clicar(botao("Aceitar pedido 1")); await mudar(el.querySelector('[aria-label="Ligar Suco a um produto"]'), "5");
    await clicar(botao("Pedido 2 ficou pronto")); expect(onMarcarPronto).toHaveBeenCalledWith(22);
    await clicar(botao("Recusar pedido 1"));
    expect(acoes()).toEqual([["aceitar", { id: 1 }], ["vincular", { id: 1, indice: 0, produtoId: 5 }], ["motivos", { id: 1 }]]);
    expect(botao("Saiu para entrega: pedido 3").disabled).toBe(false);
    await clicar(faixa("Finalizados")); expect(el.textContent).toContain("Faça o estorno em Vendas"); await clicar(botao("Já estornei"));
    expect(acoes().at(-1)).toEqual(["estorno_resolvido", { id: 4 }]);
  });
});
