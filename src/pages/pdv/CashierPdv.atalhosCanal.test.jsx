// @vitest-environment jsdom
// Alt+M/D/C/A/L (seção 6) — achado testando um por um em homologação: ficaram
// "mortos" depois que a central de atendimento virou lista única
// (PdvListaUnica.jsx), porque o filtro passou a ser estado interno do
// componente e os atalhos só gravavam num `canal` vestigial sem leitor.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// Fechamento de Caixa (F12) completo até encerrar — só o PIN de supervisor é mockado
// (não é objetivo deste teste validar o PIN em si, só o fluxo de encerrar).
const pinSupervisorMock = vi.fn();
vi.mock("../../lib/supervisorPdv", () => ({ verificarPinSupervisor: (...a) => pinSupervisorMock(...a) }));

// Ctrl+G (abrir gaveta) manda o pulso ESC/POS pelo QZ Tray — mock mínimo do pacote,
// igual ao de qzTray.test.js, só pra confirmar que a chamada sai com os dados certos.
const qz = { ativo: false, falhaConexao: false, printMock: vi.fn(), findMock: vi.fn() };
vi.mock("qz-tray", () => ({
  default: {
    websocket: { isActive: () => qz.ativo, connect: async () => { if (qz.falhaConexao) throw new Error("ECONNREFUSED"); qz.ativo = true; } },
    configs: { create: (printer) => ({ printer }) },
    print: (...a) => qz.printMock(...a),
    printers: { find: (...a) => qz.findMock(...a) },
    security: { setCertificatePromise() {}, setSignaturePromise() {}, setSignatureAlgorithm() {} },
  },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const AGORA = new Date().toISOString();
const ORDERS = [
  { id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 1, name: "Burger", price: 50, quantity: 1 }, { productId: 3, name: "Batata frita", price: 15, quantity: 1 }] },
  { id: "P2", lojaId: 9, table: "Externo", command: "D-1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, customer: "Marco", items: [{ productId: 2, name: "Pizza", price: 40, quantity: 1 }] },
];

async function montar({ notify, fetchMovimentosCaixa, editarItensPedido, impressoras, formasPagamento, fecharCaixa, orders, transferirMesaPedidos, auditar , registrarMovimentoCaixa } = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={orders || ORDERS} transferirMesaPedidos={transferirMesaPedidos} auditar={auditar} formasPagamento={formasPagamento || []} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1, valorAbertura: 500 }}
    fetchMovimentosCaixa={fetchMovimentosCaixa || (async () => [])} editarItensPedido={editarItensPedido}
    impressoras={impressoras} registrarMovimentoCaixa={registrarMovimentoCaixa} notify={notify} fecharCaixa={fecharCaixa} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const tecla = async (key, extra = {}) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra })); });
const abaSelecionada = (id) => q(`lista-filtro-${id}`)?.getAttribute("aria-selected") === "true";

describe("PDV: Alt+M/D/C/A/L trocam o filtro de verdade (achado testando em homologação)", () => {
  it("Alt+D filtra só Delivery; Alt+M volta pra Mesas", async () => {
    await montar();
    await tecla("d", { altKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(abaSelecionada("delivery")).toBe(true);
    expect(el.querySelectorAll('[data-testid="lista-unica-card"]').length).toBe(1);

    await tecla("m", { altKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(abaSelecionada("mesa")).toBe(true);
    // Filtro Mesas: a conta aparece como ficha na grade do salão (card só nos demais filtros).
    expect(el.querySelectorAll('[data-testid="lista-unica-mesa"], [data-testid="lista-unica-card"]').length).toBeGreaterThanOrEqual(1);
  });

  it("Alt+A volta pra Todos (não existe mais aba \"Em aberto\" separada)", async () => {
    await montar();
    await tecla("d", { altKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await tecla("a", { altKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(abaSelecionada("todos")).toBe(true);
    expect(el.querySelectorAll('[data-testid="lista-unica-card"]').length).toBe(2);
  });

  it("Alt+L foca a busca (não existe mais aba \"Clientes\" separada)", async () => {
    await montar();
    await tecla("l", { altKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.activeElement).toBe(el.querySelector("#pdv-busca-global"));
  });

  // Achado testando a paleta Ctrl+K: "Voltar às mesas" (código 52) chamava o
  // mesmo `trocarCanal` vestigial do Alt+M — corrigido pro mesmo caminho (ref).
  it("Ctrl+K → código 52 \"Voltar às mesas\" troca o filtro de verdade", async () => {
    await montar();
    await tecla("d", { altKey: true }); // sai de Mesas primeiro, pra garantir que o 52 muda algo
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(abaSelecionada("delivery")).toBe(true);

    await tecla("k", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const entrada = q("paleta-entrada");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(entrada, "52");
      entrada.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    // Enter é tratado no onKeyDown do próprio campo (React) — precisa bolhar
    // dali, não de window, senão nunca chega no handler (mesmo padrão já visto
    // nos modais que tratam Esc no próprio onKeyDown, ex.: PdvDesconto).
    await act(async () => { entrada.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(abaSelecionada("mesa")).toBe(true);
  });

  // Ctrl+J abre o mesmo modal do botão "Juntar mesas" — ou avisa por que não dá
  // (aqui só existe a Mesa 01 ocupada, então não há outra para trazer).
  it("Ctrl+J sem outra mesa ocupada avisa em vez de abrir o modal", async () => {
    const notify = vi.fn();
    await montar({ notify });
    const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
    await act(async () => { mesa.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    await tecla("j", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("outras mesas ocupadas"));
    expect(q("juntar-continuar")).toBeFalsy();
  });

  it("Juntar mesas: Ctrl+J abre o modal, soma o resumo e confirma trazendo a Mesa 02 para a Mesa 01", async () => {
    const orders = [
      ...ORDERS,
      { id: "P3", lojaId: 9, table: "Mesa 02", command: "C-P3", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 4, name: "Suco", price: 20, quantity: 1 }] },
    ];
    const notify = vi.fn();
    const auditar = vi.fn();
    const transferirMesaPedidos = vi.fn(async () => true);
    await montar({ notify, orders, transferirMesaPedidos, auditar });
    const mesa1 = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
    await act(async () => { mesa1.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    await tecla("j", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(q("juntar-continuar")).toBeTruthy();
    expect(q("juntar-continuar").disabled).toBe(true);

    const opcao = [...document.querySelectorAll("[role=dialog] button")].find((b) => (b.getAttribute("aria-label") || "").startsWith("Mesa 02"));
    await act(async () => { opcao.click(); });
    expect(q("juntar-resumo").textContent).toContain("1 mesa");
    expect(q("juntar-continuar").disabled).toBe(false);

    await act(async () => { q("juntar-continuar").click(); });
    await act(async () => { q("juntar-confirmar").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(transferirMesaPedidos).toHaveBeenCalledWith(["P3"], "Mesa 01", { silencioso: true });
    expect(auditar).toHaveBeenCalledWith("juntar_mesas", "pedido", "P3", expect.objectContaining({ destino: "Mesa 01", origens: ["Mesa 02"] }));
    expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("juntada"));
  });

  // Achado testando Ctrl+O em homologação: o atalho não fazia NADA — o PDV nunca
  // teve observação por item editável, só a nota geral da conta/mesa. Por decisão
  // do usuário, Ctrl+O abre essa nota (modal "Observações") em vez de ficar morto.
  it("Ctrl+O com uma conta selecionada abre o modal de observações da conta", async () => {
    await montar();
    const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
    await act(async () => { mesa.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    await tecla("o", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(document.body.textContent).toMatch(/Observações internas/);
  });

  // Achado testando F11 em homologação: o atalho só mostrava "ainda não está
  // disponível nesta etapa" — agora abre a tela de sangria de verdade, com o
  // dinheiro na gaveta calculado a partir dos movimentos reais do caixa.
  it("F11 com caixa aberto abre a tela de sangria com o dinheiro na gaveta certo", async () => {
    const fetchMovimentosCaixa = async () => [{ tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 01" }];
    await montar({ fetchMovimentosCaixa });

    await tecla("F11");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(q("modal-sangria")).toBeTruthy();
    // valorAbertura 500 + venda em dinheiro 100 = 600 (R$ com espaço não separável no formatCurrency)
    expect(el.textContent).toMatch(/R\$\s*600,00/);
  });

  it("sangria autorizada leva o PIN junto para o servidor conferir", async () => {
    const registrarMovimentoCaixa = vi.fn(async () => false);
    pinSupervisorMock.mockResolvedValue({ ok: true, usuario: { id: 9, nome: "Paulo Lima" } });
    await montar({ registrarMovimentoCaixa });
    await tecla("F11");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await digitar2(q("sangria-valor"), "100,00");
    await act(async () => { q("sangria-confirmar").click(); });
    await digitar2(el.querySelector('input[type="password"]'), "123456");
    await act(async () => {
      [...el.querySelectorAll("button")].find((b) => b.textContent === "Autorizar").click();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(registrarMovimentoCaixa).toHaveBeenCalledWith("sangria", 100, "Recolhimento para o cofre", "123456");
  });

  // Achado testando o Del em homologação: nunca existiu seleção de item por teclado —
  // o hint do rodapé ("↑↓ seleciona o item · +/− altera quantidade · Del cancela o item")
  // descrevia um recurso que nunca foi construído. Por decisão do usuário, implementei de
  // verdade: ↑↓ realça uma linha, Del abre a MESMA confirmação (com PIN) que o botão já usa.
  it("↓ realça um item e Del abre a confirmação de exclusão dele", async () => {
    await montar();
    const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
    await act(async () => { mesa.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    await tecla("ArrowDown");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(q("linha-item-foco")).toBeTruthy();
    expect(q("linha-item-foco").textContent).toContain("Burger");

    await tecla("Delete");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toMatch(/Excluir produto\?/);
  });

  it("+ aumenta a quantidade do item em foco", async () => {
    const editarItensPedido = vi.fn(async () => true);
    await montar({ editarItensPedido });
    const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
    await act(async () => { mesa.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    await tecla("ArrowDown");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await tecla("+");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(editarItensPedido).toHaveBeenCalledWith("P1", [expect.objectContaining({ quantity: 2 }), expect.objectContaining({ name: "Batata frita" })]);
  });

  // Achado testando o Ctrl+G em homologação: o atalho não fazia NADA — o projeto nunca teve
  // nenhum jeito de abrir a gaveta (nem botão, nem comando). Por decisão do usuário,
  // implementado de verdade via QZ Tray (pulso ESC/POS pra impressora de comprovante).
  it("Ctrl+G sem impressora de comprovante configurada avisa claramente", async () => {
    const notify = vi.fn();
    await montar({ notify, impressoras: [] });

    await tecla("g", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("Nenhuma impressora de comprovante"));
  });

  // Ctrl+G agora manda o pulso pelo ACBrMonitor (emulador de impressora não fiscal, pedido do
  // usuário 06/12/2026) em vez de um comando ESC/POS cru direto na impressora do Windows.
  it("Ctrl+G com impressora de comprovante configurada manda o pulso de abrir a gaveta (via ACBrMonitor)", async () => {
    const notify = vi.fn();
    qz.ativo = false;
    qz.printMock.mockReset();
    qz.printMock.mockResolvedValue(undefined);
    await montar({ notify, impressoras: [{ ativo: true, imprimeComprovante: true, impressaoAuto: true, destino: "Caixa 01" }] });

    await tecla("g", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    expect(qz.printMock).toHaveBeenCalledTimes(3);
    const [config0] = qz.printMock.mock.calls[0];
    expect(config0.printer).toEqual({ host: "localhost", port: 3434 });
    expect(qz.printMock.mock.calls[0][1][0].data).toBe('ESCPOS.SetPorta("Caixa 01")\r\n.\r\n');
    expect(qz.printMock.mock.calls[1][1][0].data).toBe('ESCPOS.Ativar()\r\n.\r\n');
    expect(qz.printMock.mock.calls[2][1][0].data).toBe('ESCPOS.Imprimir("</abre_gaveta>")\r\n.\r\n');
    expect(notify).toHaveBeenCalledWith("success", "Gaveta aberta.");
  });

  // Achado demonstrando ao vivo em homologação: sem QZ Tray aberto na máquina, o aviso
  // mostrava o código interno cru "QZ_INDISPONIVEL" em vez de uma mensagem amigável.
  it("Ctrl+G sem QZ Tray aberto avisa com mensagem amigável (não o código cru)", async () => {
    const notify = vi.fn();
    qz.ativo = false;
    qz.falhaConexao = true;
    qz.printMock.mockReset();
    qz.findMock.mockReset();
    await montar({ notify, impressoras: [{ ativo: true, imprimeComprovante: true, impressaoAuto: true, destino: "Caixa 01" }] });

    await tecla("g", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    qz.falhaConexao = false;

    expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("QZ Tray não está aberto"));
    expect(notify).not.toHaveBeenCalledWith("error", "QZ_INDISPONIVEL");
  });

  // Fechamento de Caixa (F12) por conferência cega, mockup 05/12/2026 — antes F12 só
  // navegava pro admin genérico (CaixaSessaoAdmin), que já mostrava o esperado em dinheiro
  // na hora; agora, com `fecharCaixa` disponível, abre a tela cega de verdade sem sair do PDV.
  it("F12 com fecharCaixa disponível abre a tela de conferência cega (não navega pra fora)", async () => {
    await montar({ formasPagamento: [{ nome: "Dinheiro" }, { nome: "Pix" }], fecharCaixa: vi.fn() });

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(q("tela-fechamento-caixa")).toBeTruthy();
  });

  it("F12 sem nenhum caixa aberto avisa e não abre a tela", async () => {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    const notify = vi.fn();
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={null}
      fetchMovimentosCaixa={async () => []} notify={notify} fecharCaixa={vi.fn()} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(q("tela-fechamento-caixa")).toBeFalsy();
    expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("Nenhum caixa aberto"));
  });

  // Achado testando um fechamento completo em homologação: o botão "Abrir caixa" (que some
  // tempo usa o MESMO F12/onAbrirFecharCaixa do "Fechar caixa", ver PdvTopoCaixa.jsx) caía
  // direto no aviso "Nenhum caixa aberto." em vez de navegar pro fluxo de abertura.
  it("F12 sem caixa aberto, mas com onAbrirFecharCaixa disponível, navega pro fluxo de abrir (não avisa erro)", async () => {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    const notify = vi.fn();
    const onAbrirFecharCaixa = vi.fn();
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={null}
      fetchMovimentosCaixa={async () => []} notify={notify} fecharCaixa={vi.fn()} onAbrirFecharCaixa={onAbrirFecharCaixa} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(onAbrirFecharCaixa).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalledWith("error", expect.stringContaining("Nenhum caixa aberto"));
  });

  // Achado testando um fechamento completo em homologação: uma conta de comanda (o campo
  // "table" tem o código da comanda, ex. "HAM-466286" — não começa com "Mesa") contava como
  // "mesa aberta" nas pendências, porque a checagem era só `c.mesa` truthy. Corrigido pra
  // reaproveitar a mesma categoriaDaConta da tela Localizar/Mesa (PdvListaUnica.jsx).
  it("conta de comanda (table = código, não \"Mesa N\") conta como comanda aberta, não mesa aberta", async () => {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    const ordersComComanda = [
      { id: "P9", lojaId: 9, table: "HAM-466286", command: "HAM-466286", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 1, name: "Burger", price: 50, quantity: 1 }] },
    ];
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={ordersComComanda} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1, valorAbertura: 500 }}
      fetchMovimentosCaixa={async () => []} fecharCaixa={vi.fn()} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    // O aviso de pendências lista só o que existe: 1 comanda aberta, nenhuma mesa.
    const pendencias = el.querySelector('[data-testid="fechamento-pendencias"]').textContent;
    expect(pendencias).toMatch(/1 comanda\(s\) aberta\(s\)/);
    expect(pendencias).not.toMatch(/mesa\(s\) aberta\(s\)/);
  });

  // Fechamento completo (pedido do usuário, 05/12/2026): informar a única finalizadora,
  // encerrar, confirmar o PIN e abrir a prévia da fita — nunca imprimir direto sem conferir.
  it("fechamento completo até encerrar abre a prévia da fita, com o código de conferência do caixa fechado", async () => {
    const fecharCaixa = vi.fn().mockResolvedValue({ id: 7, codigoConferencia: "FC-0007-01", gravadoNoServidor: true, fechadoEmISO: "2031-03-04T15:12:16Z" });
    pinSupervisorMock.mockResolvedValue({ ok: true, usuario: { id: 9, nome: "Paulo Lima" } });
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 7, valorAbertura: 100, abertoEmISO: new Date().toISOString() }}
      fetchMovimentosCaixa={async () => []} fecharCaixa={fecharCaixa} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await digitar2(q("fechamento-valor"), "100,00");
    await act(async () => { q("fechamento-informar").click(); });
    expect(q("fechamento-encerrar").disabled).toBe(false);

    await act(async () => { q("fechamento-encerrar").click(); });
    const pinInput = el.querySelector('input[type="password"]');
    await digitar2(pinInput, "123456");
    await act(async () => {
      [...el.querySelectorAll("button")].find((b) => b.textContent === "Autorizar").click();
      await new Promise((r) => setTimeout(r, 30));
    });

    // O supervisor (id 9, tab_usuarios) NÃO vai no operador de fechamento: o campo é chave estrangeira de
    // tab_operadores_caixa e o banco recusava (409) quando o id não era de um operador. Sem operador cadastrado = null.
    // O PIN vai por último: o servidor confere de novo ao fechar (migration 393).
    expect(fecharCaixa).toHaveBeenCalledWith(100, 100, 0, null, { Dinheiro: 100 }, null, "123456");
    expect(q("modal-fita-fechamento")).toBeTruthy();
    expect(q("fita-fechamento-iframe").getAttribute("srcdoc")).toContain("FC-0007-01");
    // Fechamento e impressão saem com a hora gravada pelo servidor, não com a do computador.
    const hora = new Date("2031-03-04T15:12:16Z").toLocaleString("pt-BR");
    const fita = q("fita-fechamento-iframe").getAttribute("srcdoc");
    expect(fita).toContain(hora);
    expect(fita).toContain(`Impresso em ${hora}`);
  });

  // Achado testando um fechamento completo em homologação: movimentosCaixa só recarregava na
  // abertura do caixa — uma venda feita durante o turno nunca atualizava esse estado sozinha,
  // então F12 chegava a mostrar "0 vendas" com uma venda real já registrada no banco. F11 (Sangria)
  // e F12 agora recarregam do banco ao abrir, em vez de confiar no que tinha quando o caixa abriu.
  it("F12 recarrega os movimentos do caixa do banco ao abrir (não usa só o que tinha na abertura)", async () => {
    const fetchMovimentosCaixa = vi.fn().mockResolvedValue([]);
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 7, valorAbertura: 100 }}
      fetchMovimentosCaixa={fetchMovimentosCaixa} fecharCaixa={vi.fn()} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const chamadasNaAbertura = fetchMovimentosCaixa.mock.calls.length;
    expect(chamadasNaAbertura).toBeGreaterThan(0);

    await tecla("F12");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(fetchMovimentosCaixa.mock.calls.length).toBeGreaterThan(chamadasNaAbertura);
  });

  it("F11 (Sangria) recarrega os movimentos do caixa do banco ao abrir", async () => {
    const fetchMovimentosCaixa = vi.fn().mockResolvedValue([]);
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[{ nome: "Dinheiro" }]} lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 7, valorAbertura: 100 }}
      fetchMovimentosCaixa={fetchMovimentosCaixa} />));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const chamadasNaAbertura = fetchMovimentosCaixa.mock.calls.length;

    await tecla("F11");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    expect(fetchMovimentosCaixa.mock.calls.length).toBeGreaterThan(chamadasNaAbertura);
  });
});

async function digitar2(input, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
