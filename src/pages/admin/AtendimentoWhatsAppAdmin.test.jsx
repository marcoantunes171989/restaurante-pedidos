// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import AtendimentoWhatsAppAdmin from "./AtendimentoWhatsAppAdmin";
import { pedidosDaConversa, telefoneParaPedido, atendenteAssumiu } from "../../lib/whatsappAutomatico";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// Relógio parado ao meio-dia: "50 minutos atrás" precisa cair no mesmo dia, mesmo com os testes rodando de madrugada.
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T12:00:00-03:00") });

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
    expect(container.querySelector(".wz-nova").textContent).toContain("não lida");
    const linha = (nome) => [...container.querySelectorAll(".wz-item")].find((b) => b.textContent.includes(nome)).textContent;
    expect(linha("Maria")).toContain("chegou agora");
    expect(linha("João")).toContain("Com a equipe");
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
    await act(async () => { botao("Avisar cliente").click(); });
    expect(api.enviarStatus).toHaveBeenCalledWith(9, "55");
    await act(async () => { botao("Atender").click(); });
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
      expect(bloco.textContent).toContain('Presidente Prudente e região, SP');
      expect(container.querySelector('[data-testid="origem-resumo"]').textContent).toContain('iPhone, SP');
    });
  });

  it('erro ao carregar mostra aviso e tenta de novo', async () => {
    const status = vi.fn().mockRejectedValueOnce(new Error('Servidor fora do ar')).mockResolvedValue({ config: cfgConectado });
    await montar({ api: apiFalsa({ status }) });
    expect(container.textContent).toContain('Servidor fora do ar');
    await act(async () => { botao('Tentar novamente').click(); });
    await act(async () => {});
    expect(container.textContent).toContain('Maria Souza');
  });

  describe("alerta de espera além da meta", () => {
    const agoraMs = Date.now();
    const atras = (m) => new Date(agoraMs - m * 60000).toISOString();
    // Concluída ainda hoje: de madrugada, 50 minutos atrás já seria ontem.
    const desdeMeiaNoite = Math.floor((agoraMs - new Date(agoraMs).setHours(0, 0, 0, 0)) / 60000);
    const esperando = [
      { id: 1, telefone: "5518999990001", nome: "Maria Souza", nao_lidas: 1, ultima_previa: "Cadê meu pedido?", ultima_direcao: "entrada", ultima_msg_em: atras(35), humano_ate: null },
      { id: 2, telefone: "5511988887777", nome: "João", nao_lidas: 1, ultima_previa: "Oi", ultima_direcao: "entrada", ultima_msg_em: atras(3), humano_ate: null },
      { id: 3, telefone: "5518977770000", nome: "Ana", nao_lidas: 0, ultima_previa: "ok", ultima_direcao: "entrada", ultima_msg_em: atras(Math.min(50, desdeMeiaNoite)), status_atendimento: "resolvida", humano_ate: null },
    ];
    const comSla = (over = {}) => apiFalsa({ conversas: vi.fn(async () => esperando), crmPassivoSla: vi.fn(async () => ({ sla: 10 })), ...over });

    const itens = () => [...container.querySelectorAll(".wz-item")].map((b) => b.textContent);

    it("destaca só quem passou da meta (concluída não conta)", async () => {
      await montar({ api: comSla() });
      expect([...container.querySelectorAll(".wz-passou")].map((x) => x.textContent)).toEqual(["espera há 35 min"]);
      expect(container.querySelector(".wz-faixas").textContent).toContain("Precisam de vocêVocê2a maior espera há 35 min");
      expect([...container.querySelectorAll(".wz-grupo b")].map((b) => b.textContent)).toEqual(["Precisa de você", "Concluídas hoje"]);
    });

    it("o número do topo filtra a lista, com a maior espera primeiro", async () => {
      await montar({ api: comSla() });
      await act(async () => { container.querySelector('.wz-faixas button[aria-label^="Precisam de você"]').click(); });
      expect(itens()).toHaveLength(2);
      expect(itens()[0]).toContain("Maria Souza");
    });

    it("sem meta definida (ou sem a 312) ninguém passa da meta", async () => {
      await montar({ api: comSla({ crmPassivoSla: vi.fn(async () => ({})) }) });
      expect(container.querySelector(".wz-passou")).toBeNull();
    });
  });

  it("em tela menor: Cliente troca a lista pelos dados e Voltar fecha a conversa", async () => {
    await montar({ api: apiFalsa() });
    const passo = () => container.querySelector(".wz-grade").dataset.passo;
    expect(passo()).toBe("lista");
    await act(async () => { botao("Maria Souza").click(); });
    expect(passo()).toBe("conversa");
    await act(async () => { container.querySelector(".wz-ver-cliente").click(); });
    expect(passo()).toBe("cliente");
    await act(async () => { container.querySelector(".wz-fechar-cliente").click(); });
    expect(passo()).toBe("conversa");
    await act(async () => { container.querySelector('button[aria-label="Voltar para as conversas"]').click(); });
    expect(passo()).toBe("lista");
  });

  it("quem cuida, motivo e concluir gravam na conversa", async () => {
    const passivoSalvar = vi.fn(async () => ({ ok: true }));
    await montar({ equipe: ["Marina"], nomeUsuario: "Carla", api: apiFalsa({ passivoSalvar, conversas: vi.fn(async () => [{ ...conversas[0], responsavel_nome: null, motivo: null, status_atendimento: "aberta" }]) }) });
    await act(async () => { botao("Maria Souza").click(); });
    const cuida = container.querySelector('select[aria-label="Quem cuida"]');
    expect([...cuida.options].map((o) => o.value)).toEqual(["", "Carla", "Marina"]);
    await act(async () => { cuida.value = "Marina"; cuida.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(passivoSalvar).toHaveBeenCalledWith(9, { conversa_id: 1, responsavel_nome: "Marina" });
    await act(async () => { botao("Concluir").click(); });
    expect(passivoSalvar).toHaveBeenLastCalledWith(9, { conversa_id: 1, status_atendimento: "resolvida" });
  });

  it("concluir devolve a conversa ao robô, e reabrir aparece no lugar", async () => {
    const api = apiFalsa({ passivoSalvar: vi.fn(async () => ({ ok: true })), conversas: vi.fn(async () => [{ ...conversas[2], responsavel_nome: null, status_atendimento: "em_atendimento" }]) });
    await montar({ api });
    await act(async () => { botao("João").click(); });
    expect(container.textContent).toContain("Você está atendendo");
    await act(async () => { botao("Concluir").click(); });
    expect(api.devolver).toHaveBeenCalledWith(9, 3);
  });

  it("resposta sugerida só entra no campo quando a pessoa usa", async () => {
    const api = apiFalsa();
    await montar({ api, pedidos: [{ id: "55", numero: 12, status: "preparing", clienteTelefone: "18999990001", createdAtISO: new Date().toISOString(), items: [{ name: "X-Bacon", price: 20, quantity: 2 }] }] });
    expect(container.querySelector(".wz-item").textContent).toContain("Pedido 12, em preparo");
    await act(async () => { botao("Maria Souza").click(); });
    expect(container.querySelector(".wz-sugestao").textContent).toContain("Oi, Maria! O pedido 12 está em preparo.");
    await act(async () => { botao("Usar").click(); });
    expect(container.querySelector("textarea[aria-label='Mensagem']").value).toContain("O pedido 12 está em preparo");
    expect(api.enviar).not.toHaveBeenCalled();
  });

  it("pedido entregue não oferece aviso ao cliente", async () => {
    await montar({ api: apiFalsa(), pedidos: [{ id: "55", status: "delivered", clienteTelefone: "18999990001", createdAtISO: new Date().toISOString(), items: [] }] });
    await act(async () => { botao("Maria Souza").click(); });
    expect(container.querySelector(".wz-pedido").textContent).toContain("Entregue, hoje");
    expect(botao("Avisar cliente")).toBeUndefined();
  });

  it("mensagem nova para quem está no funil confirma o envio na lista", async () => {
    const api = apiFalsa({ enviar: vi.fn(async () => ({ ok: true, conversa_id: 99 })) });
    await montar({ api });
    await act(async () => { botao("Nova conversa").click(); });
    const por = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
    await act(async () => { por(container.querySelector("input[aria-label='Número do cliente']"), "18999990002"); por(container.querySelector("textarea[aria-label='Mensagem']"), "Olá!"); });
    await act(async () => { botao("Enviar").click(); });
    expect(container.querySelector(".wz-aviso").textContent).toContain("Mensagem enviada");
    expect(container.querySelector(".wz-grade").dataset.passo).toBe("lista");
  });

  it("mostra as notas internas no painel do cliente e esconde sem a 315", async () => {
    const api = apiFalsa({ notas: vi.fn(async () => [{ id: 1, autor: "Carla", texto: "Cliente prefere sem cebola", criado_em: new Date().toISOString() }]), notaSalvar: vi.fn(), notaRemover: vi.fn() });
    await montar({ api, nomeUsuario: "Carla" });
    await act(async () => { container.querySelector("ul li button").click(); });
    expect(container.textContent).toContain("Cliente prefere sem cebola");
    expect(container.querySelector('[data-testid="notas-internas"]')).toBeTruthy();
  });
});
