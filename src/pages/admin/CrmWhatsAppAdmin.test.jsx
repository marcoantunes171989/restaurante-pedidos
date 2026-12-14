// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import CrmWhatsAppAdmin from "./CrmWhatsAppAdmin";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

const agora = new Date("2026-12-10T12:00:00Z");
const dias = (n) => new Date(agora.getTime() - n * 86400000).toISOString();
const contatos = [
  { telefone: "18999990001", nome: "Maria Souza", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(1), contato_desde: dias(2), link_enviado_em: dias(2), link_aberto_em: dias(1), conversa_id: 5, tags: [] },
  { telefone: "18999990002", nome: "João Lima", pedidos_qtd: 6, pedidos_total: 480, ultimo_pedido_em: dias(2), ultima_msg_em: dias(2), tags: ["Empresa"] },
  { telefone: "18999990003", nome: "Ana Costa", pedidos_qtd: 2, pedidos_total: 90, ultimo_pedido_em: dias(70), ultima_msg_em: dias(70), tags: [] },
  { telefone: "18999990009", nome: "Loja", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(1), tags: [] },
];

function apiFalsa(over = {}) {
  return { crmContatos: vi.fn().mockResolvedValue(contatos), crmSalvar: vi.fn().mockResolvedValue({ ok: true }), enviar: vi.fn().mockResolvedValue({ ok: true }), ...over };
}
async function montar(api) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<CrmWhatsAppAdmin funilApi={{}} lojaId={9} api={api} agora={agora} numeroProprio="5518999990009" nomeLoja="Burger" />); });
  await act(async () => {});
}
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(txt));

describe("CrmWhatsAppAdmin", () => {
  it("classifica, mostra o funil e esconde o número da própria loja", async () => {
    await montar(apiFalsa());
    const t = container.textContent;
    expect(t).toContain("Maria Souza");
    expect(t).not.toContain("Loja ·");
    expect(container.querySelectorAll('ul[aria-label="Contatos"] li')).toHaveLength(3);
    const cartao = (nome) => [...container.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith(nome));
    expect(cartao("Interessado").textContent).toMatch(/Interessado1$/);
    expect(cartao("VIP").textContent).toMatch(/VIP1$/);
    expect(cartao("Inativo").textContent).toMatch(/Inativo1$/);
  });

  it("'Para abordar' lista o interessado e o inativo", async () => {
    await montar(apiFalsa());
    await act(async () => { botao("Para abordar").click(); });
    const itens = [...container.querySelectorAll('ul[aria-label="Contatos"] li')].map((li) => li.textContent);
    expect(itens).toHaveLength(2);
    expect(itens.join(" ")).toContain("Viu o cardápio e não pediu");
    expect(itens.join(" ")).toContain("Cliente sumiu");
  });

  it("filtra por etapa", async () => {
    await montar(apiFalsa());
    await act(async () => { [...container.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith("VIP")).click(); });
    expect(container.querySelectorAll('ul[aria-label="Contatos"] li')).toHaveLength(1);
    expect(container.textContent).toContain("João Lima");
  });

  it("salva a classificação pelo servidor", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector('ul[aria-label="Contatos"] li button').click(); });
    await act(async () => { [...container.querySelectorAll("button")].find((b) => b.textContent.includes("Salvar classificação")).click(); });
    expect(api.crmSalvar).toHaveBeenCalledWith(9, expect.objectContaining({ telefone: "18999990001", etapa_manual: null, nao_contatar: false }));
  });

  it("sugere a mensagem e envia uma a uma pelo WhatsApp da loja", async () => {
    const api = apiFalsa();
    await montar(api);
    await act(async () => { container.querySelector('ul[aria-label="Contatos"] li button').click(); });
    await act(async () => { [...container.querySelectorAll("button")].find((b) => b.textContent.includes("Sugerir mensagem")).click(); });
    const area = container.querySelector('textarea[aria-label="Mensagem para o contato"]');
    expect(area.value).toContain("Oi, Maria!");
    await act(async () => { [...container.querySelectorAll("button")].find((b) => b.textContent.includes("Enviar pelo WhatsApp")).click(); });
    expect(api.enviar).toHaveBeenCalledWith(9, expect.objectContaining({ conversaId: 5, numero: "5518999990001" }));
  });

  it("em tela estreita o contato abre na janela central e fecha pelo X", async () => {
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    try {
      await montar(apiFalsa());
      await act(async () => { container.querySelector('ul[aria-label="Contatos"] li button').click(); });
      const janela = container.querySelector('[role="dialog"][aria-label="Contato"]');
      expect(janela.textContent).toContain("Maria Souza");
      expect(container.querySelectorAll('[data-testid="crm-painel"]')).toHaveLength(1);
      await act(async () => { janela.querySelector('button[aria-label="Fechar"]').click(); });
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally { delete window.matchMedia; }
  });

  it("erro de carga mostra aviso e botão de tentar de novo", async () => {
    await montar(apiFalsa({ crmContatos: vi.fn().mockRejectedValue(new Error("Falta a atualização 310 do banco neste ambiente.")) }));
    expect(container.textContent).toContain("Falta a atualização 310");
    expect(botao("Tentar de novo")).toBeTruthy();
  });

  it("sem a 311 não mostra o funil de captação", async () => {
    await montar(apiFalsa());
    expect(botao("Captação Pedido Prime")).toBeFalsy();
  });

  it("funil de captação: etapas, painel com link e ligar/desligar", async () => {
    const leads = [
      { telefone: "18988880001", nome: "Padaria do Zé", funil: "captacao", etapa_manual: "apresentacao", apresentado_em: dias(3), captado_em: dias(3), ultima_direcao: "saida", ultima_msg_em: dias(3) },
      { telefone: "18988880002", nome: "Burger Top", funil: "captacao", etapa_manual: "interessado", apresentado_em: dias(1), captado_em: dias(1), ultima_direcao: "entrada", ultima_msg_em: dias(0.2), conversa_id: 9 },
      { telefone: "18988880003", nome: "Pizza X", funil: "captacao", etapa_manual: "sem_interesse", nao_contatar: true, apresentado_em: dias(2), captado_em: dias(2), ultima_direcao: "saida", ultima_msg_em: dias(2) },
      ...contatos,
    ];
    const api = apiFalsa({
      crmContatos: vi.fn().mockResolvedValue(leads),
      crmCaptacao: vi.fn().mockResolvedValue({ disponivel: true, ativa: false, apresentacao: "", numero: "5518977776666", conectado: true }),
      captacaoSalvar: vi.fn().mockResolvedValue({ ok: true }),
    });
    await montar(api);
    await act(async () => { botao("Captação Pedido Prime").click(); });
    const t = container.textContent;
    expect(t).toContain("Padaria do Zé");
    expect(t).not.toContain("Maria Souza");
    const cartao = (nome) => [...container.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith(nome));
    expect(cartao("Aguardando retorno").textContent).toMatch(/1$/); // apresentação sem resposta há 3 dias
    expect(cartao("Interessado").textContent).toMatch(/1$/);
    expect(cartao("Sem interesse").textContent).toMatch(/1$/);
    // fila: interessado primeiro, depois quem não respondeu; sem interesse nunca entra
    await act(async () => { botao("Para abordar").click(); });
    const itens = [...container.querySelectorAll('ul[aria-label="Contatos"] li')].map((li) => li.textContent);
    expect(itens).toHaveLength(2);
    expect(itens[0]).toContain("Burger Top");
    expect(container.textContent).toContain("Captação automática");
    await act(async () => { botao("Ligar captação").click(); });
    expect(api.captacaoSalvar).toHaveBeenCalledWith(9, { ativa: true });
    await act(async () => { botao("Link, QR e texto").click(); });
    expect(container.querySelector('input[aria-label="Link da captação"]').value).toContain("https://wa.me/5518977776666?text=");
  });
});
