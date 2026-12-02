import { describe, it, expect, vi } from "vitest";
import {
  montarCardapioTexto, montarIndisponiveisHojeTexto, montarSystemPrompt, montarContextoTurno, conversarComIA, itensParaRpc,
  enderecoParaRpc, enderecoEmTexto, regrasDaLoja, FERRAMENTAS_IA, MODELO_IA,
} from "../../supabase/functions/whatsapp-evolution/ia.js";

const produtos = [
  { id: 2, nome: "Coca 350ml", categoria: "Bebidas", preco: 6, disponivel: true },
  { id: 1, nome: "X-Burger", categoria: "Lanches", preco: 25, descricao: "Pão, carne", ingredientes: ["cebola", "picles"], adicionais: [{ nome: "Bacon", preco: 4 }] },
  { id: 3, nome: "Esgotado", categoria: "Lanches", preco: 10, disponivel: false },
];
const grupos = [{ id: 10, produto_id: 1, nome: "Ponto", obrigatorio: true, min_select: 1, max_select: 1 }];
const opcoes = [{ id: 100, grupo_id: 10, nome: "Ao ponto", preco_delta: 0 }, { id: 101, grupo_id: 10, nome: "Bem passado", preco_delta: 0 }];

describe("cardápio no prompt", () => {
  it("lista só disponíveis, por categoria, com ids, adicionais e grupos obrigatórios", () => {
    const t = montarCardapioTexto({ produtos, grupos, opcoes });
    expect(t).not.toContain("Esgotado");
    expect(t.indexOf("## Bebidas")).toBeLessThan(t.indexOf("## Lanches"));
    expect(t).toContain("[produto_id 1] X-Burger");
    expect(t).toContain("Bacon (+R$");
    expect(t).toContain('grupo "Ponto" (OBRIGATÓRIO, escolher 1)');
    expect(t).toContain("[opcao_id 101] Bem passado");
  });
  it("é determinístico (cache do prompt)", () => {
    expect(montarCardapioTexto({ produtos: [...produtos].reverse(), grupos, opcoes })).toBe(montarCardapioTexto({ produtos, grupos, opcoes }));
  });
  it("cardápio vazio", () => expect(montarCardapioTexto({})).toContain("vazio"));

  // Migration 255 — disponibilidade por dia da semana é calculada no SQL de
  // pub_produtos_publico (público+IA), que já devolve `disponivel` EFETIVO
  // (toggle manual AND dia permitido). A IA não sabe nem precisa saber que
  // dia é hoje: ela só obedece ao booleano que já chegou pronto do banco —
  // por isso este teste simula o dia "errado" como se já fosse o retorno da
  // RPC (disponivel: false), sem nenhuma lógica de data aqui em ia.js.
  it("produto fora do dia-da-semana configurado (disponivel=false vindo da RPC) não aparece no cardápio — a IA não precisa saber a regra, só obedece ao booleano", () => {
    const produtosComDiaRestrito = [
      ...produtos,
      { id: 4, nome: "Marmitex de Stogonoff", categoria: "Marmitex", preco: 22, disponivel: false }, // hoje não é terça/quinta
    ];
    const t = montarCardapioTexto({ produtos: produtosComDiaRestrito, grupos, opcoes });
    expect(t).not.toContain("Marmitex de Stogonoff");
  });
});

// Migration 257 — pub_produtos_publico passa a devolver também o array CRU
// dias_disponibilidade (além do disponivel já efetivo), pra IA saber que um
// prato indisponível HOJE por causa do dia da semana ainda EXISTE e quando
// volta a vender — em vez de tratá-lo como se não existisse.
describe("avisa quando um prato indisponível hoje volta a vender", () => {
  const marmitex = { id: 4, nome: "Marmitex de Stogonoff", categoria: "Marmitex", preco: 22, disponivel: false, dias_disponibilidade: [2, 4], visivel_externo: true };

  it("montarIndisponiveisHojeTexto lista só quem tem disponivel=false E dias_disponibilidade não vazio, com os dias por extenso", () => {
    const t = montarIndisponiveisHojeTexto({ produtos: [...produtos, marmitex] });
    expect(t).toContain("Marmitex de Stogonoff — vende terça-feira e quinta-feira");
    // "Esgotado" (disponivel=false, sem dias_disponibilidade) é indisponibilidade
    // permanente/manual — não tem data de volta conhecida, não entra nesta lista.
    expect(t).not.toContain("Esgotado");
  });

  it("sem nenhum prato nessa condição, devolve vazio (não adiciona seção ao prompt)", () => {
    expect(montarIndisponiveisHojeTexto({ produtos })).toBe("");
  });

  it("produto oculto do cardápio externo (visivel_externo=false) não aparece mesmo com dias_disponibilidade", () => {
    const t = montarIndisponiveisHojeTexto({ produtos: [{ ...marmitex, visivel_externo: false }] });
    expect(t).toBe("");
  });

  it("system prompt inclui a seção 'Fora do cardápio hoje' e a instrução de não ofertar esses pratos, só quando há algum", () => {
    const comLista = montarSystemPrompt({ loja: { nome: "Burger" }, cardapioTexto: "CARD", indisponiveisHojeTexto: "- Marmitex de Stogonoff — vende terça-feira e quinta-feira", link: "https://x" });
    expect(comLista).toContain("Fora do cardápio hoje");
    expect(comLista).toContain("Marmitex de Stogonoff — vende terça-feira e quinta-feira");
    expect(comLista).toContain('nunca ofereça nem sugira esses pratos por conta própria');

    const semLista = montarSystemPrompt({ loja: { nome: "Burger" }, cardapioTexto: "CARD", indisponiveisHojeTexto: "", link: "https://x" });
    expect(semLista).not.toContain("Fora do cardápio hoje");
  });
});

describe("regras e prompt", () => {
  it("lê modalidades e pagamentos do config_externo", () => {
    const r = regrasDaLoja({ consumoLocal: false, entrega: true, pagDinheiro: false, pedidoMinimo: "30,00" });
    expect(r.modalidades.join()).not.toContain("local");
    expect(r.modalidades.join()).toContain("entrega");
    expect(r.pagamentos).toEqual(["pix", "cartao"]);
    expect(r.minimo).toBe(30);
  });
  it("system prompt traz loja, link, regra de confirmação e endereço completo quando exigido", () => {
    const s = montarSystemPrompt({ loja: { nome: "Burger", config_externo: { entrega: true } }, cardapioTexto: "CARD", link: "https://x/cardapio?e=B", pedeEnderecoCompleto: true });
    expect(s).toContain("Burger");
    expect(s).toContain("https://x/cardapio?e=B");
    expect(s).toContain("Só chame registrar_pedido depois");
    expect(s).toContain("CEP, rua, número");
    expect(s.endsWith("CARD")).toBe(true);
  });
  it("contexto do turno informa loja fechada e telefone", () => {
    const c = montarContextoTurno({ agora: new Date("2026-11-29T23:00:00Z"), lojaAberta: false, telefone: "18996075887" });
    expect(c).toContain("FECHADA");
    expect(c).toContain("18996075887");
  });
});

describe("ferramentas", () => {
  it("todas strict com additionalProperties false", () => {
    for (const f of FERRAMENTAS_IA) {
      expect(f.strict).toBe(true);
      expect(f.input_schema.additionalProperties).toBe(false);
    }
  });
  it("converte itens para o formato da pub_criar_pedido_v2", () => {
    expect(itensParaRpc([
      { produto_id: 1, quantidade: 2, opcoes_ids: [100], adicionais: ["Bacon"], remover: ["cebola"], observacao: " sem sal " },
      { produto_id: 5, quantidade: 0, opcoes_ids: [], adicionais: [], remover: [], observacao: "" },
    ])).toEqual([{ productId: 1, quantity: 2, optionIds: [100], extraIngredients: ["Bacon"], removedIngredients: ["cebola"], observation: "sem sal" }]);
  });
  it("endereço estruturado e em texto", () => {
    const e = { cep: "19000-000", rua: "Rua A", numero: "10", complemento: "", bairro: "Centro", cidade: "Presidente Prudente", uf: "sp", referencia: "portão azul" };
    expect(enderecoParaRpc(e)).toMatchObject({ CEP: "19000000", xLgr: "Rua A", UF: "SP" });
    expect(enderecoEmTexto(e)).toBe("Rua A, 10 · Centro · Presidente Prudente/SP · CEP 19000000 · Ref.: portão azul");
  });
});

function clienteFalso(respostas) {
  const chamadas = [];
  return {
    chamadas,
    beta: { messages: { create: vi.fn(async (req) => { chamadas.push(structuredClone(req)); return respostas.shift(); }) } },
  };
}

describe("conversarComIA", () => {
  const base = { system: "SYS", historico: [{ role: "user", content: "oi" }, { role: "assistant", content: "olá" }], contexto: "CTX" };

  it("resposta simples: usa modelo, cache, contexto como system message e fallbacks", async () => {
    const client = clienteFalso([{ stop_reason: "end_turn", content: [{ type: "text", text: "Temos X-Burger!" }] }]);
    const r = await conversarComIA({ ...base, client, texto: "o que tem?", acoes: {} });
    expect(r.resposta).toBe("Temos X-Burger!");
    const req = client.chamadas[0];
    expect(req.model).toBe(MODELO_IA);
    expect(req.fallbacks).toBe("default");
    expect(req.betas).toContain("server-side-fallback-2026-07-01");
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "system"]);
    expect(req.messages.at(-1).content).toBe("CTX");
  });

  it("registra pedido pela ferramenta e devolve o id", async () => {
    const toolUse = { type: "tool_use", id: "t1", name: "registrar_pedido", input: { itens: [] } };
    const client = clienteFalso([
      { stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "s" }, toolUse] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Pedido 55 confirmado!" }] },
    ]);
    const registrarPedido = vi.fn(async () => ({ pedidoId: "55", total: 31 }));
    const r = await conversarComIA({ ...base, client, texto: "sim", acoes: { registrarPedido } });
    expect(registrarPedido).toHaveBeenCalledWith({ itens: [] });
    expect(r.pedidoId).toBe("55");
    expect(r.resposta).toBe("Pedido 55 confirmado!");
    // assistant volta inteiro (inclui thinking) e o tool_result vem logo depois
    const msgs = client.chamadas[1].messages;
    expect(msgs.at(-2)).toEqual({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }, toolUse] });
    expect(msgs.at(-1).content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
  });

  it("erro da ferramenta vai como is_error e a conversa continua", async () => {
    const client = clienteFalso([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "registrar_pedido", input: {} }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "A loja está fechada agora." }] },
    ]);
    const r = await conversarComIA({ ...base, client, texto: "sim", acoes: { registrarPedido: async () => ({ erro: "Loja fechada" }) } });
    expect(client.chamadas[1].messages.at(-1).content[0].is_error).toBe(true);
    expect(r.pedidoId).toBeNull();
    expect(r.resposta).toContain("fechada");
  });

  it("chamar atendente marca a flag", async () => {
    const client = clienteFalso([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "chamar_atendente", input: { motivo: "reclamação" } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Já chamei a equipe." }] },
    ]);
    const chamarAtendente = vi.fn(async () => ({ ok: true }));
    const r = await conversarComIA({ ...base, client, texto: "quero reclamar", acoes: { chamarAtendente } });
    expect(chamarAtendente).toHaveBeenCalled();
    expect(r.chamouAtendente).toBe(true);
  });

  it("recusa vira mensagem educada", async () => {
    const client = clienteFalso([{ stop_reason: "refusal", content: [] }]);
    const r = await conversarComIA({ ...base, client, texto: "x", acoes: {} });
    expect(r.recusou).toBe(true);
    expect(r.resposta).toContain("atendente");
  });

  it("para depois do limite de voltas", async () => {
    const loop = () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name: "consultar_meus_pedidos", input: {} }] });
    const client = clienteFalso([loop(), loop(), loop()]);
    const r = await conversarComIA({ ...base, client, texto: "x", acoes: { consultarPedidos: async () => [] }, maxVoltas: 3 });
    expect(client.chamadas).toHaveLength(3);
    expect(r.resposta).toContain("atendente");
  });
});
