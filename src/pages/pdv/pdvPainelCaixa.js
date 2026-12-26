// Cálculos do caixa que não dependem da tela: fidelidade, convênio, impressoras,
// indicadores do painel e pequenos ajudantes de estado por conta.

// Bibliotecas, hooks e componentes compartilhados
import { motivoRecusaConvenio, passaDoLimite } from "../../lib/convenioControle";
import { formatCurrency } from "./pdvHelpers";
import {
  reaisDosPontos,
  pontosDaVenda,
  pontosDoCliente,
} from "../../lib/fidelidade";
import {
  taxaEntregaDoPedido,
  totalDoPedido,
} from "../../lib/parametrosCaixa";

// Módulos do PDV
import {
  ehPedidoExterno,
  numeroMesaDe,
} from "./pdvHelpers";

const soDigitos = (valor) => String(valor || "").replace(/\D/g, "");

/** Valor de um mapa "por conta" (chave da conta → valor), ou o padrão quando não há conta/valor. */
export function daConta(mapa, conta, padrao) {
  return (conta && mapa?.[conta.key]) || padrao;
}

/** Atualizador para `setState` de mapas por conta: troca só a entrada da chave. */
export function alterarDaConta(chave, transformar) {
  return (atual) => ({ ...atual, [chave]: transformar(atual[chave]) });
}

/** Campos de auditoria de quem autorizou (vazio quando não houve supervisor). */
export function dadosDoAutorizador(usuario) {
  return usuario ? { autorizadoPor: usuario.nome, autorizadoPorId: usuario.id } : {};
}

/** Só pedidos ainda em aberto continuam na seleção múltipla de "Pagar vários". */
export function idsAindaEmAberto(ids, pedidos) {
  return ids.filter((id) => pedidos.some(
    (p) => p.id === id && p.paymentStatus !== "paid" && p.status !== "cancelled",
  ));
}

/** Fidelidade da conta: só cliente identificado acumula e resgata pontos. */
export function fidelidadeDaConta(fidCaixa, conta) {
  const ativa = !!fidCaixa?.ativo;
  const telefone = soDigitos(conta?.telefone);
  const saldos = fidCaixa?.saldoPorTelefone;
  const pontosPorReal = Number(fidCaixa?.pontosPorReal) || 100;
  const identificado = ativa && telefone;
  const saldo = identificado ? (saldos?.[conta.telefone] || saldos?.[telefone] || 0) : 0;
  return {
    ativa,
    telefone,
    pontosPorReal,
    valorPorPonto: Number(fidCaixa?.valorPorPonto) || 0,
    clienteIdentificado: !!(conta && (conta.telefone || conta.cliente)),
    saldo,
    saldoEmReais: reaisDosPontos(saldo, pontosPorReal),
  };
}

/** Pontos que a venda gera: sobre o total pago, sem a parte paga com pontos nem a taxa de entrega. */
export function pontosAGanhar({ ativa, telefone, valorPorPonto, conta, recebido, totalCobrar, taxaEntrega, pontosUsados, taxaServico }) {
  if (!ativa || !telefone || valorPorPonto <= 0) return 0;
  const baseDoTotal = Math.max(0, Math.min(recebido, totalCobrar) - taxaEntrega);
  const pontos = pontosDaVenda({
    pedidos: conta?.pedidos || [],
    total: baseDoTotal,
    pagoComPontos: pontosUsados,
    valorPorPonto,
    valorDoPedido: (pedido) => totalDoPedido(pedido, taxaServico) - taxaEntregaDoPedido(pedido),
  });
  return pontosDoCliente(pontos, telefone);
}

/** Convênio exige cliente identificado e vinculado a uma empresa: devolve o motivo, ou null. */
export function avisoDoConvenio({ forma, telefone, clientes }) {
  if (forma?.tipo !== "convenio") return null;
  if (!telefone) return "Identifique o cliente desta conta para usar Convênio.";
  const cliente = clientes.find((c) => soDigitos(c.telefone) === telefone);
  return cliente?.empresaConvenioId ? null : "Este cliente não está vinculado a uma empresa conveniada.";
}

/** Cliente vinculado que não pode comprar no convênio (empresa com lote vencido, inativa, bloqueio, vínculo vencido). */
export function recusaDoConvenio({ forma, telefone, clientes, empresas = [], hoje, empresaBloqueada = false }) {
  if (forma?.tipo !== "convenio" || !telefone) return null;
  const cliente = clientes.find((c) => soDigitos(c.telefone) === telefone);
  const empresa = empresas.find((e) => e.id === cliente?.empresaConvenioId);
  // Mesma mensagem que o banco devolve no fechamento (convenio_bloqueado_inadimplencia).
  if (empresaBloqueada && cliente?.empresaConvenioId) return "Empresa com título vencido sem pagamento — convênio bloqueado até quitar.";
  return motivoRecusaConvenio({ cliente, empresa, hoje });
}

/** Aviso de limite ao escolher Convênio: só quando o que falta pagar não cabe no disponível. */
export function avisoDeLimiteDoConvenio({ limite, restante }) {
  if (restante <= 0.001 || !passaDoLimite(limite, restante)) return null;
  const quem = limite.quem === "empresa" ? "da empresa" : "do cliente";
  const resto = limite.disponivel > 0 ? "Lance até esse valor e o resto em outra forma." : "Use outra forma de pagamento.";
  return `Limite ${quem} no convênio: disponível ${formatCurrency(limite.disponivel)}. ${resto}`;
}

/** Mensagem sob o campo de cliente no pagamento (convênio > aviso da tela > cliente não identificado). */
export function mensagemClienteDoCaixa({ avisoConvenio, recusaConvenio, avisoLimite, avisoCliente, conta, clienteIdentificado }) {
  if (recusaConvenio) return { texto: recusaConvenio, tom: "text-[var(--pp-warning-text)]" };
  if (avisoConvenio) return { texto: avisoConvenio, tom: "text-[var(--pp-warning-text)]", acao: "convenio" };
  if (avisoLimite) return { texto: avisoLimite, tom: "text-[var(--pp-warning-text)]" };
  if (avisoCliente) return avisoCliente;
  if (conta && !clienteIdentificado) {
    return { texto: "Cliente não identificado — sem pontos nesta compra", tom: "text-[var(--pp-text-muted)]" };
  }
  return null;
}

/** Impressoras ativas e marcadas para impressão automática, por finalidade. */
export function impressorasAutomaticas(impressoras) {
  const daFinalidade = (campo) => impressoras.filter((i) => i.ativo !== false && i[campo] && i.impressaoAuto !== false);
  return {
    vendaBalcao: daFinalidade("imprimeVendaBalcao"),
    comprovante: daFinalidade("imprimeComprovante"),
    nfce: daFinalidade("imprimeNfce"),
    nfe: daFinalidade("imprimeNfe"),
  };
}

/** Números das mesas ocupadas (contas que não são pedido externo). */
export function numerosDeMesasOcupadas(contas) {
  return contas.filter((c) => !c.externo).map((c) => numeroMesaDe(c.mesa)).filter(Boolean);
}

/** Contagens do painel do turno (mesas livres/ocupadas, pagamento pendente/finalizado). */
export function indicadoresDoPainel({ contasAbertas, mesasPainel, pagosHoje }) {
  const mesasDasContas = new Set(contasAbertas.filter((c) => !c.externo).map((c) => c.mesa));
  const mesasPagas = new Set(pagosHoje.filter((o) => !ehPedidoExterno(o)).map((o) => o.table));
  return {
    mesasDisponiveis: mesasPainel.filter((m) => m.status === "livre").length,
    mesasOcupadas: mesasDasContas.size,
    pagamentoPendente: contasAbertas.filter((c) => c.solicitada || c.situacao === "pagamento").length,
    pagamentoFinalizado: mesasPagas.size,
  };
}

/** Hora (HH:MM) do último movimento da lista (sangria ou suprimento), ou "" quando não há. */
export function horaDaUltimaSangria(sangrias) {
  const ultima = sangrias.at(-1);
  const instante = ultima?.criadoEmISO || ultima?.createdAtISO || ultima?.criadoEm || null;
  if (!instante) return "";
  try {
    return new Date(instante).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/** Últimos dois dígitos do id do caixa (comprovante da sangria). */
export function numeroDoCaixa(caixa) {
  return caixa?.id != null ? String(caixa.id).slice(-2).padStart(2, "0") : "";
}

/** Dinheiro que sobra no caixa depois da sangria (suprimento entra com valor negativo), com 2 casas e nunca negativo. */
export function dinheiroAposSangria(dinheiroAntes, valor) {
  return Math.max(0, Math.round((dinheiroAntes - valor) * 100) / 100);
}

/** Próximo item em foco ao apertar ↑/↓ na grade (sem foco: ↓ vai ao primeiro, ↑ ao último). */
export function proximoItemEmFoco(itens, chaveAtual, direcao) {
  if (!itens.length) return null;
  const posicao = itens.findIndex((it) => it.key === chaveAtual);
  const destino = direcao === "ArrowDown"
    ? Math.min(itens.length - 1, (posicao < 0 ? -1 : posicao) + 1)
    : Math.max(0, (posicao < 0 ? itens.length : posicao) - 1);
  return itens[destino]?.key ?? null;
}

/** Estilo da raiz do PDV: ocupa a tela toda e respeita as áreas seguras do aparelho (entalhe, bordas). */
const area = (lado) => `env(safe-area-inset-${lado})`;
const ALTURA_DA_TELA = "100dvh";
export const ESTILO_RAIZ_PDV = Object.freeze({
  height: ALTURA_DA_TELA,
  maxHeight: ALTURA_DA_TELA,
  paddingTop: area("top"),
  paddingLeft: area("left"),
  paddingRight: area("right"),
});
