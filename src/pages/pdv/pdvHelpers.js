// Helpers do PDV — isolados do App.jsx para evitar acoplamento circular.
export { formatCurrency } from "../../lib/formatCurrency.js";
import { produtoIdDoItem } from "../../lib/pedidoItem";
import { numeroPedido, rotuloNumeroPedido, numeroComCanal, pedidoCombinaBusca } from "../../lib/numeroPedido";
import { chaveComanda, extrairCodigoComanda, numeroDaComanda, numeroDosDigitos, situacaoComanda } from "../../lib/comandaCadastro";

/**
 * Categoria de uma conta aberta (seção 5 da V3, "Localizar pedido"): mesa (`!externo` com
 * mesa numerada, ex. "Mesa 01"), comanda (`!externo` com comanda, ex. código "HAM-466286"),
 * balcão (`!externo`, sem comanda) ou delivery (`externo`). Fica aqui (módulo puro, sem
 * componente) em vez de dentro de PdvListaUnica.jsx pra também ser usada no Fechamento de
 * Caixa (CashierPdv.jsx) — achado testando um fechamento completo em homologação: uma conta
 * de comanda tem o campo `mesa` preenchido com o código da comanda (não vazio), então um
 * `c.mesa` truthy sozinho contava ela como "mesa aberta" nas pendências.
 */
export function categoriaDaConta(c) {
  if (c.externo) return "delivery";
  if (/^mesa\b/i.test(c.mesa || "")) return "mesa";
  if ((c.comandas || []).length > 0) return "comanda";
  return "balcao";
}

/** Produto marcado no cadastro como "Vendido por peso" (balança). */
export function produtoPorPeso(produto) {
  return produto?.operacao?.vendaPorPeso === true;
}

/** Item lançado pela balança (quantidade em kg). */
export function itemPorPeso(item) {
  return item?.unidade === "kg";
}

/** Quantidade para mostrar: "0,642 kg" no item pesado, "2x" nos demais. */
export function rotuloQuantidade(item) {
  if (itemPorPeso(item)) {
    return `${(Number(item.quantity) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} kg`;
  }
  return `${item?.quantity ?? 0}x`;
}

/**
 * Item de pedido a partir de um produto do catálogo — usado ao incluir produto numa conta e na Nova venda.
 * Produto vendido por peso + `pesagem` (leitura da balança): quantidade = kg líquidos (3 casas) e
 * preço = preço por kg; `pesagem` guarda peso bruto e tara daquela leitura, para conferência.
 */
export function itemDeProduto(produto, quantidade = 1, pesagem = null) {
  const preco = produto.precoPromocional != null ? Number(produto.precoPromocional) : Number(produto.price) || 0;
  // productId (aditivo): vínculo com o cadastro, base da nota fiscal.
  const productId = produtoIdDoItem({ productId: produto.id });
  const porPeso = produtoPorPeso(produto) && pesagem;
  return {
    ...(productId != null ? { productId } : {}),
    name: produto.name,
    quantity: porPeso
      ? Math.round(Number(pesagem.pesoLiquidoKg) * 1000) / 1000
      : Math.max(1, Math.floor(Number(quantidade) || 1)),
    ...(porPeso ? { unidade: "kg", pesagem: { brutoKg: pesagem.pesoBrutoKg, taraKg: pesagem.taraKg, lidoEm: new Date().toISOString() } } : {}),
    price: preco,
    selectedIngredients: [...(produto.ingredients || [])],
    removedIngredients: [],
    extraIngredients: [],
    observation: "",
  };
}

export const TAXA_SERVICO_DEFAULT = Object.freeze({
  enabled: true,
  percent: 10,
  chargingRule: "opcional",
  partialStrategy: "proporcional_itens",
});

const CHAVE_TAXA = "pedidoPrime:taxaServico:";

/** Taxa de serviço guardada neste aparelho para a loja; sem nada guardado (ou ilegível), vale o padrão. */
export function lerConfigTaxaServico(lojaId) {
  let guardado = {};
  try {
    guardado = JSON.parse(localStorage.getItem(CHAVE_TAXA + (lojaId || "geral")) || "{}");
  } catch { /* armazenamento indisponível ou texto inválido */ }
  return { ...TAXA_SERVICO_DEFAULT, ...guardado };
}

const soDigitos = (v) => String(v || "").replace(/\D/g, "");
/** preço × quantidade, arredondado no centavo. */
const valorDoItem = (item) => Math.round((Number(item.price) || 0) * (Number(item.quantity) || 0) * 100) / 100;

export function orderTotal(order) {
  // Cada item no centavo (como a nota fiscal): item pesado dá 0,642 kg × 79,90 = 51,2958 → 51,30.
  return (order?.items || []).reduce((soma, item) => soma + valorDoItem(item), 0);
}

/**
 * Quanto cabe a cada pessoa ao dividir um valor, sempre para cima no centavo (a soma das cotas cobre a conta).
 * Conta em centavos: arredondar o número decimal cobrava 1 centavo a mais em divisões exatas (0,14 ÷ 2 dava 0,08).
 */
export function cotaPorPessoa(total, pessoas) {
  const centavos = Math.round((Number(total) || 0) * 100);
  const n = Math.floor(Number(pessoas) || 0);
  return centavos > 0 && n > 0 ? Math.ceil(centavos / n) / 100 : 0;
}

export function formatarDuracaoMin(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const horas = Math.trunc(total / 60);
  const resto = total - horas * 60;
  return horas ? `${horas}h ${String(resto).padStart(2, "0")}min` : `${resto}min`;
}

/** Campo de dinheiro digitado só com números: os dois últimos são os centavos. */
export function moedaParaNumero(str) {
  return Number(soDigitos(str)) / 100;
}

const DOIS_CENTAVOS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
export function numeroParaMoeda(num) {
  return Number(num || 0).toLocaleString("pt-BR", DOIS_CENTAVOS);
}

export function ehPedidoExterno(o) {
  return o?.table === "Externo" || /^Externo\b/i.test(o?.table || "") || /^EXT-|^D-/i.test(o?.command || "");
}

/** Pedido de balcão (sem mesa): "Balcão"/"Balcao", ou vazio. */
export function ehMesaBalcao(table) {
  const t = String(table || "").trim();
  return !t || /^balc[aã]o$/i.test(t);
}

/**
 * Conta do PDV a que o pedido pertence:
 *  • delivery/retirada → pela comanda (cada pedido externo é uma conta);
 *  • BALCÃO com comanda → pela comanda: cada cliente (cartão de comanda) é uma conta, com
 *    total e pagamento próprios. Achado testando a balança em HML (07/12/2026): antes todas
 *    as vendas de balcão caíam numa conta só, "Balcão" — pagar uma cobrava todos os clientes;
 *  • mesa → pela mesa (vários pedidos/comandas da mesa somam na mesma conta, como sempre).
 */
export function chaveConta(o) {
  if (ehPedidoExterno(o)) return o.command;
  if (ehMesaBalcao(o?.table) && o?.command) return o.command;
  return o.table;
}

export function numeroMesaDe(table) {
  const m = String(table || "").match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

export function rotuloMesa(n) {
  return `Mesa ${String(n).padStart(2, "0")}`;
}

/**
 * Situação visual da mesa no salão (tabela da seção 3.3 da V3).
 * Conta paga/finalizada → Disponível (libera a mesa para novo consumo).
 * `chamandoGarcom` e `pagamentoParcial` vêm de fora (chamado de mesa real,
 * migration 044; e pagamentos já lançados nesta visita ao caixa) — a função
 * continua pura, só decide a prioridade entre os estados possíveis.
 * Prioridade (mais urgente primeiro): chamando garçom > pediu a conta >
 * pagamento parcial > ocupada. A V3 não diz qual vence quando dois são
 * verdadeiros ao mesmo tempo; esta é a ordem adotada aqui.
 */
export function situacaoMesaVisual(conta, { chamandoGarcom = false, pagamentoParcial = false } = {}) {
  if (!conta) return "livre";
  if (conta.paymentStatus === "paid" || conta.situacao === "finalizada") return "livre";
  if (chamandoGarcom) return "chamando";
  if (conta.solicitada || conta.situacao === "solicitado") return "pendente";
  if (pagamentoParcial) return "parcial";
  if (conta.pendentePreparo) return "ocupada";
  return "ocupada";
}

/** A mesa (pelo rótulo, ex.: "Mesa 07") tem chamado de garçom pendente agora? */
export function mesaTemChamadoGarcom(chamados = [], mesaLabel) {
  if (!mesaLabel) return false;
  const alvo = normalizarBusca(mesaLabel);
  return chamados.some((c) => c.tipo === "garcom" && normalizarBusca(c.mesa) === alvo);
}

/**
 * Cor da mesa = leitura instantânea do salão (só na tela de Mesa):
 * verde livre, laranja claro em consumo, amarelo aguardando pagamento,
 * petróleo com borda laranja chamando garçom, laranja claro pagamento parcial.
 */
const corDaMesa = (label, curto, [dot, border, card, texto, chip]) => ({ label, curto, dot, border, card, texto, chip });
const LARANJA = "bg-[#F38525]";
const PETROLEO = "text-[#012E46]";

export const MESA_STATUS_META = {
  livre: corDaMesa("Disponível", "Disponível", ["bg-[#2F9E52]", "border-[#BFE3CB]", "bg-[#F2FBF5]", "text-[#1F7A3D]", "bg-[#DFF3E6] text-[#1F7A3D]"]),
  ocupada: corDaMesa("Ocupada", "Ocupada", [LARANJA, "border-[#F7D9BB]", "bg-[#FFF7EF]", PETROLEO, "bg-[#FCE8D4] text-[#012E46]"]),
  pendente: corDaMesa("Aguardando pagamento", "Conta pedida", [LARANJA, "border-[#F5DFA3]", "bg-[#FFFBEB]", PETROLEO, "bg-[#FBEFC4] text-[#012E46]"]),
  chamando: corDaMesa("Chamando garçom", "Chamando", [LARANJA, "border-2 border-[#F38525]", "bg-[#012E46]", "text-white", "bg-[#F38525] text-[#012E46]"]),
  parcial: corDaMesa("Pagamento parcial", "Pago em parte", [LARANJA, "border-[#F38525]", "bg-[#FFEFE0]", PETROLEO, "bg-[#FDE7D3] text-[var(--pp-laranja)]"]),
};

const situacaoDoPedido = (label, fundo, cor = "#012E46") => ({ label, chip: `bg-[${fundo}] text-[${cor}]` });
// Classes escritas por extenso para o Tailwind encontrar: bg-[#E0F0F4] bg-[#FCE8D4] bg-[#DFF3E6] bg-[#EDF0F4]
// bg-[#FBE3E9] text-[#012E46] text-[#1F7A3D] text-[#52606D] text-[#A3183A].
// A ordem das quatro primeiras chaves é a do andamento do pedido (usada no status da conta).
const STATUS_PEDIDO_META = {
  received: situacaoDoPedido("Recebido", "#E0F0F4"),
  preparing: situacaoDoPedido("Em preparo", "#FCE8D4"),
  ready: situacaoDoPedido("Pronto", "#DFF3E6", "#1F7A3D"),
  delivered: situacaoDoPedido("Entregue", "#EDF0F4", "#52606D"),
  cancelled: situacaoDoPedido("Cancelado", "#FBE3E9", "#A3183A"),
};
const SEM_STATUS = situacaoDoPedido("Em aberto", "#EDF0F4", "#52606D");
const ANDAMENTO = ["received", "preparing", "ready", "delivered"];

/** Status do pedido sempre em português — o dado interno é em inglês. */
export function rotuloStatusPedido(status) {
  return STATUS_PEDIDO_META[status] || SEM_STATUS;
}

/**
 * Status consolidado dos pedidos de uma conta — o estágio MENOS avançado
 * manda, porque é ele que o salão ainda precisa acompanhar.
 */
export function statusPedidosConta(pedidos = []) {
  const vivos = new Set(pedidos.filter((o) => o?.status !== "cancelled").map((o) => o.status));
  if (!vivos.size) return null;
  const id = ANDAMENTO.find((s) => vivos.has(s)) || "delivered";
  return { id, ...STATUS_PEDIDO_META[id] };
}

/** Forma com troco liberado — apenas dinheiro/espécie (regra do caixa). */
export function formaPermiteTroco(forma) {
  return !!forma && (forma.permiteTroco === true || estiloFormaPagamento(forma.nome) === "dinheiro");
}

/** Texto sem acento/caixa para a busca global casar "Joao" com "João". */
export function normalizarBusca(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Índice de busca de uma conta: tudo que está visível na tela vira texto
 * pesquisável (mesa, cliente, telefone, comanda, pedido, produtos e valores).
 */
export function textoBuscaConta(conta, pedidos = []) {
  const partes = [
    conta?.mesa,
    conta?.cliente,
    conta?.telefone,
    String(conta?.telefone || "").replace(/\D/g, ""),
    ...(conta?.comandas || []),
    ...(conta?.pedidosIds || []),
    numeroParaMoeda(conta?.total),
    String(Number(conta?.total || 0).toFixed(2)),
  ];
  pedidos.forEach((o) => {
    partes.push(o.id, o.command, o.customer, o.table, rotuloNumeroPedido(o), numeroPedido(o), numeroComCanal(o));
    (o.items || []).forEach((it) => {
      partes.push(it.name, numeroParaMoeda(it.price), String(Number(it.price || 0).toFixed(2)), it.observation);
    });
  });
  return normalizarBusca(partes.filter(Boolean).join(" "));
}

/**
 * O que foi digitado no campo "Pedido Nº, mesa, comanda ou cliente" é só um NÚMERO?
 *  • "2", "02", "0002" → número 2 em qualquer lugar (pedido Nº, mesa ou comanda);
 *  • "mesa 5", "mesa 05" → só mesa; "comanda 2", "cmd 2", "ham-2", "HAM-000002" → só comanda.
 * Zeros à esquerda não contam e o número vai de 1 a 9999 (mais que isso é telefone/código: busca por texto).
 * Devolve { n, tipo: "qualquer" | "mesa" | "comanda" } ou null.
 */
export function numeroDaBuscaDigitada(termo) {
  const t = String(termo ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  let m = /^(\d{1,8})$/.exec(t);
  if (m) { const n = numeroDosDigitos(m[1]); return n == null ? null : { n, tipo: "qualquer" }; }
  m = /^mesa ?(\d{1,8})$/.exec(t);
  if (m) { const n = numeroDosDigitos(m[1]); return n == null ? null : { n, tipo: "mesa" }; }
  m = /^(?:comanda|cmd|cartao|cartão) ?(\d{1,8})$/.exec(t) || /^[a-z]{1,5}-(\d{1,8})$/.exec(t);
  if (m) { const n = numeroDosDigitos(m[1]); return n == null ? null : { n, tipo: "comanda" }; }
  return null;
}

/**
 * Conta combina com a busca por número? null = o termo não é busca por número (use a busca por texto).
 * Pedido Nº, mesa (só "Mesa NN") e comanda são comparados pelo NÚMERO, sem zeros à esquerda.
 */
export function contaCombinaNumero(conta, pedidos, termo) {
  const b = numeroDaBuscaDigitada(termo);
  if (!b) return null;
  const { n, tipo } = b;
  const lista = pedidos?.length ? pedidos : (conta?.pedidos || []);
  const todos = tipo === "qualquer";
  if (todos && lista.some((o) => pedidoCombinaBusca(o, String(n)))) return true;
  if ((todos || tipo === "mesa") && /^mesa\b/i.test(conta?.mesa || "") && numeroMesaDe(conta.mesa) === n) return true;
  if (todos || tipo === "comanda") {
    const comandas = [...(conta?.comandas || []), ...lista.map((o) => o?.command)];
    if (comandas.some((c) => numeroDaComanda(c) === n)) return true;
  }
  return false;
}

/** Casa todos os termos digitados (busca por palavras, em qualquer ordem). */
export function combinaBusca(indice, termo) {
  const alvo = normalizarBusca(termo);
  if (!alvo) return true;
  return alvo.split(/\s+/).every((t) => indice.includes(t));
}

const canal = (id, label, dica) => ({ id, label, dica });
export const CANAIS_PDV = [
  canal("mesa", "Mesa", "Mesas do atendimento"),
  canal("delivery", "Delivery", "Pedidos de entrega e retirada"),
  canal("comanda", "Comanda", "Comandas em aberto"),
  // "aberto" (seção 3.3 da V3): todos os pedidos em aberto, de qualquer origem, numa
  // tabela só. Não substitui "pedido" (que já existia e tem uso próprio) — fica a mais.
  canal("aberto", "Em aberto", "Todos os pedidos em aberto, de qualquer origem"),
  canal("cliente", "Cliente", "Clientes identificados"),
  canal("pedido", "Pedido", "Pedidos em aberto"),
];

const NA_COZINHA = { received: "recebido", preparing: "preparando", ready: "pronto" };

/**
 * Situação da cozinha para o caixa acompanhar sem trocar de tela.
 * "Retirado" é o pedido já entregue ao cliente (status delivered), só o de hoje.
 */
export function resumoCozinha(orders = []) {
  const resumo = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 };
  const hoje = new Date().toDateString();
  for (const o of orders) {
    if (o.status === "delivered") {
      const quando = o.updatedAtISO || o.createdAtISO;
      if (!quando || new Date(quando).toDateString() === hoje) resumo.retirado += 1;
    } else if (Object.hasOwn(NA_COZINHA, o.status)) {
      resumo[NA_COZINHA[o.status]] += 1;
    }
  }
  return resumo;
}

/**
 * Rodapé da aba Comandas (seção 3.3 da V3): quantas estão abertas, a soma
 * do consumo e qual é a mais antiga. `cards` é a lista de cardsComanda do
 * PDV (cada item com `total`, `aberturaISO` e `comanda`).
 */
export function resumoComandas(cards = []) {
  if (!cards.length) return { quantidade: 0, soma: 0, maisAntiga: null };
  const soma = cards.reduce((s, c) => s + (Number(c.total) || 0), 0);
  const maisAntiga = cards.reduce(
    (a, b) => (!a || (b.aberturaISO && (!a.aberturaISO || b.aberturaISO < a.aberturaISO)) ? b : a),
    null,
  );
  return { quantidade: cards.length, soma, maisAntiga: maisAntiga?.comanda || null };
}

export function tempoAbertoISO(iso, agora = new Date()) {
  if (!iso) return null;
  const mins = Math.max(0, Math.round((agora.getTime() - new Date(iso).getTime()) / 60000));
  return formatarDuracaoMin(mins);
}

export const CRM_CFG_PADRAO = Object.freeze({ vipPedidos: 5, vipValor: 200, inatividadeDias: 30 });

/** VIP pelas regras do CRM da loja (mesmos critérios do painel de clientes). */
export function clienteEhVip({ telefone, orders = [], configCrm = {} }) {
  const tel = soDigitos(telefone);
  if (!tel) return false;
  const regras = { ...CRM_CFG_PADRAO, ...(configCrm || {}) };
  const pagos = orders.filter((o) => o.paymentStatus === "paid" && o.status !== "cancelled" && soDigitos(o.clienteTelefone) === tel);
  const gasto = pagos.reduce((soma, o) => soma + orderTotal(o), 0);
  return pagos.length >= (Number(regras.vipPedidos) || CRM_CFG_PADRAO.vipPedidos)
    || gasto >= (Number(regras.vipValor) || CRM_CFG_PADRAO.vipValor);
}

/** Nome do cliente do pedido; sem ele, o do cadastro pelo telefone. */
export function nomeClienteDe(pedido, clientes = []) {
  if (pedido?.customer) return pedido.customer;
  const tel = soDigitos(pedido?.clienteTelefone);
  return (tel && clientes.find((c) => soDigitos(c.telefone) === tel)?.nome) || "";
}

// Palavras do nome cadastrado que identificam a forma. A ordem importa: vale a primeira que casar.
const ESTILOS = [
  ["pontos", ["ponto"]],
  ["pix", ["pix"], "PIX"],
  ["dinheiro", ["dinheiro", "espécie", "especie"], "Dinheiro"],
  ["credito", ["créd", "cred"], "Crédito"],
  ["debito", ["déb", "deb"], "Débito"],
  ["voucher", ["voucher", "vale", "ticket"]],
];
const casaCom = (texto) => ([, palavras]) => palavras.some((p) => texto.includes(p));

/** Ícone/estilo da forma a partir do nome cadastrado na loja. */
export function estiloFormaPagamento(nome) {
  return ESTILOS.find(casaCom((nome || "").toLowerCase()))?.[0] ?? "outro";
}

const LIMITE_ROTULO = 16;

/**
 * Rótulo curto para caber no botão da forma sem estourar o layout.
 * Só encurta o que é ambíguo por natureza ("Cartão de Crédito" → "Crédito");
 * nomes livres cadastrados pela loja (vales, convênios, cortesias) mantêm o
 * texto original, senão duas formas diferentes virariam o mesmo botão.
 */
export function rotuloFormaCurto(nome) {
  const completo = String(nome || "").trim();
  if (!completo) return "—";
  const conhecido = ESTILOS.filter(([, , curto]) => curto).find(casaCom(completo.toLowerCase()));
  if (conhecido) return conhecido[2];
  const semCartao = completo.replace(/^cart(ã|a)o\s+(de\s+)?/i, "");
  return semCartao.length > LIMITE_ROTULO ? `${semCartao.slice(0, LIMITE_ROTULO - 1)}…` : semCartao;
}

/**
 * Comanda digitada ou lida no cartão → código no padrão da loja. Só o NÚMERO importa, sem contar
 * zeros à esquerda e com até 4 dígitos: "2", "0002" e "000002" viram HAM-000002 (regra em
 * src/lib/comandaCadastro.js). Passando o cadastro em `ctx` ({ comandas, lojaId, prefixoLoja }), devolve o
 * código EXATO do cadastro quando a comanda existe — é esse que a venda e a conta usam.
 */
export function normalizarComanda(valor, prefixoLoja = "", ctx = null) {
  const cod = extrairCodigoComanda(valor, prefixoLoja);
  if (!cod || !ctx) return cod;
  const sit = situacaoComanda(cod, { comandas: ctx.comandas || [], lojaId: ctx.lojaId ?? null, prefixoLoja });
  return sit.cadastrada && sit.codigo ? sit.codigo : cod;
}

/** Código no formato PREFIXO-NÚMERO com número de 1 a 9999 (sem contar zeros à esquerda). */
export function comandaValida(valor) {
  return chaveComanda(String(valor || "").trim().toUpperCase()) !== "";
}

/** Código automático da venda balcão sem comanda: PREFIXO-6 dígitos do relógio. */
export function gerarCodigoBalcao(prefixoLoja) {
  const prefixo = String(prefixoLoja || "CMD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "CMD";
  return `${prefixo}-${String(Date.now()).slice(-6)}`;
}

/** Rótulo do(s) pedido(s) da conta para os cabeçalhos dos modais: "Pedido Nº 5" ou "2 pedidos" (nunca o código interno). */
export function rotuloPedidosDaConta(pedidos = []) {
  const lista = (pedidos || []).filter(Boolean);
  if (!lista.length) return "";
  if (lista.length > 1) return `${lista.length} pedidos`;
  return rotuloNumeroPedido(lista[0]);
}
