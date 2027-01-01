// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import CopilotoIA from "./CopilotoIA.jsx";
import { porDia } from "./copiloto/historico.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; });

const dia = (n) => new Date(Date.now() - n * 864e5).toISOString();
const venda = (id, n, extra) => ({ id, createdAtISO: dia(n), status: "delivered", paymentStatus: "paid", table: "Mesa 01", items: [{ name: "Prato", price: 100, quantity: 1 }], ...extra });
const orders = [venda(1, 1), venda(2, 60, { customer: "Marina Alves", clienteTelefone: "18999990001" })];
const products = [{ name: "Prato", price: 100, cost: 40, active: true }];
const banco = (respostas = {}) => ({ rpc: vi.fn(async (nome) => respostas[nome] || { data: null, error: null }) });
const botao = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent === texto);
const montar = async (supabase, extra) => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<CopilotoIA orders={orders} products={products} supabase={supabase} lojaId={9} lojaNome="Casa Boa" telaLiberada={() => true} {...extra} />));
};
const clicar = (alvo) => act(async () => alvo.click());

describe("tela do Copiloto", () => {
  it("responde a pergunta pronta sem chamar a IA e guarda no histórico", async () => {
    const rede = vi.spyOn(globalThis, "fetch");
    const supabase = banco();
    await montar(supabase);
    await clicar(botao("O que mais vendeu?"));
    expect(document.querySelector("[data-testid=copiloto-resposta] h2").textContent).toBe("Prato está na frente");
    expect(supabase.rpc).toHaveBeenCalledWith("app_copiloto_guardar", expect.objectContaining({ p_loja_id: 9, p_pergunta: "O que mais vendeu?", p_periodo: "30" }));
    await clicar(botao("Onde está o lucro?"));
    const ids = supabase.rpc.mock.calls.filter(([n]) => n === "app_copiloto_guardar").map(([, p]) => p.p_conversa);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]); // a mesma conversa
    expect(rede).not.toHaveBeenCalled();
    rede.mockRestore();
  });

  it("abre uma conversa guardada em outro aparelho", async () => {
    const mensagens = [{ pergunta: "Quando vendo mais?", periodo: "7", de: dia(6).slice(0, 10), ate: dia(0).slice(0, 10), em: dia(0) }];
    await montar(banco({ app_copiloto_conversas: { data: [{ id: "a", mensagens, atualizada_em: dia(0) }], error: null } }));
    await clicar(botao("Conversas"));
    await clicar([...document.querySelectorAll(".ci-gaveta button")].find((b) => b.textContent === "Quando vendo mais?"));
    expect(document.querySelector("[data-testid=copiloto-resposta] h2").textContent).toContain("Seu horário mais forte");
  });

  it("banco sem a migration 420: a tela funciona e não mostra erro; falha de verdade avisa", async () => {
    const ausente = { data: null, error: { code: "PGRST202", message: "" } };
    await montar(banco({ app_copiloto_conversas: ausente, app_copiloto_guardar: ausente }));
    await clicar(botao("O que mais vendeu?"));
    expect(document.querySelector("[role=alert]")).toBeNull();
    act(() => root.unmount());
    await montar(banco({ app_copiloto_guardar: { data: null, error: { code: "X", message: "falhou" } } }));
    await clicar(botao("O que mais vendeu?"));
    expect(document.querySelector("[role=alert]").textContent).toContain("não foi guardada");
  });

  it("quem parou de comprar: a mensagem abre no WhatsApp, pelo clique da pessoa", async () => {
    await montar(banco());
    await clicar(botao("Quem devo chamar de volta?"));
    await clicar(botao("Revisar envio para 1"));
    const link = document.querySelector('a[href^="https://wa.me/"]');
    expect(link.href).toContain("5518999990001");
    expect(decodeURIComponent(link.href)).toContain("Oi, Marina! Aqui é da Casa Boa.");
  });

  it("sem acesso à tela de destino, o botão não aparece", async () => {
    await montar(banco(), { telaLiberada: () => false });
    await clicar(botao("O que mais vendeu?"));
    expect(botao("Abrir relatório")).toBeUndefined();
    expect(botao("Copiar")).toBeDefined();
  });

  it("separa as conversas por dia, da mais recente para a mais antiga", () => {
    const agora = new Date(2027, 0, 1, 10);
    const c = (id, d) => ({ id, mensagens: [{ pergunta: id, em: d.toISOString() }] });
    const grupos = porDia([c("velha", new Date(2026, 11, 20)), c("ontem", new Date(2026, 11, 31, 22)), c("hoje", new Date(2027, 0, 1, 8))], agora);
    expect(grupos.map((g) => g.dia)).toEqual(["Hoje", "Ontem", "20/12/2026"]);
  });
});

describe("migration 420", () => {
  const sql = readFileSync("supabase/migrations/420_copiloto_historico.sql", "utf8").replace(/\r\n/g, "\n");
  const codigo = sql.replace(/--[^\n]*/g, "");
  it("só as funções leem e gravam, e cada usuário só alcança as próprias conversas", () => {
    expect(readdirSync("supabase/migrations").filter((f) => /^420[_.]/.test(f))).toHaveLength(1);
    expect(codigo).toMatch(/enable row level security/);
    expect(codigo).toMatch(/revoke all on table public\.tab_copiloto_conversas from public, anon, authenticated/);
    expect(codigo).not.toMatch(/to anon|create policy|drop table|truncate/i);
    expect(codigo.match(/raise exception 'forbidden'/g)).toHaveLength(2);
    expect(codigo.match(/usuario_id = v_u\.id/g).length).toBeGreaterThanOrEqual(4);
  });
});
