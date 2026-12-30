// Cálculos e regras do caixa: contas abertas, conta escolhida, valores a cobrar, pagamentos,
// painel das mesas e vendas do dia. Funções puras — a tela (CashierPdv.jsx) só chama e mostra.

// Bibliotecas, hooks e componentes compartilhados
import { cobraTaxaServico } from "../../lib/taxaServico";
import {
  emCentavos,
  resumoDosPedidos,
  taxaEntregaDosPedidos,
  valorDaTaxa,
} from "../../lib/parametrosCaixa";

// Módulos do PDV
import {
  chaveConta,
  categoriaDaConta,
  clienteEhVip,
  combinaBusca,
  contaCombinaNumero,
  ehPedidoExterno,
  mesaTemChamadoGarcom,
  nomeClienteDe,
  normalizarBusca,
  numeroDaBuscaDigitada,
  numeroMesaDe,
  orderTotal,
  rotuloMesa,
  situacaoMesaVisual,
  statusPedidosConta,
  textoBuscaConta,
} from "./pdvHelpers";

/** Pedido que ainda pode ser cobrado. */
const emAberto = (o) => o.status !== "cancelled" && o.paymentStatus !== "paid";
const soma = (lista, valor) => lista.reduce((total, item) => total + valor(item), 0);
const porAbertura = (a, b) => new Date(a.aberturaISO || 0) - new Date(b.aberturaISO || 0);
const vipDe = (telefone, orders, configCrm) => clienteEhVip({ telefone, orders, configCrm: configCrm || {} });
const situacaoDaConta = ({ solicitada, pendentePreparo }) => (solicitada ? "solicitado" : pendentePreparo ? "entrega" : "pagamento");

// ── Formas de pagamento ─────────────────────────────────────────────

export const formasAtivasDe = (formas) => formas.filter((f) => f.active !== false && (f.nome || "").trim());

/** Dinheiro quando houver; senão, a primeira da lista. */
export const formaPadraoDe = (formas) =>
  formas.find((f) => /dinheiro|espécie|especie/i.test(f.nome || "")) || formas[0] || null;

/** A escolhida pelo operador vale enquanto existir na loja (ou for "Pontos"); senão, a padrão. */
export function formaEmUso(escolhida, formas, padrao) {
  const vale = escolhida && (escolhida.pontos || formas.some((f) => f.id === escolhida.id || f.nome === escolhida.nome));
  return vale ? escolhida : padrao;
}

// ── Contas ──────────────────────────────────────────────────────────

/** O que se acumula pedido a pedido, numa conta comum ou em "Pagar vários". */
function somarPedido(conta, o) {
  conta.pedidosIds.push(o.id);
  conta.pedidos.push(o);
  conta.subtotal += orderTotal(o);
  if (o.createdAtISO && (!conta.aberturaISO || o.createdAtISO < conta.aberturaISO)) conta.aberturaISO = o.createdAtISO;
  if (o.status === "received" || o.status === "preparing") conta.pendentePreparo = true;
  if (o.paymentStatus === "requested") conta.solicitada = true;
}

/** Lugares cadastrados por número de mesa ativa (vale o primeiro cadastro com o campo preenchido). */
function lugaresPorMesa(mesas) {
  const lugares = {};
  for (const mesa of mesas) {
    const n = Number(mesa.numero);
    if (mesa.active !== false && Number.isFinite(n) && n > 0 && mesa.capacidade) lugares[n] ??= mesa.capacidade;
  }
  return lugares;
}

/** Uma conta por mesa/comanda com os pedidos em aberto, da mais antiga para a mais nova. */
export function montarContasAbertas({ orders, taxaPct, clientes, configCrm, mesas }) {
  const lugares = lugaresPorMesa(mesas);
  const contas = {};
  // A conta nasce com os dados do primeiro pedido dela; os seguintes só somam e completam o que faltar.
  const abrirConta = (key, primeiro) => {
    const telefone = primeiro.clienteTelefone || "";
    return {
      key,
      mesa: primeiro.table,
      comandas: new Set(),
      pedidosIds: [],
      pedidos: [],
      subtotal: 0,
      aberturaISO: primeiro.createdAtISO || null,
      cliente: nomeClienteDe(primeiro, clientes),
      telefone,
      vip: vipDe(telefone, orders, configCrm),
      pendentePreparo: false,
      solicitada: false,
      externo: ehPedidoExterno(primeiro),
      garcom: primeiro.garcom || "",
      // Só conta de mesa tem número de lugares; balcão, comanda e entrega ficam sem.
      pessoas: lugares[numeroMesaDe(primeiro.table)] || null,
    };
  };
  for (const o of orders.filter(emAberto)) {
    const key = chaveConta(o) || "-";
    const conta = (contas[key] ??= abrirConta(key, o));
    somarPedido(conta, o);
    conta.comandas.add(o.command);
    if (!conta.cliente) conta.cliente = nomeClienteDe(o, clientes);
    if (!conta.garcom && o.garcom) conta.garcom = o.garcom;
    if (!conta.telefone && o.clienteTelefone) {
      conta.telefone = o.clienteTelefone;
      conta.vip = vipDe(o.clienteTelefone, orders, configCrm);
    }
  }

  return Object.values(contas)
    .map((acumulado) => {
      const conta = {
        ...acumulado,
        comandas: [...acumulado.comandas],
        total: resumoDosPedidos(acumulado.pedidos, taxaPct).total,
        situacao: situacaoDaConta(acumulado),
        statusPedido: statusPedidosConta(acumulado.pedidos),
      };
      return { ...conta, indiceBusca: textoBuscaConta(conta, conta.pedidos) };
    })
    .filter((conta) => conta.total > 0.001)
    .sort(porAbertura);
}

/** Marcador de "Sair da conta": o operador voltou ao mapa de mesas e nenhuma conta abre sozinha. Escolher qualquer conta o substitui. */
export const SEM_CONTA_EM_FOCO = "__sem_conta__";

/**
 * Qual conta fica aberta na tela. A escolha do operador vem primeiro; com uma mesa livre em foco
 * ou em "Pagar vários" nada é escolhido sozinho; senão, quem pediu a conta há mais tempo.
 * `contas` chega ordenada por abertura.
 */
export function escolherConta({ escolhida, contas, mesaLivreEmFoco, pagandoVarios }) {
  if (escolhida === SEM_CONTA_EM_FOCO) return null;
  if (escolhida && contas.some((c) => c.key === escolhida)) return escolhida;
  if (mesaLivreEmFoco || pagandoVarios) return null;
  return (contas.find((c) => c.solicitada) || contas[0])?.key || null;
}

/** "Pagar vários": as entregas marcadas viram uma conta só. Nada marcado → null. */
export function montarContaDeVarios({ ids, orders, taxaPct, clientes, configCrm }) {
  const pedidos = orders.filter((o) => ids.includes(o.id) && ehPedidoExterno(o) && emAberto(o));
  if (!pedidos.length) return null;
  const comandas = [...new Set(pedidos.map((o) => o.command).filter(Boolean))];
  const conta = {
    key: `multi:${[...comandas].sort().join("+")}`,
    mesa: pedidos.length > 1 ? `Delivery · ${pedidos.length} pedidos` : (pedidos[0].table || "Externo"),
    comandas,
    pedidosIds: [],
    pedidos: [],
    subtotal: 0,
    aberturaISO: null,
    cliente: "",
    telefone: "",
    pendentePreparo: false,
    solicitada: false,
  };
  for (const o of pedidos) {
    somarPedido(conta, o);
    if (!conta.telefone && o.clienteTelefone) conta.telefone = o.clienteTelefone;
    if (!conta.cliente) conta.cliente = nomeClienteDe(o, clientes) || o.customer || "";
  }
  return {
    ...conta,
    total: resumoDosPedidos(pedidos, taxaPct).total,
    vip: vipDe(conta.telefone, orders, configCrm),
    externo: true,
    multiPagamento: true,
    situacao: situacaoDaConta(conta),
    statusPedido: statusPedidosConta(pedidos),
  };
}

/** Pedidos em aberto da conta escolhida, sempre lidos da lista atual. */
export function pedidosDaContaEscolhida(conta, orders) {
  if (!conta) return [];
  // Pelos pedidos, não pela comanda: a mesma comanda pode ter conta em duas mesas, e a outra não entra na cobrança.
  return orders.filter((o) => conta.pedidosIds.includes(o.id) && emAberto(o));
}

/** Outras contas de mesa que podem entrar na conta atual. Com pagamento lançado, aparece bloqueada. */
export function mesasQuePodemJuntar(contas, chaveAtual, pagamentosPorConta) {
  return contas
    .filter((c) => categoriaDaConta(c) === "mesa" && c.key !== chaveAtual)
    .map(({ key, mesa, total, comandas }) => ({
      key,
      mesa,
      total,
      comandas: comandas || [],
      bloqueio: pagamentosPorConta[key]?.length ? "já tem pagamento; termine de receber ou estorne antes" : null,
    }));
}

// ── Valores ─────────────────────────────────────────────────────────

/**
 * Quanto a conta vale, com as mesmas contas do servidor (em centavos):
 * itens + taxa + acréscimo − desconto; depois sai o cupom e entra a taxa de entrega,
 * que o cupom não abate. Retirada e entrega externas não têm taxa de serviço.
 */
export function valoresDaConta({ conta, ajuste, cupom, pedidos, taxaPct }) {
  const subtotal = conta?.subtotal || 0;
  const taxaRemovida = !!ajuste.taxaRemovida || !cobraTaxaServico(conta?.mesa);
  const acrescimo = Math.max(0, Number(ajuste.acrescimo) || 0);
  const descontoManual = Math.max(0, Number(ajuste.desconto) || 0);
  const taxaValor = taxaRemovida ? 0 : valorDaTaxa(subtotal, taxaPct);
  const total = Math.max(0, emCentavos(subtotal) + emCentavos(taxaValor) + emCentavos(acrescimo) - emCentavos(descontoManual)) / 100;
  const descontoCupom = Math.min(Number(cupom?.desconto) || 0, total);
  const taxaEntrega = taxaEntregaDosPedidos(pedidos);
  const totalCobrar = Math.max(0, emCentavos(total) - emCentavos(descontoCupom) + emCentavos(taxaEntrega)) / 100;
  return { subtotal, taxaRemovida, acrescimo, descontoManual, taxaValor, total, descontoCupom, taxaEntrega, totalCobrar };
}

/** O que já entrou (e quanto disso foi em pontos), o que falta e o troco. */
export function somaDosPagamentos(pagamentos, totalCobrar) {
  const valor = (p) => Number(p.valor) || 0;
  // Em centavos: somar 3 x 10,05 em ponto flutuante deixava um "troco" de 3,5e-15.
  const recebidoCentavos = emCentavos(soma(pagamentos, valor));
  const diferenca = emCentavos(totalCobrar) - recebidoCentavos;
  return {
    recebido: recebidoCentavos / 100,
    pontosUsados: emCentavos(soma(pagamentos.filter((p) => p.pontos), valor)) / 100,
    restante: Math.max(0, diferenca) / 100,
    troco: Math.max(0, -diferenca) / 100,
  };
}

// ── Mesas e movimento do dia ────────────────────────────────────────

/** Números do mapa: as mesas cadastradas; sem cadastro, as que aparecem nos pedidos. */
function numerosDasMesas(porNumero, orders) {
  const cadastradas = Object.keys(porNumero).map(Number);
  const numeros = cadastradas.length
    ? cadastradas
    : [...new Set(orders
      .filter((o) => !ehPedidoExterno(o) && o.status !== "cancelled")
      .map((o) => numeroMesaDe(o.table))
      .filter(Boolean))];
  return numeros.sort((a, b) => a - b);
}

/** Uma entrada por mesa, com a situação para pintar o mapa. Conta paga libera a mesa. */
export function montarMesas({ mesas, orders, contas, chamados, pagamentosPorConta }) {
  const porNumero = {};
  for (const mesa of mesas) {
    const n = Number(mesa.numero);
    if (mesa.active !== false && Number.isFinite(n) && n > 0) porNumero[n] ??= mesa;
  }

  return numerosDasMesas(porNumero, orders).map((numero) => {
    const label = rotuloMesa(numero);
    const cadastro = porNumero[numero];
    const conta = contas.find((c) => !c.externo && (c.mesa === label || numeroMesaDe(c.mesa) === numero)) || null;
    const lancados = (conta && pagamentosPorConta[conta.key]) || [];
    const pagamentoParcial = lancados.length > 0 && soma(lancados, (p) => Number(p.valor) || 0) < (conta.total || 0) - 0.001;
    const nome = cadastro?.nome || "";
    return {
      key: label,
      label,
      numero,
      status: situacaoMesaVisual(conta, { chamandoGarcom: mesaTemChamadoGarcom(chamados, label), pagamentoParcial }),
      conta,
      nome,
      capacidade: cadastro?.capacidade || null,
      localizacao: cadastro?.localizacao || "",
      indiceBusca: conta?.indiceBusca
        || normalizarBusca([label, numero, cadastro?.nome, cadastro?.localizacao, "disponivel livre"].filter(Boolean).join(" ")),
    };
  });
}

/** Número digitado ("2", "mesa 5") acha a mesa ou a conta com aquele pedido/comanda; texto, pela busca. */
export function filtrarMesas(mesas, busca) {
  if (!busca.trim()) return mesas;
  const numero = numeroDaBuscaDigitada(busca);
  if (!numero) return mesas.filter((m) => combinaBusca(m.indiceBusca, busca));
  return mesas.filter((m) =>
    (numero.tipo !== "comanda" && m.numero === numero.n) || (m.conta && contaCombinaNumero(m.conta, m.conta.pedidos, busca)));
}

/** Pedidos pagos no dia (sem data conhecida, contam). */
export function pedidosPagosNoDia(orders, hoje = new Date()) {
  const dia = hoje.toDateString();
  return orders.filter((o) => {
    if (o.paymentStatus !== "paid" || o.status === "cancelled") return false;
    const quando = o.updatedAtISO || o.createdAtISO;
    return !quando || new Date(quando).toDateString() === dia;
  });
}

/** Faturamento e ticket médio; a taxa segue o tipo de cada pedido, como no fechamento. */
export function resumoDoDia(pagos, taxaPct) {
  const faturamento = soma(pagos, (o) => resumoDosPedidos([o], taxaPct).total);
  return { faturamento, ticketMedio: pagos.length ? faturamento / pagos.length : 0 };
}

/** Contas abertas por tipo, para avisar no fechamento do caixa. */
export function pendenciasDoFechamento(contas) {
  const quantas = { mesa: 0, comanda: 0, balcao: 0, delivery: 0 };
  for (const conta of contas) quantas[categoriaDaConta(conta)] += 1;
  return { mesasAbertas: quantas.mesa, comandasAbertas: quantas.comanda, balcaoAberto: quantas.balcao, externoAberto: quantas.delivery };
}
