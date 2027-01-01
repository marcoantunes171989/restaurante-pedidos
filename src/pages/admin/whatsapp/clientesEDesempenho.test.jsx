// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../lib/supabase", () => ({ supabase: {} }));
import ClientesWhatsapp from "./ClientesWhatsapp.jsx";
import DesempenhoWhatsapp from "./DesempenhoWhatsapp.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const agora = new Date("2026-12-10T15:00:00");
const dias = (n) => new Date(agora.getTime() - n * 86400000).toISOString();
const min = (n) => new Date(agora.getTime() - n * 60000).toISOString();
let raiz; let tela;
afterEach(() => { act(() => raiz?.unmount()); tela?.remove(); raiz = null; });

async function montar(elemento) {
  tela = document.body.appendChild(document.createElement("div"));
  raiz = createRoot(tela);
  await act(async () => { raiz.render(elemento); });
  await act(async () => {});
}
const botao = (txt) => [...tela.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const clicar = (el) => act(async () => { el.click(); });
const linhas = () => [...tela.querySelectorAll(".rs-tabela tbody tr")].map((l) => l.textContent);
const filtrar = (rotulo, v) => act(async () => { const el = tela.querySelector(`select[aria-label="${rotulo}"]`); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); });

const contatos = [
  { telefone: "18999990001", nome: "Maria Souza", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(1), contato_desde: dias(2), link_enviado_em: dias(2), link_aberto_em: dias(1), conversa_id: 5, tags: [], origem_aquisicao: "instagram" },
  { telefone: "18999990002", nome: "João Lima", pedidos_qtd: 6, pedidos_total: 480, ultimo_pedido_em: dias(2), ultima_msg_em: dias(2), tags: ["Empresa"] },
  { telefone: "18999990003", nome: "Ana Costa", pedidos_qtd: 2, pedidos_total: 90, ultimo_pedido_em: dias(70), ultima_msg_em: dias(70), tags: [] },
  { telefone: "18999990009", nome: "Loja", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(1), tags: [] },
  { telefone: "18988880002", nome: "Burger Top", funil: "captacao", etapa_manual: "interessado", pedidos_qtd: 0, tags: [] },
];
const pedido = (id, origem, n, valor) => ({ id, origem, createdAtISO: dias(n), status: "delivered", paymentStatus: "paid", table: "Externo · Entrega", items: [{ name: "X", price: valor, quantity: 1 }] });
const pedidos = [pedido("a", "whatsapp", 3, 50), pedido("b", "whatsapp", 5, 30), pedido("c", "cardapio", 3, 900)];
const apiDeClientes = (over = {}) => ({ crmContatos: vi.fn(async () => contatos), crmPassivoSla: async () => ({ sla: 10, numero: "5518999990009" }), crmSalvar: vi.fn(async () => ({ ok: true })), enviar: vi.fn(async () => ({ ok: true })), ...over });
const clientes = (api, props) => montar(<ClientesWhatsapp lojaId={9} nomeLoja="Burger" api={api} funilApi={{}} pedidos={pedidos} agora={agora} {...props} />);

describe("Clientes do WhatsApp", () => {
  it("soma só o que veio do WhatsApp e lista os contatos da loja, com quem chamar primeiro", async () => {
    await clientes(apiDeClientes());
    expect(tela.querySelector(".dp-total").textContent).toBe("R$ 80,00");
    expect(linhas()).toHaveLength(3); // sem o número da loja nem quem só está no funil do Pedido Prime
    expect(linhas()[0]).toContain("Maria SouzaInteressadoInstagram");
    expect(linhas()[1]).toContain("Ana CostaParou de comprar");
    expect(linhas()[2]).toContain("João LimaMelhor cliente");
  });

  it("quem chamar hoje traz o motivo e abre a ficha; a etiqueta entra na busca", async () => {
    await clientes(apiDeClientes());
    const quadro = [...tela.querySelectorAll(".dp-cartao")].find((x) => x.textContent.startsWith("Quem chamar hoje"));
    expect([...quadro.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["Maria SouzaViu o cardápio ontem e não pediuChamar", "Ana CostaÚltima compra há 2 meses. Gastou R$ 90,00Chamar"]);
    await clicar(tela.querySelector('button[aria-label="Chamar: Ana Costa"]'));
    expect(tela.querySelector('[data-testid="ficha-contato"]').textContent).toContain("Ana Costa");
    await act(async () => { const el = tela.querySelector(".rs-busca"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "empresa"); el.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("João Lima");
  });

  it("na ficha: envia a mensagem sugerida, salva o cadastro e cria a oportunidade", async () => {
    const api = apiDeClientes();
    const [abrirConversa, criarOportunidade] = [vi.fn(), vi.fn()];
    await clientes(api, { abrirConversa, criarOportunidade });
    await clicar(botao("Maria Souza"));
    expect(tela.querySelector('textarea[aria-label="Mensagem para o contato"]').value).toContain("Oi, Maria! Aqui é da Burger");
    await clicar(botao("Enviar pelo WhatsApp"));
    expect(api.enviar).toHaveBeenCalledWith(9, expect.objectContaining({ conversaId: 5, numero: "5518999990001" }));
    await act(async () => { const el = tela.querySelector('[data-testid="ficha-contato"] select[aria-label="Situação"]'); el.value = "perdido"; el.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar(botao("Salvar cadastro"));
    expect(api.crmSalvar).toHaveBeenCalledWith(9, expect.objectContaining({ telefone: "18999990001", etapa_manual: "perdido", nao_contatar: false, tags: [] }));
    expect(linhas().join(" ")).toContain("Maria SouzaNão vai comprar");
    await clicar(botao("Abrir conversa"));
    expect(abrirConversa).toHaveBeenCalledWith(5);
    await clicar(botao("Criar oportunidade"));
    expect(criarOportunidade).toHaveBeenCalledWith({ titulo: "Maria Souza", contato_nome: "Maria Souza", telefone: "18999990001", origem: "instagram" });
  });

  it("quem pediu para não ser chamado não recebe mensagem", async () => {
    await clientes(apiDeClientes({ crmContatos: async () => [{ ...contatos[0], nao_contatar: true }] }));
    await clicar(botao("Maria Souza"));
    expect(botao("Enviar pelo WhatsApp")).toBeUndefined();
  });

  it("erro ao carregar mostra o aviso e tenta de novo", async () => {
    await clientes(apiDeClientes({ crmContatos: vi.fn().mockRejectedValueOnce(new Error("Falta a atualização 310 do banco neste ambiente.")).mockResolvedValue(contatos) }));
    expect(tela.textContent).toContain("Falta a atualização 310");
    await clicar(botao("Tentar novamente"));
    expect(linhas()).toHaveLength(3);
  });
});

const conversa = (id, nome, entrou, respondeu, extra = {}) => ({ conversa_id: id, telefone: `55189999${9000 + id}`, nome, status_atendimento: "aberta", entradas: 1, saidas_robo: 1, saidas_atendente: 0, ultima_direcao: "saida", ultima_msg_em: min(entrou), primeira_entrada_em: min(entrou), primeira_resposta_em: respondeu == null ? null : min(entrou - respondeu), ...extra });
const conversas = [
  conversa(1, "Maria", 300, 2, { motivo: "pedido" }), conversa(2, "João", 200, 18, { responsavel_nome: "Carla", saidas_atendente: 1, motivo: "reclamacao" }),
  conversa(3, "Ana", 47, null, { saidas_robo: 0, ultima_direcao: "entrada" }), conversa(4, "Bia", 4, null, { saidas_robo: 0, ultima_direcao: "entrada" }),
];
const apiDeDesempenho = (over = {}) => ({ crmPassivo: vi.fn(async (_l, { ate }) => (new Date(ate).getTime() > agora.getTime() - 86400000 ? conversas : conversas.slice(0, 1))), crmPassivoSla: async () => ({ sla: 10 }), ...over });

describe("Desempenho do WhatsApp", () => {
  it("mostra o tempo, a meta e quem atendeu; quem espera demais também passou", async () => {
    await montar(<DesempenhoWhatsapp lojaId={9} api={apiDeDesempenho()} agora={agora} />);
    expect(tela.querySelector(".dp-total").textContent).toBe("10 min"); // mediana de 2 e 18
    expect(tela.textContent).toContain("2 conversas passaram da meta");
    await clicar(tela.querySelector('button[aria-label="Ver: 2 conversas passaram da meta"]'));
    expect(linhas()).toHaveLength(2);
    expect(linhas().join(" ")).toMatch(/João.*Carla18 minPassou/);
    await filtrar("Meta", "Esperando");
    expect(linhas()[0]).toContain("Bia");
  });

  it("a linha abre a conversa", async () => {
    const abrirConversa = vi.fn();
    await montar(<DesempenhoWhatsapp lojaId={9} api={apiDeDesempenho()} agora={agora} abrirConversa={abrirConversa} />);
    await clicar(botao("João"));
    expect(abrirConversa).toHaveBeenCalledWith(2);
  });

  it("sem comparação, sem meta e sem IA o período continua aparecendo", async () => {
    const crmPassivo = vi.fn().mockResolvedValueOnce(conversas).mockRejectedValue(new Error("x"));
    await montar(<DesempenhoWhatsapp lojaId={9} api={{ crmPassivo, crmPassivoSla: async () => { throw new Error("x"); } }} agora={agora} />);
    expect(linhas()).toHaveLength(4);
    expect(tela.textContent).toContain("Sem período anterior para comparar");
  });
});
