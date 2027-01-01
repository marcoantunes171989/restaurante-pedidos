// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OportunidadesWhatsapp from "./OportunidadesWhatsapp.jsx";
import { criarFunilDeExemplo } from "../../../../e2e/funil-exemplo";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const agora = new Date("2026-03-10T12:00:00Z");
let host; let root; let chamadas;

beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); chamadas = []; });
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ""; });

async function montar(props = {}) {
  const api = criarFunilDeExemplo(agora, (nome, dados) => chamadas.push([nome, dados]));
  await act(async () => { root.render(<OportunidadesWhatsapp lojaId={9} api={api} agora={agora} {...props} />); });
  return api;
}
const botao = (texto, onde = document.body) => [...onde.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(texto));
const clicar = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const mostrar = async (v) => { await act(async () => { const el = host.querySelector('select[aria-label="Mostrar"]'); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }); };
const coluna = (nome) => host.querySelector(`section[aria-label="${nome}"]`);

describe("OportunidadesWhatsapp", () => {
  it("mostra as etapas com os cartões abertos", async () => {
    await montar();
    expect(coluna("Pedido de orçamento").textContent).toContain("Marmitas da obra");
    expect(coluna("Orçamento enviado").textContent).toContain("Coffee break mensal");
    expect(host.textContent).not.toContain("Jantar da diretoria"); // ganha não fica no quadro
  });

  it("arrastar o cartão move de etapa", async () => {
    await montar();
    const cartao = botao("Marmitas da obra", host);
    const destino = coluna("Negociação");
    const soltar = (tipo, alvo) => alvo.dispatchEvent(new Event(tipo, { bubbles: true, cancelable: true }));
    await act(async () => { soltar("dragstart", cartao); });
    await act(async () => { soltar("drop", destino); });
    expect(chamadas[0]).toEqual(["mover", { id: 2, etapa_id: expect.any(Number) }]);
    expect(coluna("Negociação").textContent).toContain("Marmitas da obra");
  });

  it("Avançar leva para a próxima etapa", async () => {
    await montar();
    await clicar(host.querySelector('button[aria-label="Avançar Marmitas da obra para Orçamento enviado"]'));
    expect(coluna("Orçamento enviado").textContent).toContain("Marmitas da obra");
    expect(coluna("Sinal pago").querySelector('button[aria-label^="Avançar"]')).toBeNull(); // última etapa
  });

  it("volta o cartão quando o banco recusa", async () => {
    const api = await montar();
    api.mover = vi.fn(async () => { throw new Error("Sem permissão"); });
    await act(async () => { botao("Marmitas da obra", host).dispatchEvent(new Event("dragstart", { bubbles: true })); });
    await act(async () => { coluna("Negociação").dispatchEvent(new Event("drop", { bubbles: true, cancelable: true })); });
    expect(coluna("Pedido de orçamento").textContent).toContain("Marmitas da obra");
    expect(host.textContent).toContain("Sem permissão");
  });

  it("só confirma a perda com um motivo", async () => {
    await montar();
    await clicar(botao("Marmitas da obra", host));
    await clicar([...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Perdi"));
    expect(botao("Confirmar perda").disabled).toBe(true);
    const select = [...document.querySelectorAll("select")].find((s) => s.textContent.includes("Escolha o motivo"));
    await act(async () => { select.value = "1"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(botao("Confirmar perda"));
    expect(chamadas).toContainEqual(["fechar", { id: 2, status: "perdida", motivo_perda_id: 1 }]);
    expect(host.textContent).not.toContain("Marmitas da obra");
  });

  it("abre a oportunidade preenchida quando vem de um contato", async () => {
    await montar({ rascunho: { titulo: "Padaria do Zé", telefone: "18988880001" } });
    await clicar(botao("Salvar"));
    expect(chamadas[0][0]).toBe("salvar");
    expect(chamadas[0][1]).toMatchObject({ titulo: "Padaria do Zé", telefone: "18988880001", id: null });
  });

  it("lista as tarefas do dia e marca como feita", async () => {
    await montar();
    const numero = () => host.querySelector(".wz-agora").textContent;
    expect(numero()).toContain("Tarefas atrasadas1");
    await mostrar("tarefas");
    expect(host.textContent).toContain("Enviar o cardápio de marmitas");
    await clicar(host.querySelector('button[aria-label="Concluir Enviar o cardápio de marmitas"]'));
    expect(chamadas).toContainEqual(["concluirAtividade", { id: 1, feita: true }]);
    expect(host.textContent).not.toContain("Enviar o cardápio de marmitas");
  });

  it("entrar numa etapa com automação cria a tarefa no cartão", async () => {
    await montar();
    await act(async () => { botao("Aniversário de 40 pessoas", host).dispatchEvent(new Event("dragstart", { bubbles: true })); });
    await act(async () => { coluna("Orçamento enviado").dispatchEvent(new Event("drop", { bubbles: true, cancelable: true })); });
    expect(botao("Aniversário de 40 pessoas", host).textContent).toContain("Ligar para confirmar o orçamento");
  });

  it("mostra o histórico e as tarefas do cartão aberto", async () => {
    await montar();
    await clicar(botao("Marmitas da obra", host));
    expect(document.body.textContent).toContain('Criada em "Pedido de orçamento"');
    expect(document.querySelector('[aria-label="Tarefas"]').textContent).toContain("Atrasada");
  });

  it("sem a atualização 332 o quadro continua funcionando", async () => {
    const api = criarFunilDeExemplo(agora);
    api.rotina = async () => { throw new Error("Falta a atualização 332 do banco neste ambiente."); };
    await act(async () => { root.render(<OportunidadesWhatsapp lojaId={9} api={api} agora={agora} />); });
    expect(coluna("Pedido de orçamento").textContent).toContain("Marmitas da obra");
    expect(host.textContent).toContain("Tarefas indisponíveis");
  });

  it("mostra o relatório do mês e salva a meta", async () => {
    await montar();
    await clicar(botao("Relatório e metas", host));
    expect(host.textContent).toContain("Por que perdemos");
    expect(host.textContent).toContain("Formulário de captação"); // origem
    expect(chamadas[0][1]).toMatchObject({ de: "2026-03-01", ate: "2026-03-10" });
    await clicar(botao("Definir meta", host));
    await clicar(botao("Salvar meta", host));
    expect(chamadas).toContainEqual(["salvarMeta", { mes: "2026-03-01", valor: 12000, quantidade: 6 }]);
  });

  it("liga o formulário de captação e mostra o link", async () => {
    await montar();
    await clicar(botao("Formulário", host));
    expect(host.querySelector('input[aria-label="Link do formulário"]')).toBeNull();
    await clicar(botao("Ligar formulário", host));
    expect(host.querySelector('input[aria-label="Link do formulário"]').value).toMatch(/\/contato\/0123456789abcdef/);
  });
});
