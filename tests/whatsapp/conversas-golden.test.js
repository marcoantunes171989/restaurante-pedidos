import { describe, it, expect, vi } from "vitest";
import { conversarComIA, montarSystemPrompt, FERRAMENTAS_IA } from "../../supabase/functions/whatsapp-evolution/ia.js";

// Conversas "de ouro": a IA é simulada por um roteiro de respostas (tool_use / texto) e conferimos o que o
// nosso código faz com cada uma. Se uma mudança de prompt, de ferramenta ou de fluxo quebrar um desses
// caminhos críticos, o teste falha. (Não chama a Anthropic.)

const texto = (t) => ({ stop_reason: "end_turn", content: [{ type: "text", text: t }] });
const ferramenta = (name, input, id = "tu_1") => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id, name, input }] });
const roteiro = (...respostas) => {
  const create = vi.fn();
  respostas.forEach((r) => create.mockResolvedValueOnce(r));
  return { beta: { messages: { create } } };
};
const acoesBase = () => ({
  registrarPedido: vi.fn().mockResolvedValue({ pedidoId: "P-77", total: 51.9, instrucao: "confirme" }),
  consultarPedidos: vi.fn().mockResolvedValue([]),
  chamarAtendente: vi.fn().mockResolvedValue({ ok: true }),
  encaminharEquipe: vi.fn().mockResolvedValue({ ok: true }),
});
const rodar = (client, acoes, over = {}) => conversarComIA({ client, system: "s", historico: [], texto: "oi", contexto: "", acoes, ...over });

const PEDIDO = { itens: [{ produto_id: 1, quantidade: 2 }], tipo_entrega: "retirada", forma_pagamento: "pix", troco_para: 0, nome_cliente: "Ana", observacao_pedido: "", endereco: {} };

describe("conversas de ouro — pedido", () => {
  it("cliente confirma → registra pedido e responde com o texto da IA", async () => {
    const acoes = acoesBase();
    const client = roteiro(ferramenta("registrar_pedido", PEDIDO), texto("Pedido *P-77* enviado! 🎉"));
    const r = await rodar(client, acoes, { texto: "sim, pode fechar" });
    expect(acoes.registrarPedido).toHaveBeenCalledTimes(1);
    expect(r.pedidoId).toBe("P-77");
    expect(r.resposta).toContain("P-77");
    // o resultado da ferramenta volta para a IA na 2ª chamada
    const segunda = client.beta.messages.create.mock.calls[1][0].messages.at(-1);
    expect(segunda.content[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu_1" });
  });

  it("a ferramenta de pedido NÃO aceita preço: o preço só vem do banco", () => {
    const f = FERRAMENTAS_IA.find((x) => x.name === "registrar_pedido");
    const props = JSON.stringify(f.input_schema);
    expect(props).not.toMatch(/"(preco|price|valor|total)"/i);
    expect(f.input_schema.additionalProperties).toBe(false);
  });

  it("pedido recusado pelo banco (erro) → a IA explica; nenhum pedido é dado como registrado", async () => {
    const acoes = acoesBase();
    acoes.registrarPedido.mockResolvedValue({ erro: "Produto indisponível" });
    const client = roteiro(ferramenta("registrar_pedido", PEDIDO), texto("Esse item acabou, quer trocar?"));
    const r = await rodar(client, acoes);
    expect(r.pedidoId).toBeNull();
    const retorno = client.beta.messages.create.mock.calls[1][0].messages.at(-1).content[0];
    expect(retorno.is_error).toBe(true);
  });

  it("falha inesperada da ferramenta não derruba a conversa", async () => {
    const acoes = acoesBase();
    acoes.registrarPedido.mockRejectedValue(new Error("timeout do banco"));
    const client = roteiro(ferramenta("registrar_pedido", PEDIDO), texto("Tive um problema, pode repetir?"));
    const r = await rodar(client, acoes);
    expect(r.pedidoId).toBeNull();
    expect(r.resposta).toContain("problema");
  });
});

describe("conversas de ouro — equipe e segurança", () => {
  it("cliente pede uma pessoa → chama o atendente e nunca fica sem resposta", async () => {
    const acoes = acoesBase();
    const client = roteiro(ferramenta("chamar_atendente", { motivo: "quer falar com alguém" }), { stop_reason: "end_turn", content: [] });
    const r = await rodar(client, acoes, { texto: "quero falar com uma pessoa" });
    expect(acoes.chamarAtendente).toHaveBeenCalledWith({ motivo: "quer falar com alguém" });
    expect(r.chamouAtendente).toBe(true);
    expect(r.resposta).toMatch(/equipe/i);
  });

  it("assunto que depende da loja (reclamação) → encaminha para a equipe", async () => {
    const acoes = acoesBase();
    const client = roteiro(ferramenta("encaminhar_para_equipe", { motivo: "lanche frio" }), texto("Sinto muito! Vou verificar com a equipe."));
    const r = await rodar(client, acoes);
    expect(acoes.encaminharEquipe).toHaveBeenCalled();
    expect(r.avisouEquipe).toBe(true);
  });

  it("recusa do modelo (refusal) → oferece o atendente e não registra nada", async () => {
    const acoes = acoesBase();
    const client = roteiro({ stop_reason: "refusal", content: [] });
    const r = await rodar(client, acoes);
    expect(r.recusou).toBe(true);
    expect(r.resposta).toMatch(/atendente/i);
    expect(acoes.registrarPedido).not.toHaveBeenCalled();
  });

  it("ferramenta desconhecida é tratada como erro, sem executar nada", async () => {
    const acoes = acoesBase();
    const client = roteiro(ferramenta("apagar_tudo", {}), texto("Não consegui fazer isso."));
    await rodar(client, acoes);
    const retorno = client.beta.messages.create.mock.calls[1][0].messages.at(-1).content[0];
    expect(retorno.is_error).toBe(true);
    expect(acoes.registrarPedido).not.toHaveBeenCalled();
  });

  it("laço infinito de ferramentas termina e pede para a equipe confirmar", async () => {
    const acoes = acoesBase();
    const create = vi.fn().mockResolvedValue(ferramenta("consultar_meus_pedidos", {}));
    const r = await rodar({ beta: { messages: { create } } }, acoes, { maxVoltas: 3 });
    expect(create).toHaveBeenCalledTimes(3);
    expect(r.resposta).toMatch(/equipe|instante/i);
  });
});

describe("prompt — regras que não podem sumir", () => {
  const prompt = montarSystemPrompt({ loja: { nome: "Burger Station" }, cardapioTexto: "## Lanches\n[produto_id 1] X-Burger — R$ 25,90", indisponiveisHojeTexto: "" });
  it.each([
    ["nunca inventar o que não sabe", /NÃO invente/],
    ["chamar atendente quando pedirem uma pessoa", /chamar_atendente/],
    ["ser honesto sobre ser assistente virtual", /assistente virtual/],
    ["nunca afirmar ser humano", /Nunca afirme ser humano/],
    ["só registrar pedido depois da confirmação", /registrar_pedido/],
  ])("mantém: %s", (_, re) => expect(prompt).toMatch(re));
  it("inclui o cardápio da loja", () => expect(prompt).toContain("X-Burger"));
});
