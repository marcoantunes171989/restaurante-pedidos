/**
 * Motor do Copiloto: entende a pergunta e responde só com o que está nos pedidos, produtos e pesquisas da loja.
 * Sem dado, diz que não há; nunca estima. Não chama IA: nenhuma resposta tem custo.
 *
 * Contexto: `montarContexto` (contexto.js). Resposta: { titulo, texto } e, conforme o assunto,
 *   colunas { pontos, melhor, rotulo }   barras [{ nome, valor, extra, escrito }]   linhas [{ nome, extra, valor }]
 *   pessoas [{ chave, nome, telefone, dias, gasto }]   fazer (o que fazer)   abrir { acao, destinos }   base   seguir [ids]
 */
import { chaveDoCliente, nomeDoCliente } from "../../../lib/chaveDoCliente.js";
import { comandaVisivel } from "../../../lib/numeroPedido.js";
import {
  abaixoDoMinimo, CANAIS, canalDoPedido, ehCancelado, ehPago, porCategoria, porFormaPagamento, rankingProdutos,
  resumoVendas, totalPedido, variacaoPct, vendasPorHoraDoDia,
} from "../../../lib/relatorios/analiseVendas.js";
import { motivoDoCancelamento } from "../dashboard/dadosDoDashboard.js";
import { inteiro, pct, quantidade, reais } from "../../../components/painel/valores.js";

const DIA_MS = 864e5;
export const DIAS_SEM_COMPRAR = 30;
export const MARGEM_BAIXA = 25; // %
const NA_LISTA = 5;
const plural = (n, um, varios) => `${inteiro(n)} ${n === 1 ? um : varios}`;

/** As perguntas da tela inicial, na ordem em que aparecem. */
export const TEMAS = Object.freeze([
  { nome: "Vendas", perguntas: ["horario", "vendas"] },
  { nome: "Produtos", perguntas: ["produtos", "estoque"] },
  { nome: "Clientes", perguntas: ["clientes", "satisfacao"] },
  { nome: "Dinheiro", perguntas: ["margem", "pendencias"] },
]);

export const PERGUNTAS = Object.freeze({
  horario: "Quando vendo mais?",
  vendas: "Vendi mais que antes?",
  produtos: "O que mais vendeu?",
  estoque: "O que preciso repor?",
  clientes: "Quem devo chamar de volta?",
  satisfacao: "O que os clientes acharam?",
  margem: "Onde está o lucro?",
  pendencias: "Tem conta para receber?",
  parados: "O que não está saindo?",
  categorias: "Qual categoria vende mais?",
  cancelamentos: "O que foi cancelado?",
  pagamentos: "Como os clientes pagam?",
  mesas: "Quais mesas estão abertas?",
});

export function normalizar(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// A ordem importa: os assuntos mais específicos vêm antes de "vendas".
const INTENCOES = [
  ["cancelamentos", /cancel/],
  ["estoque", /estoque|repor|reposi|acabando|em falta|zerad/],
  ["parados", /parad|nao (esta )?(vend|sai)|sem venda|encalhad/],
  ["pendencias", /em aberto|pendent|a receber|para receber|receber|contas?\b/],
  ["mesas", /(?=.*mesas?\b)(?=.*(abert|ocupad|livre))|sal[aã]o\s*(cheio|vazio|ocupado)/],
  ["margem", /margem|lucro|custo|rentav|sobr(a|ou)/],
  ["satisfacao", /satisfa|avalia|\bnps\b|reclama|coment|opini|acharam/],
  ["pagamentos", /\bpix\b|cartao|dinheiro|forma de pagamento|pagamentos?|pagam\b/],
  ["clientes", /cliente|chamar|de volta|inativ|fideli|sumi/],
  ["horario", /horario|\bhora\b|pico|movimento|quando|melhor dia|dia da semana/],
  ["categorias", /categoria/],
  ["produtos", /mais vend|campe|top\b|produto|cardapio|item|itens/],
  ["vendas", /vend|fatur|receita|resultado|quanto|ticket|como (esta|estao|foi)/],
];

export function identificarPergunta(texto) {
  const t = normalizar(texto);
  return INTENCOES.find(([, re]) => re.test(t))?.[0] || null;
}

const basePedidos = (ctx, n) => `Base: ${plural(n, "pedido pago", "pedidos pagos")}, ${ctx.quando}.`;
const semVenda = (ctx) => ({ titulo: "Nenhuma venda paga no período", texto: `Não há pedido pago ${ctx.quando}. Escolha outro período ou faça outra pergunta.` });
const pagosDe = (ctx) => ctx.pedidos.filter(ehPago);

const RESPOSTAS = {
  vendas(ctx) {
    const atual = resumoVendas(ctx.pedidos, ctx.produtos);
    if (!atual.qtdPagos) return semVenda(ctx);
    const antes = ctx.anteriores.length ? resumoVendas(ctx.anteriores, ctx.produtos) : null;
    const variacao = antes ? variacaoPct(atual.faturamento, antes.faturamento) : null;
    const resposta = { abrir: { acao: "Abrir Análise Gerencial", destinos: ["analise-gerencial", "relatorios:vendas"] }, base: basePedidos(ctx, atual.qtdPagos) };
    const pedidos = `${plural(atual.qtdPagos, "pedido", "pedidos")} de ${reais(atual.ticket)} em média.`;
    if (variacao == null) return { ...resposta, titulo: `Você vendeu ${reais(atual.faturamento)}`, texto: `${pedidos} ${ctx.semComparacao}` };
    const diferenca = atual.qtdPagos - antes.qtdPagos;
    const mudou = Math.abs(variacao) < 0.05 ? "o mesmo que antes" : `${pct(Math.abs(variacao))} a ${variacao > 0 ? "mais" : "menos"}`;
    return {
      ...resposta,
      titulo: `Você vendeu ${reais(atual.faturamento)}, ${mudou}`,
      texto: `${pedidos} ${diferenca ? `Foram ${plural(Math.abs(diferenca), "pedido", "pedidos")} a ${diferenca > 0 ? "mais" : "menos"} que no período anterior.` : "A quantidade de pedidos foi a mesma do período anterior."}`,
      barras: [{ nome: ctx.datas, valor: atual.faturamento }, { nome: ctx.datasDeAntes, valor: antes.faturamento }],
    };
  },

  horario(ctx) {
    const pagos = pagosDe(ctx).filter((o) => o.createdAtISO);
    if (!pagos.length) return semVenda(ctx);
    const pontos = vendasPorHoraDoDia(pagos).map((h) => {
      const hora = Number.parseInt(h.rotulo, 10);
      return { id: h.rotulo, hora, rotulo: String(hora).padStart(2, "0"), nome: `das ${hora}h às ${(hora + 1) % 24}h`, valor: h.valor };
    });
    const melhor = pontos.reduce((m, p) => (p.valor > m.valor ? p : m));
    const total = pontos.reduce((s, p) => s + p.valor, 0);
    return {
      titulo: `Seu horário mais forte é ${melhor.nome}`,
      texto: `Nessa hora entraram ${reais(melhor.valor)}, ${pct((melhor.valor / total) * 100)} do que você vendeu.`,
      colunas: { rotulo: "Vendas por horário", melhor: "Horário mais forte", pontos },
      fazer: `deixe a equipe completa e o preparo adiantado antes das ${(melhor.hora + 23) % 24}h.`,
      abrir: { acao: "Abrir relatório", destinos: ["relatorios:vendas"] },
      base: basePedidos(ctx, pagos.length),
    };
  },

  produtos(ctx) {
    const pagos = pagosDe(ctx);
    const ranking = rankingProdutos(pagos, ctx.produtos).filter((p) => p.valor > 0);
    if (!ranking.length) return semVenda(ctx);
    const [lider, segundo] = ranking;
    return {
      titulo: `${lider.nome} está na frente`,
      texto: `Trouxe ${reais(lider.valor)}, ${pct(lider.participacao)} das vendas de produtos.`,
      barras: ranking.slice(0, NA_LISTA).map((p) => ({ nome: p.nome, extra: `${quantidade(p.qtd)} un.`, valor: p.valor })),
      ...(ranking.length > 3 && { fazer: `coloque ${lider.nome} e ${segundo.nome} no começo do cardápio.` }),
      abrir: { acao: "Abrir relatório", destinos: ["relatorios:vendas"] },
      base: basePedidos(ctx, pagos.length),
    };
  },

  parados(ctx) {
    const vendidos = new Set(pagosDe(ctx).flatMap((o) => (o.items || []).map((it) => it.name)));
    const parados = ctx.produtos.filter((p) => p.active !== false && !vendidos.has(p.name));
    const abrir = { acao: "Abrir Produtos", destinos: ["products"] };
    const base = `Base: produtos ativos e pedidos pagos, ${ctx.quando}.`;
    if (!parados.length) return { titulo: "Todos os produtos venderam", texto: "Nenhum produto ativo ficou sem venda no período.", base };
    return {
      titulo: `${plural(parados.length, "produto não vendeu", "produtos não venderam")}`,
      texto: parados.length > 8 ? "Estes são os 8 primeiros." : "Nenhuma unidade saiu no período.",
      linhas: parados.slice(0, 8).map((p) => ({ nome: p.name, extra: p.category || "Sem categoria", valor: reais(p.price) })),
      fazer: "dê destaque, monte um combo ou tire do cardápio.",
      abrir, base,
    };
  },

  estoque(ctx) {
    const controlados = ctx.produtos.filter((p) => p.controlaEstoque && p.active !== false);
    const abrir = { acao: "Abrir Produtos", destinos: ["products"] };
    if (!controlados.length) return { titulo: "Nenhum produto com controle de estoque", texto: "Ligue o controle de estoque no cadastro do produto para o Copiloto avisar o que falta.", abrir };
    const saldo = (p) => Number(p.estoque) || 0;
    const faltando = controlados.filter(abaixoDoMinimo).sort((a, b) => saldo(a) - saldo(b));
    if (!faltando.length) return { titulo: "Não precisa repor nada agora", texto: "Nenhum produto está zerado ou abaixo do mínimo.", base: "Base: estoque de agora." };
    const zerados = faltando.filter((p) => saldo(p) <= 0).length;
    return {
      titulo: `${plural(faltando.length, "produto precisa", "produtos precisam")} de reposição`,
      texto: zerados ? `${plural(zerados, "já está zerado", "já estão zerados")}. Comece por ${faltando[0].name}.` : `Comece por ${faltando[0].name}.`,
      linhas: faltando.slice(0, 8).map((p) => ({ nome: p.name, extra: Number(p.estoqueMinimo) ? `mínimo ${quantidade(p.estoqueMinimo)}` : "sem mínimo cadastrado", valor: saldo(p) > 0 ? `${quantidade(saldo(p))} no estoque` : "zerado" })),
      abrir,
      base: `Base: estoque de agora.${faltando.length > 8 ? " A lista mostra os 8 mais baixos." : ""}`,
    };
  },

  clientes(ctx) {
    const abrir = { acao: "Abrir Clientes", destinos: ["crm", "relatorios:clientes"] };
    const base = "Base: clientes identificados nos pedidos pagos.";
    const todos = clientesDaLoja(ctx);
    if (!todos.length) return { titulo: "Ainda não há cliente identificado", texto: "Peça o nome ou o telefone no pedido para o Copiloto saber quem parou de comprar.", abrir };
    const sumidos = todos.filter((c) => c.dias > DIAS_SEM_COMPRAR).sort((a, b) => b.gasto - a.gasto);
    if (!sumidos.length) return { titulo: "Ninguém para chamar de volta", texto: `Nenhum cliente identificado está há mais de ${DIAS_SEM_COMPRAR} dias sem comprar.`, abrir, base };
    return {
      titulo: `${plural(sumidos.length, "cliente não compra", "clientes não compram")} há mais de ${DIAS_SEM_COMPRAR} dias`,
      texto: "Quem mais gastou aparece primeiro.",
      pessoas: sumidos, base,
    };
  },

  satisfacao(ctx) {
    const notas = ctx.pesquisas.flatMap((q) => Object.values(q.notas || {}).filter((v) => v > 0));
    if (!notas.length) return { titulo: "Nenhuma pesquisa respondida", texto: `Ninguém avaliou a loja ${ctx.quando}.`, abrir: { acao: "Abrir satisfação", destinos: ["relatorios:satisfacao"] } };
    const media = notas.reduce((s, v) => s + v, 0) / notas.length;
    const comentarios = ctx.pesquisas.filter((q) => (q.comentario || "").trim()).sort((a, b) => new Date(b.criadoEmISO || 0) - new Date(a.criadoEmISO || 0));
    return {
      titulo: `Nota média ${media.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} de 5`,
      texto: `${plural(ctx.pesquisas.length, "cliente respondeu", "clientes responderam")} a pesquisa.`,
      barras: [5, 4, 3, 2, 1].map((n) => { const v = notas.filter((x) => Math.round(x) === n).length; return { nome: `Nota ${n}`, valor: v, escrito: inteiro(v) }; }),
      linhas: comentarios.slice(0, 3).map((q) => ({ nome: `“${q.comentario.trim().slice(0, 140)}”`, extra: q.criadoEmISO ? new Date(q.criadoEmISO).toLocaleDateString("pt-BR") : "", valor: "" })),
      abrir: { acao: "Ler comentários", destinos: ["relatorios:satisfacao"] },
      base: `Base: todas as notas das pesquisas, ${ctx.quando}.`,
    };
  },

  margem(ctx) {
    const resumo = resumoVendas(ctx.pedidos, ctx.produtos);
    if (!resumo.qtdPagos) return semVenda(ctx);
    const abrir = { acao: "Abrir Produtos", destinos: ["products"] };
    if (resumo.margem == null) return { titulo: "Falta o custo dos produtos", texto: "Cadastre quanto cada produto custa para o Copiloto mostrar o lucro.", abrir };
    const comMargem = rankingProdutos(resumo.pagos, ctx.produtos).filter((p) => p.margem != null && p.valor > 0).sort((a, b) => b.margem - a.margem);
    const apertado = comMargem.filter((p) => p.margemPct < MARGEM_BAIXA).sort((a, b) => b.valor - a.valor)[0];
    return {
      titulo: `Seus produtos deixaram ${reais(resumo.margem)}`,
      texto: `É o que sobra depois do custo de cada produto: ${pct(resumo.margemPct)} do que eles venderam.`,
      barras: comMargem.slice(0, NA_LISTA).map((p) => ({ nome: p.nome, extra: pct(p.margemPct), valor: p.margem })),
      ...(apertado && { fazer: `reveja o preço ou o custo de ${apertado.nome}: ${apertado.margemPct < 0 ? "dá prejuízo" : `sobram só ${pct(apertado.margemPct)}`}.` }),
      abrir,
      base: `Base: ${pct(resumo.cobertura)} das vendas têm custo cadastrado. Não inclui aluguel, salários e outras despesas.`,
    };
  },

  pendencias(ctx) {
    // Conta tudo o que está sem pagamento, mesmo fora do período escolhido.
    const abertos = ctx.historico.filter((o) => !ehCancelado(o) && !ehPago(o)).sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
    const abrir = { acao: "Abrir Mesas", destinos: ["mesas"] };
    if (!abertos.length) return { titulo: "Nenhuma conta para receber", texto: "Todos os pedidos desta loja estão pagos.", abrir, base: "Situação de agora." };
    const total = abertos.reduce((s, o) => s + totalPedido(o), 0);
    return {
      titulo: `${plural(abertos.length, "pedido sem pagamento", "pedidos sem pagamento")}, ${reais(total)}`,
      texto: abertos.length > NA_LISTA ? `Estes são os ${NA_LISTA} mais antigos.` : "Comece pelo mais antigo.",
      linhas: abertos.slice(0, NA_LISTA).map((o) => ({ nome: [o.table || "Balcão", comandaVisivel(o.command)].filter(Boolean).join(", "), extra: o.paymentStatus === "requested" ? "pediu a conta" : aberto(o, ctx.agora), valor: reais(totalPedido(o)) })),
      abrir, base: "Situação de agora.",
    };
  },

  cancelamentos(ctx) {
    const cancelados = ctx.pedidos.filter(ehCancelado);
    const base = `Base: pedidos cancelados, ${ctx.quando}.`;
    if (!cancelados.length) return { titulo: "Nenhum pedido cancelado", texto: "Nada foi cancelado no período.", base };
    const motivos = new Map();
    cancelados.forEach((o) => { const m = motivoDoCancelamento(o.cancelReason); motivos.set(m, (motivos.get(m) || 0) + 1); });
    return {
      titulo: `${plural(cancelados.length, "pedido cancelado", "pedidos cancelados")}`,
      texto: `${reais(cancelados.reduce((s, o) => s + totalPedido(o), 0))} deixaram de entrar.`,
      barras: [...motivos].sort((a, b) => b[1] - a[1]).slice(0, NA_LISTA).map(([nome, n]) => ({ nome, valor: n, escrito: plural(n, "pedido", "pedidos") })),
      abrir: { acao: "Ver pedidos", destinos: ["relatorios:cupom"] }, base,
    };
  },

  categorias(ctx) {
    const pagos = pagosDe(ctx);
    const lista = porCategoria(pagos, ctx.produtos).filter((c) => c.valor > 0);
    if (!lista.length) return semVenda(ctx);
    return {
      titulo: `${lista[0].rotulo} é a categoria que mais vende`,
      texto: `Trouxe ${reais(lista[0].valor)} no período.`,
      barras: lista.slice(0, 6).map((c) => ({ nome: c.rotulo, extra: `${quantidade(c.qtd)} un.`, valor: c.valor })),
      abrir: { acao: "Abrir relatório", destinos: ["relatorios:vendas"] }, base: basePedidos(ctx, pagos.length),
    };
  },

  pagamentos(ctx) {
    const pagos = pagosDe(ctx);
    const formas = porFormaPagamento(pagos).filter((f) => f.valor > 0);
    if (!formas.length) return semVenda(ctx);
    const total = formas.reduce((s, f) => s + f.valor, 0);
    return {
      titulo: `${formas[0].rotulo} é a forma mais usada`,
      texto: `Recebeu ${pct((formas[0].valor / total) * 100)} do valor vendido.`,
      barras: formas.slice(0, 6).map((f) => ({ nome: f.rotulo, extra: plural(f.qtd, "pedido", "pedidos"), valor: f.valor })),
      abrir: { acao: "Abrir relatório", destinos: ["relatorios:vendas"] }, base: basePedidos(ctx, pagos.length),
    };
  },

  mesas(ctx) {
    const porMesa = new Map();
    ctx.historico.filter((o) => !ehCancelado(o) && !ehPago(o) && o.table && canalDoPedido(o) === CANAIS[0]).forEach((o) => {
      const m = porMesa.get(o.table) || { valor: 0, pedidos: 0 };
      porMesa.set(o.table, { valor: m.valor + totalPedido(o), pedidos: m.pedidos + 1 });
    });
    const abrir = { acao: "Abrir Mesas", destinos: ["mesas"] };
    const lista = [...porMesa].sort((a, b) => b[1].valor - a[1].valor);
    if (!lista.length) return { titulo: "Nenhuma mesa aberta", texto: "Todas as mesas estão livres agora.", abrir };
    return {
      titulo: `${plural(lista.length, "mesa aberta", "mesas abertas")}, ${reais(lista.reduce((s, [, m]) => s + m.valor, 0))}`,
      texto: lista.length > 8 ? "Estas são as 8 de maior valor." : "Valores ainda sem pagamento.",
      linhas: lista.slice(0, 8).map(([nome, m]) => ({ nome, extra: plural(m.pedidos, "pedido", "pedidos"), valor: reais(m.valor) })),
      abrir, base: "Situação de agora.",
    };
  },
};

function aberto(o, agora) {
  if (!o.createdAtISO) return "";
  const minutos = Math.max(0, Math.floor((agora - new Date(o.createdAtISO)) / 6e4));
  if (minutos < 60) return `aberto há ${plural(minutos, "minuto", "minutos")}`;
  return minutos < 1440 ? `aberto há ${plural(Math.floor(minutos / 60), "hora", "horas")}` : `aberto há ${plural(Math.floor(minutos / 1440), "dia", "dias")}`;
}

/** Quem já comprou, com o total gasto e os dias desde a última compra. "Cliente" e "Consumidor" não são uma pessoa. */
export function clientesDaLoja({ historico, agora }) {
  const porCliente = new Map();
  historico.filter((o) => ehPago(o) && o.createdAtISO).forEach((o) => {
    const chave = chaveDoCliente(o);
    if (!chave || /^nome:(cliente|consumidor( final)?)$/i.test(chave)) return;
    porCliente.set(chave, [...(porCliente.get(chave) || []), o]);
  });
  return [...porCliente].map(([chave, pedidos]) => ({
    chave,
    nome: nomeDoCliente(pedidos),
    telefone: chave.startsWith("tel:") ? chave.slice(4) : "",
    compras: pedidos.length,
    gasto: pedidos.reduce((s, o) => s + totalPedido(o), 0),
    dias: Math.floor((agora - Math.max(...pedidos.map((o) => new Date(o.createdAtISO).getTime()))) / DIA_MS),
  }));
}

const SEGUIR = ["produtos", "horario", "clientes", "margem", "vendas", "estoque"];
const SEGUIR_DE = {
  vendas: ["horario", "margem", "produtos"], horario: ["produtos", "vendas", "estoque"], produtos: ["margem", "estoque", "parados"],
  estoque: ["produtos", "parados", "margem"], parados: ["produtos", "margem", "categorias"], clientes: ["satisfacao", "horario", "vendas"],
  satisfacao: ["clientes", "cancelamentos", "horario"], margem: ["produtos", "vendas", "pendencias"], pendencias: ["mesas", "pagamentos", "vendas"],
  cancelamentos: ["satisfacao", "vendas", "horario"], categorias: ["produtos", "margem", "parados"], pagamentos: ["pendencias", "vendas", "horario"],
  mesas: ["pendencias", "horario", "estoque"],
};
const completar = (id, r) => ({ id, ...r, seguir: SEGUIR_DE[id] || SEGUIR.slice(0, 3) });

export const responder = (id, ctx) => (RESPOSTAS[id] ? completar(id, RESPOSTAS[id](ctx)) : null);

/** Quando nada da loja responde à pergunta. */
export const naoEntendida = () => ({
  semResposta: true, titulo: "Não encontrei essa informação", seguir: SEGUIR.slice(0, 4),
  texto: "Pergunte pelo nome de um produto, cliente ou mesa, ou escolha uma das perguntas abaixo.",
});

// ── Busca na loja ─────────────────────────────────────────────
const PALAVRAS_COMUNS = new Set(["como", "quanto", "vendeu", "vendi", "vendemos", "venda", "vendas", "qual", "quais", "mais", "menos", "antes", "produto", "produtos", "cliente", "clientes", "esta", "para", "com", "sem", "dos", "das", "que", "mesa", "pedido", "cupom", "hoje", "ontem", "semana", "mes", "dias", "ultimos", "domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado", "feira", "casa"]);

function palavras(texto) {
  return normalizar(texto).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !PALAVRAS_COMUNS.has(p));
}

/** Nomes cujas palavras aparecem na pergunta, do mais parecido ao menos. */
function parecidos(consulta, nomes) {
  const buscadas = palavras(consulta);
  if (!buscadas.length) return [];
  return nomes
    .map((nome) => {
      const doNome = palavras(nome);
      // Aceita abreviação dos dois lados: "refri" acha "Refrigerante" e vice-versa.
      const acertos = buscadas.filter((b) => doNome.some((n) => n === b || (b.length >= 4 && n.startsWith(b)) || (n.length >= 4 && b.startsWith(n)))).length;
      return { nome, acertos };
    })
    .filter((x) => x.acertos > 0)
    .sort((a, b) => b.acertos - a.acertos || a.nome.localeCompare(b.nome, "pt-BR"))
    .filter((x, _, lista) => x.acertos === lista[0].acertos)
    .map((x) => x.nome);
}

function situacaoDoPedido(o) {
  if (ehCancelado(o)) return "cancelado";
  return ehPago(o) ? "pago" : "sem pagamento";
}

function respostaDoProduto(nomes, ctx) {
  const ranking = new Map(rankingProdutos(pagosDe(ctx), ctx.produtos).map((r) => [r.nome, r]));
  const cadastro = new Map(ctx.produtos.map((p) => [p.name, p]));
  const estoque = (nome) => (cadastro.get(nome)?.controlaEstoque ? `${quantidade(Number(cadastro.get(nome).estoque) || 0)} no estoque` : "");
  const comum = { abrir: { acao: "Abrir Produtos", destinos: ["products"] }, base: `Base: pedidos pagos, ${ctx.quando}.` };
  if (nomes.length > 1) {
    return {
      ...comum, titulo: `${inteiro(nomes.length)} produtos encontrados`, texto: "Quanto cada um vendeu no período.",
      linhas: nomes.slice(0, NA_LISTA).map((nome) => ({ nome, extra: [ranking.has(nome) ? `${quantidade(ranking.get(nome).qtd)} un.` : "sem venda", estoque(nome)].filter(Boolean).join(", "), valor: reais(ranking.get(nome)?.valor || 0) })),
    };
  }
  const [nome] = nomes;
  const venda = ranking.get(nome);
  return {
    ...comum,
    titulo: venda ? `${nome} vendeu ${reais(venda.valor)}` : `${nome} não vendeu no período`,
    texto: `${venda ? `Saíram ${quantidade(venda.qtd)} un.` : "Nenhuma unidade saiu."} O preço no cardápio é ${reais(Number(cadastro.get(nome)?.price) || 0)}.`,
    linhas: [
      venda?.margem != null && { nome: "Sobra depois do custo", extra: pct(venda.margemPct), valor: reais(venda.margem) },
      estoque(nome) && { nome: "Estoque", extra: "agora", valor: estoque(nome).replace(" no estoque", " un.") },
    ].filter(Boolean),
  };
}

export function buscarNaLoja(consulta, ctx) {
  const t = normalizar(consulta);

  const cupom = t.match(/(?:ped-?|cupom\s*|pedido\s*)(\d{3,})/) || t.match(/^(\d{5,})$/);
  const pedido = cupom && ctx.historico.find((x) => normalizar(x.id).includes(cupom[1]));
  if (pedido) {
    return {
      titulo: `Pedido ${pedido.id}`,
      texto: `${[pedido.table || "Balcão", reais(totalPedido(pedido)), situacaoDoPedido(pedido)].join(", ")}.`,
      linhas: (pedido.items || []).slice(0, 8).map((it) => ({ nome: it.name, extra: `${quantidade(it.quantity)} un.`, valor: reais(it.price * it.quantity) })),
      abrir: { acao: "Ver pedidos", destinos: ["relatorios:cupom"] },
      base: pedido.createdAtISO ? `Feito em ${new Date(pedido.createdAtISO).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.` : "",
    };
  }

  const mesa = t.match(/mesa\s*0*(\d+)/);
  if (mesa) {
    const daMesa = ctx.pedidos.filter((o) => new RegExp(`mesa\\s*0*${mesa[1]}\\b`).test(normalizar(o.table)));
    const resumo = resumoVendas(daMesa, ctx.produtos);
    const abertas = resumo.emAberto.qtd + resumo.aguardando.qtd;
    return {
      titulo: daMesa.length ? `Mesa ${mesa[1]} vendeu ${reais(resumo.faturamento)}` : `Nenhum pedido na mesa ${mesa[1]}`,
      texto: daMesa.length ? `${plural(resumo.qtdPagos, "pedido pago", "pedidos pagos")}${abertas ? ` e ${plural(abertas, "conta em aberto", "contas em aberto")}` : ""} no período.` : "Ela não recebeu pedido no período.",
      barras: rankingProdutos(resumo.pagos, ctx.produtos).slice(0, NA_LISTA).map((p) => ({ nome: p.nome, extra: `${quantidade(p.qtd)} un.`, valor: p.valor })),
      abrir: { acao: "Abrir Mesas", destinos: ["mesas"] },
      base: `Base: pedidos da mesa, ${ctx.quando}.`,
    };
  }

  const produtos = parecidos(consulta, ctx.produtos.map((p) => p.name));
  if (produtos.length) return respostaDoProduto(produtos, ctx);

  const clientes = clientesDaLoja(ctx);
  const nomes = new Set(parecidos(consulta, [...new Set(clientes.map((c) => c.nome))]));
  const achados = clientes.filter((c) => nomes.has(c.nome)).sort((a, b) => b.gasto - a.gasto);
  if (!achados.length) return null;
  return {
    titulo: achados.length === 1 ? `${achados[0].nome} já gastou ${reais(achados[0].gasto)}` : `${inteiro(achados.length)} clientes encontrados`,
    texto: "Compras pagas nesta loja, em qualquer data.",
    linhas: achados.slice(0, NA_LISTA).map((c) => ({ nome: c.nome, extra: `${plural(c.compras, "compra", "compras")}, a última ${c.dias ? `há ${plural(c.dias, "dia", "dias")}` : "hoje"}`, valor: reais(c.gasto) })),
    abrir: { acao: "Abrir Clientes", destinos: ["crm", "relatorios:clientes"] },
  };
}

/**
 * Um assunto reconhecido vence nomes soltos, exceto quando a pergunta cita um pedido, uma mesa ou só nomeia algo da loja.
 */
export function interpretar(texto, ctx) {
  const pronta = Object.keys(PERGUNTAS).find((id) => PERGUNTAS[id] === texto);
  if (pronta) return responder(pronta, ctx);
  const assunto = identificarPergunta(texto);
  const citaRegistro = /(ped-?\d{3,}|cupom\s*\d|pedido\s*\d|mesa\s*\d|^\d{5,}$)/.test(normalizar(texto));
  const busca = buscarNaLoja(texto, ctx);
  if (busca && (citaRegistro || !assunto || assunto === "vendas" || assunto === "produtos")) return completar(null, busca);
  return assunto ? responder(assunto, ctx) : null;
}
