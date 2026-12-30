// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
import FunilVendasAdmin from "./FunilVendasAdmin";
import { montarMenuDoAdmin } from "../../app/menuDoAdmin.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let container; let api; let leads; let conversas;
beforeEach(() => {
  conversas = [
    { id: 70, jid: "5518999990002@s.whatsapp.net", telefone: "5518999990002", nao_lidas: 2, ultima_previa: "Quanto custa?", ultima_msg_em: "2026-12-24T12:00:00Z" },
    { id: 71, jid: "5518988880000@s.whatsapp.net", telefone: "5518988880000", nao_lidas: 1, ultima_previa: "quero um lanche", ultima_msg_em: "2026-12-24T12:01:00Z" },
  ];
  leads = [
    { id: 1, estado: "para_contatar", estabelecimento: "Pizzaria Exemplo", cidade: "Araçatuba", segmento: "Pizzaria", telefone: "18999990001", mensagem_inicial: "Texto pronto" },
    { id: 2, estado: "humano", estabelecimento: "Bar Modelo", telefone: "18999990002", motivo_equipe: "Perguntou o preço" },
    { id: 3, estado: "encerrado", estabelecimento: "Não Aparece", telefone: "18999990003" },
  ];
  api = {
    painel: vi.fn(async () => ({ config: {}, leads: [...leads], agenda: [], whatsapp: { status: "conectado" } })),
    adicionar: vi.fn(async (_l, i) => ({ incluidos: i.length, repetidos: 1, bloqueados: 0, invalidos: 0 })),
    editar: vi.fn(async () => null), mover: vi.fn(async () => null), configSalvar: vi.fn(async () => null),
    conversas: vi.fn(async () => conversas), mensagens: vi.fn(async () => [{ id: 1, direcao: "entrada", origem: "cliente", texto: "Quanto custa?", criado_em: "2026-12-24T12:00:00Z" }]),
    iniciar: vi.fn(async () => { leads[0] = { ...leads[0], estado: "contatado" }; }), enviar: vi.fn(async () => ({ conversa_id: 70 })),
    assumir: vi.fn(async () => null), devolver: vi.fn(async () => null), devolverLead: vi.fn(async () => null), marcarLida: vi.fn(async () => null),
  };
});
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; });
const montar = async () => {
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => { root.render(<FunilVendasAdmin lojaId={5} api={api} />); });
};
const botao = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
const clicar = (el) => act(async () => { el.click(); });
const digitar = (rotulo, valor) => act(async () => {
  const el = document.querySelector(`[aria-label="${rotulo}"]`);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, valor);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});

describe("funil de vendas", () => {
  it("mostra cada cliente na sua coluna", async () => {
    await montar();
    expect(container.querySelector('section[aria-label="Novos contatos"]').textContent).toContain("Pizzaria Exemplo");
    expect(container.querySelector('section[aria-label="Sua vez"]').textContent).toContain("Perguntou o preço");
    expect(container.querySelector('section[aria-label="Sem interesse"]').textContent).toContain("Não Aparece");
  });
  it("no celular a etapa escolhida é a que aparece", async () => {
    await montar();
    const etapa = (n) => container.querySelector(`section[aria-label="${n}"]`).className;
    expect(etapa("Sua vez")).not.toContain("hidden sm:flex"); // começa no que depende de você
    await clicar(container.querySelector('button[aria-label="Novos contatos: 1"]'));
    expect(etapa("Sua vez")).toContain("hidden sm:flex");
    expect(etapa("Novos contatos")).not.toContain("hidden sm:flex");
  });
  it("retorno de quem não autorizou: texto pronto, só sai no clique e o robô continua", async () => {
    leads[1] = { ...leads[1], estado: "contatado", contatado_em: "2026-12-20T12:00:00Z", motivo_equipe: "Hora do retorno: o texto está pronto" };
    await montar();
    await clicar(botao("Bar Modelo"));
    expect(document.querySelector('[aria-label="Mensagem"]').value).toContain("assistente virtual do Marco Antônio");
    expect(api.enviar).not.toHaveBeenCalled();
    await clicar(botao("Enviar"));
    expect(api.enviar).toHaveBeenCalledTimes(1);
    expect(api.mover).toHaveBeenCalledWith(5, 2, "contatado");
    expect(api.devolver).toHaveBeenCalledWith(5, 70);
  });
  it("apresentação marcada: botões da reunião só aparecem quando o cartão já tem link", async () => {
    leads[1] = { ...leads[1], estado: "agendado", motivo_equipe: null };
    await montar();
    await clicar(botao("Bar Modelo"));
    expect(document.querySelector('[aria-label="Mensagem"]')).toBeTruthy();
    expect(botao("Criar reunião")).toBeUndefined();
    expect(botao("Enviar o link")).toBeUndefined();
    act(() => root.unmount()); container.remove();
    leads[1] = { ...leads[1], perfil: { reuniao: { link: "https://meet.google.com/abc-defg-hij" } } };
    await montar();
    await clicar(botao("Bar Modelo"));
    expect(botao("Enviar o link de novo")).toBeTruthy();
  });
  it("link de vendas: muda com o canal e avisa quando o robô está desligado", async () => {
    api.painel = vi.fn(async () => ({ config: {}, leads: [], agenda: [], whatsapp: { status: "conectado", numero: "5518999990000" } }));
    await montar();
    await clicar([...document.querySelectorAll("[role=tab]")].find((x) => x.textContent === "Captar clientes"));
    const link = () => container.querySelector('[data-testid="link-vendas"]').textContent;
    expect(link()).toMatch(/^https:\/\/wa\.me\/5518999990000\?text=.*%28Instagram%29$/);
    expect(new URL(link()).searchParams.get("text")).toBe("Oi! Quero conhecer o Pedido Prime. (Instagram)");
    await clicar(botao("Panfleto"));
    expect(decodeURIComponent(link())).toContain("(Panfleto)");
    expect(container.textContent).toContain("Ligue o robô do funil");
  });
  it("contatos do dia: mostra a base na ordem das cidades, importa e liga", async () => {
    api.loteResumo = vi.fn(async () => ({ estoque: { Birigui: 82, Guararapes: 13, "Presidente Prudente": 900 }, sem_contato: 0, ultimo_dia: null, ultimo_total: 0 }));
    api.loteImportar = vi.fn(async () => ({ inseridos: 95, duplicados: 0, bloqueados: 0, invalidos: 0 }));
    await montar();
    await clicar(botao("Captar clientes"));
    const s = container.querySelector('section[aria-label="Contatos do dia pela base de CNPJ"]');
    expect(s.textContent).toContain("Guararapes (13), Birigui (82)");
    expect(s.textContent).toContain("95 · cerca de 7 dias úteis");
    const doc = { origem: "cnpj_rfb", leads: [{ cnpj: "1" }] };
    const input = s.querySelector("input[type=file]");
    Object.defineProperty(input, "files", { value: [{ text: async () => JSON.stringify(doc) }], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.loteImportar).toHaveBeenCalledWith(5, doc);
    expect(s.textContent).toContain("95 novos na base");
    await clicar(document.querySelector('[aria-label="Ligar contatos do dia"]'));
    expect(api.configSalvar).toHaveBeenCalledWith(5, expect.objectContaining({ captacao_diaria: true, captacao_por_dia: 15 }));
  });
  it("liga o retorno automático, que nasce desligado", async () => {
    await montar();
    await clicar(document.querySelector('[aria-label="Ligar retorno automático"]'));
    expect(api.configSalvar).toHaveBeenCalledWith(5, expect.objectContaining({ retorno_ativo: true }));
  });
  it("a primeira mensagem vem pronta, pode ser editada e só sai no clique, uma vez", async () => {
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    expect(document.querySelector('[aria-label="Primeira mensagem"]').value).toBe("Texto pronto");
    expect(api.iniciar).not.toHaveBeenCalled();
    await digitar("Primeira mensagem", "Texto revisado");
    const enviar = botao("Enviar primeira mensagem");
    await act(async () => { enviar.click(); enviar.click(); });
    expect(api.iniciar).toHaveBeenCalledTimes(1);
    expect(api.iniciar).toHaveBeenCalledWith(5, 1, "Texto revisado");
    expect(container.textContent).toContain("Primeira mensagem enviada");
    expect(document.querySelector('[aria-label="Mensagem"]').value).toBe("");
  });
  it("o nome do contato e o botão mudam o texto; o nome fica no cartão", async () => {
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    await digitar("Nome do contato", "Ana");
    const texto = () => document.querySelector('[aria-label="Primeira mensagem"]').value;
    expect(texto()).toMatch(/^Oi, Ana, tudo bem/);
    await act(async () => { document.querySelector('[aria-label="Nome do contato"]').dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(api.editar).toHaveBeenCalledWith(5, 1, { nome: "Ana" });
    const antes = texto();
    await clicar(botao("Gerar outro texto"));
    expect(texto()).not.toBe(antes);
    expect(api.iniciar).not.toHaveBeenCalled();
  });
  it("só entra na fila automática quem autorizou, e dá para tirar", async () => {
    api.autorizar = vi.fn(async (_l, _id, como) => { leads[0] = { ...leads[0], consentimento_como: como, consentimento_em: como && "2026-12-24", proxima_acao_em: como && "2026-12-24" }; });
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    expect(botao("Enviar automaticamente")).toBeUndefined();
    await digitar("Como autorizou o contato", "Ligação");
    await clicar(botao("Enviar automaticamente"));
    expect(api.autorizar).toHaveBeenCalledWith(5, 1, "Ligação", "Texto pronto");
    expect(container.textContent).toContain("Na fila do envio automático · autorizou: Ligação");
    await clicar(botao("Tirar da fila"));
    expect(api.autorizar).toHaveBeenLastCalledWith(5, 1, null, null);
    expect(api.iniciar).not.toHaveBeenCalled();
  });
  it("robô desligado aparece em vermelho nas conversas e liga dali mesmo", async () => {
    await montar();
    await clicar(botao("Conversas"));
    expect(container.querySelector('[role="alert"]').textContent).toContain("ninguém está respondendo");
    await clicar(botao("Ligar robô"));
    expect(api.configSalvar).toHaveBeenCalledWith(5, expect.objectContaining({ ativo: true, numero_loja_id: 5 }));
  });
  it("no celular o link abre o aplicativo e avisa de qual número enviar", async () => {
    window.matchMedia = () => ({ matches: true });
    api.painel = vi.fn(async () => ({ config: {}, leads: [...leads], agenda: [], whatsapp: { status: "conectado", numero: "5518999990000" } }));
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    const a = [...document.querySelectorAll("a")].find((x) => x.textContent === "Abrir no WhatsApp");
    expect(a.getAttribute("href")).toBe("whatsapp://send?phone=5518999990001&text=Texto%20pronto");
    await act(async () => { a.addEventListener("click", (e) => e.preventDefault()); a.click(); });
    expect(container.textContent).toContain("de outro número o robô não continua");
    delete window.matchMedia;
  });
  it("sem WhatsApp conectado não envia; dá para mandar pelo celular e marcar", async () => {
    api.painel = vi.fn(async () => ({ config: {}, leads: [...leads], agenda: [], whatsapp: { status: "desconectado" } }));
    await montar();
    await clicar(botao("Pizzaria Exemplo"));
    expect(botao("Enviar primeira mensagem").disabled).toBe(true);
    expect([...document.querySelectorAll("a")].find((a) => a.textContent.includes("Abrir no WhatsApp")).href).toBe("https://wa.me/5518999990001?text=Texto%20pronto");
    await clicar(botao("Já enviei"));
    expect(api.mover).toHaveBeenCalledWith(5, 1, "contatado");
  });
  it("a aba Conversas mostra só o funil, responde e devolve ao robô", async () => {
    await montar();
    await clicar(botao("Conversas"));
    await act(async () => { await new Promise((r) => { setTimeout(r, 10); }); });
    expect(container.textContent).toContain("Quanto custa?");
    expect(container.textContent).not.toContain("quero um lanche");
    await clicar(botao("Bar Modelo"));
    expect(api.marcarLida).toHaveBeenCalledWith(5, 70);
    await digitar("Mensagem", "Te explico na apresentação");
    await clicar(botao("Enviar"));
    expect(api.enviar).toHaveBeenCalledWith(5, { conversaId: 70, texto: "Te explico na apresentação" });
    await clicar([...document.querySelectorAll('[aria-label="Quem responde este cliente"] button')][0]);
    expect(api.devolver).toHaveBeenCalledWith(5, 70);
    expect(api.devolverLead).toHaveBeenCalledWith(5, 2);
  });
  it("inclui um cliente já com a mensagem pronta", async () => {
    await montar();
    await clicar(botao("Captar clientes"));
    await digitar("Estabelecimento", "Lanches Teste");
    await digitar("WhatsApp com DDD", "(18) 99999-0009");
    await clicar(botao("Colocar no funil"));
    expect(api.adicionar).toHaveBeenCalledWith(5, [expect.objectContaining({ estabelecimento: "Lanches Teste", mensagem: expect.stringContaining("Sou o Marco Antônio") })]);
    expect(container.textContent).toContain("1 no funil · 1 já estavam");
  });
  it("inclui uma lista colada e mostra o que ficou de fora", async () => {
    await montar();
    await clicar(botao("Captar clientes"));
    await clicar(botao("Lista"));
    await digitar("Lista de clientes", "A; 18999990011\nB; 18999990012\nsem fone");
    expect(container.querySelector('[role="alert"]').textContent).toContain("sem fone");
    await clicar(botao("Colocar 2 no funil"));
    expect(api.adicionar.mock.calls[0][1]).toHaveLength(2);
  });
  it("os dois robôs têm botões independentes no mesmo número", async () => {
    let config = {}; let loja = true;
    api.painel = vi.fn(async () => ({ config, leads: [], agenda: [], whatsapp: { status: "conectado", robo_ativo: loja } }));
    api.configSalvar = vi.fn(async (_l, c) => { config = c; });
    api.atendimentoLoja = vi.fn(async (_l, v) => { loja = v; });
    await montar();
    await clicar(document.querySelector('[aria-label="Ligar robô do funil"]'));
    expect(config).toMatchObject({ ativo: true, numero_loja_id: 5 }); // sempre dividindo o número: não toma os pedidos
    expect(api.atendimentoLoja).not.toHaveBeenCalled();
    await clicar(document.querySelector('[aria-label="Desligar atendimento da loja"]'));
    expect(api.atendimentoLoja).not.toHaveBeenCalled(); // um toque só não desliga
    await clicar(botao("Sim, desligar"));
    expect(api.atendimentoLoja).toHaveBeenCalledWith(5, false);
    expect(config.ativo).toBe(true);
    expect(document.querySelector('[aria-label="Ligar atendimento da loja"]')).not.toBeNull();
  });
  it("libera e encerra a demonstração de um cliente", async () => {
    api.demonstracao = vi.fn(async (_l, id, min) => { leads.find((l) => l.id === id).perfil = min ? { demo_ate: new Date(Date.now() + min * 60_000).toISOString() } : {}; });
    await montar();
    await clicar(botao("Bar Modelo"));
    await clicar(botao("Liberar demonstração por 1 hora"));
    expect(api.demonstracao).toHaveBeenCalledWith(5, 2, 60);
    expect(container.textContent).toContain("Demonstração até");
    await clicar(botao("Encerrar demonstração"));
    expect(api.demonstracao).toHaveBeenLastCalledWith(5, 2, 0);
  });
  it("venda fechada pede o valor e só grava ao confirmar", async () => {
    api.fechar = vi.fn(async () => null);
    await montar();
    await clicar(botao("Bar Modelo"));
    await digitar("Etapa do funil", "convertido");
    expect(api.mover).not.toHaveBeenCalled();
    expect(api.fechar).not.toHaveBeenCalled();
    await digitar("Valor da venda", "250,50");
    await clicar(botao("Confirmar venda"));
    expect(api.fechar).toHaveBeenCalledWith(5, 2, 250.5);
    expect(container.textContent).toContain("Venda registrada");
  });
  it("sem interesse exige o motivo da perda", async () => {
    api.perder = vi.fn(async () => null);
    await montar();
    await clicar(botao("Bar Modelo"));
    await digitar("Etapa do funil", "encerrado");
    expect(botao("Confirmar").disabled).toBe(true);
    await digitar("Motivo da perda", "Já usa outro sistema");
    await clicar(botao("Confirmar"));
    expect(api.perder).toHaveBeenCalledWith(5, 2, "Já usa outro sistema");
    expect(api.mover).not.toHaveBeenCalled();
  });
  it("pediu para não receber contato: bloqueia o número, pelo cartão ou digitando", async () => {
    api.bloquear = vi.fn(async () => null); api.perder = vi.fn(async () => null);
    await montar();
    await clicar(botao("Bar Modelo"));
    await digitar("Etapa do funil", "encerrado");
    await digitar("Motivo da perda", "Pediu para não receber contato");
    await clicar(botao("Confirmar"));
    expect(api.bloquear).toHaveBeenLastCalledWith(5, "18999990002");
    expect(api.perder).not.toHaveBeenCalled();
    await clicar(botao("Captar clientes"));
    expect(botao("Bloquear").disabled).toBe(true);
    await digitar("Número para bloquear", "(18) 98888-7777");
    await clicar(botao("Bloquear"));
    expect(api.bloquear).toHaveBeenLastCalledWith(5, "18988887777");
    expect(container.textContent).toContain("Número bloqueado");
  });
  it("a configuração traz a antecedência e o prazo da agenda", async () => {
    await montar();
    await clicar(botao("Configuração"));
    await digitar("Antecedência mínima (horas)", "24");
    await digitar("Oferecer até (dias à frente)", "15");
    await clicar(botao("Salvar configuração"));
    expect(api.configSalvar).toHaveBeenCalledWith(5, expect.objectContaining({ antecedencia_h: 24, dias_a_frente: 15, duracao_min: 30 }));
  });
  it("apresentação que já passou pede o resultado; a futura só pode ser cancelada", async () => {
    leads[1] = { ...leads[1], estado: "agendado", motivo_equipe: null };
    let inicio = "2026-12-01T12:00:00Z";
    api.apresentacao = vi.fn(async () => null);
    api.painel = vi.fn(async () => ({ config: {}, leads: [...leads], whatsapp: { status: "conectado" }, agenda: [{ id: 30, lead_id: 2, inicio, status: "marcado" }] }));
    await montar();
    expect(container.textContent).toContain("informe o resultado");
    await clicar(botao("Bar Modelo"));
    expect(botao("Cancelar apresentação")).toBeUndefined();
    await clicar(botao("Não compareceu"));
    expect(api.apresentacao).toHaveBeenCalledWith(5, 30, "faltou");
    act(() => root.unmount()); container.remove();
    inicio = "2099-12-01T12:00:00Z";
    await montar();
    await clicar(botao("Bar Modelo"));
    expect(botao("Realizada")).toBeUndefined();
    expect(botao("Cancelar apresentação")).toBeDefined();
  });
  it("a empresa de vendas vê só o WhatsApp; os restaurantes mantêm o menu completo", () => {
    const itens = (p) => montarMenuDoAdmin(p).flatMap((g) => g.itens).map((i) => i.id);
    expect(itens({ isSuperAdmin: true, prefixoLoja: "PPV" })).toEqual(["whatsapp", "whatsapp-funil", "whatsapp-config"]);
    const restaurante = itens({ isSuperAdmin: true, prefixoLoja: "HAM" });
    expect(restaurante).toEqual(expect.arrayContaining(["whatsapp-crm", "products", "mesas", "caixa"]));
    expect(restaurante).not.toContain("whatsapp-agente");
    expect(restaurante).not.toContain("whatsapp-captacao");
  });
});
