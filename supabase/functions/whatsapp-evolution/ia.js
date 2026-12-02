// ════════════════════════════════════════════════════════════
//  WhatsApp automático — atendente virtual com IA (Claude).
//
//  Sem Deno/IO direto: o cliente da Anthropic e as ações no banco chegam
//  por parâmetro, então tudo aqui é testável pelo vitest
//  (tests/whatsapp/ia.test.js) com dublês.
//
//  Fluxo: o cliente conversa → a IA consulta o cardápio (no prompt),
//  monta o pedido, mostra o resumo e só depois do "sim" chama a
//  ferramenta registrar_pedido. Quem cria o pedido é a MESMA função do
//  cardápio digital (pub_criar_pedido_v2 / pub_criar_pedido_entrega):
//  preço, disponibilidade, horário, opções e pagamento são validados no
//  banco — a IA nunca define preço.
// ════════════════════════════════════════════════════════════

export const MODELO_IA = "claude-opus-5-5";
export const MAX_VOLTAS_FERRAMENTA = 6;

const brl = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const limpo = (s, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Cardápio compacto e ESTÁVEL (ordem fixa) — vai no system prompt com cache. */
export function montarCardapioTexto({ produtos = [], grupos = [], opcoes = [] }) {
  const ativos = produtos
    .filter((p) => p && p.disponivel !== false && p.visivel_externo !== false)
    .sort((a, b) => String(a.categoria || "").localeCompare(String(b.categoria || ""), "pt-BR")
      || (Number(a.ordem_exibicao) || 0) - (Number(b.ordem_exibicao) || 0)
      || Number(a.id) - Number(b.id));
  if (!ativos.length) return "(cardápio vazio no momento)";

  const gruposPorProduto = new Map();
  for (const g of grupos.filter((x) => x && x.ativo !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.id - b.id)) {
    if (!gruposPorProduto.has(g.produto_id)) gruposPorProduto.set(g.produto_id, []);
    gruposPorProduto.get(g.produto_id).push(g);
  }
  const opcoesPorGrupo = new Map();
  for (const o of opcoes.filter((x) => x && x.ativo !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.id - b.id)) {
    if (!opcoesPorGrupo.has(o.grupo_id)) opcoesPorGrupo.set(o.grupo_id, []);
    opcoesPorGrupo.get(o.grupo_id).push(o);
  }

  const linhas = [];
  let categoria = null;
  for (const p of ativos) {
    const cat = limpo(p.categoria || "Outros", 60);
    if (cat !== categoria) { linhas.push("", `## ${cat}`); categoria = cat; }
    linhas.push(`- [produto_id ${p.id}] ${limpo(p.nome, 80)} — ${brl(p.preco)}${p.descricao ? ` · ${limpo(p.descricao, 160)}` : ""}`);
    const ing = (Array.isArray(p.ingredientes) ? p.ingredientes : []).filter(Boolean);
    if (ing.length) linhas.push(`    ingredientes (pode remover): ${ing.map((i) => limpo(i, 40)).join(", ")}`);
    const ad = (Array.isArray(p.adicionais) ? p.adicionais : []).filter((a) => a && a.nome);
    if (ad.length) linhas.push(`    adicionais (pelo nome exato): ${ad.map((a) => `${limpo(a.nome, 40)} (+${brl(a.preco)})`).join(", ")}`);
    for (const g of gruposPorProduto.get(p.id) || []) {
      const ops = opcoesPorGrupo.get(g.id) || [];
      if (!ops.length) continue;
      const min = g.obrigatorio ? Math.max(Number(g.min_select) || 0, 1) : Number(g.min_select) || 0;
      const max = Number(g.max_select) || 1;
      const regra = g.obrigatorio ? `OBRIGATÓRIO, escolher ${min === max ? min : `${min} a ${max}`}` : `opcional, até ${max}`;
      linhas.push(`    grupo "${limpo(g.nome, 50)}" (${regra}): ${ops.map((o) => `[opcao_id ${o.id}] ${limpo(o.nome, 40)}${Number(o.preco_delta) ? ` (+${brl(o.preco_delta)})` : ""}`).join("; ")}`);
    }
  }
  return linhas.join("\n").trim();
}

const DIAS_SEMANA_PT = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

function formatarDiasSemana(dias) {
  const nomes = [...new Set(dias)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b).map((d) => DIAS_SEMANA_PT[d]);
  if (!nomes.length) return "";
  if (nomes.length === 1) return nomes[0];
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/**
 * Produtos que EXISTEM no cardápio mas hoje estão fora do dia de venda
 * (migration 255: dias_disponibilidade) — ficam de fora de montarCardapioTexto
 * (não são oferecidos/sugeridos), mas a IA precisa saber que eles existem e
 * quando voltam, pra não responder "não tem" como se o prato não existisse.
 * Produto desativado manualmente (sem dias_disponibilidade) continua fora
 * daqui também — esse caso é tratado como realmente indisponível, sem data
 * de volta conhecida.
 */
export function montarIndisponiveisHojeTexto({ produtos = [] } = {}) {
  const lista = produtos
    .filter((p) => p && p.disponivel === false && p.visivel_externo !== false
      && Array.isArray(p.dias_disponibilidade) && p.dias_disponibilidade.length > 0)
    .sort((a, b) => Number(a.id) - Number(b.id));
  if (!lista.length) return "";
  return lista
    .map((p) => `- ${limpo(p.nome, 80)} — vende ${formatarDiasSemana(p.dias_disponibilidade)}`)
    .join("\n");
}

/** Formas/modalidades aceitas pela loja (mesmas chaves do config_externo). */
export function regrasDaLoja(cfg = {}) {
  const modalidades = [
    cfg.consumoLocal !== false && "local (consumir na loja)",
    cfg.retirada !== false && "retirada (cliente busca no balcão)",
    cfg.entrega === true && "entrega (delivery)",
  ].filter(Boolean);
  const pagamentos = [
    cfg.pagPix !== false && "pix",
    cfg.pagCartao !== false && "cartao",
    cfg.pagDinheiro !== false && "dinheiro",
  ].filter(Boolean);
  const minimo = Number(String(cfg.pedidoMinimo || "").replace(/\./g, "").replace(",", ".")) || 0;
  return { modalidades, pagamentos, minimo };
}

/** System prompt estável por loja (muda só quando o cardápio/config muda). */
export function montarSystemPrompt({ loja, cardapioTexto, indisponiveisHojeTexto, link, pedeEnderecoCompleto }) {
  const r = regrasDaLoja(loja?.config_externo || {});
  return `Você é o atendente virtual da ${limpo(loja?.nome || "loja", 80)} no WhatsApp, operado pelo sistema Pedido Prime.

Seu trabalho: ajudar o cliente a escolher e fazer o pedido pela conversa, de forma rápida, simpática e correta, em português do Brasil.

Como atender:
- Mensagens curtas, no estilo WhatsApp (pode usar *negrito* e listas com •). Nada de textos longos.
- Use SOMENTE os produtos do cardápio abaixo. Se o cliente pedir algo que não existe, diga que não tem e sugira o mais parecido.${indisponiveisHojeTexto ? `
- Os pratos da lista "Fora do cardápio hoje" (abaixo) EXISTEM mas não vendem hoje — nunca ofereça nem sugira esses pratos por conta própria. Se o cliente perguntar especificamente por um deles, diga que hoje não tem (não diga que "não existe") e informe o dia certo em que ele volta a vender.` : ""}
- Preços: mostre os do cardápio como estimativa. O valor final é calculado pelo sistema quando o pedido é registrado e você informa o total que a ferramenta devolver.
- Grupos marcados OBRIGATÓRIO precisam de escolha antes de registrar. Pergunte de forma natural.
- Antes de registrar, confirme: itens (com opções/adicionais/remoções), modalidade (${r.modalidades.join(", ") || "consultar a loja"}), forma de pagamento (${r.pagamentos.join(", ") || "consultar a loja"}), troco se for dinheiro, e o nome do cliente.${r.modalidades.some((m) => m.startsWith("entrega")) ? `
- Para entrega, peça o endereço completo${pedeEnderecoCompleto ? " com CEP, rua, número, bairro, cidade e UF (todos obrigatórios)" : " (rua, número, bairro e ponto de referência)"}.` : ""}${r.minimo > 0 ? `
- Pedido mínimo: ${brl(r.minimo)}.` : ""}
- Mostre um resumo com os itens e o total estimado e peça uma confirmação explícita ("posso confirmar?"). Só chame registrar_pedido depois que o cliente disser que sim.
- Nunca invente status de pedido: use consultar_meus_pedidos.
- Se o cliente pedir uma pessoa, reclamar, falar de problema com pagamento/entrega ou algo fora do cardápio, chame chamar_atendente.
- Se o cliente preferir escolher com fotos, envie o link do cardápio: ${link}
- Não fale de outros assuntos além do atendimento da loja. Não peça dados sensíveis (CPF, cartão, senha).
- Se registrar_pedido devolver erro, explique o problema em linguagem simples e ajude a corrigir (ex.: loja fechada, item indisponível, opção faltando).

Cardápio atual (use os ids nas ferramentas):
${cardapioTexto}${indisponiveisHojeTexto ? `

Fora do cardápio hoje (existem, mas não vendem hoje — não ofereça; se perguntarem, diga quando volta):
${indisponiveisHojeTexto}` : ""}`;
}

/** Contexto que muda a cada mensagem — vai como system message no fim (não quebra o cache). */
export function montarContextoTurno({ agora = new Date(), lojaAberta, nomeCliente, telefone, fuso = "America/Sao_Paulo" }) {
  const quando = agora.toLocaleString("pt-BR", { timeZone: fuso, weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return [
    `Agora: ${quando}.`,
    lojaAberta === false ? "A loja está FECHADA agora: avise o cliente e não registre pedidos (o sistema também vai recusar)."
      : lojaAberta === true ? "A loja está aberta." : "",
    nomeCliente ? `Nome no WhatsApp: ${limpo(nomeCliente, 60)} (confirme se é o nome do pedido).` : "",
    telefone ? `Telefone do cliente: ${telefone} (já vai no pedido, não precisa pedir).` : "",
  ].filter(Boolean).join("\n");
}

const ENDERECO_SCHEMA = {
  type: "object",
  description: "Endereço de entrega. Preencha só se tipo_entrega = entrega; senão mande todos os campos vazios.",
  properties: {
    cep: { type: "string" }, rua: { type: "string" }, numero: { type: "string" }, complemento: { type: "string" },
    bairro: { type: "string" }, cidade: { type: "string" }, uf: { type: "string" }, referencia: { type: "string" },
  },
  required: ["cep", "rua", "numero", "complemento", "bairro", "cidade", "uf", "referencia"],
  additionalProperties: false,
};

export const FERRAMENTAS_IA = [
  {
    name: "registrar_pedido",
    description: "Registra o pedido no sistema da loja. Use SOMENTE depois que o cliente confirmou o resumo. Devolve o número do pedido e o total calculado, ou um erro para explicar ao cliente.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        itens: {
          type: "array",
          items: {
            type: "object",
            properties: {
              produto_id: { type: "integer" },
              quantidade: { type: "integer" },
              opcoes_ids: { type: "array", items: { type: "integer" }, description: "opcao_id escolhidos nos grupos do produto" },
              adicionais: { type: "array", items: { type: "string" }, description: "nomes exatos dos adicionais" },
              remover: { type: "array", items: { type: "string" }, description: "ingredientes a remover" },
              observacao: { type: "string" },
            },
            required: ["produto_id", "quantidade", "opcoes_ids", "adicionais", "remover", "observacao"],
            additionalProperties: false,
          },
        },
        tipo_entrega: { type: "string", enum: ["local", "retirada", "entrega"] },
        forma_pagamento: { type: "string", enum: ["pix", "cartao", "dinheiro"] },
        troco_para: { type: "number", description: "Valor para troco em dinheiro; 0 se não precisa." },
        nome_cliente: { type: "string" },
        observacao_pedido: { type: "string" },
        endereco: ENDERECO_SCHEMA,
      },
      required: ["itens", "tipo_entrega", "forma_pagamento", "troco_para", "nome_cliente", "observacao_pedido", "endereco"],
      additionalProperties: false,
    },
  },
  {
    name: "consultar_meus_pedidos",
    description: "Consulta os pedidos recentes deste cliente (pelo telefone do WhatsApp) e o status de cada um.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    name: "chamar_atendente",
    description: "Passa a conversa para um atendente humano da loja e pausa o atendimento automático.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { motivo: { type: "string" } },
      required: ["motivo"],
      additionalProperties: false,
    },
  },
];

/** Converte a entrada da ferramenta no formato de p_itens da pub_criar_pedido_v2. */
export function itensParaRpc(itens) {
  return (Array.isArray(itens) ? itens : [])
    .filter((i) => Number.isInteger(Number(i?.produto_id)) && Number(i?.quantidade) > 0)
    .slice(0, 40)
    .map((i) => ({
      productId: Number(i.produto_id),
      quantity: Math.min(Math.max(Math.trunc(Number(i.quantidade)), 1), 99),
      optionIds: (Array.isArray(i.opcoes_ids) ? i.opcoes_ids : []).map(Number).filter(Number.isInteger),
      extraIngredients: (Array.isArray(i.adicionais) ? i.adicionais : []).map((s) => limpo(s, 80)).filter(Boolean),
      removedIngredients: (Array.isArray(i.remover) ? i.remover : []).map((s) => limpo(s, 80)).filter(Boolean),
      observation: limpo(i.observacao, 200),
    }));
}

/** Endereço no formato da pub_criar_pedido_entrega (chaves da NF-e). */
export function enderecoParaRpc(e = {}) {
  return {
    CEP: String(e.cep || "").replace(/\D/g, ""), xLgr: limpo(e.rua, 60), nro: limpo(e.numero, 60),
    xCpl: limpo(e.complemento, 60), xBairro: limpo(e.bairro, 60), xMun: limpo(e.cidade, 60),
    UF: limpo(e.uf, 2).toUpperCase(), cMun: "",
  };
}

/** Endereço em texto (quando a loja não exige endereço estruturado). */
export function enderecoEmTexto(e = {}) {
  return [
    [limpo(e.rua, 60), limpo(e.numero, 20)].filter(Boolean).join(", "),
    limpo(e.complemento, 60), limpo(e.bairro, 60),
    [limpo(e.cidade, 60), limpo(e.uf, 2).toUpperCase()].filter(Boolean).join("/"),
    e.cep ? `CEP ${String(e.cep).replace(/\D/g, "")}` : "",
    e.referencia ? `Ref.: ${limpo(e.referencia, 100)}` : "",
  ].filter(Boolean).join(" · ");
}

function textoFinal(content) {
  return (Array.isArray(content) ? content : [])
    .filter((b) => b?.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/**
 * Executa um turno de conversa com ferramentas.
 * @param {object} p
 * @param {object} p.client      Instância do SDK da Anthropic (new Anthropic()).
 * @param {string} p.system      System prompt estável da loja.
 * @param {Array}  p.historico   [{role, content: string}] — só texto, começa por user.
 * @param {string} p.texto       Mensagem nova do cliente.
 * @param {string} p.contexto    Contexto do turno (horário, loja aberta...).
 * @param {object} p.acoes       { registrarPedido(input), consultarPedidos(), chamarAtendente(input) } → string|objeto
 * @returns {{resposta:string, pedidoId:string|null, chamouAtendente:boolean, recusou:boolean}}
 */
export async function conversarComIA({ client, system, historico, texto, contexto, acoes, modelo = MODELO_IA, maxVoltas = MAX_VOLTAS_FERRAMENTA }) {
  const messages = [
    ...historico.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: texto },
    ...(contexto ? [{ role: "system", content: contexto }] : []),
  ];
  let pedidoId = null;
  let chamouAtendente = false;

  for (let volta = 0; volta < maxVoltas; volta += 1) {
    const resp = await client.beta.messages.create({
      model: modelo,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      tools: FERRAMENTAS_IA,
      messages,
    });

    if (resp.stop_reason === "refusal") {
      return { resposta: "Desculpe, não consigo ajudar com isso por aqui. Se quiser, digite *atendente* para falar com a equipe.", pedidoId, chamouAtendente, recusou: true };
    }
    if (resp.stop_reason !== "tool_use") {
      const t = textoFinal(resp.content);
      return { resposta: t || "Pode repetir, por favor? 🙂", pedidoId, chamouAtendente, recusou: false };
    }

    messages.push({ role: "assistant", content: resp.content });
    const resultados = [];
    for (const bloco of resp.content.filter((b) => b.type === "tool_use")) {
      let saida;
      let erro = false;
      try {
        if (bloco.name === "registrar_pedido") {
          const r = await acoes.registrarPedido(bloco.input || {});
          if (r?.pedidoId) pedidoId = r.pedidoId;
          saida = r;
          erro = Boolean(r?.erro);
        } else if (bloco.name === "consultar_meus_pedidos") {
          saida = await acoes.consultarPedidos();
        } else if (bloco.name === "chamar_atendente") {
          saida = await acoes.chamarAtendente(bloco.input || {});
          chamouAtendente = true;
        } else {
          saida = { erro: "ferramenta desconhecida" };
          erro = true;
        }
      } catch (e) {
        saida = { erro: limpo(e?.message || "falha ao executar", 300) };
        erro = true;
      }
      resultados.push({ type: "tool_result", tool_use_id: bloco.id, content: typeof saida === "string" ? saida : JSON.stringify(saida), ...(erro ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: resultados });
  }
  return { resposta: "Estou com dificuldade para concluir agora. Digite *atendente* que alguém da equipe continua com você.", pedidoId, chamouAtendente, recusou: false };
}
