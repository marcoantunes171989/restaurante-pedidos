import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { IconCheck, IconImpressora } from "../../components/PrimeIcons";
import PdvHeader from "./PdvHeader";
import PdvStatsBar from "./PdvStatsBar";
import PdvMobileNav from "./PdvMobileNav";
import PdvMesaDetail from "./PdvMesaDetail";
import PdvMesasGrid from "./PdvMesasGrid";
import PdvCanalGrid from "./PdvCanalGrid";
import PdvAbertoTabela from "./PdvAbertoTabela";
import PdvDeliveryStrip from "./PdvDeliveryStrip";
import PdvPaymentPanel from "./PdvPaymentPanel";
import PdvPaletaFuncoes from "./PdvPaletaFuncoes";
import { catalogoFuncoes, teclaAbrePaleta, lerAtalhoFuncoes, salvarAtalhoFuncoes } from "./pdvFuncoes";
import { ehAdministrador, TELAS_EXTERNAS_FISCAIS } from "../../lib/telasExternasFiscais";
import PdvPassos from "./PdvPassos";
import PdvPassoFechar from "./PdvPassoFechar";
import PdvBarraAcao from "./PdvBarraAcao";
import PdvRodapeAtalhos from "./PdvRodapeAtalhos";
import PdvLinhaMensagens from "./PdvLinhaMensagens";
import { resolverAtalho, atalhoBloqueiaPadraoDoNavegador, foraDeCampoDeTexto } from "./pdvAtalhos";
import PdvModalAjuste from "./PdvModalAjuste";
import PdvConfiguracoes from "./PdvConfiguracoes";
import { lerConfigPdv, salvarConfigPdv } from "./pdvConfigEstabelecimento";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";
import { verificarPinSupervisor } from "../../lib/supervisorPdv";
import PdvFaixaTurno from "./PdvFaixaTurno";
import { useVersaoApp } from "../../lib/useVersaoApp";
import { forcarAtualizacaoApp } from "../../lib/versaoApp";
import ModalDividirConta from "./PdvDividirConta";
import ModalIdentificarCliente from "./PdvIdentificarCliente";
import PdvAjuda from "./PdvAjuda";
import {
  ModalCliente,
  ModalHistoricoMesa,
  ModalIncluirProduto,
  ModalObservacoes,
  ModalSepararItens,
  ModalTransferirMesa,
} from "./PdvModais";
import {
  chaveConta,
  clienteEhVip,
  combinaBusca,
  ehPedidoExterno,
  formaPermiteTroco,
  formatCurrency,
  nomeClienteDe,
  normalizarBusca,
  numeroMesaDe,
  orderTotal,
  mesaTemChamadoGarcom,
  resumoComandas,
  resumoCozinha,
  rotuloMesa,
  rotuloStatusPedido,
  situacaoMesaVisual,
  statusPedidosConta,
  textoBuscaConta,
} from "./pdvHelpers";
import { useChamadosMesaPdv } from "./useChamadosMesaPdv";
import { legendaCupom } from "./pdvCupomValidacao";
import { produtoIdDoItem } from "../../lib/pedidoItem";
import { composicaoDaConta } from "../../lib/fiscal/vendaFiscal";
import { seloFiscalDaConta, PREVIA_FISCAL_PDV_ATIVA } from "../../lib/fiscal/seloFiscal";
import { emitirNotaDaVenda, EMISSAO_FISCAL_PDV_ATIVA, ambienteNfceDaLoja, ambienteNfeDaLoja, postarApiFiscal, dadosDaNotaNoCaixa, motivoSemNota, tipoDaNota, NOTA_VAZIA, upsertPasso } from "../../lib/fiscal/emissaoPdv";
import { registrarVendaCaixa } from "../../lib/fiscal/vendaCaixa";
import { normalizarEntregaNfce } from "../../lib/fiscal/entregaNfce";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { useEnderecoDoPedido } from "../../hooks/useEnderecoDoPedido";
import { buscarEmitenteFiscal, buscarConfigFiscalVenda, configVendaParaSelo, buscarVinculosFiscaisDosProdutos, buscarLojaFiscalRegrasFrescas } from "../../lib/fiscal/fiscalApi";
import { useEnvioFiscalAutomatico } from "../../hooks/useEnvioFiscalAutomatico";
import { useAlertasFiscais } from "../../hooks/useAlertasFiscais";
import { listarDocumentosFiscais } from "../../lib/fiscal/notasFiscais";
import { comPrazo, guardarVendaPendente, listarVendasPendentes, marcarVendaPendente, removerVendaPendente, vendasParaAvisar } from "../../lib/fiscal/vendaPendenteNota";
import { AvisoFiscalPdv } from "../../components/fiscal/AlertasFiscais";
import { imprimirNotaFiscal as imprimirDanfe, abrirJanelaDeImpressao, fecharJanelaDeImpressao, fecharJanelasDeImpressao } from "../../lib/fiscal/imprimirNota";
import { imprimirViaQz } from "../../lib/fiscal/qzTray";
import AvisoNotaFiscal from "../../components/fiscal/AvisoNotaFiscal";
import PdvEmissaoFiscalModal from "./PdvEmissaoFiscalModal";
import { cobraTaxaServico } from "../../lib/taxaServico";
import { emCentavos, limiteEmReais, resumoDosPedidos, totalDoPedido, valorDaTaxa } from "../../lib/parametrosCaixa";
import { pontosDaVenda, pontosDoCliente, reaisDosPontos } from "../../lib/fidelidade";
import { useParametrosCaixa } from "../../hooks/useParametrosCaixa";
import {
  abrirCupomTermico,
  escreverCupomTermico,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlConferenciaMesa,
  htmlCupomClienteSimplificado,
  htmlPreConta,
  imprimirComprovanteConvenio,
  imprimirPedidosProducaoPorSetor,
  montarCtxConta,
  montarHtmlCupomTermico,
} from "./pdvCuponsTermicos";

function chaveObsInterna(lojaId, mesa) {
  return `pedidoPrime:obsInterna:${lojaId || "geral"}:${mesa || "-"}`;
}

function lerObsInterna(lojaId, mesa) {
  try {
    return localStorage.getItem(chaveObsInterna(lojaId, mesa)) || "";
  } catch {
    return "";
  }
}

function salvarObsInterna(lojaId, mesa, texto) {
  try {
    const k = chaveObsInterna(lojaId, mesa);
    if (texto) localStorage.setItem(k, texto);
    else localStorage.removeItem(k);
  } catch { /* ignore */ }
}

// Defaults estáveis (evitam recalcular o selo fiscal a cada render).
const SEM_CTX_FISCAL = Object.freeze({});
const SEM_CONFIG_FISCAL = Object.freeze({});

function itemDeProduto(produto, quantidade = 1) {
  const preco = produto.precoPromocional != null ? Number(produto.precoPromocional) : Number(produto.price) || 0;
  // productId (aditivo): vínculo com o cadastro, base da nota fiscal.
  const productId = produtoIdDoItem({ productId: produto.id });
  return {
    ...(productId != null ? { productId } : {}),
    name: produto.name,
    quantity: Math.max(1, Math.floor(Number(quantidade) || 1)),
    price: preco,
    selectedIngredients: [...(produto.ingredients || [])],
    removedIngredients: [],
    extraIngredients: [],
    observation: "",
  };
}


// ════════════════════════════════════════════════════════════════════════
// Orquestrador do PDV — organizado para espelhar a especificação V3 Premium
// (PDV-Premium-V3-especificacao.md): estado/handlers primeiro (anotados por
// seção do documento), composição visual (JSX) por último, na mesma ordem
// das seções 3 e 4 do documento. A lógica fiscal/pagamento/auditoria já
// validada em produção não muda de comportamento nesta reorganização —
// só ganha comentários indicando a qual seção da V3 ela atende.
// ════════════════════════════════════════════════════════════════════════
/**
 * PDV Pedido Prime — layout do mockup alimentado pelos dados atuais do sistema
 * (pedidos, mesas, formas de pagamento e clientes da loja). Finaliza via baixarComandas.
 */
export default function CashierPdv({
  orders = [],
  mesas = [],
  clientes = [],
  baixarComandas = async () => {},
  formasPagamento = [],
  lojaInfo,
  currentUser,
  caixaAberto = null,
  operadorCaixaAtual = null,
  empresasConvenio = [], // migration 258/267: razão social/CNPJ p/ o comprovante de convênio assinado
  auditar = () => {},
  conexaoOk = true,
  editarItensPedido = async () => {},
  criarPedidoCaixa = async () => null,
  products = [],
  categories = [],
  setores = [],
  fidCaixa = null,
  atualizarClientePedidos = async () => {},
  transferirMesaPedidos = async () => {},
  separarItensPedidos = async () => {},
  notify = () => {},
  validarCupom = async () => ({ ok: false, motivo: "Cupons indisponíveis." }),
  onSair,
  // Etapa 1c (fiscal): emitente da loja, contexto de regras e configuração de venda.
  emitenteFiscal = null,
  ctxFiscal = SEM_CTX_FISCAL,
  configFiscalVenda = SEM_CONFIG_FISCAL,
  supabase = null,
  impressoras = [],
  // Atalho do aviso de nota com problema (AvisoFiscalPdv) direto para Fiscal › Notas Emitidas.
  onAbrirNotasFiscais = null,
}) {
  // ───────────────────────────────────────────────────────────────────────
  // ESTADO LOCAL DA TELA — cada bloco comentado indica a seção da V3 que atende.
  // ───────────────────────────────────────────────────────────────────────
  const versaoApp = useVersaoApp();
  // Taxa e limites vêm da empresa (migration 218); o servidor confere tudo de novo no fechamento.
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const SERVICE_FEE = parametrosCaixa.taxaServico;
  const taxaPct = SERVICE_FEE.enabled && SERVICE_FEE.chargingRule !== "nao_cobrar" ? SERVICE_FEE.percent : 0;

  // Configurações por estabelecimento (seção 10 da V3): aba inicial da central e modo
  // balcão — guardadas por aparelho/loja (ver pdvConfigEstabelecimento.js).
  const [configPdv, setConfigPdv] = useState(() => lerConfigPdv(lojaInfo?.id));
  const [configPdvAberta, setConfigPdvAberta] = useState(false);
  const [canal, setCanal] = useState(() => configPdv.abaInicial);
  const [busca, setBusca] = useState("");
  const [temaClaro, setTemaClaro] = useState(true);
  const [selecionadaKey, setSelecionadaKey] = useState(null);
  // Mesa livre em foco (sem conta aberta) — a coluna esquerda vira a ficha da mesa.
  const [mesaLivreSel, setMesaLivreSel] = useState(null);
  const [formaSelecionada, setFormaSelecionada] = useState(null);
  const [bufferEntrada, setBufferEntrada] = useState("");
  // Pagamento dividido: parcelas já recebidas, por conta.
  const [pagamentosPorConta, setPagamentosPorConta] = useState({});
  // Cupom validado por conta + aviso de identificação do cliente.
  const [cupomPorConta, setCupomPorConta] = useState({});
  // Ajuste financeiro no pagamento: acréscimo, desconto manual e remoção de taxa.
  const [ajustePorConta, setAjustePorConta] = useState({});
  const [cupomProcessando, setCupomProcessando] = useState(false);
  // Legenda sob o campo de cupom: válido / inválido / fora do prazo / esgotado…
  const [cupomStatusUi, setCupomStatusUi] = useState({ status: "vazio" });
  const [avisoCliente, setAvisoCliente] = useState(null);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  // Novo layout: paleta de funções (*), passo da conta (Produtos → Pagamento → Fechar), modal de ajuste (desconto/acréscimo/cupom) e resumo do turno.
  const [paletaAberta, setPaletaAberta] = useState(false);
  // Atalho de 1 tecla configurável pelo operador pra abrir a paleta (padrão "f";
  // * /F12/Ctrl+K continuam valendo sempre). Preferência do aparelho (localStorage).
  const [atalhoFuncoes, setAtalhoFuncoes] = useState(() => lerAtalhoFuncoes());
  // Progresso da divisão "por pessoa" (função 10), por conta: quantas pessoas foram
  // combinadas e quantas cotas já foram recebidas nesta visita ao caixa — reabrir
  // "Dividir a conta" pra cobrar a próxima pessoa não pergunta tudo de novo do zero.
  // Só em memória (nunca precisa sobreviver a um F5): limpo quando a conta fecha.
  const [progressoDivisao, setProgressoDivisao] = useState({});
  const [ajusteModal, setAjusteModal] = useState(null); // null | desconto | acrescimo | cupom
  const [turnoAberto, setTurnoAberto] = useState(false);
  const [ultimaNota, setUltimaNota] = useState(null); // { documentoId, numero } da última NFC-e emitida nesta sessão (função 33: reimprimir)
  const [passoState, setPassoState] = useState({ key: null, passo: 0 }); // o passo é por conta: ao trocar de conta volta ao 1º
  const [processando, setProcessando] = useState(false);
  const [sucesso, setSucesso] = useState(null);
  const [emissaoFiscalModal, setEmissaoFiscalModal] = useState(null); // { codigo, nfe, numero, passos:[], resultado } — NF-e/NFC-e em emissão (log da SEFAZ)
  const [bloqueioProdutos, setBloqueioProdutos] = useState({});
  const [modal, setModal] = useState(null); // null | incluir | cliente | transferir | separar | historico | observacoes | dividir | identificar | novaVenda
  // Itens cancelados nesta visita ao caixa, por conta — só para exibição riscada na grade
  // (seção 3.4 da V3); não afeta items/totais/nota fiscal, já tratados por alterarQtdItem.
  const [itensCanceladosPorConta, setItensCanceladosPorConta] = useState({});
  // Último item lançado, com faixa laranja por alguns segundos (seção 3.4 da V3: "Último
  // item lançado destacado com faixa laranja").
  const [ultimoItemLancado, setUltimoItemLancado] = useState(null); // { orderId, index } | null
  // "+Venda balcão" (comanda automática) ou "+Comanda" (operador digita), seção 3.2 da V3.
  const [novaVendaModo, setNovaVendaModo] = useState("balcao");
  const [comandaNovaVenda, setComandaNovaVenda] = useState("");
  const [excluirPendente, setExcluirPendente] = useState(null); // { orderId, index, name, quantity }
  // Autorização de supervisor por PIN (seção 4.3/7 da V3): desconto/acréscimo acima
  // do limite, e cancelar item. null | { tipo: "excluirItem" } | { tipo: "ajuste", valor, motivo }
  const [autorizacaoPendente, setAutorizacaoPendente] = useState(null);
  const [autorizacaoErro, setAutorizacaoErro] = useState("");
  const [autorizacaoProcessando, setAutorizacaoProcessando] = useState(false);
  const [acaoProcessando, setAcaoProcessando] = useState(false);
  // Mobile/tablet: Conta (produtos) | Mesa | Pagar — abre em Conta (pedido em destaque).
  const [painelMobile, setPainelMobile] = useState("conta");
  // Delivery: pagar vários pedidos/comandas no mesmo fechamento.
  const [deliveryMultiAtivo, setDeliveryMultiAtivo] = useState(false);
  const [deliveryIdsSel, setDeliveryIdsSel] = useState([]);
  // Aba "Em aberto" (seção 3.3 da V3): filtro rápido Todos / Aguardando pagamento.
  const [filtroAberto, setFiltroAberto] = useState("todos");
  const processandoRef = useRef(false);

  const [agora, setAgora] = useState(() => new Date());
  // Vendas pagas cuja NFC-e ainda não saiu (emissão interrompida ou com falha): ficam na fila do aparelho até a nota existir.
  const [vendasSemNotaVersao, setVendasSemNotaVersao] = useState(0);
  const [reemitindoSemNota, setReemitindoSemNota] = useState("");
  const vendasSemNota = useMemo(
    () => vendasParaAvisar(listarVendasPendentes(lojaInfo?.id), { agora: agora.getTime() }).filter((v) => !(sucesso && sucesso.codigo === v.codigo)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lojaInfo?.id, vendasSemNotaVersao, agora, sucesso],
  );
  useEffect(() => {
    const iv = setInterval(() => setAgora(new Date()), 30000);
    return () => clearInterval(iv);
  }, []);

  // Faixa laranja do último item (seção 3.4 da V3) desaparece sozinha.
  useEffect(() => {
    if (!ultimoItemLancado) return undefined;
    const t = setTimeout(() => setUltimoItemLancado(null), 4000);
    return () => clearTimeout(t);
  }, [ultimoItemLancado]);

  // Seleção múltipla só considera pedidos ainda em aberto.
  const deliveryIdsEfetivos = useMemo(
    () => deliveryIdsSel.filter((id) => orders.some((o) =>
      o.id === id && o.paymentStatus !== "paid" && o.status !== "cancelled",
    )),
    [deliveryIdsSel, orders],
  );

  const formasAtivas = useMemo(
    () => formasPagamento.filter((f) => f.active !== false && (f.nome || "").trim()),
    [formasPagamento],
  );
  const formaPadrao = useMemo(
    () => formasAtivas.find((f) => /dinheiro|espécie|especie/i.test(f.nome || "")) || formasAtivas[0] || null,
    [formasAtivas],
  );
  const formaAtual = formaSelecionada
    && (formaSelecionada.pontos || formasAtivas.some((f) => f.id === formaSelecionada.id || f.nome === formaSelecionada.nome))
    ? formaSelecionada
    : formaPadrao;

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3 — Central de atendimento: dados derivados por aba (Mesas,
  // Delivery, Comandas, Em aberto, Clientes), a partir dos pedidos reais.
  // ───────────────────────────────────────────────────────────────────────
  const contasAbertas = useMemo(() => {
    const configCrm = lojaInfo?.configCrm || {};
    const mapa = {};
    orders.forEach((o) => {
      if (o.status === "cancelled" || o.paymentStatus === "paid") return;
      const key = chaveConta(o) || "-";
      if (!mapa[key]) {
        const tel = o.clienteTelefone || "";
        mapa[key] = {
          key,
          mesa: o.table,
          comandas: new Set(),
          pedidosIds: [],
          pedidos: [],
          subtotal: 0,
          aberturaISO: o.createdAtISO || null,
          cliente: nomeClienteDe(o, clientes),
          telefone: tel,
          vip: clienteEhVip({ telefone: tel, orders, configCrm }),
          pendentePreparo: false,
          solicitada: false,
          externo: ehPedidoExterno(o),
        };
      }
      const m = mapa[key];
      m.comandas.add(o.command);
      m.pedidosIds.push(o.id);
      m.pedidos.push(o);
      m.subtotal += orderTotal(o);
      if (o.createdAtISO && (!m.aberturaISO || o.createdAtISO < m.aberturaISO)) m.aberturaISO = o.createdAtISO;
      if (!m.cliente) m.cliente = nomeClienteDe(o, clientes);
      if (!m.telefone && o.clienteTelefone) {
        m.telefone = o.clienteTelefone;
        m.vip = clienteEhVip({ telefone: o.clienteTelefone, orders, configCrm });
      }
      if (o.status === "received" || o.status === "preparing") m.pendentePreparo = true;
      if (o.paymentStatus === "requested") m.solicitada = true;
    });
    return Object.values(mapa)
      .map((m) => {
        const conta = {
          ...m,
          comandas: [...m.comandas],
          total: resumoDosPedidos(m.pedidos, taxaPct).total,
          situacao: m.solicitada ? "solicitado" : m.pendentePreparo ? "entrega" : "pagamento",
          statusPedido: statusPedidosConta(m.pedidos),
        };
        return { ...conta, indiceBusca: textoBuscaConta(conta, m.pedidos) };
      })
      .filter((c) => c.total > 0.001)
      .sort((a, b) => new Date(a.aberturaISO || 0) - new Date(b.aberturaISO || 0));
  }, [orders, taxaPct, clientes, lojaInfo?.configCrm]);

  const selecionadaEfetiva = useMemo(() => {
    if (selecionadaKey && contasAbertas.some((c) => c.key === selecionadaKey)) return selecionadaKey;
    // Mesa livre em foco: respeita a escolha do operador, sem puxar outra conta.
    if (mesaLivreSel) return null;
    // Em "Pagar vários" o operador escolhe explicitamente — sem auto-seleção.
    if (deliveryMultiAtivo) return null;
    const solicitadas = contasAbertas.filter((c) => c.solicitada);
    const urgente = [...solicitadas].sort((a, b) => new Date(a.aberturaISO || 0) - new Date(b.aberturaISO || 0))[0];
    return (urgente || contasAbertas[0])?.key || null;
  }, [selecionadaKey, contasAbertas, mesaLivreSel, deliveryMultiAtivo]);

  const contaSelSimples = contasAbertas.find((c) => c.key === selecionadaEfetiva) || null;

  const contaMultiDelivery = useMemo(() => {
    if (!deliveryMultiAtivo || deliveryIdsEfetivos.length === 0) return null;
    const pedidos = orders.filter((o) =>
      deliveryIdsEfetivos.includes(o.id)
      && ehPedidoExterno(o)
      && o.paymentStatus !== "paid"
      && o.status !== "cancelled",
    );
    if (pedidos.length === 0) return null;
    const configCrm = lojaInfo?.configCrm || {};
    const comandas = [...new Set(pedidos.map((o) => o.command).filter(Boolean))];
    const key = `multi:${[...comandas].sort().join("+")}`;
    let subtotal = 0;
    let aberturaISO = null;
    let telefone = "";
    let cliente = "";
    let pendentePreparo = false;
    let solicitada = false;
    const pedidosIds = [];
    pedidos.forEach((o) => {
      subtotal += orderTotal(o);
      pedidosIds.push(o.id);
      if (o.createdAtISO && (!aberturaISO || o.createdAtISO < aberturaISO)) aberturaISO = o.createdAtISO;
      if (!telefone && o.clienteTelefone) telefone = o.clienteTelefone;
      if (!cliente) cliente = nomeClienteDe(o, clientes) || o.customer || "";
      if (o.status === "received" || o.status === "preparing") pendentePreparo = true;
      if (o.paymentStatus === "requested") solicitada = true;
    });
    const n = pedidos.length;
    return {
      key,
      mesa: n > 1 ? `Delivery · ${n} pedidos` : (pedidos[0]?.table || "Externo"),
      comandas,
      pedidosIds,
      pedidos,
      subtotal,
      total: resumoDosPedidos(pedidos, taxaPct).total,
      aberturaISO,
      cliente,
      telefone,
      vip: clienteEhVip({ telefone, orders, configCrm }),
      pendentePreparo,
      solicitada,
      externo: true,
      multiPagamento: true,
      situacao: solicitada ? "solicitado" : pendentePreparo ? "entrega" : "pagamento",
      statusPedido: statusPedidosConta(pedidos),
    };
  }, [deliveryMultiAtivo, deliveryIdsEfetivos, orders, taxaPct, clientes, lojaInfo?.configCrm]);

  const contaSel = contaMultiDelivery || (deliveryMultiAtivo ? null : contaSelSimples);
  const pedidosSel = useMemo(() => {
    if (!contaSel) return [];
    if (contaSel.multiPagamento) {
      return orders.filter((o) =>
        contaSel.pedidosIds.includes(o.id) && o.paymentStatus !== "paid" && o.status !== "cancelled",
      );
    }
    return orders.filter((o) =>
      contaSel.comandas.includes(o.command) && o.paymentStatus !== "paid" && o.status !== "cancelled",
    );
  }, [orders, contaSel]);
  const subtotalSel = contaSel?.subtotal || 0;
  const ajusteSel = (contaSel && ajustePorConta[contaSel.key]) || {};
  // Retirada/entrega externa não tem taxa de serviço (o cliente viu o valor sem ela).
  const taxaRemovida = !!ajusteSel.taxaRemovida || !cobraTaxaServico(contaSel?.mesa);
  const acrescimoSel = Math.max(0, Number(ajusteSel.acrescimo) || 0);
  const descontoManualSel = Math.max(0, Number(ajusteSel.desconto) || 0);
  const taxaValorSel = taxaRemovida ? 0 : valorDaTaxa(subtotalSel, taxaPct);
  // Total da conta com taxa (se mantida), acréscimo e desconto manual. Em centavos, como no servidor.
  const totalSel = Math.max(0, emCentavos(subtotalSel) + emCentavos(taxaValorSel) + emCentavos(acrescimoSel) - emCentavos(descontoManualSel)) / 100;
  const limiteDescontoSel = limiteEmReais(parametrosCaixa.desconto, subtotalSel);
  const limiteAcrescimoSel = limiteEmReais(parametrosCaixa.acrescimo, subtotalSel);
  const motivoAjusteSel = String(ajusteSel.motivo || "");
  const taxasSel = totalSel - subtotalSel;

  // Cupom validado para esta conta — o desconto reduz o que será cobrado.
  const cupomSel = (contaSel && cupomPorConta[contaSel.key]) || null;
  const descontoCupom = Math.min(Number(cupomSel?.desconto) || 0, totalSel);
  const totalCobrar = Math.max(0, emCentavos(totalSel) - emCentavos(descontoCupom)) / 100;

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.3 — Desconto e acréscimo (venda inteira ou item, com motivo e
  // limite por perfil) · SEÇÃO 7 — Autorização do supervisor por PIN.
  // ───────────────────────────────────────────────────────────────────────
  function patchAjuste(patch) {
    if (!contaSel) return;
    setAjustePorConta((cur) => ({
      ...cur,
      [contaSel.key]: { ...(cur[contaSel.key] || {}), ...patch },
    }));
    setBufferEntrada("");
  }

  /**
   * Aplica desconto/acréscimo e grava a auditoria (seção 7 da V3: usuário,
   * valor anterior, valor novo, motivo — e quem autorizou, quando acima do
   * limite). `tipo` é "desconto" ou "acrescimo" (não "cupom", que tem seu
   * próprio fluxo em aplicarCupom).
   */
  function aplicarAjusteConfirmado(tipo, valor, motivo, autorizadoPor = null) {
    const campo = tipo === "desconto" ? "desconto" : "acrescimo";
    const valorAnterior = tipo === "desconto" ? descontoManualSel : acrescimoSel;
    patchAjuste({ [campo]: valor, motivo });
    auditar(tipo === "desconto" ? "aplicar_desconto" : "aplicar_acrescimo", "pedido", contaSel?.pedidosIds?.[0] ?? null, {
      mesa: contaSel?.mesa,
      valorAnterior,
      valorNovo: valor,
      motivo,
      ...(autorizadoPor ? { autorizadoPor: autorizadoPor.nome, autorizadoPorId: autorizadoPor.id } : {}),
    });
  }

  /** Verifica o PIN digitado e, se válido, segue com a ação que estava pendente (desconto/acréscimo acima do limite, ou cancelar item). */
  async function confirmarAutorizacaoSupervisor(pin) {
    if (!autorizacaoPendente) return;
    setAutorizacaoProcessando(true);
    setAutorizacaoErro("");
    try {
      const r = await verificarPinSupervisor(supabase, { lojaId: lojaInfo?.id ?? null, pin });
      if (!r.ok) {
        setAutorizacaoErro(r.motivo || "PIN incorreto.");
        return;
      }
      if (autorizacaoPendente.tipo === "ajuste") {
        aplicarAjusteConfirmado(ajusteModal, autorizacaoPendente.valor, autorizacaoPendente.motivo, r.usuario);
        setAjusteModal(null);
      } else if (autorizacaoPendente.tipo === "excluirItem") {
        await confirmarExclusaoItem(r.usuario);
      } else if (autorizacaoPendente.tipo === "estornoPagamento") {
        removerPagamentoParcial(autorizacaoPendente.pagamentoId, r.usuario);
      }
      setAutorizacaoPendente(null);
    } finally {
      setAutorizacaoProcessando(false);
    }
  }

  // Fidelidade: só cliente identificado acumula e resgata pontos.
  const fidAtiva = !!fidCaixa?.ativo;
  const pontosPorReal = Number(fidCaixa?.pontosPorReal) || 100;
  const valorPorPonto = Number(fidCaixa?.valorPorPonto) || 0;
  const telefoneConta = String(contaSel?.telefone || "").replace(/\D/g, "");
  const clienteIdentificado = !!(contaSel && (contaSel.telefone || contaSel.cliente));
  const saldoPontos = (fidAtiva && telefoneConta) ? (fidCaixa?.saldoPorTelefone?.[contaSel.telefone] || fidCaixa?.saldoPorTelefone?.[telefoneConta] || 0) : 0;
  const pontosEmReais = reaisDosPontos(saldoPontos, pontosPorReal);

  // Convênio (migration 258): a forma selecionada é tipo='convenio'? o cliente
  // da conta precisa existir e estar vinculado a uma empresa — senão
  // app_fechar_conta recusa no servidor. Só avisa (mensagemCliente já existente);
  // não trava o botão aqui para não alterar o fluxo de confirmação já existente.
  // Nomes das formas marcadas tipo='convenio' (mesmo padrão de CentralDoCaixa.jsx) — usado
  // depois de fechar a conta pra saber se imprime o comprovante de convênio (2 vias, assinado).
  const formasConvenioNomes = useMemo(
    () => new Set((formasPagamento || []).filter((f) => f.tipo === "convenio").map((f) => (f.nome || "").trim().toLowerCase())),
    [formasPagamento]
  );
  const avisoConvenioPdv = (formaAtual?.tipo === "convenio") ? (() => {
    if (!telefoneConta) return "Identifique o cliente desta conta para usar Convênio.";
    const cli = clientes.find((c) => String(c.telefone || "").replace(/\D/g, "") === telefoneConta);
    if (!cli || !cli.empresaConvenioId) return "Este cliente não está vinculado a uma empresa conveniada.";
    return null;
  })() : null;

  // Pagamento dividido: cada OK vira uma parcela; o painel cobra só o restante.
  const pagamentosSel = (contaSel && pagamentosPorConta[contaSel.key]) || [];
  const recebidoEfetivo = pagamentosSel.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const pontosJaUsados = pagamentosSel.filter((p) => p.pontos).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const restanteSel = Math.max(0, totalCobrar - recebidoEfetivo);
  const trocoSel = Math.max(0, recebidoEfetivo - totalCobrar);
  const trocoLiberado = formaPermiteTroco(formaAtual);
  const pontosDisponiveisReais = Math.max(0, emCentavos(pontosEmReais) - emCentavos(pontosJaUsados)) / 100;

  // Etapa 1c — selo "Nota fiscal" (só prévia; null quando a loja não emite nota).
  const seloFiscal = useMemo(() => seloFiscalDaConta({
    ativo: PREVIA_FISCAL_PDV_ATIVA,
    emitente: emitenteFiscal,
    pedidos: pedidosSel,
    produtos: products,
    composicao: composicaoDaConta({
      subtotal: subtotalSel, taxaServico: taxaValorSel, acrescimo: acrescimoSel,
      descontoManual: descontoManualSel, descontoCupom,
    }),
    pagamentos: (contaSel && pagamentosPorConta[contaSel.key]) || [],
    formas: formasPagamento,
    config: configFiscalVenda,
    ctxFiscal,
  }), [emitenteFiscal, pedidosSel, products, subtotalSel, taxaValorSel, acrescimoSel, descontoManualSel, descontoCupom, contaSel, pagamentosPorConta, formasPagamento, configFiscalVenda, ctxFiscal]);

  // E8: nota fiscal da venda (CPF/CNPJ na nota e NF-e para empresa).
  // Os dados digitados valem só para a conta em que foram digitados: CPF e endereço de um cliente não passam para outra conta.
  const [notaState, setNotaState] = useState({ key: null, valor: NOTA_VAZIA });
  const chaveDaNota = contaSel?.key ?? null;
  const notaCaixa = notaState.key === chaveDaNota ? notaState.valor : NOTA_VAZIA;
  const setNotaCaixa = (valor) => setNotaState({ key: chaveDaNota, valor });
  const nfceNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfceDaLoja(emitenteFiscal);
  const nfeNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfeDaLoja(emitenteFiscal);
  // NFC-e de entrega a domicílio: só quando a loja ligou em Fiscal › Emissão (migration 206).
  const entregaNaLoja = nfceNaLoja && normalizarEntregaNfce(configFiscalVenda?.entregaNfce).ativo;
  // Venda Balcão: impressora(s) marcada(s) em Setor Impressoras (migration 241, agora aceitando
  // mais de uma) — não fala com a SEFAZ, imprime sozinha (uma cópia por impressora marcada) assim
  // que a conta fecha.
  const impressorasVendaBalcao = impressoras.filter((i) => i.ativo !== false && i.imprimeVendaBalcao && i.impressaoAuto !== false);
  // Comprovante de pagamento (mesa/comanda) pelo botão/teclas P e C na tela "Pagamento concluído":
  // antes NUNCA passava pelo QZ Tray (nem recebia `impressorasQz`) — por isso sempre abria a janela
  // com o diálogo do sistema, mesmo com o QZ Tray instalado e configurado em Setor Impressoras.
  const impressorasComprovante = impressoras.filter((i) => i.ativo !== false && i.imprimeComprovante && i.impressaoAuto !== false);
  // NFC-e/NF-e: mesma trava (impressora(s) ativa(s) marcada(s) "imprime sozinho" em Setor
  // Impressoras) — com elas, a nota sai sozinha na térmica de 80mm (uma cópia por impressora
  // marcada) assim que a SEFAZ autoriza, sem esperar o clique em "Sim, visualizar" do modal de
  // emissão. Sem nenhuma impressora marcada, nada muda: o modal continua perguntando, igual sempre foi.
  const impressorasNfce = impressoras.filter((i) => i.ativo !== false && i.imprimeNfce && i.impressaoAuto !== false);
  const impressorasNfe = impressoras.filter((i) => i.ativo !== false && i.imprimeNfe && i.impressaoAuto !== false);
  // Endereço que o cliente informou no cardápio. Em pagamento de várias entregas juntas não vale (são clientes diferentes).
  const enderecoDoPedido = useEnderecoDoPedido(supabase, contaSel?.multiPagamento ? [] : pedidosSel);
  // E9 parte 2: alertas fiscais (prazos, rejeitadas, certificado) no topo do PDV.
  const alertasFiscaisPdv = useAlertasFiscais({ supabase, lojaId: lojaInfo?.id ?? emitenteFiscal?.lojaId ?? null, ativo: nfceNaLoja || nfeNaLoja });
  // E8 parte 4: com o caixa aberto, envia sozinho as notas de contingência.
  useEnvioFiscalAutomatico({
    ativo: (nfceNaLoja || nfeNaLoja) && !!caixaAberto,
    lojaId: lojaInfo?.id ?? emitenteFiscal?.lojaId ?? null,
    buscar: (corpo) => postarApiFiscal(supabase, corpo),
    // U1: também tenta de novo as notas que ficaram reservadas sem envio.
    listarNotas: () => listarDocumentosFiscais(supabase, lojaInfo?.id ?? emitenteFiscal?.lojaId, { limite: 50 }),
    onResultado: (r) => {
      if (r.autorizadas) notify("success", `${r.autorizadas} nota(s) de contingência autorizada(s) pela SEFAZ.`);
      if (r.rejeitadas) notify("error", `${r.rejeitadas} nota(s) de contingência rejeitada(s): veja em Notas emitidas.`);
    },
  });

  // Forma virtual "Pontos" — aparece só com cliente identificado e saldo.
  const formasComPontos = useMemo(() => {
    if (!fidAtiva || !telefoneConta || pontosDisponiveisReais <= 0) return formasAtivas;
    return [...formasAtivas, {
      id: "__pontos",
      nome: "Pontos",
      tipo: "pontos",
      pontos: true,
      maxValor: pontosDisponiveisReais,
    }];
  }, [formasAtivas, fidAtiva, telefoneConta, pontosDisponiveisReais]);

  // Base de consulta da identificação: cliente da loja + saldo de pontos.
  const clientesComPontos = useMemo(
    () => clientes.map((c) => ({ ...c, pontos: fidCaixa?.saldoPorTelefone?.[c.telefone] ?? null })),
    [clientes, fidCaixa],
  );

  const formaEhPontos = !!formaAtual?.pontos;
  // Pontos ganhos: sobre o total pago (sem a parte paga com pontos) — a mesma conta do crédito.
  const pontosGanhar = (fidAtiva && telefoneConta && valorPorPonto > 0)
    ? pontosDoCliente(pontosDaVenda({
      pedidos: contaSel?.pedidos || [], total: Math.min(recebidoEfetivo, totalCobrar), pagoComPontos: pontosJaUsados,
      valorPorPonto, valorDoPedido: (o) => totalDoPedido(o, SERVICE_FEE),
    }), telefoneConta)
    : 0;

  // Fechamento: exige o total coberto pelas parcelas registradas.
  const podeFechar = !!contaSel
    && formasAtivas.length > 0
    && totalCobrar > 0
    && recebidoEfetivo + 0.001 >= totalCobrar;

  const produtosBloqueados = !!(contaSel && bloqueioProdutos[contaSel.key]);

  // Chamados de mesa (migration 044) pendentes desta loja — base do estado
  // "chamando garçom" da seção 3.3 da V3. Tempo real quando o supabase
  // recebido oferece `channel()`; poll curto como rede de segurança.
  const chamadosAbertos = useChamadosMesaPdv({ supabase, lojaId: lojaInfo?.id ?? null, ativo: true });

  const mesasPainel = useMemo(() => {
    const cadastro = mesas.filter((m) => m.active !== false);
    const porNumero = {};
    cadastro.forEach((m) => {
      const n = Number(m.numero);
      if (Number.isFinite(n) && n > 0 && !porNumero[n]) porNumero[n] = m;
    });

    let numeros = Object.keys(porNumero).map(Number).sort((a, b) => a - b);
    if (!numeros.length) {
      const derivadas = new Set();
      orders.forEach((o) => {
        if (ehPedidoExterno(o) || o.status === "cancelled") return;
        const n = numeroMesaDe(o.table);
        if (n) derivadas.add(n);
      });
      numeros = [...derivadas].sort((a, b) => a - b);
    }

    // Conta finalizada NÃO ocupa a mesa — libera para novo consumo (Disponível).
    return numeros.map((numero) => {
      const label = rotuloMesa(numero);
      const cad = porNumero[numero] || null;
      const aberta = contasAbertas.find((c) => !c.externo && (c.mesa === label || numeroMesaDe(c.mesa) === numero));
      const pagamentosLancados = aberta ? (pagamentosPorConta[aberta.key] || []) : [];
      const pagamentoParcial = pagamentosLancados.length > 0
        && pagamentosLancados.reduce((s, p) => s + (Number(p.valor) || 0), 0) < (aberta?.total || 0) - 0.001;
      const status = situacaoMesaVisual(aberta || null, {
        chamandoGarcom: mesaTemChamadoGarcom(chamadosAbertos, label),
        pagamentoParcial,
      });
      return {
        key: label,
        label,
        numero,
        status,
        conta: aberta || null,
        nome: cad?.nome || "",
        capacidade: cad?.capacidade || null,
        localizacao: cad?.localizacao || "",
        indiceBusca: aberta?.indiceBusca
          || normalizarBusca([label, numero, cad?.nome, cad?.localizacao, "disponivel livre"].filter(Boolean).join(" ")),
      };
    });
  }, [mesas, orders, contasAbertas, chamadosAbertos, pagamentosPorConta]);

  const mesasFiltradas = useMemo(
    () => (busca.trim() ? mesasPainel.filter((m) => combinaBusca(m.indiceBusca, busca)) : mesasPainel),
    [mesasPainel, busca],
  );

  const deliveries = useMemo(() => {
    return orders
      .filter((o) => ehPedidoExterno(o) && o.paymentStatus !== "paid" && o.status !== "cancelled")
      .map((o) => ({
        ...o,
        customer: nomeClienteDe(o, clientes) || o.customer || "Cliente",
        total: resumoDosPedidos([o], taxaPct).total,
      }))
      .sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
  }, [orders, taxaPct, clientes]);

  const deliveriesFiltrados = useMemo(() => {
    if (!busca.trim()) return deliveries;
    return deliveries.filter((p) => combinaBusca(textoBuscaConta({ mesa: p.table, cliente: p.customer, telefone: p.clienteTelefone, comandas: [p.command], total: p.total }, [p]), busca));
  }, [deliveries, busca]);

  const pagosHoje = useMemo(() => {
    const hoje = new Date();
    return orders.filter((o) => {
      if (o.paymentStatus !== "paid" || o.status === "cancelled") return false;
      const ref = o.updatedAtISO || o.createdAtISO;
      if (!ref) return true;
      return new Date(ref).toDateString() === hoje.toDateString();
    });
  }, [orders]);

  // Como no fechamento: retirada e entrega externas não somam taxa de serviço.
  const faturamentoDia = pagosHoje.reduce((s, o) => s + resumoDosPedidos([o], taxaPct).total, 0);
  const ticketMedio = pagosHoje.length ? faturamentoDia / pagosHoje.length : 0;
  const statusCozinha = useMemo(() => resumoCozinha(orders), [orders]);
  const mesasDisponiveis = mesasPainel.filter((m) => m.status === "livre").length;
  const mesasOcupadas = new Set(contasAbertas.filter((c) => !c.externo).map((c) => c.mesa)).size;
  const pagamentoPendente = contasAbertas.filter((c) => c.solicitada || c.situacao === "pagamento").length;
  const pagamentoFinalizado = new Set(pagosHoje.filter((o) => !ehPedidoExterno(o)).map((o) => o.table)).size;

  const mesasOcupadasNums = useMemo(
    () => contasAbertas.filter((c) => !c.externo).map((c) => numeroMesaDe(c.mesa)).filter(Boolean),
    [contasAbertas],
  );

  function trocarCanal(novo) {
    setCanal(novo);
    if (novo !== "delivery") {
      setDeliveryMultiAtivo(false);
      setDeliveryIdsSel([]);
    }
  }

  /** Configurações do PDV (seção 10 da V3) — salva e aplica na hora. */
  function salvarConfigPdvNoAparelho(patch) {
    const novo = salvarConfigPdv(lojaInfo?.id, patch);
    setConfigPdv(novo);
  }

  function selecionarConta(conta, { manterCanal = false } = {}) {
    if (!conta) return;
    setSelecionadaKey(conta.key);
    setMesaLivreSel(null);
    setBufferEntrada("");
    if (!manterCanal) trocarCanal(conta.externo ? "delivery" : "mesa");
    setModal(null);
    setPainelMobile("conta");
  }

  function selecionarMesaPainel(m) {
    if (m.conta && m.status !== "livre") {
      selecionarConta(m.conta);
      return;
    }
    // Mesa disponível — a coluna esquerda mostra a ficha da mesa livre.
    setSelecionadaKey(null);
    setBufferEntrada("");
    setMesaLivreSel({
      key: m.key,
      label: m.label || m.key,
      numero: m.numero,
      nome: m.nome,
      capacidade: m.capacidade,
      localizacao: m.localizacao,
    });
    setPainelMobile("conta");
  }

  function selecionarCardCanal(item) {
    if (!item?.contaKey && !item?.orderId && !item?.comanda) return;
    const conta = contasAbertas.find((c) =>
      c.key === item.contaKey
      || (item.comanda && c.comandas.includes(item.comanda))
      || (item.orderId && c.pedidosIds?.includes(item.orderId)),
    );
    if (conta) selecionarConta(conta, { manterCanal: true });
  }

  // Cards Cliente — só identificados (nome ou telefone) com conta em aberto
  const cardsCliente = useMemo(() => {
    const mapa = {};
    contasAbertas.forEach((c) => {
      const tel = String(c.telefone || "").replace(/\D/g, "");
      const nome = (c.cliente || "").trim();
      if (!tel && !nome) return;
      const key = tel || `nome:${nome.toLowerCase()}`;
      if (!mapa[key]) {
        mapa[key] = {
          key,
          contaKey: c.key,
          titulo: nome || "Cliente",
          subtitulo: c.externo ? "Delivery" : c.mesa,
          telefone: c.telefone || "",
          mesa: c.externo ? null : c.mesa,
          comanda: c.comandas?.[0],
          total: 0,
          aberturaISO: c.aberturaISO,
          vip: !!c.vip,
          // Etiqueta de pontos (seção 3.3 da V3: "pontos, conta do cliente/limite,
          // delivery, retirada" — pontos é o que o projeto já tem; conta do cliente/
          // limite de crédito não existe ainda, ver docs/dev/pdv-premium-v3-comparativo-e-plano.md).
          pontos: fidAtiva && tel ? (fidCaixa?.saldoPorTelefone?.[tel] ?? 0) : null,
          status: c.solicitada ? "pendente" : "ocupada",
          statusLabel: c.solicitada ? "Conta pedida" : "Em consumo",
          statusChip: c.solicitada ? "bg-[#FBEFC4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]",
          produtosResumo: "",
          orderIds: [],
        };
      }
      const row = mapa[key];
      row.total += c.total || 0;
      if (c.aberturaISO && (!row.aberturaISO || c.aberturaISO < row.aberturaISO)) row.aberturaISO = c.aberturaISO;
      row.orderIds.push(...(c.pedidosIds || []));
      if (c.vip) row.vip = true;
      if (c.solicitada) {
        row.status = "pendente";
        row.statusLabel = "Conta pedida";
        row.statusChip = "bg-[#FBEFC4] text-[#012E46]";
      }
    });
    return Object.values(mapa)
      .map((row) => {
        const pedidos = orders.filter((o) => row.orderIds.includes(o.id));
        const nomes = pedidos.flatMap((o) => (o.items || []).map((it) => `${it.quantity}x ${it.name}`));
        return { ...row, produtosResumo: nomes.slice(0, 4).join(" · ") };
      })
      .sort((a, b) => b.total - a.total);
  }, [contasAbertas, orders, fidAtiva, fidCaixa]);

  // Cards Comanda — uma por comanda em aberto
  const cardsComanda = useMemo(() => {
    return contasAbertas.flatMap((c) =>
      (c.comandas || []).map((cmd) => {
        const pedidos = orders.filter((o) => o.command === cmd && o.paymentStatus !== "paid" && o.status !== "cancelled");
        const nomes = pedidos.flatMap((o) => (o.items || []).map((it) => `${it.quantity}x ${it.name}`));
        return {
          key: `cmd-${cmd}`,
          contaKey: c.key,
          comanda: cmd,
          orderId: pedidos[0]?.id,
          titulo: cmd,
          subtitulo: c.cliente || (c.externo ? "Delivery" : c.mesa),
          telefone: c.telefone || "",
          mesa: c.externo ? null : c.mesa,
          total: resumoDosPedidos(pedidos, taxaPct).total,
          aberturaISO: c.aberturaISO,
          vip: !!c.vip,
          status: c.solicitada ? "pendente" : "ocupada",
          statusLabel: c.solicitada ? "Conta pedida" : "Aberta",
          statusChip: c.solicitada ? "bg-[#FBEFC4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]",
          produtosResumo: nomes.slice(0, 4).join(" · "),
        };
      }),
    ).sort((a, b) => b.total - a.total);
  }, [contasAbertas, orders, taxaPct]);

  // Cards Pedido — um por pedido aberto
  const cardsPedido = useMemo(() => {
    return orders
      .filter((o) => o.paymentStatus !== "paid" && o.status !== "cancelled")
      .map((o) => {
        const tot = resumoDosPedidos([o], taxaPct).total;
        const nomes = (o.items || []).map((it) => `${it.quantity}x ${it.name}`);
        const conta = contasAbertas.find((c) => c.comandas.includes(o.command) || c.pedidosIds?.includes(o.id));
        // Status vem em inglês do banco — o card sempre mostra o rótulo em PT-BR.
        const st = rotuloStatusPedido(o.status);
        const solicitado = o.paymentStatus === "requested";
        return {
          key: o.id,
          contaKey: conta?.key,
          orderId: o.id,
          comanda: o.command,
          titulo: o.id,
          subtitulo: nomeClienteDe(o, clientes) || o.customer || "Sem cliente",
          telefone: o.clienteTelefone || "",
          mesa: o.table,
          total: tot,
          aberturaISO: o.createdAtISO,
          vip: conta?.vip,
          status: solicitado ? "pendente" : "ocupada",
          statusLabel: solicitado ? "Conta pedida" : st.label,
          statusChip: solicitado ? "bg-[#FBEFC4] text-[#012E46]" : st.chip,
          produtosResumo: nomes.slice(0, 4).join(" · "),
        };
      })
      .sort((a, b) => new Date(a.aberturaISO || 0) - new Date(b.aberturaISO || 0));
  }, [orders, taxaPct, contasAbertas, clientes]);

  const resumoComandasPainel = useMemo(() => resumoComandas(cardsComanda), [cardsComanda]);

  // Aba "Em aberto": toda conta em aberto (qualquer origem), já ordenada da mais
  // antiga pra mais nova (mesmo critério de contasAbertas); busca + filtro rápido.
  const contasAbertasFiltradas = useMemo(() => {
    const base = busca.trim() ? contasAbertas.filter((c) => combinaBusca(c.indiceBusca, busca)) : contasAbertas;
    return filtroAberto === "aguardando" ? base.filter((c) => c.solicitada) : base;
  }, [contasAbertas, busca, filtroAberto]);

  /** Busca global vale para os cards de Cliente/Comanda/Pedido também. */
  const filtrarCards = (lista) => {
    if (!busca.trim()) return lista;
    return lista.filter((c) => combinaBusca(
      normalizarBusca([c.titulo, c.subtitulo, c.telefone, c.mesa, c.comanda, c.produtosResumo, c.statusLabel, formatCurrency(c.total)].filter(Boolean).join(" ")),
      busca,
    ));
  };

  function selecionarDelivery(p) {
    if (deliveryMultiAtivo) {
      setDeliveryIdsSel((cur) => {
        const tem = cur.includes(p.id);
        return tem ? cur.filter((id) => id !== p.id) : [...cur, p.id];
      });
      setSelecionadaKey(null);
      setMesaLivreSel(null);
      setBufferEntrada("");
      setPainelMobile("conta");
      return;
    }
    const conta = contasAbertas.find((c) => c.comandas.includes(p.command) || c.pedidosIds?.includes(p.id));
    if (conta) selecionarConta(conta);
  }

  function toggleDeliveryMulti(ativo) {
    if (ativo) {
      const atual = contaSelSimples?.externo
        ? orders.find((o) =>
          contaSelSimples.pedidosIds?.includes(o.id)
          || contaSelSimples.comandas?.includes(o.command),
        )
        : null;
      const seedId = atual && ehPedidoExterno(atual) ? atual.id : null;
      setDeliveryMultiAtivo(true);
      setDeliveryIdsSel(seedId ? [seedId] : []);
      setSelecionadaKey(null);
      setMesaLivreSel(null);
      setBufferEntrada("");
      return;
    }
    const primeiroId = deliveryIdsEfetivos[0];
    setDeliveryMultiAtivo(false);
    setDeliveryIdsSel([]);
    if (primeiroId) {
      const p = orders.find((o) => o.id === primeiroId);
      if (p) {
        const conta = contasAbertas.find((c) => c.comandas.includes(p.command) || c.pedidosIds?.includes(p.id));
        if (conta) selecionarConta(conta, { manterCanal: true });
      }
    }
  }

  /**
   * Trocar a forma zera o valor — exceto Pontos, que já lança o saldo
   * disponível em reais (teto do resgate) para o caixa só confirmar com OK.
   */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.2 — Fechamento: escolha da forma, teclado numérico e registro
  // de cada pagamento parcial até o restante chegar a zero.
  // ───────────────────────────────────────────────────────────────────────
  function selecionarForma(forma) {
    setFormaSelecionada(forma);
    setPainelMobile("pagamento");
    if (forma?.pontos) {
      const teto = Math.min(restanteSel, Math.max(0, pontosDisponiveisReais));
      setBufferEntrada(teto > 0 ? String(Math.round(teto * 100)) : "");
      return;
    }
    setBufferEntrada("");
  }

  /** Teto do valor digitável na forma atual (pontos limitam ao saldo). */
  function tetoDaForma() {
    if (formaEhPontos) return Math.min(restanteSel, pontosDisponiveisReais);
    return restanteSel;
  }

  /** Busca por Enter — leva direto para a primeira conta que casa com o termo. */
  function executarBusca() {
    const q = busca.trim();
    if (!q) return;
    const alvo = contasAbertas.find((c) => combinaBusca(c.indiceBusca, q));
    if (alvo) {
      selecionarConta(alvo);
      return;
    }
    const mesaLivre = mesasFiltradas.find((m) => m.status === "livre");
    if (mesaLivre) selecionarMesaPainel(mesaLivre);
  }

  /**
   * Teto do que pode ser digitado: nunca acima do que falta receber.
   * Só o dinheiro escapa da trava — é dele que sai o troco.
   */
  function tecladoDigito(d) {
    if (!/^\d+$/.test(d)) return;
    const teto = tetoDaForma();
    setBufferEntrada((cur) => {
      const next = `${cur}${d}`.replace(/^0+(?=\d)/, "").slice(0, 9);
      const valor = Number(next || 0) / 100;
      // Dinheiro é a única forma que pode passar do restante (troco).
      if ((!trocoLiberado || formaEhPontos) && teto > 0 && valor > teto + 0.001) {
        return String(Math.round(teto * 100));
      }
      return next;
    });
  }
  function tecladoApagar() {
    setBufferEntrada((cur) => cur.slice(0, -1));
  }
  function tecladoLimpar() {
    setBufferEntrada("");
  }
  /** Atalho para quando o cliente paga tudo de uma vez só. */
  function lancarValorTotal() {
    const teto = tetoDaForma();
    if (!(teto > 0)) return;
    setBufferEntrada(String(Math.round(teto * 100)));
  }

  /** OK do teclado — registra a forma atual como uma parcela recebida. */
  function registrarPagamentoParcial() {
    if (!contaSel) {
      notify("error", "Selecione uma conta para registrar o pagamento.");
      return;
    }
    if (!formaAtual) {
      notify("error", "Escolha a forma de pagamento.");
      return;
    }
    if (restanteSel <= 0.001) {
      notify("error", "Conta já quitada. Feche a conta para concluir.");
      return;
    }
    const valor = Number(bufferEntrada || 0) / 100;
    if (!(valor > 0)) {
      notify("error", "Digite o valor a receber ou use o botão Valor total.");
      return;
    }
    if (formaEhPontos && valor > pontosDisponiveisReais + 0.001) {
      notify("error", `Saldo em pontos cobre até ${formatCurrency(pontosDisponiveisReais)}.`);
      return;
    }
    const aplicado = (trocoLiberado && !formaEhPontos) ? valor : Math.min(valor, tetoDaForma());
    const ptsUsados = formaEhPontos ? Math.round(aplicado * pontosPorReal) : 0;
    const parcela = {
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      forma: formaAtual.nome,
      formaId: formaAtual.pontos ? null : (formaAtual.id ?? null),
      pontos: !!formaAtual.pontos,
      valor: aplicado,
      pontosQtd: ptsUsados || undefined,
    };
    setPagamentosPorConta((cur) => ({ ...cur, [contaSel.key]: [...(cur[contaSel.key] || []), parcela] }));
    // Valor sempre volta a zero: a próxima parcela é digitada do começo.
    setBufferEntrada("");
    const novoRestante = Math.max(0, restanteSel - aplicado);
    if (formaEhPontos) {
      auditar("pagamento_pontos", "comanda", null, {
        mesa: contaSel.mesa,
        valor: aplicado,
        pontos: ptsUsados,
        telefone: telefoneConta,
      });
      notify("success", novoRestante > 0
        ? `Pontos · ${formatCurrency(aplicado)} (${ptsUsados} pts). Falta ${formatCurrency(novoRestante)}.`
        : `Pontos · ${formatCurrency(aplicado)} (${ptsUsados} pts). Conta quitada — pontos serão baixados no fechamento.`);
      return;
    }
    notify("success", novoRestante > 0
      ? `${formaAtual.nome} · ${formatCurrency(aplicado)} recebido. Falta ${formatCurrency(novoRestante)}.`
      : `${formaAtual.nome} · ${formatCurrency(aplicado)} recebido. Conta quitada.`);
  }

  /** Canal da conta selecionada — usado na validação do cupom (interno × externo). */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.4 — Cupom de desconto (validação, aplicação e remoção).
  // ───────────────────────────────────────────────────────────────────────
  function canalDaConta(conta = contaSel) {
    return conta?.externo ? "externo" : "interno";
  }

  /** Cupom: valida no banco (canal, vigência, horário, mínimo e quantidade). */
  async function aplicarCupom(codigo, aoAplicar) {
    if (!contaSel) return;
    const cod = String(codigo || "").trim().toUpperCase();
    if (!cod) {
      setCupomStatusUi({ status: "vazio" });
      return;
    }
    setCupomProcessando(true);
    setCupomStatusUi({ status: "validando" });
    try {
      const r = await validarCupom({
        codigo: cod,
        valorConta: totalCobrar > 0 ? totalCobrar : totalSel,
        canal: canalDaConta(),
      });
      if (!r?.ok) {
        setCupomStatusUi({
          status: r?.status || "nao_encontrado",
          motivo: r?.motivo,
          minimoCompra: r?.minimoCompra,
        });
        notify("error", r?.motivo || "Cupom inválido.");
        return;
      }
      setCupomPorConta((cur) => ({
        ...cur,
        [contaSel.key]: {
          id: r.id,
          codigo: String(r.codigo || cod).toUpperCase(),
          desconto: Number(r.desconto) || 0,
          restantes: r.restantes ?? null,
        },
      }));
      setCupomStatusUi({
        status: "valido",
        desconto: Number(r.desconto) || 0,
        restantes: r.restantes ?? null,
      });
      setBufferEntrada("");
      aoAplicar?.();
      const restTxt = r.restantes != null ? ` · ${r.restantes} restante(s)` : "";
      notify("success", `Cupom válido · −${formatCurrency(r.desconto)}${restTxt}`);
    } finally {
      setCupomProcessando(false);
    }
  }

  /** Pré-valida enquanto digita (canal/prazo/horário/quantidade) sem aplicar o desconto. */
  async function prevalidarCupomDigitado(codigo) {
    const cod = String(codigo || "").trim().toUpperCase();
    if (!cod) {
      setCupomStatusUi({ status: "vazio" });
      return;
    }
    if (cod.length < 3) {
      setCupomStatusUi({ status: "digitando" });
      return;
    }
    setCupomStatusUi({ status: "validando" });
    const r = await validarCupom({
      codigo: cod,
      valorConta: totalCobrar > 0 ? totalCobrar : totalSel,
      canal: canalDaConta(),
    });
    if (!r?.ok) {
      setCupomStatusUi({
        status: r?.status || "nao_encontrado",
        motivo: r?.motivo,
        minimoCompra: r?.minimoCompra,
      });
      return;
    }
    setCupomStatusUi({
      status: "valido",
      desconto: Number(r.desconto) || 0,
      restantes: r.restantes ?? null,
    });
  }

  function removerCupom() {
    if (!contaSel) return;
    setCupomPorConta((cur) => {
      const next = { ...cur };
      delete next[contaSel.key];
      return next;
    });
    setCupomStatusUi({ status: "vazio" });
    setBufferEntrada("");
  }

  const cupomLegenda = cupomSel
    ? legendaCupom("valido", { desconto: descontoCupom, restantes: cupomSel?.restantes })
    : legendaCupom(cupomStatusUi.status, cupomStatusUi);

  /** Identificação do cliente no pagamento — habilita acúmulo e resgate. */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3 (aba Clientes) — Identificar cliente na conta.
  // ───────────────────────────────────────────────────────────────────────
  async function identificarCliente({ nome, telefone, jaCadastrado }) {
    if (!contaSel) return;
    setAcaoProcessando(true);
    try {
      await atualizarClientePedidos(pedidosSel.map((o) => o.id), { customer: nome, clienteTelefone: telefone });
      setModal(null);
      setAvisoCliente({
        texto: jaCadastrado ? `Cliente identificado · ${nome}` : `Cliente cadastrado com sucesso · ${nome}`,
        tom: "text-[#1F7A3D]",
      });
      notify("success", jaCadastrado ? "Cliente identificado." : "Cliente cadastrado com sucesso.");
    } finally {
      setAcaoProcessando(false);
    }
  }

  /**
   * Estorna um pagamento já lançado nesta visita ao caixa (seção 6/7 da V3:
   * Ctrl+E, sempre com PIN de supervisor — ver pedirEstornoPagamento). Grava
   * auditoria com quem autorizou, a forma e o valor estornado.
   */
  function removerPagamentoParcial(id, autorizadoPor = null) {
    if (!contaSel) return;
    const pagamento = pagamentosSel.find((p) => p.id === id);
    setPagamentosPorConta((cur) => ({
      ...cur,
      [contaSel.key]: (cur[contaSel.key] || []).filter((p) => p.id !== id),
    }));
    setBufferEntrada("");
    if (pagamento) {
      auditar("estornar_pagamento", "pedido", contaSel.pedidosIds?.[0] ?? null, {
        mesa: contaSel.mesa,
        forma: pagamento.forma,
        valor: pagamento.valor,
        ...(autorizadoPor ? { autorizadoPor: autorizadoPor.nome, autorizadoPorId: autorizadoPor.id } : {}),
      });
    }
  }

  /** Abre a autorização de supervisor para estornar um pagamento (botão "x" ou Ctrl+E). */
  function pedirEstornoPagamento(id) {
    if (!id) return;
    setAutorizacaoErro("");
    setAutorizacaoPendente({ tipo: "estornoPagamento", pagamentoId: id });
  }

  const passo = contaSel && passoState.key === contaSel.key ? passoState.passo : 0;
  const setPasso = (n) => setPassoState({ key: contaSel?.key ?? null, passo: n });

  // F5 / função 50: com o total coberto leva ao passo Fechar; já no passo Fechar, fecha a conta (emite e imprime a NFC-e).
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.2 — Fechamento da venda: habilita Finalizar/F12, decide entre
  // abrir o pagamento, avançar para Fechar, ou concluir e emitir a nota.
  // ───────────────────────────────────────────────────────────────────────
  function acionarFechar() {
    if (processandoRef.current) return;
    if (!contaSel) {
      notify("error", "Selecione uma conta para fechar.");
      return;
    }
    if (!podeFechar) {
      notify("error", `Ainda faltam ${formatCurrency(restanteSel)}. Registre o recebimento no teclado (OK).`);
      setPasso(1);
      return;
    }
    if (passo !== 2) { setPasso(2); return; }
    confirmarEFinalizar();
  }
  // Vínculo fiscal dos produtos lido AGORA do banco (não o que está em memória desde o login): pode
  // ter sido cadastrado DEPOIS da carga inicial — sem reler agora, a emissão recusa a venda por
  // "pendência fiscal" num produto que já tem NCM, só porque esta aba ainda não recebeu a atualização
  // (realtime/poll de produtos não cobre a aba admin). Mesmo padrão já usado aqui para o emitente/
  // config fiscal "velhos" (linhas abaixo). Nunca lança: sem conexão, mantém o `products` em memória.
  async function produtosFrescosParaEmissao() {
    if (!supabase?.rpc || lojaInfo?.id == null) return products;
    const vinculos = await buscarVinculosFiscaisDosProdutos(supabase, lojaInfo.id);
    if (!vinculos.length) return products;
    const porId = new Map(vinculos.map((v) => [String(v.id), v]));
    return products.map((p) => { const v = porId.get(String(p.id)); return v ? { ...p, ...v } : p; });
  }
  // Regras fiscais da loja lidas AGORA do banco — mesmo motivo acima, mas para o catálogo de
  // regras (ctxFiscal.lojaFiscalRegras): ele só chega por assinatura realtime desde o login, e se
  // ela cair em silêncio numa aba aberta há muito tempo, a emissão recusa a venda por "Sem
  // configuração fiscal" com a regra intacta e correta no banco. Nunca lança: sem conexão ou lista
  // vazia, mantém o `ctxFiscal` em memória.
  async function ctxFiscalFrescoParaEmissao() {
    if (!supabase?.from || lojaInfo?.id == null) return ctxFiscal;
    const regras = await buscarLojaFiscalRegrasFrescas(supabase, lojaInfo.id);
    if (!regras || !regras.length) return ctxFiscal;
    return { ...ctxFiscal, lojaFiscalRegras: regras };
  }
  // Venda paga que ficou sem nota: emite de novo com os mesmos dados. A chave de idempotência vem dos pedidos: nunca duplica.
  async function emitirVendaSemNota(v) {
    if (reemitindoSemNota) return;
    setReemitindoSemNota(v.codigo);
    try {
      let emitente = emitenteFiscal;
      if (supabase && lojaInfo?.id != null && !(emitente && emitente.nfceHabilitada === true)) {
        try { const e = await buscarEmitenteFiscal(supabase, lojaInfo.id); if (e) emitente = e; } catch { /* segue com o que tem */ }
      }
      const produtosFrescos = await produtosFrescosParaEmissao();
      const ctxFiscalFresco = await ctxFiscalFrescoParaEmissao();
      const n = await comPrazo(emitirNotaDaVenda({
        supabase, emitente, pedidos: v.pedidos, produtos: produtosFrescos, composicao: v.composicao, pagamento: v.pagamento, formas: formasPagamento,
        config: configFiscalVenda, ctxFiscal: ctxFiscalFresco, modelo: v.modelo, cpf: v.cpf, destinatario: v.destinatario, entrega: v.entrega, entregaOpcoes: v.entregaOpcoes,
      }), 90000, () => ({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A emissão demorou demais. Tente de novo." }));
      if (n.documentoId || ["autorizada", "contingencia"].includes(n.estado)) {
        removerVendaPendente(lojaInfo?.id, v.codigo);
        if (["autorizada", "contingencia"].includes(n.estado)) { setUltimaNota({ documentoId: n.documentoId, numero: n.numero ?? null }); notify("success", `${n.titulo}. Confira em Notas emitidas.`); }
        else notify("error", `${n.titulo}${n.detalhe ? `: ${n.detalhe}` : ""}. A nota está em Notas emitidas.`);
      } else {
        marcarVendaPendente(lojaInfo?.id, v.codigo, n.estado === "pendente" ? "pendente" : "erro", [n.titulo, n.detalhe].filter(Boolean).join(": "));
        notify("error", [n.titulo, n.detalhe].filter(Boolean).join(": "));
      }
      auditar("nota_fiscal_venda_reemitida", "comanda", null, { codigo: v.codigo, estado: n.estado, numero: n.numero ?? null });
    } catch {
      notify("error", "Não foi possível emitir agora. Tente de novo.");
    } finally {
      setReemitindoSemNota("");
      setVendasSemNotaVersao((x) => x + 1);
    }
  }
  function dispensarVendaSemNota(v) {
    if (typeof window !== "undefined" && !window.confirm("Dispensar este aviso? A venda continua paga, mas ficará SEM nota fiscal.")) return;
    removerVendaPendente(lojaInfo?.id, v.codigo);
    setVendasSemNotaVersao((x) => x + 1);
  }

  async function confirmarEFinalizar() {
    if (processandoRef.current || !contaSel) return;
    const valorPago = recebidoEfetivo;
    if (!(valorPago > 0) || valorPago + 0.001 < totalCobrar) {
      notify("error", "Valor inválido para fechamento. Registre recebimentos que cubram o total.");
      return;
    }
    // Limites da empresa: a conta pode ter mudado depois que o desconto ou o acréscimo foi lançado.
    if (emCentavos(descontoManualSel) > emCentavos(limiteDescontoSel)) {
      notify("error", `Desconto acima do limite da empresa. Máximo nesta conta: ${formatCurrency(limiteDescontoSel)}.`);
      return;
    }
    if (emCentavos(acrescimoSel) > emCentavos(limiteAcrescimoSel)) {
      notify("error", `Acréscimo acima do limite da empresa. Máximo nesta conta: ${formatCurrency(limiteAcrescimoSel)}.`);
      return;
    }
    if ((descontoManualSel > 0 || acrescimoSel > 0) && motivoAjusteSel.trim().length < 3) {
      notify("error", "Informe o motivo do desconto ou do acréscimo.");
      setAjusteModal(descontoManualSel > 0 ? "desconto" : "acrescimo");
      return;
    }
    if (emCentavos(totalCobrar) < 1) {
      notify("error", "A venda não pode ficar zerada. Reduza o desconto ou remova o cupom.");
      return;
    }
    // E8: confere o CPF/CNPJ (e a NF-e) antes de fechar; corrigir ou apagar o campo libera.
    const notaCx = nfceNaLoja || nfeNaLoja ? dadosDaNotaNoCaixa(notaCaixa, { nfceDisponivel: nfceNaLoja, nfeDisponivel: nfeNaLoja, entregaDisponivel: entregaNaLoja, ufEmitente: emitenteFiscal?.uf }) : { ok: true, modelo: 65, cpf: "", destinatario: null };
    if (!notaCx.ok) {
      notify("error", notaCx.erro);
      return;
    }
    processandoRef.current = true;
    setProcessando(true);
    // NFC-e/NF-e não abrem mais a impressão sozinhas: o modal de emissão pergunta ao operador se
    // quer visualizar o DANFE/cupom (onVisualizarNota) ou só deixar salvo em Notas Emitidas.
    // Venda Balcão continua igual — a janela precisa abrir AGORA (no clique), senão o navegador
    // bloqueia o pop-up depois do "await" da baixa do pagamento.
    const vaiAutoImprimirBalcao = notaCx.balcao === true && impressorasVendaBalcao.length > 0;
    const janelasBalcao = vaiAutoImprimirBalcao ? impressorasVendaBalcao.map(() => abrirJanelaDeImpressao()) : [];
    if (vaiAutoImprimirBalcao && !janelasBalcao.some(Boolean)) notify("error", "Permita pop-ups para o cupom da Venda Balcão imprimir sozinho. Use o botão Imprimir comprovante ao final.");
    let janelaBalcaoEmUso = false;
    // NFC-e/NF-e com impressora marcada: a(s) janela(s) precisa(m) abrir JÁ NO CLIQUE (a SEFAZ
    // demora alguns segundos — abrir depois desse "await" seria bloqueada pelo navegador). Só
    // fica de fato em uso (e só então dispara a impressão sozinha) se a venda realmente for emitir
    // nota (ver `emiteNota` mais abaixo); senão é fechada sem nunca ter sido escrita.
    const ehNfeAntecipado = notaCx.modelo === 55;
    const impressorasAlvoNota = notaCx.balcao !== true ? (ehNfeAntecipado ? impressorasNfe : impressorasNfce) : [];
    const vaiAutoImprimirNota = impressorasAlvoNota.length > 0;
    const janelasNotaFiscalAuto = vaiAutoImprimirNota ? impressorasAlvoNota.map(() => abrirJanelaDeImpressao()) : [];
    if (vaiAutoImprimirNota && !janelasNotaFiscalAuto.some(Boolean)) notify("error", "Permita pop-ups para a nota fiscal imprimir sozinha. Use \"Imprimir nota fiscal\" ao final.");
    let janelaNotaFiscalAutoEmUso = false;
    const contaKey = contaSel.key;
    const mesaFechada = contaSel.mesa;
    try {
      // Cada parcela vai como uma linha de detalhe — é assim que tab_pagamentos,
      // o movimento de caixa e o relatório por forma conseguem separar o split.
      const detalhes = pagamentosSel.map((p) => ({ forma: p.forma, valor: p.valor }));
      const info = {
        mesa: mesaFechada,
        total: totalCobrar,
        troco: trocoSel,
        detalhes,
        comandas: [...contaSel.comandas],
        taxaServico: taxaValorSel,
        acrescimo: acrescimoSel,
        descontoManual: descontoManualSel,
        ...(descontoCupom > 0 ? { desconto: descontoCupom, cupom: cupomSel?.codigo } : {}),
        // O servidor refaz a conta com estes dados e só então grava (migration 218).
        fechamento: {
          pedidoIds: pedidosSel.map((o) => o.id),
          // taxaRemovida tem de bater com o que foi mostrado/cobrado do cliente (linha 378: manual OU mesa
          // isenta por si só, como Externo · Retirada/Entrega) — nunca só o toggle manual, senão o servidor
          // cobra a taxa de novo numa conta que não cobrou dela e a baixa é recusada (valor_recebido_insuficiente).
          desconto: descontoManualSel, acrescimo: acrescimoSel, taxaRemovida,
          motivo: motivoAjusteSel.trim() || null, cupomCodigo: cupomSel?.codigo || null, canal: canalDaConta(contaSel),
        },
        // Banco sem a 218: o cupom é consumido pelo caminho anterior, no fechamento.
        ...(cupomSel?.id ? {
          cupomPendente: {
            cupomId: cupomSel.id, valorConta: totalSel, valorDesconto: descontoCupom, mesa: mesaFechada,
            comandas: [...contaSel.comandas], clienteTelefone: contaSel.telefone || null, canal: canalDaConta(contaSel),
          },
        } : {}),
        // Composição completa da conta (aditivo) — base do rascunho da nota
        // fiscal (src/lib/fiscal/vendaFiscal.js). Não muda o que é cobrado.
        composicao: composicaoDaConta({
          subtotal: subtotalSel, taxaServico: taxaValorSel, acrescimo: acrescimoSel,
          descontoManual: descontoManualSel, descontoCupom,
        }),
      };
      const baixa = await baixarComandas(contaSel.comandas, info);
      if (baixa?.recusado) { fecharJanelasDeImpressao(janelasNotaFiscalAuto); return; } // nada foi gravado: a conta e os recebimentos continuam na tela
      auditar("finalizar_pagamento", "comanda", null, {
        mesa: info.mesa,
        comandas: contaSel.comandas,
        total: totalCobrar,
        formas: detalhes.map((d) => d.forma),
        ...(descontoCupom > 0 ? { cupom: cupomSel?.codigo, descontoCupom } : {}),
        ...(descontoManualSel > 0 ? { descontoManual: descontoManualSel } : {}),
        ...(acrescimoSel > 0 ? { acrescimo: acrescimoSel } : {}),
        ...(motivoAjusteSel.trim() ? { motivo: motivoAjusteSel.trim() } : {}),
        ...(taxaRemovida ? { taxaRemovida: true } : {}),
      });
      const codigoPagamento = `PAG-${Date.now().toString().slice(-8)}`;
      // E8: NFC-e da venda em segundo plano — nunca trava nem desfaz a venda.
      // Venda que não foi gravada no banco (baixa com erro) não gera nota fiscal: a nota só sai de venda registrada.
      // O cadastro fiscal em memória pode estar velho (a emissão foi ligada depois de abrir o caixa): se ele diz que a loja
      // não emite, relê do banco na hora da venda antes de decidir. É a leitura do banco que vale.
      const ehNfe = notaCx.modelo === 55;
      let emitenteVenda = emitenteFiscal;
      let configVenda = configFiscalVenda;
      const ambienteDe = (e) => (ehNfe ? ambienteNfeDaLoja(e) : ambienteNfceDaLoja(e));
      const balcao = notaCx.balcao === true; // o caixa escolheu Venda Balcão: nada de nota agora
      if (!balcao && EMISSAO_FISCAL_PDV_ATIVA && supabase && lojaInfo?.id != null && !ambienteDe(emitenteFiscal)) {
        try {
          const [e, c] = await Promise.all([buscarEmitenteFiscal(supabase, lojaInfo.id), buscarConfigFiscalVenda(supabase, lojaInfo.id)]);
          if (e) { emitenteVenda = e; configVenda = configVendaParaSelo(c); } // pagamentos mapeados depois de abrir o caixa também valem
        } catch { /* segue com o que tem */ }
      }
      // Produtos frescos do banco antes de montar a nota (ver comentário em produtosFrescosParaEmissao):
      // evita recusar a venda por "pendência fiscal" num produto que já tem NCM, mas cujo vínculo
      // chegou nesta aba depois da carga inicial.
      const produtosVenda = !balcao && EMISSAO_FISCAL_PDV_ATIVA ? await produtosFrescosParaEmissao() : products;
      // Regras fiscais frescas (ver comentário em ctxFiscalFrescoParaEmissao): evita recusar a
      // venda por "Sem configuração fiscal" com a regra existindo e correta no banco.
      const ctxFiscalVenda = !balcao && EMISSAO_FISCAL_PDV_ATIVA ? await ctxFiscalFrescoParaEmissao() : ctxFiscal;
      // A nota sai sempre que o PAGAMENTO foi gravado (os pedidos constam como pagos): falha só em estoque/histórico/caixa não pode impedir a NFC-e.
      // Pagamento recusado (sem retorno) ou não gravado: nada de nota (nenhum número é reservado).
      const vendaGravada = !!baixa && typeof baixa === "object" && (!baixa.erro || baixa.pagamentoGravado === true);
      // Convênio: além da NFC-e/NF-e normal da venda (segue o fluxo abaixo como qualquer
      // outra forma), sempre imprime as 2 vias do comprovante de convênio — 1ª para o cliente
      // assinar, 2ª fica assinada com o estabelecimento — mesma regra já usada em
      // CentralDoCaixa.jsx (Operação Mobile), que faltava aqui no PDV principal.
      if (vendaGravada && detalhes.some((d) => formasConvenioNomes.has(String(d.forma || "").trim().toLowerCase()))) {
        const telCli = String(contaSel?.telefone || "").replace(/\D/g, "");
        const cliConv = telCli ? clientes.find((c) => String(c.telefone || "").replace(/\D/g, "") === telCli) : null;
        const empresaConv = cliConv?.empresaConvenioId != null ? empresasConvenio.find((e) => e.id === cliConv.empresaConvenioId) : null;
        imprimirComprovanteConvenio({
          lojaInfo, mesa: mesaFechada, cliente: contaSel.cliente || "", itens: pedidosSel.flatMap((o) => o.items || []),
          subtotal: subtotalSel, total: totalCobrar, taxaServico: taxaValorSel,
          documentoCliente: cliConv?.documento || "",
          empresaRazaoSocial: empresaConv?.razaoSocial || "",
          empresaCnpj: empresaConv?.documentoTipo === "cpf" ? empresaConv?.cpf : empresaConv?.cnpj,
        });
      }
      const emiteNota = !balcao && vendaGravada && EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteDe(emitenteVenda);
      // Não vai emitir (venda não gravou, emissão desligada etc.): a janela aberta no clique
      // nunca seria escrita — fecha agora, não deixa em branco.
      if (!emiteNota) fecharJanelasDeImpressao(janelasNotaFiscalAuto);
      // Emissão ligada no sistema mas esta venda não gerou nota: diz o motivo (antes ficava só o recibo antigo, em silêncio).
      const motivoSem = !balcao && !emiteNota && vendaGravada && EMISSAO_FISCAL_PDV_ATIVA && !!supabase ? motivoSemNota(emitenteVenda, { nfe: ehNfe }) : null;
      // Guarda o que foi cobrado (migration 208): a tela Venda Balcão emite a nota depois com estes valores, sem edição.
      if (vendaGravada && EMISSAO_FISCAL_PDV_ATIVA && supabase && lojaInfo?.id != null) {
        registrarVendaCaixa(supabase, {
          lojaId: lojaInfo.id, codigo: codigoPagamento, tipo: balcao ? "balcao" : ehNfe ? "nfe" : "nfce", mesa: mesaFechada,
          pedidos: pedidosSel, composicao: info.composicao, pagamento: { total: totalCobrar, troco: trocoSel, detalhes },
          // CPF/CNPJ, endereço de entrega etc digitados aqui no caixa — vai junto pra pré-preencher a
          // emissão manual em Venda Balcão (sem isso, o operador tinha que digitar tudo de novo).
          notaCaixa,
        }).then((r) => { if (!r.ok && balcao) notify("error", `A venda foi paga, mas não ficou guardada para emitir a nota depois: ${r.erro}`); });
      }
      const dadosSucesso = {
        ...info,
        notaFiscal: emiteNota ? { estado: "emitindo", titulo: "Emitindo nota fiscal…" }
          : balcao && vendaGravada ? { estado: "balcao", titulo: "Venda Balcão: sem nota fiscal", detalhe: "Para emitir depois, abra Fiscal › Venda Balcão." }
          : motivoSem ? { estado: "desligada", titulo: "Nota fiscal não emitida", detalhe: motivoSem } : null,
        subtotal: subtotalSel,
        taxa: taxaValorSel,
        acrescimo: acrescimoSel,
        descontoManual: descontoManualSel,
        pontosGanhos: pontosGanhar,
        codigo: codigoPagamento,
        alertasEstoque: baixa?.alertas || [],
        cliente: contaSel.cliente || "",
        telefone: contaSel.telefone || "",
        aberturaISO: contaSel.aberturaISO || null,
        externo: !!contaSel.externo,
        itens: pedidosSel.flatMap((o) => o.items || []),
        tipoEntrega: /entreg/i.test(contaSel.mesa || "") ? "entrega" : "retirada",
        // Comprovante de entrega: vale o endereço conferido pelo operador na nota; sem ele, o informado no pedido.
        endereco: enderecoEmLinha(notaCx.entrega ? notaCx.destinatario?.ender : enderecoDoPedido),
      };
      setSucesso(dadosSucesso);
      setProgressoDivisao((cur) => { if (!(contaSel.key in cur)) return cur; const { [contaSel.key]: _removido, ...resto } = cur; return resto; });
      // Venda Balcão com impressora marcada (Setor Impressoras): imprime o cupom do
      // cliente sozinho, sem esperar o clique em "Imprimir comprovante". Usa a janela
      // já aberta no clique (vaiAutoImprimirBalcao) — abrir uma nova aqui seria bloqueada.
      if (balcao && vendaGravada && janelasBalcao.some(Boolean)) {
        janelaBalcaoEmUso = true;
        imprimirComprovante(dadosSucesso, "simplificado", janelasBalcao, impressorasVendaBalcao.map((i) => i.destino));
      }
      // Venda Balcão (ou emissão desligada): não abre modal de SEFAZ — fecha um que tenha sobrado da venda anterior.
      if (!emiteNota) setEmissaoFiscalModal(null);
      if (emiteNota) {
        // A janela aberta no clique passa a ser responsabilidade do fluxo assíncrono abaixo
        // (imprime sozinha ou fecha em branco, quando a SEFAZ responder) — o `finally` desta
        // função não mexe mais nela a partir daqui.
        if (janelasNotaFiscalAuto.some(Boolean)) janelaNotaFiscalAutoEmUso = true;
        const atualizarNota = (n) => setSucesso((cur) => (cur && cur.codigo === codigoPagamento ? { ...cur, notaFiscal: n } : cur));
        // Modal de emissão (log da SEFAZ): só NF-e/NFC-e de verdade — Venda Balcão não fala com a SEFAZ.
        setEmissaoFiscalModal({ codigo: codigoPagamento, nfe: ehNfe, numero: null, passos: [], resultado: null });
        const atualizarPasso = (p) => setEmissaoFiscalModal((cur) => (cur && cur.codigo === codigoPagamento ? { ...cur, passos: upsertPasso(cur.passos, p) } : cur));
        const concluirModal = (n) => setEmissaoFiscalModal((cur) => (cur && cur.codigo === codigoPagamento ? { ...cur, numero: cur.numero ?? n.numero ?? null, resultado: n } : cur));
        const lojaIdFila = lojaInfo?.id ?? null;
        guardarVendaPendente(lojaIdFila, {
          codigo: codigoPagamento, total: totalCobrar, mesa: mesaFechada, pedidos: pedidosSel, composicao: info.composicao,
          pagamento: { total: totalCobrar, troco: trocoSel, detalhes }, cpf: notaCx.cpf, modelo: notaCx.modelo, destinatario: notaCx.destinatario, entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes,
        });
        setVendasSemNotaVersao((v) => v + 1);
        // A emissão nunca fica eternamente em "Emitindo…": passou do prazo, a venda segue na fila para emitir de novo (sem duplicar).
        comPrazo(emitirNotaDaVenda({
          supabase, emitente: emitenteVenda, pedidos: pedidosSel, produtos: produtosVenda, composicao: info.composicao,
          pagamento: { total: totalCobrar, troco: trocoSel, detalhes }, formas: formasPagamento,
          config: configVenda, ctxFiscal: ctxFiscalVenda, modelo: notaCx.modelo, cpf: notaCx.cpf, destinatario: notaCx.destinatario, entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes,
          onPasso: atualizarPasso,
        }), 90000, () => ({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A emissão demorou demais. A venda ficou em \"Venda sem nota fiscal\": use Emitir agora (não duplica a nota)." })).then((n) => {
          // A nota existe (ou o documento está reservado em Notas emitidas): sai da fila. Senão, a venda fica com o motivo.
          if (n.documentoId || ["autorizada", "contingencia", "fora"].includes(n.estado)) removerVendaPendente(lojaIdFila, codigoPagamento);
          else marcarVendaPendente(lojaIdFila, codigoPagamento, n.estado === "pendente" ? "pendente" : "erro", [n.titulo, n.detalhe].filter(Boolean).join(": "));
          setVendasSemNotaVersao((v) => v + 1);
          atualizarNota(n);
          concluirModal(n);
          if (n.documentoId && ["autorizada", "contingencia"].includes(n.estado)) setUltimaNota({ documentoId: n.documentoId, numero: n.numero ?? null });
          auditar("nota_fiscal_venda", "comanda", null, { mesa: mesaFechada, estado: n.estado, numero: n.numero ?? null });
          // Autorizada/contingência: com impressora marcada em Setor Impressoras, sai sozinha na
          // janela já aberta no clique — sem esperar o clique em "Sim, visualizar" do modal.
          if (janelasNotaFiscalAuto.some(Boolean)) {
            if (n.documentoId && ["autorizada", "contingencia"].includes(n.estado)) {
              imprimirDanfe({
                documentoId: n.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo), janelas: janelasNotaFiscalAuto,
                impressorasQz: impressorasAlvoNota.map((i) => i.destino),
                extras: extrasDoCupomFiscal(), segundaViaNaoFiscal: { cliente: { nome: dadosSucesso.cliente || "", telefone: dadosSucesso.telefone || "" } },
              }).then((r) => { if (!r.ok) notify("error", r.erro); else auditar("imprimir_nota_fiscal_auto", "comanda", null, { numero: n.numero ?? null }); });
            } else {
              fecharJanelasDeImpressao(janelasNotaFiscalAuto); // recusada/pendente: não deixa a janela em branco
            }
          }
        }).catch(() => {
          marcarVendaPendente(lojaIdFila, codigoPagamento, "erro", "Falha ao emitir a nota.");
          setVendasSemNotaVersao((v) => v + 1);
          const n = { estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A venda ficou em \"Venda sem nota fiscal\": use Emitir agora." };
          atualizarNota(n);
          concluirModal(n);
          fecharJanelasDeImpressao(janelasNotaFiscalAuto);
        });
      }
      setNotaCaixa(NOTA_VAZIA);
      setBufferEntrada("");
      setFormaSelecionada(null);
      setAvisoCliente(null);
      setPagamentosPorConta((cur) => {
        const next = { ...cur };
        delete next[contaKey];
        return next;
      });
      setCupomPorConta((cur) => {
        const next = { ...cur };
        delete next[contaKey];
        return next;
      });
      // Limpa legenda/campo do cupom na tela após o pagamento (não deixa “fantasma”).
      setCupomStatusUi({ status: "vazio" });
      setAjustePorConta((cur) => {
        const next = { ...cur };
        delete next[contaKey];
        return next;
      });
      setBloqueioProdutos((cur) => {
        const next = { ...cur };
        delete next[contaKey];
        return next;
      });
      setSelecionadaKey(null);
      setDeliveryIdsSel([]);
      // Mesa liberada na hora: a coluna esquerda já mostra a ficha "Disponível".
      const numero = numeroMesaDe(mesaFechada);
      if (numero) {
        const cad = mesasPainel.find((m) => m.numero === numero);
        setMesaLivreSel({
          key: rotuloMesa(numero),
          label: rotuloMesa(numero),
          numero,
          nome: cad?.nome || "",
          capacidade: cad?.capacidade || null,
          localizacao: cad?.localizacao || "",
        });
      }
    } catch (err) {
      // baixarComandas agora propaga falha terminal do checkout (Operation Registry
      // esgotou seu contrato) — sem este catch, o pagamento falhava em silêncio e o
      // botão só reabilitava, sem avisar o operador do caixa.
      notify("error", "Não foi possível finalizar o pagamento: " + (err?.message || "tente novamente."));
    } finally {
      if (!janelaBalcaoEmUso) fecharJanelasDeImpressao(janelasBalcao); // venda recusada/sem gravar: não deixa a(s) janela(s) do cupom em branco
      if (!janelaNotaFiscalAutoEmUso) fecharJanelasDeImpressao(janelasNotaFiscalAuto); // idem, pro cupom/DANFE da NFC-e/NF-e
      processandoRef.current = false;
      setProcessando(false);
    }
  }

  /** Contexto compartilhado dos cupons térmicos 80mm da conta selecionada. */
  function ctxCupomConta(extras = {}) {
    const mesaCad = mesas.find((m) => numeroMesaDe(contaSel?.mesa) === m.numero);
    const formasNomes = formasAtivas.map((f) => f.nome).filter(Boolean).join(" · ")
      || "PIX · Dinheiro · Débito · Crédito";
    return montarCtxConta({
      lojaInfo,
      conta: contaSel,
      pedidos: pedidosSel,
      products,
      categories,
      setores,
      currentUser,
      caixaAberto,
      pessoas: mesaCad?.capacidade || extras.pessoas || 0,
      observacaoGeral: contaSel ? lerObsInterna(lojaInfo?.id, contaSel.mesa) : "",
      financeiros: {
        subtotal: subtotalSel,
        desconto: descontoCupom + descontoManualSel,
        descontoProvisorio: descontoCupom + descontoManualSel,
        acrescimo: acrescimoSel,
        taxaServico: taxaValorSel,
        taxaEstimada: taxaValorSel,
        taxaEntrega: 0,
        total: totalCobrar > 0 ? totalCobrar : totalSel,
        totalEstimado: totalCobrar > 0 ? totalCobrar : totalSel,
        formasAceitas: formasNomes,
        ...extras.financeiros,
      },
      ...extras,
    });
  }

  /** Pré-conta (modelo 5) — documento sem valor fiscal para o cliente. */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.5 — Pré-conta · impressão de comprovantes e cupons de cozinha.
  // ───────────────────────────────────────────────────────────────────────
  function imprimirPreConta() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para imprimir a pré-conta.");
      return;
    }
    const ctx = ctxCupomConta();
    const ok = abrirCupomTermico(
      `Pré-conta · ${ctx.mesa || ctx.comanda}`,
      htmlPreConta(ctx),
    );
    if (!ok) {
      notify("error", "Permita pop-ups para imprimir a pré-conta na impressora de cupom.");
      return;
    }
    auditar("imprimir_pre_conta", "comanda", null, { mesa: contaSel.mesa, total: ctx.total });
  }

  /**
   * Conferência de mesa (modelo 4) ou comprovante de retirada/entrega (modelo 6)
   * quando a conta é externa. Bloqueia alteração dos itens já impressos.
   */
  function emitirComprovanteMesa() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para emitir o comprovante.");
      return;
    }
    const ctx = ctxCupomConta();
    const ok = contaSel.externo
      ? abrirCupomTermico(
        `Retirada/Entrega · #${ctx.pedidoNumero}`,
        htmlComprovanteEntregaRetirada({
          ...ctx,
          tipo: /entreg/i.test(contaSel.mesa || "") ? "entrega" : "retirada",
          endereco: enderecoEmLinha(enderecoDoPedido),
          codigoRastreio: ctx.comanda || ctx.pedidoNumero,
          realizadoISO: ctx.aberturaISO,
          formaPagamento: "Aguardando pagamento",
          statusPagamento: "EM ABERTO",
          total: ctx.total,
          conferidoPor: currentUser?.name || "",
          volumes: Math.max(1, ctx.itens.reduce((s, it) => s + (Number(it.quantity) || 0), 0)),
        }),
      )
      : abrirCupomTermico(
        `Conferência · ${ctx.mesa || ctx.comanda}`,
        htmlConferenciaMesa(ctx),
      );
    if (!ok) {
      notify("error", "Permita pop-ups para imprimir o comprovante na impressora de cupom.");
      return;
    }
    setBloqueioProdutos((cur) => ({ ...cur, [contaSel.key]: true }));
    auditar("emitir_comprovante_mesa", "comanda", null, {
      mesa: contaSel.mesa,
      total: ctx.total,
      modelo: contaSel.externo ? "entrega_retirada" : "conferencia",
    });
    notify("success", "Comprovante emitido. Para incluir produtos, informe a comanda do cliente.");
  }

  /** Produção: um cupom por setor de cozinha (modelo 3). */
  function imprimirCuponsCozinha() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para imprimir a cozinha.");
      return;
    }
    const ctx = ctxCupomConta();
    const n = imprimirPedidosProducaoPorSetor(ctx);
    if (!n) {
      notify("error", "Permita pop-ups para imprimir os cupons de produção.");
      return;
    }
    auditar("imprimir_cozinha_setores", "comanda", null, {
      mesa: contaSel.mesa,
      setores: n,
    });
    notify("success", n === 1
      ? "Cupom de produção enviado à impressora."
      : `${n} cupons de produção enviados (um por setor).`);
  }

  // Informações de controle do estabelecimento impressas junto do cupom da NFC-e (nunca fazem
  // parte do XML/protocolo da SEFAZ): PDV fixo do caixa, operador, e nº de cupom interno (usa o
  // código da venda/pagamento — mesma referência de "Ver venda" no financeiro/convênio).
  // Operador de caixa (migration 266) tem prioridade sobre o usuário do painel: é quem está de
  // fato na frente da gaveta nesta sessão — currentUser só entra se o caixa não tiver operador.
  const extrasDoCupomFiscal = () => ({
    pdv: "PDV-CAIXA",
    operadorNome: operadorCaixaAtual?.nome || currentUser?.name || "",
    operadorCodigo: operadorCaixaAtual?.codigo || (currentUser?.id != null ? String(currentUser.id) : ""),
    numeroCupom: sucesso?.codigo ? (String(sucesso.codigo).replace(/\D/g, "").slice(-6) || String(sucesso.codigo)) : "",
  });

  /** E8: DANFE NFC-e da venda (a janela abre no clique; os dados vêm do XML no servidor). */
  async function imprimirNotaFiscal(nota) {
    const r = await imprimirDanfe({
      documentoId: nota.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo), extras: extrasDoCupomFiscal(),
      // 2ª via "cupom não fiscal" com assinatura do cliente — fica com o estabelecimento como
      // prova do consumo (cobrar depois, se precisar comprovar algo).
      segundaViaNaoFiscal: { cliente: { nome: sucesso?.cliente || "", telefone: sucesso?.telefone || "" } },
    });
    if (!r.ok) notify("error", r.erro);
    else auditar("imprimir_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /** Modal de emissão: "Sim, visualizar" — abre o DANFE/cupom na tela, sem disparar a impressão sozinho. */
  async function visualizarNotaFiscal(nota) {
    const r = await imprimirDanfe({ documentoId: nota.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo), imprimir: false, extras: extrasDoCupomFiscal() });
    if (!r.ok) notify("error", r.erro);
    else auditar("visualizar_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /** Modal de emissão: "Não, só salvar" — a nota já está gravada; só confirma, sem abrir janela nenhuma. */
  function salvarNotaFiscal(nota) {
    auditar("salvar_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /**
   * Após pagamento: comprovante completo (2), simplificado (1) ou retirada/entrega (6).
   * `janela`: quando já foi aberta no clique (impressão automática da Venda Balcão,
   * migration 241) — abrir uma nova aqui seria bloqueada, pois já não é mais o clique.
   */
  async function imprimirComprovante(dados, variante = "completo", janela = null, impressorasQz = null) {
    if (!dados) return;
    const itens = dados.itens || [];
    const base = {
      lojaInfo,
      mesa: dados.mesa,
      comanda: (dados.comandas || []).join(", "),
      pedidoNumero: dados.codigo?.replace(/\D/g, "").slice(-6) || String(dados.codigo || "").slice(-6),
      cliente: dados.cliente || "",
      telefone: dados.telefone || "",
      aberturaISO: dados.aberturaISO || null,
      fechamentoISO: new Date().toISOString(),
      operador: currentUser?.name || "",
      itens,
      subtotal: dados.subtotal || 0,
      desconto: (Number(dados.desconto) || 0) + (Number(dados.descontoManual) || 0),
      cupomCodigo: dados.cupom || "",
      acrescimo: Number(dados.acrescimo) || 0,
      taxaServico: Number(dados.taxa) || 0,
      total: dados.total || 0,
      pagamentos: dados.detalhes || [],
      troco: dados.troco || 0,
      pagamentoId: dados.codigo || "",
      caixaId: caixaAberto?.id ? String(caixaAberto.id).slice(-6) : "",
      pdvId: "PDV-CAIXA",
      atendimento: dados.externo ? "Delivery / Retirada" : "Salão",
    };

    let html;
    let titulo;
    if (dados.externo || variante === "entrega") {
      titulo = `Retirada/Entrega · ${base.pedidoNumero}`;
      html = htmlComprovanteEntregaRetirada({
        ...base,
        tipo: dados.tipoEntrega === "entrega" ? "entrega" : "retirada",
        endereco: dados.endereco || "",
        codigoRastreio: base.comanda || base.pedidoNumero,
        realizadoISO: base.aberturaISO,
        formaPagamento: (dados.detalhes || []).map((d) => d.forma).join(" + ") || "—",
        statusPagamento: "PAGO",
        conferidoPor: currentUser?.name || "",
        volumes: Math.max(1, itens.reduce((s, it) => s + (Number(it.quantity) || 0), 0)),
      });
    } else if (variante === "simplificado") {
      titulo = `Cupom · ${base.pedidoNumero}`;
      html = htmlCupomClienteSimplificado({
        ...base,
        formaPagamento: (dados.detalhes || []).map((d) => d.forma).join(" + "),
        dataHora: new Date(),
      });
    } else {
      titulo = `Pagamento · ${base.pedidoNumero}`;
      html = htmlComprovanteCompletoPagamento(base);
    }
    // `janela` pode ser uma única janela (aberta no clique) ou uma lista — uma cópia por
    // impressora marcada "imprime sozinho" em Setor Impressoras. `impressorasQz` (mesma ordem):
    // nome exato da impressora pro QZ Tray — quando instalado/aberto nesta máquina, sai direto
    // nela e a janela correspondente nem chega a ser escrita.
    let listaJanelas = Array.isArray(janela) ? janela.slice() : janela ? [janela] : [null];
    let listaQz = Array.isArray(impressorasQz) && impressorasQz.length ? impressorasQz.slice() : listaJanelas.map(() => null);
    while (listaQz.length < listaJanelas.length) listaQz.push(null);
    while (listaJanelas.length < listaQz.length) listaJanelas.push(null);

    const resolvidoPorQz = new Array(listaJanelas.length).fill(false);
    const indicesQz = listaQz.map((destino, i) => (destino ? i : -1)).filter((i) => i >= 0);
    if (indicesQz.length) {
      const htmlQz = montarHtmlCupomTermico(titulo, html);
      const resultados = await Promise.all(indicesQz.map((i) => imprimirViaQz(listaQz[i], htmlQz, { larguraMm: 80 })));
      resultados.forEach((res, k) => { if (res.ok) resolvidoPorQz[indicesQz[k]] = true; });
    }

    let ok = resolvidoPorQz.some(Boolean);
    listaJanelas.forEach((j, i) => {
      if (resolvidoPorQz[i]) { fecharJanelaDeImpressao(j); return; }
      if (j && escreverCupomTermico(j, titulo, html)) ok = true;
    });
    if (!listaJanelas.some(Boolean) && !indicesQz.length && abrirCupomTermico(titulo, html)) ok = true;
    if (!ok) notify("error", "Permita pop-ups para imprimir na impressora de cupom.");
  }

  /**
   * Chamado pelo botão/teclas P e C na tela "Pagamento concluído". Com impressora(s) marcada(s)
   * em Setor Impressoras → "Comprovante (mesa/comanda)", abre a(s) janela(s) JÁ no clique (senão o
   * navegador bloqueia o pop-up, pois o QZ Tray só responde depois de um await) e tenta o QZ Tray
   * primeiro — sem nenhuma marcada, cai no caminho de sempre (janela com o diálogo do sistema).
   */
  function imprimirComprovanteAuto(dados, variante) {
    const destinos = impressorasComprovante.map((i) => i.destino);
    const janelas = destinos.length ? destinos.map(() => abrirJanelaDeImpressao()) : null;
    imprimirComprovante(dados, variante, janelas, destinos);
  }

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.4 — Grade de itens: alterar quantidade, cancelar item (exige
  // PIN de supervisor, fica riscado na grade) e incluir produto na conta.
  // ───────────────────────────────────────────────────────────────────────
  async function alterarQtdItem(orderId, index, novaQtd) {
    if (produtosBloqueados) {
      notify("error", "Comprovante emitido — alteração dos itens atuais bloqueada. Inclua novos produtos pela comanda do cliente.");
      return false;
    }
    const pedido = orders.find((o) => o.id === orderId);
    if (!pedido) return false;
    const itens = [...(pedido.items || [])];
    if (novaQtd <= 0) {
      itens.splice(index, 1);
    } else {
      itens[index] = { ...itens[index], quantity: novaQtd };
    }
    if (itens.length === 0) {
      notify("error", "A conta precisa de ao menos um produto. Remova a conta pelo fluxo de cancelamento se necessário.");
      return false;
    }
    return editarItensPedido(orderId, itens);
  }

  /** Abre confirmação antes de excluir o produto da conta. */
  function pedirExclusaoItem(orderId, index) {
    if (produtosBloqueados) {
      notify("error", "Comprovante emitido — exclusão dos itens atuais bloqueada.");
      return;
    }
    const pedido = orders.find((o) => o.id === orderId);
    const item = pedido?.items?.[index];
    if (!item) return;
    if ((pedido.items || []).length <= 1) {
      notify("error", "A conta precisa de ao menos um produto. Use o cancelamento da conta se necessário.");
      return;
    }
    setExcluirPendente({
      orderId,
      index,
      name: item.name,
      quantity: Number(item.quantity) || 1,
      price: Number(item.price) || 0,
    });
  }

  async function confirmarExclusaoItem(autorizadoPor = null) {
    if (!excluirPendente || !contaSel) return;
    const { orderId, index, name, quantity, price } = excluirPendente;
    setAcaoProcessando(true);
    try {
      if (await alterarQtdItem(orderId, index, 0) === false) return;
      auditar("excluir_produto_conta", "pedido", orderId, {
        mesa: contaSel.mesa,
        produto: name,
        quantidade: quantity,
        valor: (Number(price) || 0) * (Number(quantity) || 0),
        comandas: contaSel.comandas,
        // Seção 7 da V3: cancelar item é ação de supervisor — guarda quem autorizou.
        ...(autorizadoPor ? { autorizadoPor: autorizadoPor.nome, autorizadoPorId: autorizadoPor.id } : {}),
      });
      // Seção 3.4 da V3: "item cancelado permanece na grade riscado, com o supervisor que
      // autorizou". Guardado só nesta tela (não entra em items/totais/nota fiscal — o item
      // já saiu de verdade da conta pelo alterarQtdItem acima; isto é só o registro visual).
      const chave = contaSel.key;
      setItensCanceladosPorConta((cur) => ({
        ...cur,
        [chave]: [...(cur[chave] || []), { name, quantity, price, autorizadoPor: autorizadoPor?.nome || null, canceladoEmISO: new Date().toISOString() }],
      }));
      notify("success", `${name} removido da conta.`);
      setExcluirPendente(null);
    } finally {
      setAcaoProcessando(false);
    }
  }

  async function removerItem(orderId, index) {
    pedirExclusaoItem(orderId, index);
  }

  /**
   * Inclui produto no pagamento. Sempre habilitado.
   * Com comprovante emitido: exige comanda e cria/vincula nova venda.
   * Se o cliente quiser pontuar e ainda não estiver identificado, abre a identificação.
   */
  async function incluirProduto(produto, opts = {}) {
    if (!contaSel) {
      notify("error", "Selecione uma conta para incluir o produto.");
      return;
    }
    const comandaInformada = String(opts.comanda || "").trim().toUpperCase();
    const querPontuar = !!opts.pontuar;
    const novo = itemDeProduto(produto, opts.quantidade);

    setAcaoProcessando(true);
    try {
      if (produtosBloqueados) {
        if (!comandaInformada) {
          notify("error", "Informe a comanda do cliente para vincular a nova venda.");
          return;
        }
        // Mescla em pedido aberto da mesma comanda nesta mesa; senão cria nova venda.
        const pedidoComanda = pedidosSel.find((o) => String(o.command || "").toUpperCase() === comandaInformada);
        if (pedidoComanda) {
          const itens = [...(pedidoComanda.items || [])];
          const mesmo = itens.findIndex((it) => it.name === novo.name && Number(it.price) === Number(novo.price) && !it.observation);
          if (mesmo >= 0) {
            itens[mesmo] = { ...itens[mesmo], quantity: (Number(itens[mesmo].quantity) || 0) + (Number(novo.quantity) || 1) };
          } else {
            itens.push(novo);
          }
          if (await editarItensPedido(pedidoComanda.id, itens) === false) return;
          setUltimoItemLancado({ orderId: pedidoComanda.id, index: mesmo >= 0 ? mesmo : itens.length - 1 });
        } else {
          const criado = await criarPedidoCaixa({
            table: contaSel.mesa,
            command: comandaInformada,
            customer: contaSel.cliente,
            clienteTelefone: contaSel.telefone || null,
            items: [novo],
          });
          if (!criado) return;
          setUltimoItemLancado({ orderId: criado.id, index: 0 });
        }
        notify("success", `${produto.name} vinculado à comanda ${comandaInformada}.`);
      } else {
        if (!pedidosSel.length) {
          notify("error", "Nenhum pedido aberto nesta conta.");
          return;
        }
        const alvo = [...pedidosSel].sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0))[0];
        const itens = [...(alvo.items || [])];
        const mesmo = itens.findIndex((it) => it.name === novo.name && Number(it.price) === Number(novo.price) && !it.observation);
        if (mesmo >= 0) {
          itens[mesmo] = { ...itens[mesmo], quantity: (Number(itens[mesmo].quantity) || 0) + (Number(novo.quantity) || 1) };
        } else {
          itens.push(novo);
        }
        if (await editarItensPedido(alvo.id, itens) === false) return;
        setUltimoItemLancado({ orderId: alvo.id, index: mesmo >= 0 ? mesmo : itens.length - 1 });
        notify("success", `${produto.name} incluído na conta.`);
      }

      setModal(null);
      if (querPontuar && fidAtiva && !clienteIdentificado) {
        setModal("identificar");
        setAvisoCliente({
          texto: "Identifique o cliente para pontuar nesta compra",
          tom: "text-[#1F7A3D]",
        });
      }
    } finally {
      setAcaoProcessando(false);
    }
  }

  /** Comanda nova válida para o formato que ModalIncluirProduto exige (PREFIXO-NNNNNN). */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.2 — "+ Venda balcão" e "+ Comanda" do cabeçalho.
  // ───────────────────────────────────────────────────────────────────────
  function gerarComandaBalcao() {
    const prefixo = (lojaInfo?.prefixo || "CMD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "CMD";
    return `${prefixo}-${String(Date.now()).slice(-6)}`;
  }

  function abrirNovaVendaBalcao() {
    setNovaVendaModo("balcao");
    setComandaNovaVenda(gerarComandaBalcao());
    setModal("novaVenda");
  }

  function abrirNovaComanda() {
    setNovaVendaModo("comanda");
    setComandaNovaVenda("");
    setModal("novaVenda");
  }

  /**
   * "+Venda balcão" e "+Comanda" do cabeçalho (seção 3.2 da V3): abrem uma venda nova,
   * sem precisar de uma conta já selecionada — ao contrário de incluirProduto (ajuste de
   * conta aberta). Reaproveita criarPedidoCaixa, o mesmo caminho que já existia para
   * vincular uma venda nova a uma comanda depois do comprovante emitido.
   */
  async function criarVendaAvulsa(produto, opts = {}) {
    const comandaInformada = String(opts.comanda || "").trim().toUpperCase();
    if (!comandaInformada) {
      notify("error", "Informe a comanda para abrir a nova venda.");
      return;
    }
    setAcaoProcessando(true);
    try {
      const criado = await criarPedidoCaixa({
        table: "Balcão",
        command: comandaInformada,
        customer: "Cliente",
        items: [itemDeProduto(produto, opts.quantidade)],
      });
      if (!criado) return;
      setUltimoItemLancado({ orderId: criado.id, index: 0 });
      notify("success", `Venda aberta — comanda ${comandaInformada}.`);
      setModal(null);
      setMesaLivreSel(null);
      setSelecionadaKey(chaveConta(criado));
      trocarCanal("pedido");
      setPainelMobile("conta");
    } finally {
      setAcaoProcessando(false);
    }
  }

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3/3.4 — Editar cliente da conta, transferir e separar itens
  // entre mesas/comandas (Ctrl+X / Ctrl+J).
  // ───────────────────────────────────────────────────────────────────────
  async function salvarCliente({ customer, clienteTelefone }) {
    if (!contaSel) return;
    setAcaoProcessando(true);
    try {
      await atualizarClientePedidos(pedidosSel.map((o) => o.id), { customer, clienteTelefone });
      setModal(null);
    } finally {
      setAcaoProcessando(false);
    }
  }

  async function confirmarTransferencia(destino) {
    if (!contaSel) return;
    setAcaoProcessando(true);
    try {
      await transferirMesaPedidos(pedidosSel.map((o) => o.id), destino);
      setBloqueioProdutos((cur) => {
        const next = { ...cur };
        if (cur[contaSel.key]) {
          delete next[contaSel.key];
          next[destino] = true;
        }
        return next;
      });
      setSelecionadaKey(destino);
      setModal(null);
    } finally {
      setAcaoProcessando(false);
    }
  }

  async function confirmarSeparacao({ destino, itens }) {
    if (!contaSel) return;
    setAcaoProcessando(true);
    try {
      await separarItensPedidos({
        origemMesa: contaSel.mesa,
        destinoMesa: destino,
        itens,
        customer: contaSel.cliente,
        clienteTelefone: contaSel.telefone,
      });
      setModal(null);
    } finally {
      setAcaoProcessando(false);
    }
  }

  const historicoMesaPedidos = useMemo(() => {
    if (!contaSel || contaSel.externo) return [];
    const n = numeroMesaDe(contaSel.mesa);
    const hoje = new Date();
    return orders
      .filter((o) => {
        if (ehPedidoExterno(o) || o.status === "cancelled") return false;
        if (numeroMesaDe(o.table) !== n && o.table !== contaSel.mesa) return false;
        const ref = o.updatedAtISO || o.createdAtISO;
        if (ref && new Date(ref).toDateString() !== hoje.toDateString() && o.paymentStatus === "paid") return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0));
  }, [orders, contaSel]);

  const itensParaSeparar = useMemo(() => {
    return pedidosSel.flatMap((o) =>
      (o.items || []).map((it, idx) => ({
        key: `${o.id}-${idx}`,
        orderId: o.id,
        index: idx,
        productId: it.productId,
        name: it.name,
        quantity: it.quantity,
        price: it.price,
        selectedIngredients: it.selectedIngredients,
        removedIngredients: it.removedIngredients,
        extraIngredients: it.extraIngredients,
        observation: it.observation,
        selectedOptions: it.selectedOptions,
      })),
    );
  }, [pedidosSel]);

  const obsItens = useMemo(() => {
    return pedidosSel.flatMap((o) =>
      (o.items || [])
        .filter((it) => it.observation)
        .map((it) => `${it.quantity}x ${it.name}: ${it.observation}`),
    );
  }, [pedidosSel]);

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 6 — Mapa de atalhos: captura o teclado, bloqueia o comportamento
  // padrão do navegador em F1–F12 e resolve cada tecla fixa da especificação.
  // ───────────────────────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e) {
      // Paleta com o catálogo completo de funções: * (teclado numérico), Ctrl+K ou o atalho
      // configurável (ex.: "f"). F12 é, desde a V3 (seção 6), a tecla fixa "Finalizar" — não
      // abre mais a paleta (ver pdvFuncoes.teclaAbrePaleta).
      if (teclaAbrePaleta(e, atalhoFuncoes)) {
        e.preventDefault();
        if (!paletaAberta && !ajudaAberta && !modal && !ajusteModal && !sucesso && !excluirPendente && !configPdvAberta) setPaletaAberta(true);
        return;
      }
      const modalAberto = paletaAberta || ajusteModal || ajudaAberta || !!excluirPendente || !!modal || !!sucesso || !!autorizacaoPendente || configPdvAberta;
      const combinacao = resolverAtalho(e, { modalAberto });
      // F1–F12 nunca abrem menu/ajuda do navegador enquanto o PDV está em foco (seção 6),
      // mesmo quando um diálogo modal está aberto e a tecla em si não faz nada aqui.
      if (combinacao && atalhoBloqueiaPadraoDoNavegador(combinacao)) e.preventDefault();
      if (paletaAberta || ajusteModal) return;
      if (combinacao === "F1") {
        setAjudaAberta((a) => !a);
        return;
      }
      if (ajudaAberta) {
        if (combinacao === "esc") setAjudaAberta(false);
        return;
      }
      if (excluirPendente) {
        if (combinacao === "esc") setExcluirPendente(null);
        return;
      }
      if (modal || sucesso) {
        if (combinacao === "esc") {
          setModal(null);
          setSucesso(null);
        } else if (sucesso && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // Tela "Pagamento concluído": P imprime o comprovante principal (completo ou
          // retirada/entrega), C o cupom simplificado do cliente — agiliza o dia a dia
          // sem precisar do mouse. Esc (acima) já fecha ("Voltar ao PDV").
          const tecla = String(e.key).toLowerCase();
          if (tecla === "p") { e.preventDefault(); imprimirComprovanteAuto(sucesso, sucesso.externo ? "entrega" : "completo"); }
          else if (tecla === "c" && !sucesso.externo) { e.preventDefault(); imprimirComprovanteAuto(sucesso, "simplificado"); }
        }
        return;
      }
      // 1–9 (seção 4.2 da V3): no passo de pagamento, escolhem a forma pela posição —
      // só fora de campo de texto, pra não atrapalhar quem digita cupom/motivo/busca.
      if (/^[1-9]$/.test(combinacao) && passo === 1 && contaSel && foraDeCampoDeTexto(e)) {
        const forma = formasComPontos[Number(combinacao) - 1];
        if (forma) selecionarForma(forma);
        return;
      }
      acionarAtalhoFixo(combinacao);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Sem lista de dependências de propósito: o atalho (F12 = fechar conta etc.) tem de enxergar SEMPRE o estado atual. Com a lista
    // antiga ele usava um CPF/CNPJ velho (vazio) e a nota saía sem o documento do consumidor digitado no passo Fechar.
  });

  /**
   * Teclas fixas da seção 6 (F2–F12), fora dos casos já tratados acima (F1, Esc por
   * contexto). Também é chamada pelo clique no rodapé de atalhos (PdvRodapeAtalhos) —
   * mouse/touch e teclado disparam sempre a mesma ação.
   */
  function acionarAtalhoFixo(combinacao) {
    switch (combinacao) {
      case "F2":
        document.getElementById("pdv-busca-global")?.focus();
        break;
      case "F3":
        acoesPdv.incluirProduto();
        break;
      case "F4":
        abrirNovaVendaBalcao();
        break;
      case "F5":
        trocarCanal("mesa");
        break;
      case "F6":
        acoesPdv.desconto();
        break;
      case "F7":
        acoesPdv.acrescimo();
        break;
      case "F8":
        acoesPdv.cupom();
        break;
      case "F9":
        acoesPdv.dividir();
        break;
      case "F10":
        if (contaSel) imprimirPreConta();
        break;
      case "F11":
        notify("error", "Sangria/suprimento ainda não está disponível nesta etapa.");
        break;
      case "F12":
        if (contaSel) acionarFechar();
        break;
      // Alt+M/D/C/A/L (seção 6): abas da central de atendimento, de qualquer lugar da tela.
      case "alt+m":
        trocarCanal("mesa");
        break;
      case "alt+d":
        trocarCanal("delivery");
        break;
      case "alt+c":
        trocarCanal("comanda");
        break;
      case "alt+a":
        trocarCanal("aberto");
        break;
      case "alt+l":
        trocarCanal("cliente");
        break;
      // Ctrl+T (seção 6): liga/desliga a taxa de serviço da conta aberta.
      case "ctrl+t":
        if (contaSel && taxaPct > 0) acoesPdv.alternarTaxa();
        break;
      // Ctrl+E (seção 6): estornar pagamento — sem um pagamento "selecionado" na tela,
      // estorna o último lançado (o mais recente), sempre com PIN de supervisor.
      case "ctrl+e":
        if (pagamentosSel.length > 0) pedirEstornoPagamento(pagamentosSel[pagamentosSel.length - 1].id);
        break;
      default:
        break;
    }
  }

  /** Mesmo mapa de acionarAtalhoFixo, mas para o clique no rodapé (seção 3.6): F1 e Esc têm regra própria por contexto (modal/ajuda abertos). */
  function onCliqueAtalhoFixo(tecla) {
    if (tecla === "F1") { setAjudaAberta((a) => !a); return; }
    if (tecla === "Esc") {
      if (ajudaAberta) setAjudaAberta(false);
      else if (excluirPendente) setExcluirPendente(null);
      else if (modal || sucesso) { setModal(null); setSucesso(null); }
      return;
    }
    acionarAtalhoFixo(tecla);
  }

  const temConta = !!contaSel;
  const emiteNotaTela = nfceNaLoja || nfeNaLoja;
  const tipoNotaTela = emiteNotaTela ? tipoDaNota(notaCaixa, { nfceDisponivel: nfceNaLoja, nfeDisponivel: nfeNaLoja }) : null;
  const abrirAdmin = (rota) => window.open(rota, "_blank", "noopener");
  const abrirTelaExterna = (id) => abrirAdmin(TELAS_EXTERNAS_FISCAIS.find((t) => t.id === id)?.rota);
  const souAdmin = ehAdministrador(currentUser);
  // Ações reais do PDV, por nome — a paleta (catálogo completo) e as teclas fixas da V3
  // (acionarAtalhoFixo, seção 6) chamam as mesmas funções, para nunca haver dois jeitos
  // de fazer a mesma coisa com comportamentos diferentes.
  const acoesPdv = {
    incluirProduto: () => setModal("incluir"),
    buscar: () => document.getElementById("pdv-busca-global")?.focus(),
    transferir: () => setModal("transferir"),
    separar: () => setModal("separar"),
    observacoes: () => setModal("observacoes"),
    historico: () => setModal("historico"),
    dividir: () => { setPasso(1); setModal("dividir"); },
    desconto: () => setAjusteModal("desconto"),
    acrescimo: () => setAjusteModal("acrescimo"),
    alternarTaxa: () => patchAjuste({ taxaRemovida: !taxaRemovida }),
    cupom: () => setAjusteModal("cupom"),
    pontos: () => { setPasso(1); const f = formasComPontos.find((x) => x.pontos); if (f) selecionarForma(f); },
    registrarParcial: () => { setPasso(1); registrarPagamentoParcial(); },
    identificarCliente: () => setModal("identificar"),
    cpfNaNota: () => { if (podeFechar) setPasso(2); else notify("error", "Receba o valor total primeiro: o CPF na nota é informado no passo Fechar."); },
    nfe: () => { if (podeFechar) setPasso(2); else notify("error", "Receba o valor total primeiro: a NF-e é informada no passo Fechar."); },
    preConta: imprimirPreConta,
    comprovante: emitirComprovanteMesa,
    cozinha: imprimirCuponsCozinha,
    reimprimirNfce: () => imprimirNotaFiscal({ documentoId: ultimaNota?.documentoId, numero: ultimaNota?.numero }),
    notasEmitidas: () => abrirTelaExterna("notas-fiscais"),
    cancelarNfce: () => abrirTelaExterna("cancelamento-nfce"),
    cancelarNfe: () => abrirTelaExterna("cancelamento-nfe"),
    xmls: () => abrirTelaExterna("xmls-fiscais"),
    fecharConta: acionarFechar,
    resumoTurno: () => setTurnoAberto(true),
    mesas: () => trocarCanal("mesa"),
    ajuda: () => setAjudaAberta(true),
    atalhos: () => setAjudaAberta(true),
  };
  const funcoesPdv = catalogoFuncoes({
    e: {
      temConta, externo: !!contaSel?.externo, contaMulti: !!contaSel?.multiPagamento, temItensParaSeparar: itensParaSeparar.length > 0,
      semRestante: restanteSel <= 0.001, taxaRemovida, semTaxa: !(taxaPct > 0), semPontos: !fidAtiva || !formasComPontos.some((f) => f.pontos),
      emiteNota: emiteNotaTela, nfeDisponivel: nfeNaLoja, temUltimaNota: !!ultimaNota, souAdmin,
    },
    a: acoesPdv,
  });
  const selecionadoCanalKey = canal === "cliente"
    ? cardsCliente.find((c) => c.contaKey === contaSel?.key)?.key
    : canal === "comanda"
      ? cardsComanda.find((c) => c.contaKey === contaSel?.key)?.key
      : canal === "pedido"
        ? cardsPedido.find((c) => c.contaKey === contaSel?.key || contaSel?.pedidosIds?.includes(c.orderId))?.key
        : contaSel?.mesa;
  // NF-e/NFC-e de verdade (não "balcao"/"desligada"): o modal de emissão (passos da SEFAZ +
  // "Deseja visualizar?") já mostra o resultado da nota e o botão de abrir o DANFE/cupom — repetir
  // isso na tela "Pagamento concluído" só duplicava a mesma informação.
  const notaJaMostradaNoModal = !!sucesso?.notaFiscal && !["balcao", "desligada"].includes(sucesso.notaFiscal.estado);

  // ═══════════════════════════════════════════════════════════════════════
  // SEÇÃO 3 — LAYOUT DA TELA: barra de status (3.1), cabeçalho com busca
  // universal (3.2), central de atendimento (3.3) + venda selecionada (3.4),
  // linha de mensagens (3.5) e rodapé de atalhos (3.6). "Fechamento" (4.2) e
  // as demais telas auxiliares (4.1/4.3/4.4/4.5) aparecem como overlays.
  // ═══════════════════════════════════════════════════════════════════════
  return (
    <div
      data-theme="light"
      className="pdv-tema pdv-toque tema-claro-area fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--pp-surface)]"
      style={{
        height: "100dvh",
        maxHeight: "100dvh",
        paddingTop: "env(safe-area-inset-top)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      {versaoApp.desatualizada && (
        <div role="alert" data-testid="aviso-versao-desatualizada" className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#F8D9A8] bg-[#FEF3E2] px-3 py-2 text-[13px] font-semibold text-[#8A5200]">
          <span>Há uma versão nova do sistema (esta tela roda a {versaoApp.rodando}, a atual é a {versaoApp.publicada}). Correções, como a da nota fiscal, só valem depois de atualizar.</span>
          <button type="button" onClick={forcarAtualizacaoApp} className="rounded-lg bg-[#012E46] px-3 py-1 text-[12px] font-black text-white">Atualizar agora</button>
          <span className="text-[11px] font-medium">Termine a venda em andamento antes de atualizar.</span>
        </div>
      )}
      <PdvHeader
        canal={canal}
        onCanalChange={(c) => {
          trocarCanal(c);
          if (c !== "mesa") setMesaLivreSel(null);
          setPainelMobile("salao");
        }}
        busca={busca}
        onBuscaChange={setBusca}
        onBuscar={executarBusca}
        currentUser={currentUser}
        temaClaro={temaClaro}
        onToggleTema={() => setTemaClaro((t) => !t)}
        onAbrirAjuda={() => setAjudaAberta(true)}
        onAbrirConfiguracoes={() => setConfigPdvAberta(true)}
        onNovaVendaBalcao={abrirNovaVendaBalcao}
        onNovaComanda={abrirNovaComanda}
        onSair={onSair}
      />
      {configPdvAberta && (
        <PdvConfiguracoes
          config={configPdv}
          onSalvar={salvarConfigPdvNoAparelho}
          onFechar={() => setConfigPdvAberta(false)}
        />
      )}

      {vendasSemNota.length > 0 && (
        <section role="alert" className="shrink-0 border-b border-[#B26A00]/30 bg-[#FFF5E5] px-3 py-2" data-testid="vendas-sem-nota">
          <p className="text-[12px] font-black text-[#8A5200]">Venda sem nota fiscal</p>
          <ul className="mt-1 space-y-1">
            {vendasSemNota.slice(0, 3).map((v) => (
              <li key={v.codigo} className="flex flex-wrap items-center gap-2 text-[12px] text-[#8A5200]">
                <span className="min-w-0 flex-1"><b>{formatCurrency(v.total)}</b>{v.mesa ? ` · ${v.mesa}` : ""} — {v.estado === "emitindo" ? "a emissão foi interrompida" : v.detalhe || "a nota não foi gerada"}</span>
                <button type="button" onClick={() => emitirVendaSemNota(v)} disabled={!!reemitindoSemNota} data-testid="emitir-venda-sem-nota" className="btn-laranja min-h-9 rounded-xl px-3 text-[12px] font-black text-[#012E46] disabled:opacity-60">{reemitindoSemNota === v.codigo ? "Emitindo…" : "Emitir agora"}</button>
                <button type="button" onClick={() => dispensarVendaSemNota(v)} disabled={!!reemitindoSemNota} className="min-h-9 rounded-xl border border-[#B26A00]/40 bg-white px-3 text-[12px] font-bold text-[#8A5200]">Dispensar</button>
              </li>
            ))}
          </ul>
          {vendasSemNota.length > 3 && <p className="mt-1 text-[11px] text-[#8A5200]">e mais {vendasSemNota.length - 3} venda(s) sem nota.</p>}
        </section>
      )}
      <PdvFaixaTurno
        agora={agora}
        faturamentoDia={faturamentoDia}
        ticketMedio={ticketMedio}
        mesasDisponiveis={mesasDisponiveis}
        pagamentoPendente={pagamentoPendente}
        nfceAtiva={nfceNaLoja || nfeNaLoja}
        alertasFiscais={alertasFiscaisPdv.length}
        aberta={turnoAberto}
        onAlternar={() => setTurnoAberto((v) => !v)}
        versao={versaoApp.rodando}
      >
        <AvisoFiscalPdv alertas={alertasFiscaisPdv} onAbrirNotasFiscais={onAbrirNotasFiscais} />
        <PdvStatsBar
          agora={agora}
          cozinha={statusCozinha}
          mesasDisponiveis={mesasDisponiveis}
          mesasOcupadas={mesasOcupadas}
          totalMesas={mesasPainel.length}
          pagamentoPendente={pagamentoPendente}
          pagamentoFinalizado={pagamentoFinalizado}
          faturamentoDia={faturamentoDia}
          ticketMedio={ticketMedio}
          contasAbertas={contasAbertas}
          pagosHoje={pagosHoje}
          taxaPct={taxaPct}
        />
      </PdvFaixaTurno>

      {!configPdv.modoBalcao && (
        <PdvMobileNav
          ativo={painelMobile}
          onChange={setPainelMobile}
          temConta={temConta}
          totalLabel={temConta ? formatCurrency(totalSel) : ""}
        />
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Esquerda — escolher a conta: Mesa / Delivery / Comanda / Cliente / Pedido.
            Modo balcão (seção 10 da V3): escondida, a grade de itens ocupa a tela
            inteira — layout da V2 para lojas de venda rápida. */}
        <main
          className={configPdv.modoBalcao ? "hidden" : `${painelMobile === "salao" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--pp-surface)] p-2 sm:p-2.5 md:flex md:p-3`}
        >
          {canal === "mesa" && (
            <PdvMesasGrid
              mesasPainel={mesasFiltradas}
              totalMesas={mesasPainel.length}
              mesasOcupadas={mesasPainel.filter((m) => m.status !== "livre").length}
              mesasLivres={mesasDisponiveis}
              busca={busca}
              selecionadaKey={contaSel?.mesa || mesaLivreSel?.key}
              onSelecionar={selecionarMesaPainel}
              agora={agora}
            />
          )}

          {canal === "delivery" && (
            <PdvDeliveryStrip
              pedidos={deliveriesFiltrados}
              selecionadoId={pedidosSel.find((o) => ehPedidoExterno(o))?.id}
              selecionadosIds={deliveryIdsEfetivos}
              multiAtivo={deliveryMultiAtivo}
              onSelecionar={selecionarDelivery}
              onToggleMulti={toggleDeliveryMulti}
              agora={agora}
            />
          )}

          {canal === "aberto" && (
            <PdvAbertoTabela
              contas={contasAbertasFiltradas}
              filtro={filtroAberto}
              onFiltroChange={setFiltroAberto}
              selecionadaKey={contaSel?.key}
              onSelecionar={(c) => selecionarConta(c, { manterCanal: true })}
              agora={agora}
            />
          )}
          {canal === "cliente" && (
            <PdvCanalGrid
              canal="cliente"
              itens={filtrarCards(cardsCliente)}
              selecionadoKey={selecionadoCanalKey}
              onSelecionar={selecionarCardCanal}
              agora={agora}
              busca={busca}
            />
          )}
          {canal === "comanda" && (
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
              <PdvCanalGrid
                canal="comanda"
                itens={filtrarCards(cardsComanda)}
                selecionadoKey={selecionadoCanalKey}
                onSelecionar={selecionarCardCanal}
                agora={agora}
                busca={busca}
              />
              {resumoComandasPainel.quantidade > 0 && (
                <p data-testid="comandas-resumo" className="shrink-0 px-0.5 text-[11px] font-bold text-[var(--pp-text-muted)]">
                  {resumoComandasPainel.quantidade} comanda(s) aberta(s) · soma {formatCurrency(resumoComandasPainel.soma)}
                  {resumoComandasPainel.maisAntiga ? ` · mais antiga: ${resumoComandasPainel.maisAntiga}` : ""}
                </p>
              )}
            </div>
          )}
          {canal === "pedido" && (
            <PdvCanalGrid
              canal="pedido"
              itens={filtrarCards(cardsPedido)}
              selecionadoKey={selecionadoCanalKey}
              onSelecionar={selecionarCardCanal}
              agora={agora}
              busca={busca}
            />
          )}
        </main>

        {/* Direita — "Venda selecionada" (seção 3.4 da V3): cabeçalho + grade de itens +
            resumo de valores SEMPRE visíveis juntos. "Fechamento" (pagamento/CPF/NFC-e,
            seção 4.2) é uma tela auxiliar à parte, aberta pelo Finalizar/F12 — não mais
            uma aba que troca de lugar com os produtos. */}
        <section
          aria-label="Conta"
          data-testid="painel-conta"
          className={configPdv.modoBalcao
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--pp-surface)]"
            : `${painelMobile === "salao" ? "hidden" : "flex min-h-0 flex-1"} min-w-0 flex-col overflow-hidden border-t border-[var(--pp-border)] bg-[var(--pp-surface)] md:flex md:w-[320px] md:flex-none md:border-l md:border-t-0 lg:w-[360px] xl:w-[420px]`}
        >
          <PdvMesaDetail
            conta={contaSel}
            pedidos={pedidosSel}
            subtotal={subtotalSel}
            taxasDescontos={taxasSel}
            total={totalCobrar > 0 ? totalCobrar : totalSel}
            taxaServico={taxaValorSel}
            taxaPct={taxaPct}
            taxaRemovida={taxaRemovida}
            acrescimo={acrescimoSel}
            descontoManual={descontoManualSel}
            descontoCupom={descontoCupom}
            cupomCodigo={cupomSel?.codigo || ""}
            recebido={recebidoEfetivo}
            agora={agora}
            mesaLivre={mesaLivreSel}
            enderecoEntrega={enderecoEmLinha(enderecoDoPedido)}
            onEditarCliente={temConta && !contaSel?.multiPagamento ? () => setModal("cliente") : undefined}
            onIncluirProduto={temConta && !contaSel?.multiPagamento ? () => setModal("incluir") : undefined}
            onAlterarQtd={contaSel?.multiPagamento ? undefined : alterarQtdItem}
            onRemoverItem={contaSel?.multiPagamento ? undefined : removerItem}
            produtosBloqueados={produtosBloqueados}
            itensCancelados={contaSel ? (itensCanceladosPorConta[contaSel.key] || []) : []}
            ultimoItemLancado={ultimoItemLancado}
            restante={temConta ? restanteSel : null}
            onFinalizar={temConta ? acionarFechar : undefined}
            finalizarDesabilitado={!temConta || !pedidosSel.some((o) => (o.items || []).length > 0) || processando}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          />
        </section>
      </div>

      {/* "Fechamento" (seção 4.2 da V3): tela auxiliar sobreposta, aberta pelo
          Finalizar/F12 — Produtos continua visível por baixo, intacto. */}
      {passo > 0 && temConta && (
        <div className="fixed inset-0 z-[116] flex flex-col bg-[var(--pp-surface)]" role="dialog" aria-modal="true" aria-label={passo === 2 ? "Fechar venda" : "Pagamento"}>
          <div className="flex shrink-0 items-center gap-2 border-b border-[var(--pp-border)] p-2">
            <button
              type="button"
              onClick={() => setPasso(0)}
              aria-label="Voltar aos produtos"
              data-testid="fechamento-voltar"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
            <PdvPassos
              passo={passo}
              onPasso={setPasso}
              desabilitado={false}
              maxPasso={podeFechar ? 2 : 1}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {passo === 1 && (
            <PdvPaymentPanel
              totalConta={totalSel}
              totalCobrar={totalCobrar}
              subtotal={subtotalSel}
              taxaServico={taxaValorSel}
              taxaPct={taxaPct}
              taxaRemovida={taxaRemovida}
              acrescimo={acrescimoSel}
              descontoManual={descontoManualSel}
              descontoCupom={descontoCupom}
              cupomAplicado={cupomSel}
              recebido={recebidoEfetivo}
              restante={restanteSel}
              troco={trocoSel}
              pagamentos={pagamentosSel}
              formasPagamento={formasComPontos}
              formaSelecionada={formaAtual}
              permiteTroco={trocoLiberado && !formaEhPontos}
              cliente={contaSel ? { nome: contaSel.cliente, telefone: contaSel.telefone } : null}
              saldoPontos={saldoPontos}
              pontosGanhar={pontosGanhar}
              fidelidadeAtiva={fidAtiva}
              mensagemCliente={avisoConvenioPdv ? { texto: avisoConvenioPdv, tom: "text-[var(--pp-warning-text)]" } : avisoCliente || (contaSel && !clienteIdentificado
                ? { texto: "Cliente não identificado — sem pontos nesta compra", tom: "text-[var(--pp-text-muted)]" }
                : null)}
              onSelecionarForma={selecionarForma}
              onRemoverPagamento={pedirEstornoPagamento}
              onDividir={() => setModal("dividir")}
              onIdentificarCliente={temConta ? () => setModal("identificar") : undefined}
              onAplicarCupom={aplicarCupom}
              onRemoverCupom={removerCupom}
              onPrevalidarCupom={prevalidarCupomDigitado}
              cupomLegenda={cupomLegenda}
              onAlterarAcrescimo={(v) => patchAjuste({ acrescimo: Math.max(0, Number(v) || 0) })}
              onAlterarDescontoManual={(v) => patchAjuste({ desconto: Math.max(0, Number(v) || 0) })}
              onToggleTaxaServico={() => patchAjuste({ taxaRemovida: !taxaRemovida })}
              cupomProcessando={cupomProcessando}
              dividirDesabilitado={!contaSel || restanteSel <= 0.001}
              onDigito={tecladoDigito}
              onLimpar={tecladoLimpar}
              onApagar={tecladoApagar}
              onValorTotal={lancarValorTotal}
              onConfirmar={registrarPagamentoParcial}
              confirmarDesabilitado={!contaSel || totalCobrar <= 0 || restanteSel <= 0.001}
              bufferEntrada={bufferEntrada}
              seloFiscal={seloFiscal}
              modoLimpo
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            />
          )}
          {passo === 2 && (
            <PdvPassoFechar
              pedidoComEndereco={enderecoDoPedido ? { endereco: enderecoDoPedido, cliente: contaSel?.cliente } : null}
              entregaConfig={configFiscalVenda?.entregaNfce}
              conta={contaSel}
              subtotal={subtotalSel}
              taxaPct={taxaPct}
              taxaRemovida={taxaRemovida}
              taxaValor={taxaValorSel}
              acrescimo={acrescimoSel}
              descontoManual={descontoManualSel}
              descontoCupom={descontoCupom}
              cupomCodigo={cupomSel?.codigo || ""}
              total={totalCobrar}
              pagamentos={pagamentosSel}
              recebido={recebidoEfetivo}
              troco={trocoSel}
              pontosGanhar={pontosGanhar}
              mostraNota={nfceNaLoja || nfeNaLoja}
              notaCaixa={notaCaixa}
              onNotaChange={setNotaCaixa}
              nfeDisponivel={nfeNaLoja}
              entregaDisponivel={entregaNaLoja}
              emiteNota={nfceNaLoja}
            />
            )}
          </div>
        </div>
      )}

      <PdvBarraAcao
        estado={{
          temConta, passo, temItens: pedidosSel.some((o) => (o.items || []).length > 0), restante: restanteSel, podeFechar,
          total: totalCobrar > 0 ? totalCobrar : totalSel,
          emiteNota: tipoNotaTela === "nfce" || tipoNotaTela === "nfe", nfe: tipoNotaTela === "nfe", balcao: tipoNotaTela === "balcao",
        }}
        fechando={processando}
        onFuncoes={() => setPaletaAberta(true)}
        onAcao={(a) => { if (a === "receber") setPasso(1); else if (a === "continuar") setPasso(2); else if (a === "fechar") confirmarEFinalizar(); }}
      />
      <PdvLinhaMensagens
        alertas={[
          chamadosAbertos.filter((c) => c.tipo === "garcom").length > 0
            ? `${chamadosAbertos.filter((c) => c.tipo === "garcom").length} mesa(s) chamando garçom`
            : null,
          ...alertasFiscaisPdv.slice(0, 2).map((a) => a?.texto).filter(Boolean),
          vendasSemNota.length > 0 ? `${vendasSemNota.length} venda(s) sem nota fiscal` : null,
        ]}
      />
      <PdvRodapeAtalhos
        onAtalho={onCliqueAtalhoFixo}
        desabilitadas={{ F6: !temConta, F7: !temConta, F8: !temConta, F9: !temConta || restanteSel <= 0.001, F10: !temConta, F12: !temConta }}
      />
      {/* Sem rodapé: a conexão só aparece quando há problema. */}
      {!conexaoOk && (
        <p role="status" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full border border-[#F38525] bg-white px-4 py-2 text-xs font-semibold text-[#8A4B0D] shadow-lg">
          Reconectando…
        </p>
      )}

      {modal === "incluir" && (
        <ModalIncluirProduto
          products={products}
          onIncluir={incluirProduto}
          onFechar={() => setModal(null)}
          exigeComanda={produtosBloqueados}
          fidelidadeAtiva={fidAtiva}
          clienteIdentificado={clienteIdentificado}
          prefixoLoja={lojaInfo?.prefixo || ""}
          processando={acaoProcessando}
        />
      )}
      {modal === "novaVenda" && (
        <ModalIncluirProduto
          products={products}
          onIncluir={criarVendaAvulsa}
          onFechar={() => setModal(null)}
          exigeComanda
          comandaInicial={comandaNovaVenda}
          tituloPersonalizado={novaVendaModo === "balcao" ? "Nova venda balcão" : "Nova comanda"}
          subtituloPersonalizado="Escolha o primeiro produto para abrir a venda"
          avisoComandaPersonalizado={novaVendaModo === "balcao"
            ? "Comanda gerada automaticamente — pode trocar se preferir."
            : "Informe a comanda do cliente."}
          fidelidadeAtiva={fidAtiva}
          clienteIdentificado={false}
          prefixoLoja={lojaInfo?.prefixo || ""}
          processando={acaoProcessando}
        />
      )}
      {modal === "cliente" && contaSel && (
        <ModalCliente
          cliente={contaSel.cliente}
          telefone={contaSel.telefone}
          onSalvar={salvarCliente}
          onFechar={() => setModal(null)}
          salvando={acaoProcessando}
        />
      )}
      {modal === "transferir" && contaSel && (
        <ModalTransferirMesa
          mesaAtual={contaSel.mesa}
          mesas={mesas}
          mesasOcupadas={mesasOcupadasNums}
          onConfirmar={confirmarTransferencia}
          onFechar={() => setModal(null)}
          processando={acaoProcessando}
        />
      )}
      {modal === "separar" && contaSel && (
        <ModalSepararItens
          itens={itensParaSeparar}
          mesas={mesas}
          mesaAtual={contaSel.mesa}
          mesasOcupadas={mesasOcupadasNums}
          onConfirmar={confirmarSeparacao}
          onFechar={() => setModal(null)}
          processando={acaoProcessando}
        />
      )}
      {excluirPendente && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Confirmar exclusão" className="w-full max-w-sm rounded-3xl border border-[var(--pp-border)] bg-white p-5 shadow-2xl">
            <h2 className="text-base font-black text-[var(--pp-text)]">Excluir produto?</h2>
            <p className="mt-2 text-sm font-semibold text-[var(--pp-text-body)]">
              Remover <strong className="text-[var(--pp-text)]">{excluirPendente.quantity}x {excluirPendente.name}</strong> desta conta?
              Exige o PIN de um supervisor (seção 7 da V3) e fica registrado na auditoria.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setExcluirPendente(null)} className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-black text-[var(--pp-text-body)]">
                Cancelar
              </button>
              <button
                type="button"
                disabled={acaoProcessando}
                onClick={() => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "excluirItem" }); }}
                className="min-h-11 rounded-2xl border border-[var(--pp-danger)]/40 bg-[var(--pp-danger-soft)] text-sm font-black text-[var(--pp-danger)] disabled:opacity-60"
              >
                {acaoProcessando ? "Removendo…" : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}
      {modal === "historico" && contaSel && (
        <ModalHistoricoMesa
          mesa={contaSel.mesa}
          pedidos={historicoMesaPedidos}
          onFechar={() => setModal(null)}
        />
      )}
      {ajudaAberta && (
        <PdvAjuda
          contexto={{
            nomeLoja: lojaInfo?.nome,
            formasPagamento: formasAtivas,
            fidelidadeAtiva: fidAtiva,
            pontosPorReal,
            valorPorPonto,
            totalMesas: mesasPainel.length,
            taxaServico: taxaPct,
          }}
          onFechar={() => setAjudaAberta(false)}
        />
      )}
      {modal === "identificar" && contaSel && (
        <ModalIdentificarCliente
          clientes={clientesComPontos}
          telefoneInicial={contaSel.telefone}
          nomeInicial={contaSel.cliente}
          pontosPorReal={pontosPorReal}
          onConfirmar={identificarCliente}
          onFechar={() => setModal(null)}
          salvando={acaoProcessando}
        />
      )}
      {modal === "dividir" && contaSel && (
        <ModalDividirConta
          total={totalCobrar}
          restante={restanteSel}
          itens={itensParaSeparar.map((it) => ({
            key: it.key,
            name: it.name,
            quantity: it.quantity,
            total: (Number(it.price) || 0) * (Number(it.quantity) || 0) * (1 + (taxaRemovida ? 0 : taxaPct) / 100),
          }))}
          comandas={cardsComanda.filter((c) => c.contaKey === contaSel.key).map((c) => ({ comanda: c.comanda, total: c.total }))}
          progresso={progressoDivisao[contaSel.key] || null}
          onAplicar={(valor, infoPessoas) => {
            setBufferEntrada(valor > 0 ? String(Math.round(valor * 100)) : "");
            if (infoPessoas) {
              const key = contaSel.key;
              setProgressoDivisao((cur) => ({
                ...cur,
                [key]: { pessoas: infoPessoas.pessoas, cotasPagas: Math.min(infoPessoas.pessoas, (cur[key]?.cotasPagas || 0) + infoPessoas.cotas) },
              }));
            }
            setModal(null);
            setPainelMobile("pagamento");
            notify("success", `Valor de ${formatCurrency(valor)} pronto para receber. Escolha a forma e toque em OK.`);
          }}
          onFechar={() => setModal(null)}
        />
      )}
      {modal === "observacoes" && contaSel && (
        <ModalObservacoes
          mesa={contaSel.mesa}
          obsItens={obsItens}
          valorInicial={lerObsInterna(lojaInfo?.id, contaSel.mesa)}
          onSalvar={(texto) => {
            salvarObsInterna(lojaInfo?.id, contaSel.mesa, texto);
            notify("success", "Observação interna salva.");
            setModal(null);
          }}
          onFechar={() => setModal(null)}
        />
      )}

      <PdvPaletaFuncoes
        aberta={paletaAberta}
        funcoes={funcoesPdv}
        atalho={atalhoFuncoes}
        onAtalhoChange={(tecla) => { if (salvarAtalhoFuncoes(tecla)) { setAtalhoFuncoes(tecla); notify("success", `Atalho da paleta: tecla "${tecla.toUpperCase()}".`); } }}
        onFechar={() => setPaletaAberta(false)}
        onExecutar={(f) => { setPaletaAberta(false); f.executar(); }}
        onBloqueada={(txt) => notify("error", txt)}
      />
      {ajusteModal && (
        <PdvModalAjuste
          tipo={ajusteModal}
          valorAtual={ajusteModal === "desconto" ? descontoManualSel : ajusteModal === "acrescimo" ? acrescimoSel : 0}
          compra={ajusteModal === "cupom" ? null : subtotalSel}
          limite={ajusteModal === "acrescimo" ? parametrosCaixa.acrescimo : parametrosCaixa.desconto}
          motivoAtual={motivoAjusteSel}
          processando={cupomProcessando}
          onConfirmar={(v, motivo) => { if (ajusteModal === "cupom") aplicarCupom(v, () => setAjusteModal(null)); else { aplicarAjusteConfirmado(ajusteModal, v, motivo); setAjusteModal(null); } }}
          onRemover={() => { patchAjuste(ajusteModal === "desconto" ? { desconto: 0 } : { acrescimo: 0 }); setAjusteModal(null); }}
          onFechar={() => setAjusteModal(null)}
          onPedirAutorizacaoSupervisor={ajusteModal === "cupom" ? undefined : (valor, motivo) => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "ajuste", valor, motivo }); }}
        />
      )}
      {autorizacaoPendente && (
        <PdvSenhaSupervisor
          titulo="Autorização do supervisor"
          descricao={autorizacaoPendente.tipo === "excluirItem"
            ? "Cancelar este item exige o PIN de um supervisor."
            : autorizacaoPendente.tipo === "estornoPagamento"
              ? "Estornar este pagamento exige o PIN de um supervisor."
              : "Valor acima do limite — exige o PIN de um supervisor."}
          erro={autorizacaoErro}
          processando={autorizacaoProcessando}
          onConfirmar={confirmarAutorizacaoSupervisor}
          onFechar={() => { setAutorizacaoPendente(null); setAutorizacaoErro(""); }}
        />
      )}

      {sucesso && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div role="status" className="w-full max-w-sm rounded-3xl border border-[var(--pp-border)] bg-white p-6 text-center shadow-2xl">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--pp-success)] text-white">
              <IconCheck width={26} height={26} />
            </span>
            <h2 className="mt-3 text-xl font-black text-[var(--pp-text)]">Pagamento concluído</h2>
            <p className="text-sm text-[var(--pp-text-body)]">{sucesso.mesa}</p>
            <p className="mt-2 text-2xl font-black text-[var(--pp-text)]">{formatCurrency(sucesso.total)}</p>
            {sucesso.desconto > 0 && (
              <p className="text-xs font-bold text-[#1F7A3D]">Cupom {sucesso.cupom} · −{formatCurrency(sucesso.desconto)}</p>
            )}
            {sucesso.pontosGanhos > 0 && (
              <p className="text-xs font-bold text-[#1F7A3D]">Cliente ganhou {sucesso.pontosGanhos} pontos</p>
            )}
            {sucesso.notaFiscal && sucesso.notaFiscal.estado !== "fora" && !notaJaMostradaNoModal && (
              <AvisoNotaFiscal nota={sucesso.notaFiscal} onImprimir={imprimirNotaFiscal} />
            )}
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => imprimirComprovanteAuto(sucesso, sucesso.externo ? "entrega" : "completo")}
                className="btn-laranja flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black text-[#012E46]"
              >
                <IconImpressora width={16} height={16} />
                {sucesso.externo ? "Imprimir retirada / entrega" : "Imprimir comprovante completo"}
                <kbd className="ml-1 rounded border border-[#012E46]/30 bg-white/50 px-1.5 text-[10px]">P</kbd>
              </button>
              {!sucesso.externo && (
                <button
                  type="button"
                  onClick={() => imprimirComprovanteAuto(sucesso, "simplificado")}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-black text-[var(--pp-text-body)]"
                >
                  <IconImpressora width={16} height={16} /> Cupom simplificado do cliente
                  <kbd className="ml-1 rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">C</kbd>
                </button>
              )}
              <button type="button" onClick={() => setSucesso(null)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-black text-[var(--pp-text-body)]">
                Voltar ao PDV <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">Esc</kbd>
              </button>
            </div>
          </div>
        </div>
      )}

      {emissaoFiscalModal && (
        <PdvEmissaoFiscalModal
          nfe={emissaoFiscalModal.nfe}
          numero={emissaoFiscalModal.numero}
          passos={emissaoFiscalModal.passos}
          resultado={emissaoFiscalModal.resultado}
          onVisualizar={visualizarNotaFiscal}
          onSalvar={salvarNotaFiscal}
          onFechar={() => setEmissaoFiscalModal(null)}
        />
      )}
    </div>
  );
}
