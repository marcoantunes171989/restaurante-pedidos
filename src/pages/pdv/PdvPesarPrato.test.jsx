// @vitest-environment jsdom
// Fluxo do operador no caixa: comanda aberta → "Pesar prato" → balança (simulada) → Enter lança na conta.
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import PdvVendaCentro from "./PdvVendaCentro";
import PdvPesarPrato from "./PdvPesarPrato";
import { itemDeProduto, orderTotal } from "./pdvHelpers";
import { definirPesoSimulado, salvarConfigBalanca } from "../../lib/balanca/conexaoBalanca";
import { marcarBalancaVazia, marcarPratoLancado } from "../../lib/balanca/pesagemAutomatica";

// Cada teste começa com a balança vazia e sem prato lançado antes.
beforeEach(() => { definirPesoSimulado(0); marcarBalancaVazia(); });

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRODUTOS = [
  { id: 90, name: "Refeição por kg", price: 79.9, active: true, operacao: { vendaPorPeso: true } },
  { id: 91, name: "Refri lata", price: 7, active: true },
];
const SOBREMESA = { id: 92, name: "Sobremesa por kg", price: 59.9, active: true, operacao: { vendaPorPeso: true } };

let raiz; let el;
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); localStorage.clear(); });

const AGORA = new Date("2026-12-07T12:00:00").getTime();
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const porTeste = (id) => el.querySelector(`[data-testid="${id}"]`);

function Caixa({ onTotal, produtos = PRODUTOS }) {
  const [pedido, setPedido] = useState({ id: 501, command: "CHU-0042", items: [itemDeProduto(PRODUTOS[1], 2)] });
  const [aberto, setAberto] = useState(false);
  onTotal(orderTotal(pedido), pedido);
  const conta = { key: "c1", mesa: "Comanda CHU-0042", comandas: ["CHU-0042"], multiPagamento: false };
  return (
    <>
      <PdvVendaCentro conta={conta} pedidos={[pedido]} agora={AGORA} onIncluirProduto={() => {}} onPesar={() => setAberto(true)}
        onAlterarQtd={() => {}} onRemoverItem={() => {}} onJuntarMesas={() => {}} />
      {aberto && (
        <PdvPesarPrato products={produtos} lojaId={1} contaTitulo={conta.mesa}
          onLancar={async (produto, prato) => { setPedido((p) => ({ ...p, items: [...p.items, itemDeProduto(produto, 1, prato)] })); setAberto(false); }}
          onFechar={() => setAberto(false)} />
      )}
    </>
  );
}

describe("Pesar prato no caixa", () => {
  it("AUTOMÁTICO: prato colocado na balança é lançado sozinho quando o peso para", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0.3, produtoId: 90 });
    let total = 0; let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { total = t; pedido = p; }} />));

    act(() => porTeste("botao-pesar-prato").click());
    await act(async () => { await esperar(900); });
    // balança vazia: esperando o prato, nada lançado
    expect(porTeste("modal-pesar-prato").dataset.fase).toBe("aguardando");
    expect(pedido.items).toHaveLength(1);

    // cliente põe o prato (0,942 kg, balança 3 leituras e depois para)
    const campo = porTeste("peso-simulado");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "0,942");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => porTeste("sim-colocar").click());
    // ~5 leituras de (120 ms + 300 ms) até as duas paradas e iguais
    for (let i = 0; i < 40 && porTeste("modal-pesar-prato"); i += 1) await act(async () => { await esperar(100); });

    expect(porTeste("modal-pesar-prato")).toBeNull(); // lançou e fechou sozinho, sem Enter
    expect(pedido.items[1]).toMatchObject({ name: "Refeição por kg", quantity: 0.642, price: 79.9, unidade: "kg" });
    expect(pedido.items[1].pesagem).toMatchObject({ brutoKg: 0.942, taraKg: 0.3 });
    expect(total).toBeCloseTo(65.3, 2);
  }, 15000);

  it("AUTOMÁTICO: prato já em cima da balança ao abrir (primeiro do dia) lança sozinho", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0.3, produtoId: 90 });
    let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { pedido = p; }} />));
    definirPesoSimulado(0.942); // o cliente apoiou o prato enquanto o operador lia a comanda
    act(() => porTeste("botao-pesar-prato").click());
    for (let i = 0; i < 30 && porTeste("modal-pesar-prato"); i += 1) await act(async () => { await esperar(100); });
    expect(porTeste("modal-pesar-prato")).toBeNull();
    expect(pedido.items[1]).toMatchObject({ quantity: 0.642 });
  }, 15000);

  it("AUTOMÁTICO: o prato lançado por último ainda na balança não entra de novo sozinho (pede Enter)", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0.3, produtoId: 90 });
    let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { pedido = p; }} />));
    marcarPratoLancado(); // o prato anterior foi lançado…
    definirPesoSimulado(0.942); // …e continua em cima da balança
    act(() => porTeste("botao-pesar-prato").click());
    await act(async () => { await esperar(1500); });
    expect(porTeste("modal-pesar-prato").dataset.fase).toBe("ja_estava");
    expect(pedido.items).toHaveLength(1);
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await esperar(20); });
    expect(porTeste("modal-pesar-prato")).toBeNull();
    expect(pedido.items[1]).toMatchObject({ quantity: 0.642 });
  }, 15000);

  it("MANUAL: pesa (balança simulada), desconta a tara e lança 0,642 kg com Enter", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0.3, produtoId: 90, autoLancar: false });
    let total = 0; let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { total = t; pedido = p; }} />));
    expect(total).toBe(14);

    act(() => porTeste("botao-pesar-prato").click());
    await act(async () => { await esperar(300); }); // a janela já pesa sozinha ao abrir
    expect(porTeste("modal-pesar-prato")).toBeTruthy();
    // peso que está na balança simulada: 0,942 kg (prato 0,300 + comida 0,642)
    const campo = porTeste("peso-simulado");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "0,942");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Pesar de novo").click(); await esperar(300); });

    expect(porTeste("peso-liquido").textContent).toBe("0,642 kg");
    expect(porTeste("valor-prato").textContent).toMatch(/51,30/);

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); await esperar(10); });
    expect(porTeste("modal-pesar-prato")).toBeNull();
    const pesado = pedido.items[1];
    expect(pesado).toMatchObject({ name: "Refeição por kg", quantity: 0.642, price: 79.9, unidade: "kg" });
    expect(total).toBeCloseTo(65.3, 2);
    expect(el.textContent).toContain("0,642 kg");
  });

  it("sobrecarga mostra o aviso e não deixa lançar (automático)", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0, produtoId: 90 });
    let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { pedido = p; }} />));
    act(() => porTeste("botao-pesar-prato").click());
    await act(async () => { await esperar(500); });
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Sobrecarga").click(); await esperar(1000); });
    expect(el.querySelector('[role="alert"]').textContent).toMatch(/limite da balança/);
    expect(porTeste("lancar-prato").disabled).toBe(true);
    expect(pedido.items).toHaveLength(1);
  });

  it("vários produtos por peso: escolhe pela tecla 2 e depois pesa", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", taraKg: 0.3, produtoId: 90 });
    let pedido;
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    act(() => raiz.render(<Caixa onTotal={(t, p) => { pedido = p; }} produtos={[...PRODUTOS, SOBREMESA]} />));
    act(() => porTeste("botao-pesar-prato").click());
    expect(porTeste("modal-pesar-prato").dataset.fase).toBe("produto");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "2" })); await esperar(600); });
    expect(el.textContent).toContain("Sobremesa por kg");
    const campo = porTeste("peso-simulado");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "0,500");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => porTeste("sim-colocar").click());
    for (let i = 0; i < 40 && porTeste("modal-pesar-prato"); i += 1) await act(async () => { await esperar(100); });
    expect(pedido.items[1]).toMatchObject({ name: "Sobremesa por kg", quantity: 0.2, price: 59.9 });
  }, 15000);
});

// ── Configurar balança pelo Chrome/Edge (porta COM pelo navegador) ──────────
describe("Configurar balança — escolher a porta COM", () => {
  const erroChrome = () => Object.assign(new Error("Failed to execute 'requestPort' on 'Serial': No port selected by the user."), { name: "NotFoundError" });
  function porta({ ocupada = false } = {}) {
    return {
      readable: null, writable: null,
      getInfo: () => ({ usbVendorId: 0x067b, usbProductId: 0x2303 }),
      async open() { if (ocupada) throw Object.assign(new Error("Failed to open serial port."), { name: "NetworkError" }); this.readable = {}; this.writable = {}; },
      async close() { this.readable = null; this.writable = null; },
    };
  }
  function instalar({ autorizadas = [], escolha = null } = {}) {
    const serial = {
      requestPort: vi.fn(async () => { if (!escolha) throw erroChrome(); autorizadas.push(escolha); return escolha; }),
      getPorts: vi.fn(async () => autorizadas),
    };
    Object.defineProperty(navigator, "serial", { value: serial, configurable: true });
    return serial;
  }
  afterEach(() => { delete navigator.serial; });

  async function abrirConfig() {
    salvarConfigBalanca(1, { ativa: true, conexao: "webserial" });
    el = document.createElement("div"); document.body.appendChild(el);
    raiz = createRoot(el);
    await act(async () => { raiz.render(<PdvPesarPrato products={PRODUTOS} lojaId={1} onFechar={() => {}} />); await esperar(10); });
    // Com a balança ativa a janela abre na pesagem: vai para a configuração.
    const config = [...el.querySelectorAll("button")].find((b) => /Configurar/.test(b.textContent));
    await act(async () => { config.click(); await esperar(10); });
  }

  it("fechar a janelinha sem escolher a porta mostra aviso em português, sem o erro técnico", async () => {
    instalar();
    await abrirConfig();
    await act(async () => { porTeste("escolher-porta").click(); await esperar(20); });
    expect(porTeste("aviso-balanca").textContent).toBe("Nenhuma porta escolhida. Ligue a balança no cabo COM/USB do computador e escolha a porta na lista.");
    expect(el.textContent).not.toMatch(/requestPort|No port selected/);
  });

  it("porta já autorizada aparece e é reaproveitada sem abrir a janelinha", async () => {
    const serial = instalar({ autorizadas: [porta()] });
    await abrirConfig();
    expect(porTeste("porta-autorizada").textContent).toContain("cabo USB-serial (067B:2303)");
    expect(porTeste("escolher-porta").textContent).toBe("Testar porta da balança");
    await act(async () => { porTeste("escolher-porta").click(); await esperar(20); });
    expect(serial.requestPort).not.toHaveBeenCalled();
    expect(porTeste("ok-balanca").textContent).toMatch(/já autorizada/);
  });

  it("porta ocupada por outro programa", async () => {
    instalar({ escolha: porta({ ocupada: true }) });
    await abrirConfig();
    await act(async () => { porTeste("escolher-porta").click(); await esperar(20); });
    expect(porTeste("erro-balanca").textContent).toMatch(/outro programa/);
  });

  it("navegador sem acesso à porta explica Chrome/Edge ou QZ Tray", async () => {
    await abrirConfig();
    expect(porTeste("escolher-porta")).toBeNull();
    expect(porTeste("webserial-indisponivel").textContent).toMatch(/Chrome.*Edge.*QZ Tray/);
  });

  it("controles da janela em azul petróleo (sem laranja)", async () => {
    await abrirConfig();
    expect(porTeste("balanca-ativa").className).toContain("accent-[#012E46]");
    expect(porTeste("balanca-auto").className).toContain("accent-[#012E46]");
    expect(porTeste("icone-balanca").className).toContain("bg-[#012E46]");
    expect(porTeste("modal-pesar-prato").innerHTML).not.toMatch(/F38525|pp-laranja/i);
  });
});
