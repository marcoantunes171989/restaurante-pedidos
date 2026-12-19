import { describe, it, expect, vi } from "vitest";
import {
  montarCardapioTexto, montarIndisponiveisHojeTexto, montarSystemPrompt, montarContextoTurno, conversarComIA, itensParaRpc,
  enderecoParaRpc, enderecoEmTexto, regrasDaLoja, FERRAMENTAS_IA, MODELO_IA,
  limparRespostaIA, clienteConfirmou, montarPromocoesTexto,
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
    const prompt = montarSystemPrompt({
      loja: { nome: "Burger", config_externo: { entrega: true } },
      cardapioTexto: "CARD",
      link: "https://x/cardapio?e=B",
      pedeEnderecoCompleto: true,
    });
    expect(prompt).toContain("Burger");
    expect(prompt).not.toContain("https://x/cardapio?e=B"); // o link da conversa vai no contexto do turno
    expect(prompt).toContain("Só chame registrar_pedido depois");
    expect(prompt).toContain("CEP, rua, número");
    expect(prompt.endsWith("CARD")).toBe(true);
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

describe("atendimento mais seguro e vendedor", () => {
  const base = { system: "SYS", historico: [], contexto: "CTX" };

  it("resto de marcação interna nunca chega ao cliente (caso Lucas)", async () => {
    expect(limparRespostaIA("antml:reasoning_effort>5</reasoning_effort>")).toBe("");
    expect(limparRespostaIA("Oi, Lucas! 😊 <x_tag>lixo</x_tag>")).toBe("Oi, Lucas! 😊 lixo");
    const client = clienteFalso([{ stop_reason: "end_turn", content: [{ type: "text", text: "antml:reasoning_effort>5</reasoning_effort>" }] }]);
    const r = await conversarComIA({ ...base, client, texto: "Boa noite", acoes: {} });
    expect(r.resposta).not.toMatch(/antml|reasoning/);
    expect(r.resposta).toContain("Pode me mandar de novo");
  });

  it("recusa depois de avisar a equipe: não manda o cliente digitar atendente", async () => {
    const client = clienteFalso([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "encaminhar_para_equipe", input: { motivo: "promoção especial" } }] },
      { stop_reason: "refusal", content: [] },
    ]);
    const r = await conversarComIA({ ...base, client, texto: "Sim", acoes: { encaminharEquipe: async () => ({ ok: true }) } });
    expect(r.avisouEquipe).toBe(true);
    expect(r.resposta).toContain("Já passei o seu recado");
    expect(r.resposta).not.toContain("digite");
  });

  it("consultar_entrega chama a ação de entrega", async () => {
    const client = clienteFalso([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "consultar_entrega", input: { cep: "19000000" } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Entregamos aí! Taxa R$ 8,00." }] },
    ]);
    const consultarEntrega = vi.fn(async () => ({ atende: true, taxa: 8 }));
    const r = await conversarComIA({ ...base, client, texto: "CEP 19000-000", acoes: { consultarEntrega } });
    expect(consultarEntrega).toHaveBeenCalledWith({ cep: "19000000" });
    expect(r.resposta).toContain("Taxa");
    expect(FERRAMENTAS_IA.map((f) => f.name)).toContain("consultar_entrega");
  });

  it("confirmação do cliente: só um sim de verdade libera a cozinha", () => {
    const RESPOSTAS_QUE_CONFIRMAM = ["Sim", "pode mandar", "Isso mesmo!", "1", "👍", "Confirmo", "ok", "Pode sim, obrigado"];
    const RESPOSTAS_QUE_NAO_CONFIRMAM = ["não", "quero trocar a bebida", "quanto fica?", "X-Bacon", "", "espera"];
    for (const resposta of RESPOSTAS_QUE_CONFIRMAM) expect(clienteConfirmou(resposta)).toBe(true);
    for (const resposta of RESPOSTAS_QUE_NAO_CONFIRMAM) expect(clienteConfirmou(resposta)).toBe(false);
  });

  it("prompt pede opções numeradas, sugestões de outras categorias e confirmação antes da cozinha", () => {
    const p = montarSystemPrompt({ loja: { nome: "Burger", config_externo: { entrega: true } }, cardapioTexto: "-", link: "https://x/cardapio?e=B", regrasEntregaTexto: "Taxa de entrega: R$ 8,00.", promocoesTexto: "- Terça do Smash (20% off)", pixAutomatico: true });
    expect(p).toContain("opções numeradas");
    expect(p).toContain("OUTRA categoria");
    expect(p).toContain("Posso enviar para a cozinha");
    expect(p).toContain("Taxa de entrega: R$ 8,00.");
    expect(p).toContain("Terça do Smash");
    expect(p).toContain("Pix copia e cola");
    expect(p).toContain("SUGESTÃO, nunca como obrigação");
  });

  it("promoções viram texto curto com desconto, itens e quando vale", () => {
    const t = montarPromocoesTexto([
      { id: 1, nome: "Terça do Smash", descricao: "Smash com desconto", desconto_percent: 20, produto_id: 1, produto_ids: [], dias_semana: [2], hora_inicio: "18:00:00", hora_fim: "23:00:00", ativo: true },
      { id: 2, nome: "Vencida", desconto_valor: 5, data_fim: "2020-01-01", ativo: true },
    ], [{ id: 1, nome: "Smash Duplo" }]);
    expect(t).toContain("Terça do Smash: Smash com desconto (20% off) · itens: Smash Duplo · vale: ter, 18:00–23:00");
    expect(t).not.toContain("Vencida");
  });

  it("o último dia da promoção segue o dia da loja, não o UTC do servidor", () => {
    const promos = [{ id: 1, nome: "Fim de ano", data_fim: "2026-12-15", ativo: true }];
    // 22h do dia 15 em Brasília = dia 16 em UTC
    expect(montarPromocoesTexto(promos, [], { agora: new Date("2026-12-16T01:00:00Z") })).toContain("até 15/12/2026");
    expect(montarPromocoesTexto(promos, [], { agora: new Date("2026-12-16T03:00:00Z") })).toBe("");
  });
});

describe("link do cardápio com contexto", () => {
  it("o contexto do turno informa o link da conversa e se o cliente já abriu", () => {
    const LINK_DA_CONVERSA = "https://x/c/HAM/k3x9Qa7p";
    const turnoBase = { agora: new Date("2026-12-01T22:00:00Z"), link: LINK_DA_CONVERSA };
    const contextoCom = (situacaoLink) => montarContextoTurno({ ...turnoBase, situacaoLink });

    expect(contextoCom({ situacao: "nunca" })).toContain(`Link do cardápio desta conversa: ${LINK_DA_CONVERSA}`);
    expect(contextoCom({ situacao: "nunca" })).toContain("ofereça só se houver um motivo real");
    expect(contextoCom({ situacao: "aberto", desde: "2026-12-01T21:00:00Z" })).toContain("JÁ ABRIU");
    expect(contextoCom({ situacao: "nao_aberto", desde: "2026-11-30T21:00:00Z" })).toContain("ainda NÃO abriu");
    expect(contextoCom({ situacao: "recente" })).toContain("enviado há pouco");
  });
});
