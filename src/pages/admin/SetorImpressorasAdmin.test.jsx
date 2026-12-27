// @vitest-environment jsdom
// Bug relatado: cadastrar impressora "não aceitava" algumas descrições — era o campo Observação
// cortando o texto em 160 caracteres, no meio da frase, sem nenhum aviso. Corrigido para 300 com
// contador visível. Também cobre a unificação dos modais de cadastro/edição (ImpressoraFormModal)
// numa única tela, reaproveitada pelos dois fluxos.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SetorImpressorasAdmin from "./SetorImpressorasAdmin.jsx";
import { imprimirViaAcbr } from "../../lib/fiscal/acbrEscPos";

vi.mock("../../lib/fiscal/acbrEscPos", () => ({ imprimirViaAcbr: vi.fn() }));
beforeEach(() => { imprimirViaAcbr.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }); });

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.restoreAllMocks(); });
const digitar = (campo, v) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set;
  setter.call(campo, v);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});
const botao = (texto) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === texto);
const botaoModal = (texto) => [...el.querySelector('[role="dialog"]').querySelectorAll("button")].find((b) => (b.textContent || "").trim().replace(/^\+\s*/, "") === texto);
const abrirNovo = () => act(() => { [...el.querySelectorAll("button")].find((b) => /Cadastrar impressora$/.test((b.textContent || "").trim())).click(); });

let notify;
function montar(props = {}) {
  notify = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  act(() => root.render(<SetorImpressorasAdmin impressoras={[]} lojaInfo={{ id: 9 }} notify={notify} {...props} />));
}

describe("Setor Impressoras: observação não corta mais em silêncio", () => {
  it("campo aceita bem mais que 160 caracteres e mostra o limite de verdade (300)", () => {
    montar();
    act(() => { botao("Cadastrar impressora").click(); });
    const textarea = el.querySelector("textarea");
    expect(textarea.maxLength).toBe(300);
    const longa = "x".repeat(200);
    digitar(textarea, longa);
    expect(textarea.value).toHaveLength(200); // antes parava em 160
    expect(el.textContent).toContain("200/300");
  });
  it("avisa quando realmente chega no limite", () => {
    montar();
    act(() => { botao("Cadastrar impressora").click(); });
    const textarea = el.querySelector("textarea");
    digitar(textarea, "x".repeat(300));
    expect(el.textContent).toContain("300/300");
    expect(el.textContent).toContain("limite atingido");
  });
});

describe("Setor Impressoras: cadastro e edição na mesma tela (ImpressoraFormModal)", () => {
  it("cadastrar: título e botão certos, salva com os campos preenchidos", async () => {
    const add = vi.fn(async (dados) => ({ id: 1, ...dados }));
    montar({ api: { add, editar: vi.fn() } });
    abrirNovo();
    expect(el.textContent).toContain("Nova impressora");
    digitar(el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]'), "Caixa 02");
    digitar(el.querySelector('input[placeholder="Nome da impressora no Windows / CUPS"]'), "EPSON L3250 Series");
    await act(async () => { botaoModal("Cadastrar impressora").click(); });
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0]).toMatchObject({ nome: "Caixa 02", destino: "EPSON L3250 Series", tipo: "local" });
  });
  it("editar: abre com os dados já preenchidos, mesmo título de campo do cadastro (nada diferente entre os dois)", async () => {
    const editar = vi.fn(async () => {});
    const imp = { id: 7, nome: "Cozinha", destino: "\\\\192.168.10.20", tipo: "compartilhada", observacao: "nota", impressaoAuto: true, ativo: true };
    montar({ impressoras: [imp], api: { add: vi.fn(), editar } });
    act(() => { botao("Editar").click(); });
    expect(el.textContent).toContain("Editar impressora");
    expect(el.textContent).toContain("Nome amigável *"); // mesmo rótulo do cadastro, não "Nome *" como antes
    const nomeInput = el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]');
    expect(nomeInput.value).toBe("Cozinha");
    digitar(nomeInput, "Cozinha 2");
    await act(async () => { botao("Salvar alterações").click(); });
    expect(editar).toHaveBeenCalledWith(7, expect.objectContaining({ nome: "Cozinha 2" }));
  });
  it("nome duplicado: bloqueia tanto no cadastro quanto na edição", async () => {
    const add = vi.fn(); const editar = vi.fn();
    const existentes = [{ id: 1, nome: "Caixa 01", destino: "a", tipo: "local" }, { id: 2, nome: "Cozinha", destino: "b", tipo: "local" }];
    montar({ impressoras: existentes, api: { add, editar } });
    abrirNovo();
    digitar(el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]'), "caixa 01");
    digitar(el.querySelector('input[placeholder="Nome da impressora no Windows / CUPS"]'), "x");
    await act(async () => { botaoModal("Cadastrar impressora").click(); });
    expect(add).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("error", "Já existe uma impressora com esse nome."); // aviso padrão do sistema (App.jsx), não mais um texto só desta tela
  });
  it("testar impressão funciona a partir do próprio formulário, antes mesmo de salvar (sem QZ Tray nesta máquina, cai pra janela)", async () => {
    const abertas = [];
    vi.spyOn(window, "open").mockImplementation(() => { const j = { document: { open() {}, write(h) { abertas.push(h); }, close() {} }, close() {}, focus() {} }; return j; });
    montar();
    act(() => { botao("Cadastrar impressora").click(); });
    digitar(el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]'), "Caixa Teste");
    await act(async () => { botao("Testar").click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(abertas.some((h) => h.includes("Caixa Teste"))).toBe(true);
    expect(notify).toHaveBeenCalledWith("success", expect.stringContaining("QZ Tray não está instalado/aberto"));
  });
  it("com QZ Tray + ACBrMonitor rodando nesta máquina: sai direto na impressora, SEM abrir janela nenhuma", async () => {
    imprimirViaAcbr.mockResolvedValue({ ok: true });
    const abrirJanela = vi.spyOn(window, "open");
    montar();
    act(() => { botao("Cadastrar impressora").click(); });
    digitar(el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]'), "Caixa Teste");
    digitar(el.querySelector('input[placeholder="Nome da impressora no Windows / CUPS"]'), "EPSON L3250 Series");
    await act(async () => { botao("Testar").click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(imprimirViaAcbr).toHaveBeenCalledWith(expect.any(String), { destino: "EPSON L3250 Series" });
    expect(abrirJanela).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("success", expect.stringContaining('Saiu sozinho pelo ACBrMonitor, destino "EPSON L3250 Series"'));
  });
});

describe("Setor Impressoras: lista, status e impressão automática de documentos", () => {
  const impressoras = [
    { id: 2, nome: "Bar", destino: "10.0.0.2:9100", tipo: "rede", ordem: 1, ativo: false },
    { id: 1, nome: "Caixa", destino: "EPSON", tipo: "local", ordem: 0, imprimeNfce: true, impressaoAuto: false, observacao: "balcão" },
  ];
  const categorias = [{ id: 1, nome: "Lanches", impressoraId: 1 }, { id: 2, nome: "Bebidas" }];
  const produtos = [{ id: 1, impressoraId: "1" }];

  it("ordena, conta vínculos, avisa categorias sem impressora e filtra pela busca", () => {
    montar({ impressoras, categorias, produtos });
    const texto = el.textContent;
    expect(texto.indexOf("EPSON")).toBeLessThan(texto.indexOf("10.0.0.2:9100"));
    expect(texto).toContain("Todas2");
    expect(texto).toContain("Imprime sozinha: NFC-e");
    expect(texto).toContain("1 categoria(s)");
    expect(texto).toContain("1 produto(s) só nesta impressora");
    expect(texto).toContain("Há categorias ativas sem impressora");
    expect(texto).toContain("“Bebidas”");
    digitar(el.querySelector('input[placeholder^="Buscar impressora"]'), "zzz");
    expect(el.textContent).toContain('Nenhuma impressora encontrada.');
  });

  it("lista vazia mostra o convite para cadastrar", () => {
    montar();
    expect(el.textContent).toContain("Nenhuma impressora cadastrada.");
    expect(el.textContent).toContain("Cadastre uma impressora acima");
  });

  it("inativa só depois de confirmar; reativa direto; falha avisa", async () => {
    const editar = vi.fn(async () => {});
    montar({ impressoras, api: { editar } });
    act(() => { botao("Inativar").click(); });
    expect(el.textContent).toContain("Inativar impressora?");
    expect(editar).not.toHaveBeenCalled();
    await act(async () => { botao("Confirmar inativação").click(); });
    expect(editar).toHaveBeenCalledWith(1, { ativo: false });
    expect(notify).toHaveBeenLastCalledWith("success", "Impressora inativada.");
    expect(el.textContent).not.toContain("Inativar impressora?");
    await act(async () => { botao("Ativar").click(); });
    expect(editar).toHaveBeenLastCalledWith(2, { ativo: true });
    expect(notify).toHaveBeenLastCalledWith("success", "Impressora reativada.");
    editar.mockRejectedValue(new Error("x"));
    await act(async () => { botao("Ativar").click(); });
    expect(notify).toHaveBeenLastCalledWith("error", "Não foi possível alterar o status.");
  });

  it("marca e desmarca a impressão automática de um documento", async () => {
    const editar = vi.fn(async () => {});
    montar({ impressoras, api: { editar } });
    const caixas = [...el.querySelectorAll('input[type="checkbox"]')];
    expect(caixas.map((c) => c.checked)).toEqual([true, false, false, false]);
    await act(async () => { caixas[0].click(); });
    expect(editar).toHaveBeenLastCalledWith(1, { imprimeNfce: false });
    expect(notify).toHaveBeenLastCalledWith("success", "Impressora removida desta impressão automática.");
    await act(async () => { caixas[1].click(); });
    expect(editar).toHaveBeenLastCalledWith(1, { imprimeNfe: true });
    expect(notify).toHaveBeenLastCalledWith("success", "Impressão automática configurada.");
  });

  it("valida o cadastro e, se o salvar falhar, mantém a janela aberta", async () => {
    const add = vi.fn(async () => { throw new Error("sem rede"); });
    montar({ api: { add } });
    abrirNovo();
    await act(async () => { botaoModal("Cadastrar impressora").click(); });
    expect(notify).toHaveBeenLastCalledWith("error", "Informe o nome da impressora.");
    digitar(el.querySelector('input[placeholder="Ex.: Cozinha 80mm, Bar, Caixa"]'), "  Nova  ");
    await act(async () => { botaoModal("Cadastrar impressora").click(); });
    expect(notify).toHaveBeenLastCalledWith("error", "Informe o destino do driver (obrigatório para o teste e a impressão).");
    digitar(el.querySelector('input[placeholder="Nome da impressora no Windows / CUPS"]'), " dest ");
    await act(async () => { botaoModal("Cadastrar impressora").click(); });
    expect(add).toHaveBeenCalledWith({ nome: "Nova", destino: "dest", tipo: "local", observacao: "", impressaoAuto: true, ativo: true, ordem: 0 });
    expect(notify).toHaveBeenLastCalledWith("error", "sem rede");
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
