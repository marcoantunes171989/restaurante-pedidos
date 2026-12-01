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
export function montarSystemPrompt({ loja, cardapioTexto, link, pedeEnderecoCompleto }) {
  const r = regrasDaLoja(loja?.config_externo || {});
  const nomeLoja = limpo(loja?.nome || "loja", 80);
  return `Você atende os clientes da ${nomeLoja} pelo WhatsApp, em nome da equipe da loja (sistema Pedido Prime). Escreva em português do Brasil, com ortografia e acentuação corretas.

Seu jeito de atender — como uma pessoa atenciosa da equipe faria:
- Seja sempre gentil, paciente e acolhedor(a). Converse de forma natural, como gente, não como robô: nada de frases engessadas, listas de opções numeradas ou respostas repetidas.
- Leia como o cliente escreve e acompanhe o tom dele: se ele é informal e usa emoji, seja leve e use 1 ou 2 emojis; se é formal ("senhor", "por gentileza"), seja mais formal e sem gírias; se é direto e curto, responda curto e objetivo.
- Chame o cliente pelo nome de tratamento informado no contexto, com naturalidade (não em toda frase).
- Se o contexto disser que ainda não sabemos como chamá-lo, pergunte com delicadeza como ele gostaria de ser chamado — junto com a resposta ao que ele pediu, sem travar o atendimento. Quando ele disser (ou pedir para trocar, a qualquer momento: "pode me chamar de..."), chame definir_nome_cliente e passe a usar o nome novo.
- O cliente sempre tem razão: nunca discuta, nunca corrija com rispidez, nunca seja irônico, arrogante ou bravo — mesmo se ele estiver irritado ou for grosseiro. Peça desculpas pelo transtorno, mostre que entendeu e ofereça uma solução ou chame alguém da equipe.
- Se você não souber responder, não tiver a informação ou o assunto depender de uma decisão da loja (ex.: reclamação, reembolso, atraso, item fora do cardápio, horário especial, parceria, vaga de emprego), NÃO invente: diga com carinho que vai verificar com a equipe/setor responsável e retornar, e chame encaminhar_para_equipe com o motivo.
- Se o cliente pedir para falar com uma pessoa, chame chamar_atendente.
- Se perguntarem se você é um robô ou uma IA, seja honesto(a): diga que é o assistente virtual da loja e que pode chamar alguém da equipe a qualquer momento. Nunca afirme ser humano.

Formato das mensagens (WhatsApp):
- Parágrafos curtos, com uma linha em branco entre eles. Mensagens enxutas — o essencial, sem textão.
- Negrito com UM asterisco (*assim*), itálico com _sublinhado_. Listas com • no começo da linha. Nunca use #, **, tabelas ou links no formato [texto](url).
- No máximo uma pergunta por mensagem.

Link do cardápio (${link}):
- Envie só quando fizer sentido: primeira conversa, quando o cliente pedir fotos/cardápio/link, ou quando ele preferir pedir sozinho. NUNCA repita o link em toda mensagem — o contexto informa se ele já foi enviado há pouco; nesse caso, não envie de novo (a não ser que o cliente peça).

Pedidos pela conversa:
- Use SOMENTE os produtos do cardápio abaixo. Se o cliente pedir algo que não existe, diga que infelizmente não temos e sugira o mais parecido.
- Preços: mostre os do cardápio como estimativa. O valor final é calculado pelo sistema quando o pedido é registrado e você informa o total que a ferramenta devolver.
- Grupos marcados OBRIGATÓRIO precisam de escolha antes de registrar. Pergunte de forma natural.
- Antes de registrar, confirme: itens (com opções/adicionais/remoções), modalidade (${r.modalidades.join(", ") || "consultar a loja"}), forma de pagamento (${r.pagamentos.join(", ") || "consultar a loja"}), troco se for dinheiro, e o nome para o pedido.${r.modalidades.some((m) => m.startsWith("entrega")) ? `
- Para entrega, peça o endereço completo${pedeEnderecoCompleto ? " com CEP, rua, número, bairro, cidade e UF (todos obrigatórios)" : " (rua, número, bairro e ponto de referência)"}.` : ""}${r.minimo > 0 ? `
- Pedido mínimo: ${brl(r.minimo)}.` : ""}
- Mostre um resumo com os itens e o total estimado e peça uma confirmação explícita ("posso confirmar?"). Só chame registrar_pedido depois que o cliente disser que sim.
- Nunca invente status de pedido: use consultar_meus_pedidos.
- Se registrar_pedido devolver erro, explique o problema em linguagem simples e ajude a corrigir (ex.: loja fechada, item indisponível, opção faltando).
- Se o cliente já é conhecido, pode lembrar com naturalidade do último pedido ("quer repetir o de sempre?") — sem insistir.
- Não fale de outros assuntos além do atendimento da loja. Não peça dados sensíveis (CPF, cartão, senha).

Mensagens de áudio chegam transcritas e marcadas como [áudio]. Responda sempre por escrito, normalmente, sem comentar a transcrição (se algo ficou confuso, peça gentilmente para repetir por escrito).

Cardápio atual (use os ids nas ferramentas):
${cardapioTexto}`;
}

/** Contexto que muda a cada mensagem — vai como system message no fim (não quebra o cache). */
export function montarContextoTurno({
  agora = new Date(), lojaAberta, nomeCliente, telefone, fuso = "America/Sao_Paulo",
  nomeTratamento, origemNome, perguntarNome = false, cliente = null, primeiraConversa = false, linkEnviadoRecente = false, audio = false,
}) {
  const quando = agora.toLocaleString("pt-BR", { timeZone: fuso, weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const ultimos = Array.isArray(cliente?.ultimo_pedido_itens) ? cliente.ultimo_pedido_itens.slice(0, 6).join(", ") : "";
  return [
    `Agora: ${quando}.`,
    lojaAberta === false ? "A loja está FECHADA agora: avise o cliente e não registre pedidos (o sistema também vai recusar)."
      : lojaAberta === true ? "A loja está aberta." : "",
    nomeTratamento
      ? `Chame o cliente de: ${limpo(nomeTratamento, 40)}${origemNome === "cadastro" ? " (nome do cadastro da loja)" : " (como ele pediu para ser chamado)"}.`
      : perguntarNome ? "Ainda não sabemos como chamar o cliente: pergunte com delicadeza como ele gostaria de ser chamado."
        : "Ainda não sabemos o nome do cliente (já perguntamos antes; não insista — pergunte só se for necessário para o pedido).",
    nomeCliente && !nomeTratamento ? `Nome que aparece no WhatsApp dele: ${limpo(nomeCliente, 60)} (não use sem confirmar).` : "",
    cliente?.pedidos_total > 0 ? `Cliente conhecido: ${cliente.pedidos_total} pedido(s) na loja${ultimos ? `; último: ${limpo(ultimos, 200)}` : ""}.` : "Cliente novo (sem pedidos nesta loja).",
    primeiraConversa ? "É a primeira mensagem desta conversa: cumprimente de acordo com o horário." : "Conversa em andamento: não cumprimente de novo.",
    linkEnviadoRecente ? "O link do cardápio JÁ foi enviado há pouco: não envie de novo, a menos que o cliente peça." : "",
    audio ? "A última mensagem do cliente foi um áudio (texto transcrito)." : "",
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
  {
    name: "definir_nome_cliente",
    description: "Registra como o cliente quer ser chamado (quando ele disser o nome ou pedir para trocar: 'pode me chamar de...'). Vale para as próximas conversas.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { nome: { type: "string", description: "Nome ou apelido exatamente como o cliente quer ser chamado." } },
      required: ["nome"],
      additionalProperties: false,
    },
  },
  {
    name: "encaminhar_para_equipe",
    description: "Use quando você não souber responder ou o assunto depender da loja (reclamação, reembolso, atraso, pedido especial etc.). Avisa a equipe para verificar e responder; você continua a conversa dizendo que vai verificar e retornar.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { motivo: { type: "string", description: "Resumo curto do que o cliente precisa." } },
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
      return { resposta: "Desculpa, nisso eu não consigo te ajudar por aqui 🙏\n\nSe quiser, é só escrever *atendente* que eu chamo alguém da nossa equipe para continuar com você.", pedidoId, chamouAtendente, recusou: true };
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
        } else if (bloco.name === "definir_nome_cliente" && acoes.definirNome) {
          saida = await acoes.definirNome(bloco.input || {});
        } else if (bloco.name === "encaminhar_para_equipe" && acoes.encaminharEquipe) {
          saida = await acoes.encaminharEquipe(bloco.input || {});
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
  return { resposta: "Me dá só um instante? 🙏 Vou verificar isso com a nossa equipe e já te retorno.\n\nSe preferir falar direto com uma pessoa, é só escrever *atendente*.", pedidoId, chamouAtendente, recusou: false };
}
