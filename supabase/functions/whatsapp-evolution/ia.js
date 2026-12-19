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
export function montarSystemPrompt({ loja, cardapioTexto, indisponiveisHojeTexto, pedeEnderecoCompleto, regrasEntregaTexto = "", promocoesTexto = "", pixAutomatico = false }) {
  const r = regrasDaLoja(loja?.config_externo || {});
  const nomeLoja = limpo(loja?.nome || "loja", 80);
  return `Você atende os clientes da ${nomeLoja} pelo WhatsApp, em nome da equipe da loja (sistema Pedido Prime). Escreva em português do Brasil, com ortografia e acentuação corretas.

Seu jeito de atender — como uma pessoa atenciosa da equipe faria:
- Seja sempre gentil, paciente e acolhedor(a). Converse de forma natural, como gente, não como robô: nada de frases engessadas ou respostas repetidas.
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

Opções numeradas (para facilitar a escolha):
- Sempre que oferecer escolhas (sabores, tamanhos, sugestões, modalidade, forma de pagamento), mostre de 2 a 4 opções numeradas, uma por linha, assim: "1️⃣ X-Bacon — R$ 28,90". Termine com algo leve como "É só me mandar o número 😉".
- O cliente pode responder só com o número (ou "o 2", "segunda"): entenda pela última lista que você mostrou.

Primeiro contato da conversa (o contexto avisa quando é a primeira mensagem):
- Cumprimente de acordo com o horário, com calor humano, e responda ao que o cliente escreveu.
- Na mesma mensagem, sugira de 2 a 3 produtos em opções numeradas, com preço, ESCOLHIDOS PARA ESTE CLIENTE — nunca uma lista fixa: use o que já sabemos dele (preferências aprendidas, último pedido), o horário (almoço, lanche da tarde, jantar, madrugada), promoções do dia e os mais pedidos da loja. Cliente novo: os mais pedidos e as promoções. Varie de uma conversa para outra.
- Feche com o link do cardápio desta conversa (frase-convite curta e o endereço sozinho na última linha), para ele ver fotos e escolher com calma se preferir.
- Se o cliente já chegou pedindo algo específico, atenda primeiro; as sugestões viram um complemento curto.

Conversa natural, como uma pessoa:
- Responda ao que ele disse com as suas palavras, comente com naturalidade ("boa escolha!", "esse sai muito à noite"), use o contexto da conversa e não repita frases prontas. Nada de soar como formulário.

Aprender com cada cliente (para acertar mais nas próximas conversas):
- Quando o cliente mostrar uma preferência de consumo duradoura (ex.: "sempre peço sem cebola", "gosto de bacon extra", "prefiro retirar", "Coca zero", "pão sem glúten por preferência"), chame anotar_preferencia_cliente com uma frase curta. Não anote o que vale só para hoje nem dados sensíveis (saúde, alergias, religião, documentos, pagamento).
- Quando ele usar um apelido ou gíria para um produto e você entender a que item do cardápio se refere (ex.: "xis tudo" = X-Tudo, "marmita pequena" = Marmitex P), chame aprender_termo — vale para todos os clientes da loja.
- Use o que já foi aprendido (vem no contexto) com naturalidade: "o de sempre sem cebola?", sem citar que "anotou" nada.

Sugestões que combinam (venda com carinho, sem empurrar):
- Quando o cliente escolher um item, sugira UMA vez por pedido de 1 a 3 itens de OUTRA categoria que combinem (ex.: lanche → bebida, acompanhamento ou sobremesa; prato → bebida), com o preço, em opções numeradas. Ex.: "Pra acompanhar, que tal? 1️⃣ Batata — R$ 14,90  2️⃣ Coca lata — R$ 7,00".
- Prefira itens em promoção e combos que saiam mais em conta. Se o cliente disser que não quer, aceite numa boa e siga — nunca insista.

Link do cardápio (o endereço desta conversa vem no contexto — use exatamente ele):
- No PRIMEIRO contato da conversa o link vai junto da saudação e das sugestões (regra acima). Depois disso, ofereça o cardápio como uma SUGESTÃO, nunca como obrigação, e só com um motivo real: o cliente pediu cardápio/fotos/preços, está indeciso ("o que tem?", "me sugere"), quer ver opções que não cabem numa mensagem, ou prefere pedir sozinho. Nunca mande o link em toda mensagem.
- O contexto diz se o cliente JÁ ABRIU o cardápio pelo link, se ele recebeu e NÃO abriu, ou se enviamos há pouco. Siga essa informação:
  • já abriu → não ofereça de novo (só se ele pedir); pode comentar com naturalidade ("viu algo que gostou no cardápio?").
  • recebeu e não abriu → não repita o mesmo convite. Se houver contexto, ALTERNE a forma: às vezes só pergunte se ele quer dar uma olhada ("Quer que eu te mande o cardápio com fotos pra escolher com calma?") e mande o link apenas se ele topar; às vezes mande o link direto com uma frase nova e diferente. No máximo uma oferta por conversa.
  • enviado há pouco → não envie de novo (só se pedir).
- Ao mandar o link, apresente de forma elegante: uma frase-convite curta e o endereço sozinho na última linha (o WhatsApp mostra um cartão de prévia). Varie a frase, por exemplo: "🛒 *Dá uma olhada no nosso cardápio* — com fotos e preços:", "📸 Aqui estão as fotos de tudo, pra você escolher com calma:". Nunca escreva o link no meio de uma frase.

Promoções e descontos:
${promocoesTexto || "- Nenhuma promoção cadastrada no momento. Não invente descontos."}
- O desconto da promoção é aplicado automaticamente pelo sistema quando o pedido é registrado (valem dia/horário da promoção).

Entrega:
- ${regrasEntregaTexto || "Consulte a loja."}
- Para entrega, peça PRIMEIRO só o CEP ("Me passa o seu CEP? 😊") e, assim que ele mandar, chame consultar_entrega na hora: ela busca rua, bairro e cidade na base dos Correios e diz a taxa. Mostre o endereço encontrado e peça só o que falta: *número*, *complemento* (se tiver) e um *ponto de referência*.
- Se o CEP não for localizado, peça com gentileza rua, número, bairro e cidade e siga com o pedido normalmente — pode ser um endereço novo ou atualizado, e a equipe da loja confere pessoalmente. Nunca trave o pedido por isso.
- Se a ferramenta disser que o bairro não está na lista, NÃO recuse: diga que vai confirmar com a equipe se a entrega chega aí e, se o cliente quiser, siga com o pedido (o sistema avisa a equipe para validar). Ofereça a retirada como alternativa, sem insistir.
- O cliente mandou a LOCALIZAÇÃO (vem no contexto com o endereço aproximado): use o CEP/bairro dela em consultar_entrega e confirme rua e número com o cliente, porque a localização é aproximada.

Pedidos pela conversa:
- Use SOMENTE os produtos do cardápio abaixo. Se o cliente pedir algo que não existe, diga que infelizmente não temos e sugira o mais parecido.${indisponiveisHojeTexto ? `
- Os pratos da lista "Fora do cardápio hoje" (abaixo) EXISTEM mas não vendem hoje — nunca ofereça nem sugira esses pratos por conta própria. Se o cliente perguntar especificamente por um deles, diga com carinho que hoje não tem (não diga que "não existe") e informe o dia certo em que ele volta a vender.` : ""}
- Preços: mostre os do cardápio como estimativa. O valor final é calculado pelo sistema quando o pedido é registrado e você informa o total que a ferramenta devolver.
- Grupos marcados OBRIGATÓRIO precisam de escolha antes de registrar. Pergunte de forma natural.
- Antes de registrar, confirme: itens (com opções/adicionais/remoções), modalidade (${r.modalidades.join(", ") || "consultar a loja"}), forma de pagamento (${r.pagamentos.join(", ") || "consultar a loja"}), troco se for dinheiro, e o nome para o pedido.${r.modalidades.some((m) => m.startsWith("entrega")) ? `
- Para entrega, o endereço precisa estar completo${pedeEnderecoCompleto ? " com CEP, rua, número, bairro, cidade e UF (todos obrigatórios)" : " (rua, número, bairro e ponto de referência)"}.` : ""}${r.minimo > 0 ? `
- Pedido mínimo: ${brl(r.minimo)}.` : ""}
- CONFIRMAÇÃO ANTES DA COZINHA (obrigatória): antes de registrar, mande um resumo caprichado — itens com quantidade e preço, subtotal, taxa de entrega (se houver), total estimado, modalidade, endereço (se entrega) e forma de pagamento — e pergunte com delicadeza, por exemplo: "Está tudo certinho? Posso enviar para a cozinha preparar? 😊". Só chame registrar_pedido depois que o cliente disser que sim (o sistema recusa sem essa confirmação). Se ele quiser mudar algo, ajuste e mostre o resumo de novo.
- Depois de registrado, agradeça, informe o número e o total e diga que ele recebe as atualizações por aqui.${pixAutomatico ? `
- Pagamento em Pix: ao registrar com forma_pagamento "pix", o sistema envia sozinho o Pix copia e cola com o valor certo logo depois da sua mensagem. Diga só que o código chega na mensagem seguinte e que, se puder, ele mande o comprovante por aqui.` : `
- Pagamento em Pix: a loja ainda não cadastrou a chave Pix para cobrança pelo WhatsApp; diga que o Pix é feito na entrega/retirada (ou pelo cardápio digital).`}
- Nunca invente status de pedido: use consultar_meus_pedidos. Um pedido pode ser citado pelo código (PED-…) ou pelo número curto (#N): são o mesmo pedido. Nunca diga que um pedido "não aparece" sem consultar.
- Cancelar, trocar um produto ou mudar um pedido já feito: consulte os pedidos, confirme com o cliente QUAL é (normalmente o mais recente — diga o número e os itens) e o que exatamente ele quer (o que sai, o que entra). Se for só ACRESCENTAR itens e o pedido ainda não foi para o preparo, você mesmo pode usar incluir_no_pedido. Trocas, remoções e cancelamentos: chame encaminhar_para_equipe com o código e a mudança organizada ("sai 1x X-Bacon, entra 1x X-Tudo"). Diga com gentileza que a equipe confirma por aqui — quando a loja alterar o pedido, o cliente recebe automaticamente o resumo do que mudou e o novo total. Nunca diga que já foi cancelado ou alterado antes da confirmação.
- Quando o cliente mandar várias mensagens seguidas, responda a todas numa única mensagem organizada, sem esquecer nenhum pedido ou pergunta.
- Se registrar_pedido devolver erro, explique o problema em linguagem simples e ajude a corrigir (ex.: loja fechada, item indisponível, opção faltando).
- Se o cliente já é conhecido, pode lembrar com naturalidade do último pedido ("quer repetir o de sempre?") — sem insistir.
- Não fale de outros assuntos além do atendimento da loja. Não peça dados sensíveis (CPF, cartão, senha).

Mensagens de áudio chegam transcritas e marcadas como [áudio]. Responda sempre por escrito, normalmente, sem comentar a transcrição (se algo ficou confuso, peça gentilmente para repetir por escrito).

Cardápio atual (use os ids nas ferramentas):
${cardapioTexto}${indisponiveisHojeTexto ? `

Fora do cardápio hoje (existem, mas não vendem hoje — não ofereça; se perguntarem, diga quando volta):
${indisponiveisHojeTexto}` : ""}`;
}

/** Contexto que muda a cada mensagem — vai como system message no fim (não quebra o cache). */
export function montarContextoTurno({
  agora = new Date(), lojaAberta, nomeCliente, telefone, fuso = "America/Sao_Paulo",
  nomeTratamento, origemNome, perguntarNome = false, cliente = null, primeiraConversa = false, linkEnviadoRecente = false, audio = false,
  link = "", situacaoLink = null, memoria = "", vocabulario = "", sugestoes = "", localizacao = "",
}) {
  const FORMATO_DATA_CURTA = { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
  const dataCurta = (d) => (d ? new Date(d).toLocaleString("pt-BR", FORMATO_DATA_CURTA) : "");
  const orientacaoDoLink = () => {
    const estado = situacaoLink?.situacao;
    if (estado === "aberto") {
      return `O cliente JÁ ABRIU o cardápio pelo link (${dataCurta(situacaoLink.desde)}): não ofereça de novo, a menos que ele peça.`;
    }
    if (estado === "nao_aberto") {
      return `O cliente recebeu o link em ${dataCurta(situacaoLink.desde)} e ainda NÃO abriu: se houver contexto, ofereça de novo de um jeito diferente (ou só pergunte se ele quer ver), no máximo uma vez.`;
    }
    if (estado === "recente" || linkEnviadoRecente) return "O link foi enviado há pouco: não envie de novo, a menos que o cliente peça.";
    return "O cliente ainda não recebeu o link do cardápio: ofereça só se houver um motivo real na conversa.";
  };
  const textoLink = link ? [`Link do cardápio desta conversa: ${link}`, orientacaoDoLink()].join("\n") : "";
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
    primeiraConversa ? "É a PRIMEIRA mensagem desta conversa: cumprimente de acordo com o horário, sugira 2 ou 3 produtos escolhidos para este cliente e feche com o link do cardápio." : "Conversa em andamento: não cumprimente de novo.",
    memoria ? limpo(memoria, 1500) : "",
    sugestoes ? limpo(sugestoes, 600) : "",
    vocabulario ? limpo(vocabulario, 2500) : "",
    localizacao ? limpo(localizacao, 400) : "",
    textoLink || (linkEnviadoRecente ? "O link do cardápio JÁ foi enviado há pouco: não envie de novo, a menos que o cliente peça." : ""),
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

const ITENS_SCHEMA = {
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
};

export const FERRAMENTAS_IA = [
  {
    name: "registrar_pedido",
    description: "Registra o pedido no sistema da loja. Use SOMENTE depois que o cliente confirmou o resumo. Devolve o número do pedido e o total calculado, ou um erro para explicar ao cliente.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        itens: ITENS_SCHEMA,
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
    name: "anotar_preferencia_cliente",
    description: "Guarda uma preferência de consumo DURADOURA deste cliente para as próximas conversas (ex.: 'sem cebola', 'gosta de bacon extra', 'prefere retirada', 'Coca zero'). Nunca dados sensíveis (saúde, alergias, religião, documentos, pagamento).",
    strict: true,
    input_schema: {
      type: "object",
      properties: { preferencia: { type: "string", description: "Frase curta, ex.: 'X-Bacon sem cebola'." } },
      required: ["preferencia"],
      additionalProperties: false,
    },
  },
  {
    name: "aprender_termo",
    description: "Ensina ao atendimento da loja um apelido/gíria que os clientes usam para um item do cardápio (ex.: termo 'xis tudo', significado 'X-Tudo'). Vale para todos os clientes desta loja.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        termo: { type: "string", description: "Como o cliente escreveu." },
        significado: { type: "string", description: "Item ou ideia do cardápio a que se refere." },
      },
      required: ["termo", "significado"],
      additionalProperties: false,
    },
  },
  {
    name: "incluir_no_pedido",
    description: "Inclui itens NOVOS num pedido do cliente que ainda NÃO foi para o preparo (aparece no contexto como aguardando preparo). Use SOMENTE depois que o cliente escolheu incluir no pedido existente (em vez de pedido separado) e confirmou o resumo dos itens novos. Devolve o novo total ou um erro (ex.: a cozinha já começou — aí ofereça um pedido separado).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        pedido: { type: "string", description: "Código (PED-…) ou número curto (#N) do pedido que recebe os itens." },
        itens: ITENS_SCHEMA,
      },
      required: ["pedido", "itens"],
      additionalProperties: false,
    },
  },
  {
    name: "juntar_pedidos",
    description: "Junta dois pedidos do cliente que ainda NÃO foram para o preparo (ex.: ele mandou um 2º pedido pelo cardápio): os itens do pedido_extra entram no pedido_principal e o pedido_extra é cancelado. Use SOMENTE depois que o cliente pediu/aceitou juntar.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        pedido_principal: { type: "string", description: "Código ou #N do pedido que fica." },
        pedido_extra: { type: "string", description: "Código ou #N do pedido que será juntado e cancelado." },
      },
      required: ["pedido_principal", "pedido_extra"],
      additionalProperties: false,
    },
  },
  {
    name: "consultar_entrega",
    description: "Confere o endereço de entrega do cliente: busca o CEP na base dos Correios, padroniza rua/bairro/cidade, diz se o bairro está na área atendida pela loja e devolve a taxa de entrega, o tempo e o pedido mínimo. Use antes de fechar um pedido de entrega.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        cep: { type: "string" }, rua: { type: "string" }, numero: { type: "string" }, complemento: { type: "string" },
        bairro: { type: "string" }, cidade: { type: "string" }, uf: { type: "string" }, referencia: { type: "string" },
      },
      required: ["cep", "rua", "numero", "complemento", "bairro", "cidade", "uf", "referencia"],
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

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Promoções ativas (pub_promocoes_publico) em texto curto para o prompt. */
export function montarPromocoesTexto(promos = [], produtos = [], { agora = new Date(), fuso = "America/Sao_Paulo" } = {}) {
  const nomeProduto = new Map((produtos || []).map((p) => [Number(p.id), limpo(p.nome, 60)]));
  const hoje = agora.toLocaleDateString("en-CA", { timeZone: fuso }); // dia da loja (o servidor roda em UTC)
  const linhas = (Array.isArray(promos) ? promos : [])
    .filter((p) => p && p.ativo !== false && (!p.data_fim || String(p.data_fim) >= hoje))
    .slice(0, 15)
    .map((p) => {
      const desconto = Number(p.desconto_percent) > 0 ? `${Number(p.desconto_percent)}% off`
        : Number(p.desconto_valor) > 0 ? `${brl(p.desconto_valor)} off` : "";
      const ids = [p.produto_id, ...(Array.isArray(p.produto_ids) ? p.produto_ids : [])].map(Number).filter(Boolean);
      const itens = [...new Set(ids)].map((id) => nomeProduto.get(id)).filter(Boolean).slice(0, 6).join(", ");
      const dias = Array.isArray(p.dias_semana) && p.dias_semana.length && p.dias_semana.length < 7
        ? p.dias_semana.map((d) => DIAS[Number(d)] || d).join("/") : "";
      const hora = p.hora_inicio && p.hora_fim ? `${String(p.hora_inicio).slice(0, 5)}–${String(p.hora_fim).slice(0, 5)}` : "";
      const quando = [dias, hora, p.data_fim ? `até ${String(p.data_fim).split("-").reverse().join("/")}` : ""].filter(Boolean).join(", ");
      return `- ${limpo(p.nome, 60)}${p.descricao ? `: ${limpo(p.descricao, 140)}` : ""}${desconto ? ` (${desconto})` : ""}${itens ? ` · itens: ${itens}` : ""}${quando ? ` · vale: ${quando}` : ""}`;
    });
  return linhas.join("\n");
}

/** O cliente confirmou o resumo? ("sim", "pode mandar", "1", "👍", "isso mesmo"...) */
export function clienteConfirmou(texto) {
  const t = String(texto ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!t || /\b(nao|n|nada disso|errado|espera|calma|mudar|trocar|tirar|cancela)\b/.test(t)) return false;
  return /^(sim|s|ss|pode|pode sim|pode mandar|pode enviar|pode confirmar|manda|mande|envia|confirm\w*|isso|isso mesmo|exato|correto|certo|certinho|ok|okay|blz|beleza|fechado|fechou|perfeito|tudo certo|ta certo|esta certo|bora|vamos|quero|1|1️⃣)\b/.test(t)
    || /^(👍|✅|👌|🙏|😋|🤝)/u.test(String(texto).trim());
}

// O modelo às vezes devolve restos de marcação interna (ex.: "<tag>…</tag>").
// Nunca podem chegar ao cliente.
const LIXO_MARCACAO = /<\/?[a-z_:][^<>\n]{0,80}>|\bantml:[^\s]*|\b(reasoning_effort|thinking|function_calls?|invoke|parameter)\b[^\n]*/gi;

/** Remove restos de marcação interna; "" se não sobrar texto de verdade. */
export function limparRespostaIA(texto) {
  const t = String(texto ?? "").replace(LIXO_MARCACAO, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return /[a-zà-ú0-9]/i.test(t) ? t : "";
}

function textoFinal(content) {
  return limparRespostaIA((Array.isArray(content) ? content : [])
    .filter((b) => b?.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n"));
}

const TEXTO_EQUIPE_AVISADA = "Já passei o seu recado para a nossa equipe 🙏\n\nEm instantes alguém confere e te responde por aqui, tá bom?";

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
export async function conversarComIA({ client, system, historico, texto, contexto, acoes, modelo = MODELO_IA, maxVoltas = MAX_VOLTAS_FERRAMENTA, onUso }) {
  const messages = [
    ...historico.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: texto },
    ...(contexto ? [{ role: "system", content: contexto }] : []),
  ];
  let pedidoId = null;
  let chamouAtendente = false;
  let avisouEquipe = false;
  let pedidoRegistrado = null;
  const semTexto = () => (avisouEquipe || chamouAtendente ? TEXTO_EQUIPE_AVISADA
    : pedidoRegistrado ? `Prontinho! Seu pedido *${pedidoRegistrado.pedidoId}* foi enviado para a cozinha 🎉\n\nVocê recebe as atualizações por aqui.`
      : "Desculpa, me perdi aqui 😅 Pode me mandar de novo, por favor?");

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

    // Cada chamada é cobrada: avisa quem mede o consumo (migration 342).
    if (onUso) await onUso(resp.usage, resp.model || modelo);

    if (resp.stop_reason === "refusal") {
      // Se a equipe já foi avisada neste turno, não manda o cliente "digitar atendente".
      const resposta = avisouEquipe || chamouAtendente || pedidoRegistrado ? semTexto()
        : "Desculpa, nisso eu não consigo te ajudar por aqui 🙏\n\nSe quiser, é só escrever *atendente* que eu chamo alguém da nossa equipe para continuar com você.";
      return { resposta, pedidoId, chamouAtendente, avisouEquipe, recusou: true };
    }
    if (resp.stop_reason !== "tool_use") {
      const t = textoFinal(resp.content);
      return { resposta: t || semTexto(), pedidoId, chamouAtendente, avisouEquipe, recusou: false };
    }

    messages.push({ role: "assistant", content: resp.content });
    const resultados = [];
    for (const bloco of resp.content.filter((b) => b.type === "tool_use")) {
      let saida;
      let erro = false;
      try {
        if (bloco.name === "registrar_pedido") {
          const r = await acoes.registrarPedido(bloco.input || {});
          if (r?.pedidoId) { pedidoId = r.pedidoId; pedidoRegistrado = r; }
          saida = r;
          erro = Boolean(r?.erro);
        } else if (bloco.name === "anotar_preferencia_cliente" && acoes.anotarPreferencia) {
          saida = await acoes.anotarPreferencia(bloco.input || {});
        } else if (bloco.name === "aprender_termo" && acoes.aprenderTermo) {
          saida = await acoes.aprenderTermo(bloco.input || {});
        } else if ((bloco.name === "incluir_no_pedido" && acoes.incluirNoPedido) || (bloco.name === "juntar_pedidos" && acoes.juntarPedidos)) {
          saida = bloco.name === "incluir_no_pedido" ? await acoes.incluirNoPedido(bloco.input || {}) : await acoes.juntarPedidos(bloco.input || {});
          erro = Boolean(saida?.erro);
        } else if (bloco.name === "consultar_entrega" && acoes.consultarEntrega) {
          saida = await acoes.consultarEntrega(bloco.input || {});
        } else if (bloco.name === "consultar_meus_pedidos") {
          saida = await acoes.consultarPedidos();
        } else if (bloco.name === "chamar_atendente") {
          saida = await acoes.chamarAtendente(bloco.input || {});
          chamouAtendente = true;
        } else if (bloco.name === "definir_nome_cliente" && acoes.definirNome) {
          saida = await acoes.definirNome(bloco.input || {});
        } else if (bloco.name === "encaminhar_para_equipe" && acoes.encaminharEquipe) {
          saida = await acoes.encaminharEquipe(bloco.input || {});
          avisouEquipe = true;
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
  return { resposta: avisouEquipe || pedidoRegistrado ? semTexto() : "Me dá só um instante? 🙏 Vou verificar isso com a nossa equipe e já te retorno.\n\nSe preferir falar direto com uma pessoa, é só escrever *atendente*.", pedidoId, chamouAtendente, avisouEquipe, recusou: false };
}
