// @vitest-environment jsdom
// Abertura do caixa: Operador → PDV → Valor, comprovante 80mm, ida ao PDV e aviso "Caixa aberto".
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { enviarCupom } = vi.hoisted(() => ({ enviarCupom: vi.fn(async () => true) }));
vi.mock("../../pages/pdv/pdvImpressoes.js", () => ({ enviarCupom }));

import AberturaDoCaixa from "./AberturaDoCaixa";
import HistoricoCaixasAdmin from "../../pages/admin/HistoricoCaixasAdmin";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, el;
const render = async (ui) => {
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(ui));
};
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; document.body.innerHTML = ""; enviarCupom.mockClear(); });

const digitar = async (input, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === texto);
const clicar = async (b) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const passo = () => document.querySelector("h2").parentElement.textContent;

const PDVS = [{ id: 1, lojaId: 1, codigo: "01", nome: "Caixa principal", ativo: true, padrao: true }, { id: 2, lojaId: 1, codigo: "02", nome: "Balcão", ativo: true }];
const OPS = [{ id: 7, lojaId: 1, codigo: "007", nome: "Ana Souza", ativo: true }];

function Tela({ abrirCaixa, onCaixaAberto = () => {}, ...props }) {
  const [assistente, setAssistente] = useState(true);
  const [aviso, setAviso] = useState(null);
  return <AberturaDoCaixa assistenteAberto={assistente} onFecharAssistente={() => setAssistente(false)} abrirCaixa={abrirCaixa}
    onCaixaAberto={onCaixaAberto} avisoAberto={aviso} onAviso={setAviso} lojaInfo={{ id: 1, nome: "Loja Teste" }}
    operadores={OPS} pdvs={PDVS} lojaId={1} usuarioNome="Maria" {...props} />;
}

describe("Abertura do caixa em 3 passos", () => {
  it("controle SIM: um dado por tela, grava, imprime o comprovante e mostra Caixa aberto", async () => {
    const abrirCaixa = vi.fn(async () => ({ id: 45, valorAbertura: 150, abertoEmISO: "2026-12-22T08:00:00-03:00" }));
    const onCaixaAberto = vi.fn();
    await render(<Tela abrirCaixa={abrirCaixa} onCaixaAberto={onCaixaAberto} politica={{ controla: true }} />);
    expect(passo()).toContain("Passo 1 de 3");
    expect(document.querySelector("select")).toBeNull();
    await clicar(botao("Avançar"));
    expect(document.body.textContent).toContain("Código do operador não encontrado.");
    await digitar(document.querySelector('input[placeholder="Ex.: 001"]'), "007");
    await digitar(document.querySelector('input[type="password"]'), "1234");
    await clicar(botao("Avançar"));
    expect(passo()).toContain("Passo 2 de 3");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    await clicar(botao("Avançar"));
    expect(passo()).toContain("Passo 3 de 3");
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "150,00");
    await clicar(botao("Abrir caixa"));
    expect(abrirCaixa).toHaveBeenCalledWith(150, 7, { pdvId: 1, senha: "1234" });
    expect(onCaixaAberto).toHaveBeenCalled();
    expect(document.querySelector('[data-testid="aviso-caixa-aberto"]').textContent).toContain("Caixa aberto");
    // Sem impressora marcada: prévia na tela e nada vai para a impressora até o clique.
    expect(enviarCupom).not.toHaveBeenCalled();
    const previa = document.querySelector('[data-testid="comprovante-abertura"]').getAttribute("srcdoc");
    expect(previa.toUpperCase()).toContain("FUNDO DE TROCO");
    await clicar(botao("Imprimir"));
    const cupom = enviarCupom.mock.calls[0][0];
    ["ABERTURA DE CAIXA", "Loja Teste", "Documento não fiscal", "007 - Ana Souza", "01 — Caixa principal", "FUNDO DE TROCO", "150,00", "Assinatura (operador)"]
      .forEach((x) => expect(cupom.html.toUpperCase()).toContain(x.toUpperCase()));
  });

  it("sem política definida: abre como o próprio usuário, sem senha, e sem PDV quando não há cadastro", async () => {
    const abrirCaixa = vi.fn(async () => ({ id: 1, valorAbertura: 0 }));
    await render(<Tela abrirCaixa={abrirCaixa} pdvs={[]} operadores={[]} />);
    await clicar(botao("Avançar"));
    expect(document.body.textContent).toContain("Nenhum PDV cadastrado");
    await clicar(botao("Avançar"));
    await clicar(botao("Abrir caixa"));
    expect(abrirCaixa).toHaveBeenCalledWith(0, null);
  });

  it("falha ao gravar: continua no assistente, sem comprovante e sem aviso", async () => {
    const onCaixaAberto = vi.fn();
    await render(<Tela abrirCaixa={vi.fn(async () => undefined)} onCaixaAberto={onCaixaAberto} />);
    await clicar(botao("Avançar"));
    await clicar(botao("Avançar"));
    await clicar(botao("Abrir caixa"));
    expect(document.body.textContent).toContain("O caixa não foi aberto");
    expect(enviarCupom).not.toHaveBeenCalled();
    expect(onCaixaAberto).not.toHaveBeenCalled();
  });
});

describe("Histórico de Caixas", () => {
  it("lista só os fechados e registra a conferência da tesouraria", async () => {
    const caixas = [
      { id: 1, status: "fechado", abertoEmISO: "2026-12-06T10:00:00-03:00", valorEsperado: 100, valorFechamento: 95, diferenca: -5, tesourariaStatus: "pendente", codigoConferencia: "ABC" },
      { id: 2, status: "fechado", abertoEmISO: "2026-12-05T10:00:00-03:00", valorEsperado: 50, valorFechamento: 50, diferenca: 0, tesourariaStatus: "conferido" },
    ];
    const api = { conferir: vi.fn(async () => true) };
    await render(<HistoricoCaixasAdmin caixas={caixas} api={api} />);
    expect(document.body.textContent).toContain("Conferido");
    await clicar(botao("Conferir"));
    await digitar(document.querySelector('input[placeholder="R$ 0,00"]'), "150,00");
    await clicar(botao("Confirmar conferência"));
    expect(api.conferir).toHaveBeenCalledWith(1, 150);
  });
});
