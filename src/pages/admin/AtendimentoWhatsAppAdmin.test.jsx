// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import AtendimentoWhatsAppAdmin from "./AtendimentoWhatsAppAdmin";
import { pedidosDaConversa, telefoneParaPedido, atendenteAssumiu } from "../../lib/whatsappAutomatico";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });

async function montar(props) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => { root.render(<AtendimentoWhatsAppAdmin lojaId={9} intervaloMs={60000} {...props} />); });
  await act(async () => {});
}
const botao = (txt) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(txt));
const futuro = new Date(Date.now() + 3600_000).toISOString();

const conversas = [
  { id: 1, telefone: "5518999990001", nome: "Maria Souza", nao_lidas: 2, ultima_previa: "Cadê meu pedido?", ultima_direcao: "entrada", ultima_msg_em: new Date().toISOString(), humano_ate: null },
  { id: 2, telefone: "5518996075887", nome: "Loja", nao_lidas: 0, ultima_previa: "arte", ultima_direcao: "saida", ultima_msg_em: new Date().toISOString() },
  { id: 3, telefone: "5511988887777", nome: "João", nao_lidas: 0, ultima_previa: "ok", ultima_direcao: "saida", ultima_msg_em: new Date().toISOString(), humano_ate: futuro },
];
const cfgConectado = { status: "conectado", numero_conectado: "5518996075887", respostas_rapidas: [{ titulo: "Pix", texto: "Chave Pix: 123" }] };

function apiFalsa(over = {}) {
  return {
    status: vi.fn(async () => ({ config: cfgConectado })),
    conversas: vi.fn(async () => conversas),
    mensagensDaConversa: vi.fn(async () => [
      { id: 10, direcao: "entrada", origem: "cliente", texto: "Cadê meu pedido?", criado_em: new Date().toISOString() },
      { id: 11, direcao: "saida", origem: "aviso", texto: "Seu pedido está em preparo.", pedido_id: "55", criado_em: new Date().toISOString() },
    ]),
    marcarLida: vi.fn(async () => ({ ok: true })),
    enviar: vi.fn(async () => ({ ok: true, conversa_id: 1 })),
    assumir: vi.fn(async () => ({ ok: true })),
    devolver: vi.fn(async () => ({ ok: true })),
    enviarStatus: vi.fn(async () => ({ ok: true })),
    ...over,
  };
}

describe("AtendimentoWhatsAppAdmin", () => {
  it("sem WhatsApp conectado pede para conectar", async () => {
    const ir = vi.fn();
    await montar({ api: apiFalsa({ status: async () => ({ config: { status: "desconectado" } }) }), onIrConfiguracao: ir });
    expect(container.textContent).toContain("Conecte o WhatsApp da loja");
    await act(async () => { botao("Conectar WhatsApp").click(); });
    expect(ir).toHaveBeenCalled();
  });

  it("lista conversas sem o chat do próprio número, com não lidas e quem atende", async () => {
    await montar({ api: apiFalsa() });
    expect(container.textContent).toContain("Maria Souza");
    expect(container.textContent).toContain("João");
    expect(container.textContent).not.toContain("arte");
    expect(container.querySelector('select[aria-label="Filtrar conversas"]').textContent).toContain("Não lidas (1)"); // contador no filtro
    expect(container.textContent).toContain("Atendente");
    expect(container.textContent).toContain("Robô");
  });

  it("abre a conversa, marca como lida, usa resposta rápida e envia pelo painel", async () => {
    const api = apiFalsa();
    const pedidos = [{ id: "55", status: "preparing", clienteTelefone: "18999990001", table: "Externo · Retirada", items: [{ price: 20, quantity: 2 }], createdAtISO: new Date().toISOString() }];
    await montar({ api, pedidos });
    await act(async () => { botao("Maria Souza").click(); });
    expect(api.marcarLida).toHaveBeenCalledWith(9, 1);
    expect(container.textContent).toContain("Seu pedido está em preparo.");
    expect(container.textContent).toContain("Pedido Nº 55");
    expect(container.textContent).toContain("Em preparo");
    await act(async () => { botao("Pix").click(); });
    const area = container.querySelector("textarea[aria-label='Mensagem']");
    expect(area.value).toBe("Chave Pix: 123");
    await act(async () => { botao("Enviar").click(); });
    expect(api.enviar).toHaveBeenCalledWith(9, { conversaId: 1, texto: "Chave Pix: 123" });
    await act(async () => { botao("Enviar status atual").click(); });
    expect(api.enviarStatus).toHaveBeenCalledWith(9, "55");
    await act(async () => { container.querySelector("button[title='Assumir conversa']").click(); });
    expect(api.assumir).toHaveBeenCalledWith(9, 1);
  });

  it("nova conversa envia para o número digitado", async () => {
    const api = apiFalsa();
    await montar({ api });
    await act(async () => { botao("Nova conversa").click(); });
    const num = container.querySelector("input[aria-label='Número do cliente']");
    const area = container.querySelector("textarea[aria-label='Mensagem']");
    const setter = (el, v) => { const p = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(p, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
    await act(async () => { setter(num, "18999990002"); setter(area, "Olá!"); });
    await act(async () => { botao("Enviar").click(); });
    expect(api.enviar).toHaveBeenCalledWith(9, { numero: "18999990002", nome: "", texto: "Olá!" });
  });
});

describe("helpers do atendimento", () => {
  it("telefone da conversa casa com o do pedido", () => {
    expect(telefoneParaPedido("5518999990001")).toBe("18999990001");
    const pedidos = [{ id: "a", clienteTelefone: "18999990001", createdAtISO: "2026-11-30T10:00:00Z" }, { id: "b", clienteTelefone: "11911112222" }, { id: "c", clienteTelefone: "(18) 99999-0001", createdAtISO: "2026-11-30T12:00:00Z" }];
    expect(pedidosDaConversa({ telefone: "5518999990001" }, pedidos).map((p) => p.id)).toEqual(["c", "a"]);
    expect(pedidosDaConversa({ telefone: "" }, pedidos)).toEqual([]);
  });
  it("atendente assumiu só enquanto humano_ate está no futuro", () => {
    expect(atendenteAssumiu({ humano_ate: futuro })).toBe(true);
    expect(atendenteAssumiu({ humano_ate: "2020-01-01T00:00:00Z" })).toBe(false);
    expect(atendenteAssumiu({})).toBe(false);
  });

  describe('de onde o cliente fala (migration 251)', () => {
    const msgs = async () => [{ id: 10, direcao: 'entrada', origem: 'cliente', texto: 'Oi', evolution_id: '3A0123456789ABCDEF01', criado_em: new Date().toISOString() }];
    it('bloqueado por padrão: não mostra aparelho nem região', async () => {
      await montar({ api: apiFalsa({ mensagensDaConversa: vi.fn(msgs) }) });
      await act(async () => { botao('Maria Souza').click(); });
      expect(container.querySelector('[data-testid="origem-cliente"]')).toBeNull();
      expect(container.textContent).not.toContain('iPhone');
    });
    it('liberado pelo super admin: mostra aparelho e região pelo DDD', async () => {
      await montar({ api: apiFalsa({ mensagensDaConversa: vi.fn(msgs), exibirOrigem: vi.fn(async () => true) }) });
      await act(async () => { botao('Maria Souza').click(); });
      const bloco = container.querySelector('[data-testid="origem-cliente"]');
      expect(bloco.textContent).toContain('iPhone');
      expect(bloco.textContent).toContain('Presidente Prudente e região · SP');
      expect(bloco.textContent).toContain('só aparece se o cliente compartilhar');
      expect(container.querySelector('[data-testid="origem-resumo"]').textContent).toContain('iPhone · SP');
    });
  });

  it('erro ao carregar mostra aviso e tenta de novo', async () => {
    const status = vi.fn().mockRejectedValueOnce(new Error('Servidor fora do ar')).mockResolvedValue({ config: cfgConectado });
    await montar({ api: apiFalsa({ status }) });
    expect(container.textContent).toContain('Servidor fora do ar');
    await act(async () => { botao('Tentar de novo').click(); });
    await act(async () => {});
    expect(container.textContent).toContain('Atendimento WhatsApp');
  });

  describe("alerta de espera além da meta", () => {
    const agoraMs = Date.now();
    const atras = (m) => new Date(agoraMs - m * 60000).toISOString();
    const esperando = [
      { id: 1, telefone: "5518999990001", nome: "Maria Souza", nao_lidas: 1, ultima_previa: "Cadê meu pedido?", ultima_direcao: "entrada", ultima_msg_em: atras(35), humano_ate: null },
      { id: 2, telefone: "5511988887777", nome: "João", nao_lidas: 1, ultima_previa: "Oi", ultima_direcao: "entrada", ultima_msg_em: atras(3), humano_ate: null },
      { id: 3, telefone: "5518977770000", nome: "Ana", nao_lidas: 0, ultima_previa: "ok", ultima_direcao: "entrada", ultima_msg_em: atras(50), status_atendimento: "resolvida", humano_ate: null },
    ];
    const comSla = (over = {}) => apiFalsa({ conversas: vi.fn(async () => esperando), crmPassivoSla: vi.fn(async () => ({ sla: 10 })), ...over });

    it("mostra o banner e o tempo só de quem passou da meta (resolvida não conta)", async () => {
      await montar({ api: comSla() });
      const banner = container.querySelector('[data-testid="alerta-espera"]');
      expect(banner.textContent).toContain("1 conversa(s) esperando além da meta de 10 min");
      expect(banner.textContent).toContain("35 min");
      expect(container.querySelector("ul").textContent).toContain("35 min");
      expect(container.querySelector("ul").textContent).not.toMatch(/(?<!\d)3 min/);
    });

    it("'Ver quem espera' filtra a lista", async () => {
      await montar({ api: comSla() });
      await act(async () => { botao("Ver quem espera").click(); });
      const itens = [...container.querySelectorAll("ul li")].map((li) => li.textContent);
      expect(itens.some((t) => t.includes("Maria Souza"))).toBe(true);
      expect(itens.some((t) => t.includes("João"))).toBe(false);
    });

    it("sem meta definida (ou sem a 312) não mostra alerta", async () => {
      await montar({ api: comSla({ crmPassivoSla: vi.fn(async () => ({})) }) });
      expect(container.querySelector('[data-testid="alerta-espera"]')).toBeNull();
    });
  });

  it("em tela estreita os dados do cliente abrem na janela central", async () => {
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    try {
      await montar({ api: apiFalsa() });
      await act(async () => { botao("Maria Souza").click(); });
      expect(container.querySelector('[data-testid="situacao-cardapio"]')).toBeNull();
      await act(async () => { container.querySelector('button[aria-label="Dados do cliente"]').click(); });
      const janela = container.querySelector('[role="dialog"][aria-label="Dados do cliente"]');
      expect(janela.querySelector('[data-testid="situacao-cardapio"]')).toBeTruthy();
      await act(async () => { janela.querySelector('button[aria-label="Fechar"]').click(); });
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally { delete window.matchMedia; }
  });

  it("mostra as notas internas no painel do cliente e esconde sem a 315", async () => {
    const api = apiFalsa({ notas: vi.fn(async () => [{ id: 1, autor: "Carla", texto: "Cliente prefere sem cebola", criado_em: new Date().toISOString() }]), notaSalvar: vi.fn(), notaRemover: vi.fn() });
    await montar({ api, nomeUsuario: "Carla" });
    await act(async () => { container.querySelector("ul li button").click(); });
    expect(container.textContent).toContain("Cliente prefere sem cebola");
    expect(container.querySelector('[data-testid="notas-internas"]')).toBeTruthy();
  });
});
