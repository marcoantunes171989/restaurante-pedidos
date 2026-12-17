// Funções puras do PDV (produtos, contas, mesas, busca, formas de pagamento), separadas do App.jsx
// para não criar dependência circular.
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
  const porPeso = produtoPorPeso(produto) && pesagem;
  const item = {};
  // productId (aditivo): vínculo com o cadastro, base da nota fiscal.
  const productId = produtoIdDoItem({ productId: produto.id });
  if (productId != null) item.productId = productId;
  item.name = produto.name;
  item.quantity = porPeso
    ? Math.round(Number(pesagem.pesoLiquidoKg) * 1000) / 1000
    : Math.max(1, Math.floor(Number(quantidade) || 1));
  if (porPeso) {
    item.unidade = "kg";
    item.pesagem = { brutoKg: pesagem.pesoBrutoKg, taraKg: pesagem.taraKg, lidoEm: new Date().toISOString() };
  }
  const emPromocao = produto.precoPromocional != null;
  item.price = emPromocao ? Number(produto.precoPromocional) : Number(produto.price) || 0;
  item.selectedIngredients = [...(produto.ingredients || [])];
  item.removedIngredients = [];
  item.extraIngredients = [];
  item.observation = "";
  return item;
}

// Padrão da taxa de serviço quando a loja nada configurou: 10%, cobrada só se o operador deixar.
export const TAXA_SERVICO_DEFAULT = Object.freeze({
  percent: 10,
  enabled: true,
  partialStrategy: "proporcional_itens",
  chargingRule: "opcional",
});

const CHAVE_TAXA = "pedidoPrime:taxaServico:";

/** Taxa guardada neste aparelho para a loja; se não houver (ou estiver ilegível), vale o padrão. */
export function lerConfigTaxaServico(lojaId) {
  try {
    const guardado = JSON.parse(localStorage.getItem(`${CHAVE_TAXA}${lojaId || "geral"}`) || "{}");
    return { ...TAXA_SERVICO_DEFAULT, ...guardado };
  } catch {
    return { ...TAXA_SERVICO_DEFAULT };
  }
}

const soDigitos = (v) => String(v || "").replace(/\D/g, "");
/** Valor da linha: preço × quantidade, fechado no centavo. */
const valorDoItem = (item) => {
  const bruto = (Number(item.price) || 0) * (Number(item.quantity) || 0);
  return Math.round(bruto * 100) / 100;
};

/** Total do pedido somando cada item já arredondado (igual à nota: 0,642 kg × 79,90 = 51,2958 vira 51,30). */
export function orderTotal(order) {
  let total = 0;
  for (const item of order?.items || []) total += valorDoItem(item);
  return total;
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

/** 75 → "1h 15min"; abaixo de uma hora, só os minutos ("45min"). */
export function formatarDuracaoMin(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const [horas, minutos] = [Math.floor(total / 60), total % 60];
  return horas ? `${horas}h ${String(minutos).padStart(2, "0")}min` : `${minutos}min`;
}

/** Texto de um campo de dinheiro (só os dígitos contam; os dois últimos são centavos) → número. */
export function moedaParaNumero(str) {
  return Number(soDigitos(str)) / 100;
}

const FORMATO_DECIMAL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Número no formato brasileiro com duas casas, sem "R$": 1234.5 → "1.234,50". */
export function numeroParaMoeda(num) {
  return FORMATO_DECIMAL.format(Number(num || 0));
}

const MESA_EXTERNA = /^Externo\b/i;
const COMANDA_EXTERNA = /^(EXT-|D-)/i;

/** Entrega ou retirada: a mesa começa com "Externo" ou a comanda com "EXT-" / "D-". */
export function ehPedidoExterno(pedido) {
  return MESA_EXTERNA.test(pedido?.table || "") || COMANDA_EXTERNA.test(pedido?.command || "");
}

/** Pedido de balcão (sem mesa): "Balcão"/"Balcao", ou vazio. */
export function ehMesaBalcao(table) {
  const t = String(table || "").trim();
  return !t || /^balc[aã]o$/i.test(t);
}

/**
 * Chave da conta do PDV a que o pedido pertence:
 *  • entrega/retirada e balcão com comanda → a comanda (cada cartão de comanda é um cliente, com
 *    total e pagamento próprios — antes todo o balcão virava uma conta só e pagar uma cobrava todas);
 *  • mesa → a mesa (pedidos e comandas da mesa somam na mesma conta).
 */
export function chaveConta(pedido) {
  const usaComanda = ehPedidoExterno(pedido) || (ehMesaBalcao(pedido?.table) && pedido?.command);
  return usaComanda ? pedido.command : pedido.table;
}

/** Primeiro número que aparece no texto da mesa ("Mesa 07" → 7); sem número, null. */
export function numeroMesaDe(table) {
  const digitos = String(table || "").match(/\d+/)?.[0];
  return digitos === undefined ? null : Number(digitos);
}

/** 7 → "Mesa 07". */
export function rotuloMesa(n) {
  return `Mesa ${String(n).padStart(2, "0")}`;
}

/**
 * Como a mesa aparece no salão: "livre", "chamando", "pendente", "parcial" ou "ocupada".
 * Sem conta, ou com conta já paga/finalizada, a mesa está livre. Quando mais de um estado
 * vale ao mesmo tempo, vence o mais urgente: chamando garçom, depois conta pedida, depois
 * pagamento parcial. `chamandoGarcom` e `pagamentoParcial` chegam de fora, para a função seguir pura.
 */
export function situacaoMesaVisual(conta, { chamandoGarcom = false, pagamentoParcial = false } = {}) {
  if (!conta || conta.paymentStatus === "paid" || conta.situacao === "finalizada") return "livre";
  if (chamandoGarcom) return "chamando";
  if (conta.solicitada || conta.situacao === "solicitado") return "pendente";
  return pagamentoParcial ? "parcial" : "ocupada";
}

/** A mesa (pelo rótulo, como "Mesa 07") tem um chamado de garçom pendente? */
export function mesaTemChamadoGarcom(chamados = [], mesaLabel) {
  if (!mesaLabel) return false;
  const alvo = normalizarBusca(mesaLabel);
  return chamados.some((chamado) => chamado.tipo === "garcom" && normalizarBusca(chamado.mesa) === alvo);
}

// Cores da mesa no salão: verde livre, laranja em consumo, amarelo aguardando pagamento,
// petróleo com borda laranja chamando garçom e laranja claro no pagamento parcial.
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
// O Tailwind só gera classes escritas por extenso, então elas ficam listadas aqui:
// bg-[#E0F0F4] bg-[#FCE8D4] bg-[#DFF3E6] bg-[#EDF0F4] bg-[#FBE3E9] text-[#012E46] text-[#1F7A3D] text-[#52606D] text-[#A3183A].
// As quatro primeiras chaves seguem o andamento do pedido (ANDAMENTO abaixo).
const STATUS_PEDIDO_META = {
  received: situacaoDoPedido("Recebido", "#E0F0F4"),
  preparing: situacaoDoPedido("Em preparo", "#FCE8D4"),
  ready: situacaoDoPedido("Pronto", "#DFF3E6", "#1F7A3D"),
  delivered: situacaoDoPedido("Entregue", "#EDF0F4", "#52606D"),
  cancelled: situacaoDoPedido("Cancelado", "#FBE3E9", "#A3183A"),
};
const SEM_STATUS = situacaoDoPedido("Em aberto", "#EDF0F4", "#52606D");
const ANDAMENTO = ["received", "preparing", "ready", "delivered"];

/** Rótulo e cor do status do pedido (o valor guardado é em inglês; a tela mostra em português). */
export function rotuloStatusPedido(status) {
  return STATUS_PEDIDO_META[status] || SEM_STATUS;
}

/** Status da conta: vale o estágio menos avançado entre os pedidos não cancelados (null sem pedidos). */
export function statusPedidosConta(pedidos = []) {
  const ativos = pedidos.filter((pedido) => pedido?.status !== "cancelled").map((pedido) => pedido.status);
  if (!ativos.length) return null;
  const id = ANDAMENTO.find((etapa) => ativos.includes(etapa)) || "delivered";
  return { id, ...STATUS_PEDIDO_META[id] };
}

/** Só dinheiro/espécie (ou forma marcada com troco) devolve troco ao cliente. */
export function formaPermiteTroco(forma) {
  return !!forma && (forma.permiteTroco === true || estiloFormaPagamento(forma.nome) === "dinheiro");
}

const MARCAS_DE_ACENTO = /[\u0300-\u036f]/g;

/** Minúsculas e sem acento, para a busca casar "Joao" com "João". */
export function normalizarBusca(texto) {
  const semAcento = String(texto || "").normalize("NFD").replace(MARCAS_DE_ACENTO, "");
  return semAcento.toLowerCase().trim();
}

/** O valor escrito como o caixa pode digitar: "12,50" e "12.50". */
const valorPesquisavel = (valor) => [numeroParaMoeda(valor), String(Number(valor || 0).toFixed(2))];

/** Texto pesquisável da conta: mesa, cliente, telefone, comandas, pedidos, produtos e valores. */
export function textoBuscaConta(conta, pedidos = []) {
  const partes = [
    conta?.mesa,
    conta?.cliente,
    conta?.telefone,
    soDigitos(conta?.telefone),
    ...(conta?.comandas || []),
    ...(conta?.pedidosIds || []),
    ...valorPesquisavel(conta?.total),
  ];
  for (const pedido of pedidos) {
    partes.push(
      pedido.id, pedido.command, pedido.customer, pedido.table,
      rotuloNumeroPedido(pedido), numeroPedido(pedido), numeroComCanal(pedido),
    );
    for (const item of pedido.items || []) {
      partes.push(item.name, numeroParaMoeda(item.price), String(Number(item.price || 0).toFixed(2)), item.observation);
    }
  }
  return normalizarBusca(partes.filter(Boolean).join(" "));
}

// Formas de digitar um número na busca, da mais solta para a mais específica.
const FORMAS_DE_BUSCA_POR_NUMERO = [
  { padrao: /^(\d{1,8})$/, tipo: "qualquer" }, // "2", "02", "0002": pedido, mesa ou comanda
  { padrao: /^mesa ?(\d{1,8})$/, tipo: "mesa" }, // "mesa 5"
  { padrao: /^(?:comanda|cmd|cartao|cartão) ?(\d{1,8})$/, tipo: "comanda" }, // "comanda 2", "cmd 2"
  { padrao: /^[a-z]{1,5}-(\d{1,8})$/, tipo: "comanda" }, // "ham-2", "HAM-000002"
];

/**
 * A busca digitada é só um número? Zeros à esquerda não contam e o número vai de 1 a 9999
 * (acima disso é telefone ou código, e a busca é por texto).
 * Devolve { n, tipo: "qualquer" | "mesa" | "comanda" } ou null.
 */
export function numeroDaBuscaDigitada(termo) {
  const texto = String(termo ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  for (const { padrao, tipo } of FORMAS_DE_BUSCA_POR_NUMERO) {
    const achado = padrao.exec(texto);
    if (!achado) continue;
    const n = numeroDosDigitos(achado[1]);
    return n == null ? null : { n, tipo };
  }
  return null;
}

/**
 * Conta combina com a busca por número? null = o termo não é busca por número (use a busca por texto).
 * Pedido Nº, mesa (só "Mesa NN") e comanda são comparados pelo NÚMERO, sem zeros à esquerda.
 */
export function contaCombinaNumero(conta, pedidos, termo) {
  const busca = numeroDaBuscaDigitada(termo);
  if (!busca) return null;
  const { n, tipo } = busca;
  const doPedido = pedidos?.length ? pedidos : (conta?.pedidos || []);
  const olhaPedido = tipo === "qualquer";
  const olhaMesa = olhaPedido || tipo === "mesa";
  const olhaComanda = olhaPedido || tipo === "comanda";
  const comandas = () => [...(conta?.comandas || []), ...doPedido.map((pedido) => pedido?.command)];
  return (olhaPedido && doPedido.some((pedido) => pedidoCombinaBusca(pedido, String(n))))
    || (olhaMesa && /^mesa\b/i.test(conta?.mesa || "") && numeroMesaDe(conta.mesa) === n)
    || (olhaComanda && comandas().some((comanda) => numeroDaComanda(comanda) === n));
}

/** Todas as palavras digitadas (em qualquer ordem) precisam aparecer no índice da conta. */
export function combinaBusca(indice, termo) {
  return normalizarBusca(termo).split(/\s+/).filter(Boolean).every((palavra) => indice.includes(palavra));
}

const canal = (id, label, dica) => ({ id, label, dica });
// Abas de localização da conta no PDV.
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

const COLUNA_DA_COZINHA = { received: "recebido", preparing: "preparando", ready: "pronto", delivered: "retirado" };

/** Contagem por etapa da cozinha; "retirado" é o já entregue ao cliente, só dos pedidos de hoje. */
export function resumoCozinha(orders = []) {
  const resumo = { recebido: 0, preparando: 0, pronto: 0, retirado: 0 };
  const hoje = new Date().toDateString();
  const ehDeHoje = (pedido) => {
    const instante = pedido.updatedAtISO || pedido.createdAtISO;
    return !instante || new Date(instante).toDateString() === hoje;
  };
  for (const pedido of orders) {
    const coluna = Object.hasOwn(COLUNA_DA_COZINHA, pedido.status) ? COLUNA_DA_COZINHA[pedido.status] : null;
    if (!coluna) continue;
    if (pedido.status !== "delivered" || ehDeHoje(pedido)) resumo[coluna] += 1;
  }
  return resumo;
}

/**
 * Rodapé da aba Comandas: quantas estão abertas, a soma do consumo e a comanda mais antiga.
 * Cada card traz `total`, `aberturaISO` e `comanda`; card sem horário só vira "mais antiga" se for o primeiro.
 */
export function resumoComandas(cards = []) {
  if (!cards.length) return { quantidade: 0, soma: 0, maisAntiga: null };
  let soma = 0;
  let maisAntiga = null;
  for (const card of cards) {
    soma += Number(card.total) || 0;
    const ehMaisAntigo = !maisAntiga
      || (card.aberturaISO && (!maisAntiga.aberturaISO || card.aberturaISO < maisAntiga.aberturaISO));
    if (ehMaisAntigo) maisAntiga = card;
  }
  return { quantidade: cards.length, soma, maisAntiga: maisAntiga?.comanda || null };
}

/** Tempo desde a abertura da conta, em texto ("1h 05min"); sem horário, null. */
export function tempoAbertoISO(iso, agora = new Date()) {
  if (!iso) return null;
  const minutos = Math.round((agora.getTime() - new Date(iso).getTime()) / 60000);
  return formatarDuracaoMin(Math.max(0, minutos));
}

export const CRM_CFG_PADRAO = Object.freeze({ vipPedidos: 5, vipValor: 200, inatividadeDias: 30 });

/** O cliente é VIP? Vale a regra do CRM da loja (a mesma do painel de clientes): pedidos pagos ou valor gasto. */
export function clienteEhVip({ telefone, orders = [], configCrm = {} }) {
  const digitos = soDigitos(telefone);
  if (!digitos) return false;
  const regras = { ...CRM_CFG_PADRAO, ...(configCrm || {}) };
  const pedidosMinimos = Number(regras.vipPedidos) || CRM_CFG_PADRAO.vipPedidos;
  const gastoMinimo = Number(regras.vipValor) || CRM_CFG_PADRAO.vipValor;
  const pagosDoCliente = orders.filter((pedido) => (
    pedido.paymentStatus === "paid" && pedido.status !== "cancelled" && soDigitos(pedido.clienteTelefone) === digitos
  ));
  const gastoTotal = pagosDoCliente.reduce((soma, pedido) => soma + orderTotal(pedido), 0);
  return pagosDoCliente.length >= pedidosMinimos || gastoTotal >= gastoMinimo;
}

/** Nome do cliente no pedido; se faltar, o do cadastro de clientes pelo telefone. */
export function nomeClienteDe(pedido, clientes = []) {
  if (pedido?.customer) return pedido.customer;
  const digitos = soDigitos(pedido?.clienteTelefone);
  if (!digitos) return "";
  return clientes.find((cliente) => soDigitos(cliente.telefone) === digitos)?.nome || "";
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

/** Estilo (ícone) da forma de pagamento, deduzido do nome cadastrado na loja. */
export function estiloFormaPagamento(nome) {
  return ESTILOS.find(casaCom((nome || "").toLowerCase()))?.[0] ?? "outro";
}

const LIMITE_ROTULO = 16;

/**
 * Rótulo curto para a forma caber no botão. Só as formas conhecidas ganham nome curto
 * ("Cartão de Crédito" → "Crédito"); nomes livres da loja (vales, convênios, cortesias) mantêm
 * o texto, só sem o "Cartão de" e cortados no limite — senão duas formas virariam o mesmo botão.
 */
export function rotuloFormaCurto(nome) {
  const completo = String(nome || "").trim();
  if (!completo) return "—";
  const conhecida = ESTILOS.find((estilo) => estilo[2] && casaCom(completo.toLowerCase())(estilo));
  if (conhecida) return conhecida[2];
  const semCartao = completo.replace(/^cart(ã|a)o\s+(de\s+)?/i, "");
  if (semCartao.length <= LIMITE_ROTULO) return semCartao;
  return `${semCartao.slice(0, LIMITE_ROTULO - 1)}…`;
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
