import { confirmar } from "../../lib/confirmar.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { semFormaIfood } from "../../lib/ifood";
import { X } from "lucide-react";
import { IconCheck, IconImpressora } from "../../components/PrimeIcons";
import PdvTopoCaixa from "./PdvTopoCaixa";
import PdvListaUnica from "./PdvListaUnica";
import PdvStatsBar from "./PdvStatsBar";
import PdvMobileNav from "./PdvMobileNav";
import PdvMesaDetail from "./PdvMesaDetail";
import PdvVendaCentro from "./PdvVendaCentro";
import PdvPesarPrato from "./PdvPesarPrato";
import PdvCancelarConta from "./PdvCancelarConta";
import PdvCancelarNfce from "./PdvCancelarNfce";
import PdvPesagemComanda from "./PdvPesagemComanda";
import PdvVendaResumo from "./PdvVendaResumo";
import PdvReceberPagamento from "./PdvReceberPagamento";
import PdvPreContaModal from "./PdvPreContaModal";
import PdvPagamentoParcial from "./PdvPagamentoParcial";
import { abertoPorLinha, demonstrativoDaConta, estornarParcial, itensDaDivisao, parciaisDaConta, receberParcial, useContaParciais } from "../../lib/contaParcial";
import PdvPaletaFuncoes from "./PdvPaletaFuncoes";
import { catalogoFuncoes, teclaAbrePaleta, lerAtalhoFuncoes, salvarAtalhoFuncoes } from "./pdvFuncoes";
import { ehAdministrador, TELAS_EXTERNAS_FISCAIS } from "../../lib/telasExternasFiscais";
import PdvPassos from "./PdvPassos";
import PdvPassoFechar from "./PdvPassoFechar";
import PdvRodapeAtalhos from "./PdvRodapeAtalhos";
import { resolverAtalho, atalhoBloqueiaPadraoDoNavegador, foraDeCampoDeTexto } from "./pdvAtalhos";
import {
  lerAtalhosPersonalizadosPdv, teclaPadraoEquivalente,
  lerAtalhosCtrlPersonalizados, teclaPadraoEquivalenteCtrl,
} from "../../lib/pdvAtalhosLayout";
import PdvDesconto from "./PdvDesconto";
import PdvAcrescimo from "./PdvAcrescimo";
import PdvSangria from "./PdvSangria";
import PdvFechamentoCaixa from "./PdvFechamentoCaixa";
import PdvFitaFechamentoCaixa from "./PdvFitaFechamentoCaixa";
import { resumoDoCaixa, resumoPorFinalizadora } from "../../lib/caixaResumo";
import { montarRelatorioFechamento } from "../../lib/relatorioFechamentoCaixa";
import PdvNovaVenda from "./PdvNovaVenda";
import PdvCupom from "./PdvCupom";
import PdvConfiguracoes from "./PdvConfiguracoes";
import { lerConfigPdv, salvarConfigPdv } from "./pdvConfigEstabelecimento";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";
import { verificarPinSupervisor } from "../../lib/supervisorPdv";
import PdvFaixaTurno from "./PdvFaixaTurno";
import { useAtualizacaoCaixa } from "../../lib/useAtualizacaoCaixa";
import { AvisoVersaoNovaCaixa } from "../../components/AvisoVersaoNova";
import PdvReceberDividido from "./PdvReceberDividido";
import PdvConsultaPreco from "./PdvConsultaPreco";
import ModalIdentificarCliente from "./PdvIdentificarCliente";
import PdvVincularConvenio from "./PdvVincularConvenio";
import { criarClienteConvenio, vincularClienteConvenio } from "../../lib/supabase";
import PdvAjuda from "./PdvAjuda";
import {
  ModalCliente,
  ModalHistoricoMesa,
  ModalIncluirProduto,
  ModalObservacoes,
  ModalSepararItens,
  ModalTransferirMesa,
  ModalJuntarMesas,
} from "./PdvModais";
import {
  chaveConta,
  ehMesaBalcao,
  categoriaDaConta,
  clienteEhVip,
  combinaBusca,
  contaCombinaNumero,
  numeroDaBuscaDigitada,
  ehPedidoExterno,
  formaPermiteTroco,
  formatCurrency,
  itemDeProduto,
  itemPorPeso,
  produtoPorPeso,
  nomeClienteDe,
  normalizarBusca,
  numeroMesaDe,
  orderTotal,
  mesaTemChamadoGarcom,
  resumoCozinha,
  rotuloMesa,
  situacaoMesaVisual,
  statusPedidosConta,
  textoBuscaConta,
  rotuloPedidosDaConta,
} from "./pdvHelpers";
import { useChamadosMesaPdv } from "./useChamadosMesaPdv";
import { detalhesCupomUi } from "./pdvCupomValidacao";
import { composicaoDaConta } from "../../lib/fiscal/vendaFiscal";
import { seloFiscalDaConta, PREVIA_FISCAL_PDV_ATIVA } from "../../lib/fiscal/seloFiscal";
import { emitirNotaDaVenda, EMISSAO_FISCAL_PDV_ATIVA, ambienteNfceDaLoja, ambienteNfeDaLoja, postarApiFiscal, dadosDaNotaNoCaixa, motivoSemNota, NOTA_VAZIA, upsertPasso } from "../../lib/fiscal/emissaoPdv";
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
import { imprimirViaAcbr, abrirGavetaViaAcbr } from "../../lib/fiscal/acbrEscPos";
import AvisoNotaFiscal from "../../components/fiscal/AvisoNotaFiscal";
import PdvEmissaoFiscalModal from "./PdvEmissaoFiscalModal";
import { cobraTaxaServico } from "../../lib/taxaServico";
import { emCentavos, limiteEmReais, resumoDosPedidos, taxaEntregaDoPedido, taxaEntregaDosPedidos, totalDoPedido, valorDaTaxa } from "../../lib/parametrosCaixa";
import { pontosDaVenda, pontosDoCliente, reaisDosPontos } from "../../lib/fidelidade";
import { useParametrosCaixa } from "../../hooks/useParametrosCaixa";
import PdvDespachar from "./PdvDespachar.jsx";
import { despachoDaConta } from "../../lib/entregadoresApi";
import { numeroPedido } from "../../lib/numeroPedido";
import {
  abrirCupomTermico,
  escreverCupomTermico,
  htmlComprovanteCompletoPagamento,
  htmlComprovanteEntregaRetirada,
  htmlConferenciaMesa,
  htmlCupomClienteSimplificado,
  htmlPreConta,
  htmlPreContaPorParte,
  imprimirComprovanteConvenio,
  imprimirComprovanteSangria,
  imprimirRelatorioFechamento,
  imprimirPedidosProducaoPorSetor,
  montarCtxConta,
} from "./pdvCuponsTermicos";

function chaveObsInterna(lojaId, mesa) {
  return `pedidoPrime:obsInterna:${lojaId || "geral"}:${mesa || "-"}`;
}

/** Anotação interna: por mesa (como sempre); no balcão, por comanda (cada cliente é uma conta). */
function refObsConta(conta) {
  return conta && ehMesaBalcao(conta.mesa) ? conta.key : conta?.mesa;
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
  blocoIfood,
  // Cadastro de comandas da loja (tab_comandas): Nova venda e Pesagem por comanda conferem a comanda lida.
  comandasRegistradas = [],
  mesas = [],
  clientes = [],
  baixarComandas = async () => {},
  formasPagamento = [],
  lojaInfo,
  currentUser,
  caixaAberto = null,
  operadorCaixaAtual = null,
  fetchMovimentosCaixa = null,
  registrarMovimentoCaixa = null,
  empresasConvenio = [], // migration 258/267: razão social/CNPJ p/ o comprovante de convênio assinado
  auditar = () => {},
  conexaoOk = true,
  editarItensPedido = async () => {},
  criarPedidoCaixa = async () => null,
  // Cancelar a conta inteira (App.jsx → app_pedido_atualizar_status), depois do PIN do supervisor.
  cancelarContaCaixa = async () => ({ ok: false, erro: "Cancelar conta indisponível." }),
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
  onVoltarPainelAdmin,
  // Etapa 1c (fiscal): emitente da loja, contexto de regras e configuração de venda.
  emitenteFiscal = null,
  ctxFiscal = SEM_CTX_FISCAL,
  configFiscalVenda = SEM_CONFIG_FISCAL,
  supabase = null,
  impressoras = [],
  // Atalho do aviso de nota com problema (AvisoFiscalPdv) direto para Fiscal › Notas Emitidas.
  onAbrirNotasFiscais = null,
  // Fechar caixa (F12, barra superior): quando `fecharCaixa` é passada, abre a tela de
  // conferência cega de verdade (PdvFechamentoCaixa, mockup 05/12/2026) sem sair do PDV;
  // `onAbrirFecharCaixa` continua como fallback (ex.: nenhum caixa aberto ainda) e também
  // é o que habilita o rodapé "F12" mesmo sem a função de fechar de verdade disponível.
  onAbrirFecharCaixa = null,
  fecharCaixa = null,
  // Auditoria da loja (App.jsx, fetchAuditoria) — usada só pro Relatório de Fechamento de
  // Caixa (F12) reconstruir descontos/cupons/cancelamentos/reimpressões da sessão; limitada
  // às últimas 500 entradas da loja (ver App.jsx), então um caixa MUITO movimentado pode
  // perder entradas antigas — limitação conhecida, nunca um número inventado por causa dela.
  auditoria = [],
}) {
  // ───────────────────────────────────────────────────────────────────────
  // ESTADO LOCAL DA TELA — cada bloco comentado indica a seção da V3 que atende.
  // ───────────────────────────────────────────────────────────────────────
  // Taxa e limites vêm da empresa (migration 218); o servidor confere tudo de novo no fechamento.
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const SERVICE_FEE = parametrosCaixa.taxaServico;
  const taxaPct = SERVICE_FEE.enabled && SERVICE_FEE.chargingRule !== "nao_cobrar" ? SERVICE_FEE.percent : 0;

  // Configurações por estabelecimento (seção 10 da V3): aba inicial da central e modo
  // balcão — guardadas por aparelho/loja (ver pdvConfigEstabelecimento.js).
  const [configPdv, setConfigPdv] = useState(() => lerConfigPdv(lojaInfo?.id));
  const [configPdvAberta, setConfigPdvAberta] = useState(false);
  // Canal/aba da central de atendimento: vestigial após a lista única (PdvListaUnica)
  // substituir as abas Mesas/Delivery/Comandas/Em aberto/Clientes — mantido só para não
  // quebrar trocarCanal() (usado por vários handlers) e a configuração "aba inicial"
  // existente (seção 10), que hoje não tem mais efeito visível na tela.
  const [, setCanal] = useState(() => configPdv.abaInicial);
  const [busca, setBusca] = useState("");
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
  // Atalhos fixos (F2–F12) remapeados pela tela "Atalhos do Caixa" (Configurações →
  // Financeiro). Preferência do aparelho/loja (localStorage) — ver src/lib/pdvAtalhosLayout.js.
  const [atalhosPdvPersonalizados] = useState(() => lerAtalhosPersonalizadosPdv(lojaInfo?.id));
  const [atalhosCtrlPersonalizados] = useState(() => lerAtalhosCtrlPersonalizados(lojaInfo?.id));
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
  // Seleção de item por teclado (seção 3.4/6, mockup 05/12/2026): achado testando o Del
  // em homologação — o hint do rodapé ("↑↓ seleciona o item · +/− altera quantidade · Del
  // cancela o item") nunca tinha sido implementado, só existiam os botões de clique por
  // linha. Guarda a `key` (mesmo formato "<orderId>-<index>" de itensParaSeparar/PdvVendaCentro);
  // some sozinha quando o item some da lista ou a conta muda (chave deixa de bater).
  const [itemFocoKey, setItemFocoKey] = useState(null);
  // "+Venda balcão" (comanda automática) ou "+Comanda" (operador digita), seção 3.2 da V3.
  const [comandaNovaVenda, setComandaNovaVenda] = useState("");
  const [excluirPendente, setExcluirPendente] = useState(null); // { orderId, index, name, quantity }
  // Autorização de supervisor por PIN (seção 4.3/7 da V3): desconto/acréscimo acima
  // do limite, e cancelar item. null | { tipo: "excluirItem" } | { tipo: "ajuste", valor, motivo }
  const [autorizacaoPendente, setAutorizacaoPendente] = useState(null);
  const [autorizacaoErro, setAutorizacaoErro] = useState("");
  const [autorizacaoProcessando, setAutorizacaoProcessando] = useState(false);
  const [acaoProcessando, setAcaoProcessando] = useState(false);
  // Sangria de caixa (F11, mockup 05/12/2026): movimentos do caixa aberto, carregados
  // junto quando o caixa muda — mesma conta da tela de Fechamento de Caixa (caixaResumo.js).
  const [sangriaModal, setSangriaModal] = useState(false);
  const [fechamentoModal, setFechamentoModal] = useState(false);
  // Prévia do Relatório de Fechamento (F12) depois de encerrar — { relatorio, meta } | null.
  const [fitaFechamentoModal, setFitaFechamentoModal] = useState(null);
  const [movimentosCaixa, setMovimentosCaixa] = useState([]);
  useEffect(() => {
    let vivo = true;
    const carregar = caixaAberto?.id && fetchMovimentosCaixa
      ? fetchMovimentosCaixa(caixaAberto.id).catch(() => [])
      : Promise.resolve([]);
    carregar.then((m) => { if (vivo) setMovimentosCaixa(m || []); });
    return () => { vivo = false; };
  }, [caixaAberto?.id, fetchMovimentosCaixa]);
  // Achado testando um fechamento completo em homologação: movimentosCaixa só recarregava na
  // ABERTURA do caixa (efeito acima) — uma venda feita durante o turno nunca atualizava esse
  // estado sozinha, então o "esperado" da Sangria (F11) e do Fechamento (F12) podia ficar
  // desatualizado (mostrou "0 vendas" com uma venda real já registrada no banco). Chamada antes
  // de abrir os dois, pra sempre partir do que está no banco agora, não do que tinha na abertura.
  function recarregarMovimentosCaixa() {
    if (!fetchMovimentosCaixa || !caixaAberto?.id) return Promise.resolve();
    return fetchMovimentosCaixa(caixaAberto.id).then((m) => setMovimentosCaixa(m || [])).catch(() => {});
  }
  const resumoCaixaSangria = useMemo(() => resumoDoCaixa(movimentosCaixa, caixaAberto?.valorAbertura || 0), [movimentosCaixa, caixaAberto?.valorAbertura]);
  const sangriasHojeMovs = useMemo(() => movimentosCaixa.filter((m) => m.tipo === "sangria"), [movimentosCaixa]);
  const sangriasHojeUltimaHora = useMemo(() => {
    const ultima = sangriasHojeMovs[sangriasHojeMovs.length - 1];
    const iso = ultima?.criadoEmISO || ultima?.createdAtISO || ultima?.criadoEm || null;
    if (!iso) return "";
    try { return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
  }, [sangriasHojeMovs]);
  // Mobile/tablet: Conta (produtos) | Mesa | Pagar — abre em Conta (pedido em destaque).
  const [painelMobile, setPainelMobile] = useState("conta");
  // Delivery: pagar vários pedidos/comandas no mesmo fechamento.
  const [deliveryMultiAtivo, setDeliveryMultiAtivo] = useState(false);
  const [deliveryIdsSel, setDeliveryIdsSel] = useState([]);
  const processandoRef = useRef(false);
  // Ponte pros atalhos Alt+M/D/C/A/L (seção 6) — a lista única controla o filtro
  // internamente (ver PdvListaUnica.jsx); achado testando os 5 atalhos em
  // homologação: eles só gravavam no `canal` vestigial, sem efeito na tela.
  const listaUnicaRef = useRef(null);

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
  // A finalizadora "iFood" é só da integração: não é opção de recebimento (mas entra no fechamento).
  const formasDoCaixa = useMemo(() => semFormaIfood(formasAtivas), [formasAtivas]);
  const formaPadrao = useMemo(
    () => formasDoCaixa.find((f) => /dinheiro|espécie|especie/i.test(f.nome || "")) || formasDoCaixa[0] || null,
    [formasDoCaixa],
  );
  const formaAtual = formaSelecionada
    && (formaSelecionada.pontos || formasDoCaixa.some((f) => f.id === formaSelecionada.id || f.nome === formaSelecionada.nome))
    ? formaSelecionada
    : formaPadrao;

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3 — Central de atendimento: dados derivados por aba (Mesas,
  // Delivery, Comandas, Em aberto, Clientes), a partir dos pedidos reais.
  // ───────────────────────────────────────────────────────────────────────
  const contasAbertas = useMemo(() => {
    const configCrm = lojaInfo?.configCrm || {};
    // Capacidade cadastrada por nº de mesa (coluna central do mockup, 04/12/2026:
    // "N pessoas" no subtítulo) — mesmo cadastro já usado pela grade de mesas
    // (mesasPainel), não um número inventado.
    const capacidadePorNumero = {};
    mesas.filter((m) => m.active !== false).forEach((m) => {
      const n = Number(m.numero);
      if (Number.isFinite(n) && n > 0 && capacidadePorNumero[n] == null && m.capacidade) {
        capacidadePorNumero[n] = m.capacidade;
      }
    });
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
          // Garçom (coluna central do mockup, 04/12/2026): campo real do pedido
          // (r.garcom em src/lib/supabase.js) — não um dado inventado.
          garcom: o.garcom || "",
          // Pessoas (idem, subtítulo "· N pessoas"): capacidade cadastrada da mesa,
          // quando a conta é de mesa — null para balcão/comanda/delivery.
          pessoas: capacidadePorNumero[numeroMesaDe(o.table)] || null,
        };
      }
      const m = mapa[key];
      m.comandas.add(o.command);
      m.pedidosIds.push(o.id);
      m.pedidos.push(o);
      m.subtotal += orderTotal(o);
      if (o.createdAtISO && (!m.aberturaISO || o.createdAtISO < m.aberturaISO)) m.aberturaISO = o.createdAtISO;
      if (!m.cliente) m.cliente = nomeClienteDe(o, clientes);
      if (!m.garcom && o.garcom) m.garcom = o.garcom;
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
  }, [orders, taxaPct, clientes, lojaInfo?.configCrm, mesas]);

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
  // Despacho da entrega (não em "Pagar vários"): é por PEDIDO. Mesmo cliente com 2 pedidos
  // de entrega cai na mesma conta (comanda EXT-…) — cada pedido pronto sai com o seu
  // entregador e o seu código; com mais de um, o botão abre a escolha do pedido.
  const despachoConta = despachoDaConta({ multiPagamento: !!contaSel?.multiPagamento, pedidos: pedidosSel, numero: numeroPedido });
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

  // Cupom validado para esta conta — o desconto reduz o que será cobrado.
  const cupomSel = (contaSel && cupomPorConta[contaSel.key]) || null;
  const descontoCupom = Math.min(Number(cupomSel?.desconto) || 0, totalSel);
  // Taxa de entrega guardada nos pedidos (migration 291): entra depois do cupom, como no servidor
  // (o cupom não abate a entrega e os limites de desconto/acréscimo continuam sobre os itens).
  const taxaEntregaSel = taxaEntregaDosPedidos(pedidosSel);
  const totalCobrar = Math.max(0, emCentavos(totalSel) - emCentavos(descontoCupom) + emCentavos(taxaEntregaSel)) / 100;

  // O cupom foi calculado sobre um total: se a conta mudar (item, taxa, desconto), recalcula no banco
  // para a tela não mostrar um valor diferente do que o servidor vai cobrar.
  const chaveCupom = contaSel?.key ?? null;
  useEffect(() => {
    if (!cupomSel || !chaveCupom || cupomSel.base === totalSel) return undefined;
    let vivo = true;
    const tirar = (cur) => { const next = { ...cur }; delete next[chaveCupom]; return next; };
    validarCupom({ codigo: cupomSel.codigo, valorConta: totalSel, canal: canalDaConta() })
      .then((r) => {
        if (!vivo) return;
        if (r?.ok) {
          setCupomPorConta((cur) => cur[chaveCupom] ? { ...cur, [chaveCupom]: { ...cur[chaveCupom], desconto: Number(r.desconto) || 0, base: totalSel } } : cur);
          return;
        }
        setCupomPorConta(tirar);
        setCupomStatusUi({ status: r?.status || "nao_encontrado", motivo: r?.motivo, minimoCompra: r?.minimoCompra });
        notify("error", r?.motivo || "O cupom não vale mais para esta conta e foi retirado.");
      })
      .catch(() => {}); // sem rede: mantém; o servidor confere no fechamento
    return () => { vivo = false; };
  }, [chaveCupom, cupomSel?.codigo, cupomSel?.base, totalSel]); // eslint-disable-line react-hooks/exhaustive-deps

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

  /** Sangria (F11): grava o movimento, reimprime o comprovante em 2 vias e atualiza o resumo do caixa. */
  async function confirmarSangria(valor, motivo, observacao, autorizadoPor) {
    if (!registrarMovimentoCaixa) return;
    const dinheiroAntes = resumoCaixaSangria.esperadoEmDinheiro;
    const descricao = [motivo, observacao].filter(Boolean).join(" — ");
    const ok = await registrarMovimentoCaixa("sangria", valor, descricao);
    if (!ok) return;
    if (fetchMovimentosCaixa && caixaAberto?.id) {
      fetchMovimentosCaixa(caixaAberto.id).then((m) => setMovimentosCaixa(m || [])).catch(() => {});
    }
    imprimirComprovanteSangria({
      lojaInfo,
      caixaNumero: caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : "",
      operadorNome: operadorCaixaAtual?.nome || currentUser?.name || "",
      autorizadoPorNome: autorizadoPor?.nome || "",
      valor,
      motivo,
      observacao,
      dinheiroAntes,
      dinheiroDepois: Math.max(0, Math.round((dinheiroAntes - valor) * 100) / 100),
    });
    setSangriaModal(false);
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
      // Cancelar conta (todos os pedidos da comanda/mesa), com o supervisor que autorizou no motivo.
      if (autorizacaoPendente.tipo === "cancelarConta") {
        const { pedidoIds, motivo, titulo } = autorizacaoPendente;
        // O PIN vai junto: o servidor confere de novo e cancela com a autoridade do supervisor (migration 304).
        const rc = await cancelarContaCaixa(pedidoIds, motivo, { pin, autorizadoPor: r.usuario?.nome || "supervisor" });
        if (!rc?.ok) { setAutorizacaoErro(rc?.erro || "Não foi possível cancelar a conta."); return; }
        auditar("cancelar_conta_caixa", "pedido", pedidoIds[0] || null, {
          conta: titulo, pedidos: pedidoIds, motivo,
          autorizadoPor: r.usuario?.nome || null, autorizadoPorId: r.usuario?.id ?? null,
        });
        notify("success", `Conta ${titulo} cancelada.`);
        if (contaSel) limparEstadoDaConta(contaSel.key);
        setAutorizacaoPendente(null);
        setSelecionadaKey(null);
        return;
      }
      if (autorizacaoPendente.tipo === "ajuste") {
        aplicarAjusteConfirmado(ajusteModal, autorizacaoPendente.valor, autorizacaoPendente.motivo, r.usuario);
        setAjusteModal(null);
      } else if (autorizacaoPendente.tipo === "excluirItem") {
        await confirmarExclusaoItem(r.usuario);
      } else if (autorizacaoPendente.tipo === "estornoPagamento") {
        const re = await removerPagamentoParcial(autorizacaoPendente.pagamentoId, r.usuario, pin);
        if (!re.ok) { setAutorizacaoErro(re.erro); return; }
      } else if (autorizacaoPendente.tipo === "sangria") {
        await confirmarSangria(autorizacaoPendente.valor, autorizacaoPendente.motivo, autorizacaoPendente.observacao, r.usuario);
      } else if (autorizacaoPendente.tipo === "fecharCaixa") {
        await confirmarFechamentoCego(autorizacaoPendente.informados, autorizacaoPendente.cedulasDinheiro, r.usuario);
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
  // Convênio é obrigatório ter cliente vinculado (pedido do usuário, 04/12/2026): o aviso acima
  // trava o "Registrar" (confirmarDesabilitado) e oferece o botão que abre o cadastro/vínculo na hora.
  const mensagemClientePdv = avisoConvenioPdv
    ? { texto: avisoConvenioPdv, tom: "text-[var(--pp-warning-text)]", acao: "convenio" }
    : avisoCliente || (contaSel && !clienteIdentificado
      ? { texto: "Cliente não identificado — sem pontos nesta compra", tom: "text-[var(--pp-text-muted)]" }
      : null);

  // Pagamento dividido: cada OK vira uma parcela; o painel cobra só o restante.
  // Pagamentos parciais gravados no banco (migration 324): valem em qualquer aparelho e entram junto
  // com as parcelas lançadas agora nesta tela.
  const { disponivel: parcialDisponivel, parciais, recarregar: recarregarParciais } = useContaParciais(supabase, lojaInfo?.id ?? null, orders);
  const parciaisSel = contaSel ? parciaisDaConta(parciais, contaSel.pedidosIds) : [];
  const parcelasLocaisSel = (contaSel && pagamentosPorConta[contaSel.key]) || [];
  const pagamentosSel = [
    ...parciaisSel.map((p) => ({ ...p, id: `srv-${p.id}`, parcialId: p.id, gravado: true })),
    ...parcelasLocaisSel,
  ];
  const demonstrativoSel = demonstrativoDaConta(pedidosSel, pagamentosSel);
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
      descontoManual: descontoManualSel, descontoCupom, taxaEntrega: taxaEntregaSel,
    }),
    pagamentos: [...(contaSel ? parciaisDaConta(parciais, contaSel.pedidosIds) : []), ...((contaSel && pagamentosPorConta[contaSel.key]) || [])],
    formas: formasPagamento,
    config: configFiscalVenda,
    ctxFiscal,
  }), [emitenteFiscal, pedidosSel, products, subtotalSel, taxaValorSel, acrescimoSel, descontoManualSel, descontoCupom, taxaEntregaSel, contaSel, pagamentosPorConta, parciais, formasPagamento, configFiscalVenda, ctxFiscal]);

  // E8: nota fiscal da venda (CPF/CNPJ na nota e NF-e para empresa).
  // Os dados digitados valem só para a conta em que foram digitados: CPF e endereço de um cliente não passam para outra conta.
  const [notaState, setNotaState] = useState({ key: null, valor: NOTA_VAZIA });
  const chaveDaNota = contaSel?.key ?? null;
  const notaCaixa = notaState.key === chaveDaNota ? notaState.valor : NOTA_VAZIA;
  const setNotaCaixa = (valor) => setNotaState({ key: chaveDaNota, valor });
  const nfceNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfceDaLoja(emitenteFiscal);
  const nfeNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfeDaLoja(emitenteFiscal);
  // NFC-e de entrega a domicílio: só quando a loja ligou em Configurações › Emissão (migration 206).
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
    if (!fidAtiva || !telefoneConta || pontosDisponiveisReais <= 0) return formasDoCaixa;
    return [...formasDoCaixa, {
      id: "__pontos",
      nome: "Pontos",
      tipo: "pontos",
      pontos: true,
      maxValor: pontosDisponiveisReais,
    }];
  }, [formasDoCaixa, fidAtiva, telefoneConta, pontosDisponiveisReais]);

  // Base de consulta da identificação: cliente da loja + saldo de pontos.
  const clientesComPontos = useMemo(
    () => clientes.map((c) => ({ ...c, pontos: fidCaixa?.saldoPorTelefone?.[c.telefone] ?? null })),
    [clientes, fidCaixa],
  );

  const formaEhPontos = !!formaAtual?.pontos;
  // Pontos ganhos: sobre o total pago (sem a parte paga com pontos) — a mesma conta do crédito.
  const pontosGanhar = (fidAtiva && telefoneConta && valorPorPonto > 0)
    ? pontosDoCliente(pontosDaVenda({
      pedidos: contaSel?.pedidos || [], total: Math.max(0, Math.min(recebidoEfetivo, totalCobrar) - taxaEntregaSel), pagoComPontos: pontosJaUsados,
      valorPorPonto, valorDoPedido: (o) => totalDoPedido(o, SERVICE_FEE) - taxaEntregaDoPedido(o),
    }), telefoneConta)
    : 0;

  // Fechamento: exige o total coberto pelas parcelas registradas.
  const podeFechar = !!contaSel
    && formasAtivas.length > 0
    && totalCobrar > 0
    && recebidoEfetivo + 0.001 >= totalCobrar;

  const produtosBloqueados = !!(contaSel && bloqueioProdutos[contaSel.key]);
  // Produto por peso escolhido em "Adicionar item"/"+ Comanda": { produto, comanda, destino }.
  const [pesagemPendente, setPesagemPendente] = useState(null);
  // Loja com comida por quilo (produto marcado "Vendido por peso"): mostra o "Pesar prato".
  const temProdutoPorPeso = useMemo(() => (products || []).some((p) => p.active !== false && produtoPorPeso(p)), [products]);
  // "Lançar em" da pesagem: mesa/balcão + código da comanda (o operador confere com o cartão).
  const comandasDaConta = (contaSel?.comandas || []).filter((c) => c && c !== contaSel?.mesa);
  const tituloContaPesagem = [contaSel?.mesa || "Conta", comandasDaConta.length ? `comanda ${comandasDaConta.join(", ")}` : ""].filter(Boolean).join(" · ");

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
    () => {
      if (!busca.trim()) return mesasPainel;
      const b = numeroDaBuscaDigitada(busca);
      // Número ("2", "mesa 5"): a mesa de mesmo número ou a conta que tem esse pedido/comanda.
      if (b) return mesasPainel.filter((m) => (b.tipo !== "comanda" && m.numero === b.n) || (m.conta && contaCombinaNumero(m.conta, m.conta.pedidos, busca)));
      return mesasPainel.filter((m) => combinaBusca(m.indiceBusca, busca));
    },
    [mesasPainel, busca],
  );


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
  // Pendências do Fechamento de Caixa (F12, mockup 05/12/2026): o mockup original tinha
  // "mesas abertas / pedidos por link / delivery a receber", mas o projeto não distingue
  // "por link" de delivery (mesmo ajuste já feito em PdvListaUnica.jsx) — aqui ficam os três
  // grupos que o sistema realmente sabe separar, com contagem real, nunca inventada. Reaproveita
  // categoriaDaConta (mesma classificação da tela Localizar/Mesa) — achado testando em
  // homologação: um `c.mesa` truthy sozinho não basta (comandas também têm texto em `mesa`),
  // contar assim marcava comanda aberta como "mesa aberta".
  const pendenciasFechamento = useMemo(() => {
    const categorias = contasAbertas.map(categoriaDaConta);
    return {
      mesasAbertas: categorias.filter((c) => c === "mesa").length,
      comandasAbertas: categorias.filter((c) => c === "comanda").length,
      balcaoAberto: categorias.filter((c) => c === "balcao").length,
      externoAberto: categorias.filter((c) => c === "delivery").length,
    };
  }, [contasAbertas]);
  const pagamentoPendente = contasAbertas.filter((c) => c.solicitada || c.situacao === "pagamento").length;
  const pagamentoFinalizado = new Set(pagosHoje.filter((o) => !ehPedidoExterno(o)).map((o) => o.table)).size;

  const mesasOcupadasNums = useMemo(
    () => contasAbertas.filter((c) => !c.externo).map((c) => numeroMesaDe(c.mesa)).filter(Boolean),
    [contasAbertas],
  );

  // Juntar mesas (plano em docs/dev/juntar-mesas.md): outras contas de MESA abertas. A mesa com
  // pagamento parcial já lançado aparece apagada (o pago ficaria preso na conta antiga).
  const mesasParaJuntar = useMemo(
    () => contasAbertas
      .filter((c) => categoriaDaConta(c) === "mesa" && c.key !== contaSel?.key)
      .map((c) => ({
        key: c.key,
        mesa: c.mesa,
        total: c.total,
        comandas: c.comandas || [],
        bloqueio: (pagamentosPorConta[c.key] || []).length > 0 ? "já tem pagamento; termine de receber ou estorne antes" : null,
      })),
    [contasAbertas, contaSel?.key, pagamentosPorConta],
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

  function limparEstadoDaConta(chave) {
    const semChave = (cur) => { if (!(chave in cur)) return cur; const next = { ...cur }; delete next[chave]; return next; };
    setAjustePorConta(semChave);
    setCupomPorConta(semChave);
    setBloqueioProdutos(semChave);
    setPagamentosPorConta(semChave);
    setItensCanceladosPorConta(semChave);
  }

  // A conta é identificada pela mesa/comanda. Se os pedidos dela forem pagos, cancelados ou mudarem de mesa
  // por outro caminho (outro aparelho, tela Pedidos, juntar mesas), o que foi lançado nesta tela não pode
  // passar para o próximo cliente da mesma mesa. Uma releitura vazia dos pedidos não apaga nada.
  const pedidosDaContaRef = useRef(new Map());
  useEffect(() => {
    if (processandoRef.current || processando || acaoProcessando) return;
    const abertos = new Map();
    const conhecidos = new Set();
    orders.forEach((o) => {
      conhecidos.add(o.id);
      if (o.status === "cancelled" || o.paymentStatus === "paid") return;
      const chave = chaveConta(o) || "-";
      abertos.set(chave, [...(abertos.get(chave) || []), o.id]);
    });
    const vistos = pedidosDaContaRef.current;
    vistos.forEach((ids, chave) => {
      const atuais = abertos.get(chave);
      const mesmaConta = atuais ? atuais.some((id) => ids.includes(id)) : !ids.every((id) => conhecidos.has(id));
      if (mesmaConta) return;
      if ((pagamentosPorConta[chave] || []).length) {
        notify("error", `A conta ${chave} foi encerrada e o pagamento lançado nesta tela não foi gravado. Confira o valor recebido.`);
      }
      limparEstadoDaConta(chave);
      setNotaState((cur) => (cur.key === chave ? { key: null, valor: NOTA_VAZIA } : cur));
      setPassoState((cur) => (cur.key === chave ? { key: null, passo: 0 } : cur));
      vistos.delete(chave);
    });
    abertos.forEach((ids, chave) => vistos.set(chave, ids));
  }, [orders, processando, acaoProcessando]); // eslint-disable-line react-hooks/exhaustive-deps

  function selecionarConta(conta, { manterCanal = false } = {}) {
    if (!conta) return;
    if (conta.key !== selecionadaKey) {
      setFormaSelecionada(null);
      setAvisoCliente(null);
      setCupomStatusUi({ status: "vazio" });
    }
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
    const alvo = contasAbertas.find((c) => {
      const porNumero = contaCombinaNumero(c, c.pedidos, q); // "2", "02", "mesa 5", "comanda 2": pelo número
      return porNumero !== null ? porNumero : combinaBusca(c.indiceBusca, q);
    });
    if (alvo) {
      selecionarConta(alvo);
      return;
    }
    const mesaLivre = mesasFiltradas.find((m) => m.status === "livre");
    if (mesaLivre) selecionarMesaPainel(mesaLivre);
  }

  /**
   * Define o valor do campo "Valor a pagar" (tela Receber Pagamento, mockup
   * 04/12/2026), respeitando o mesmo teto do que falta receber — só o
   * dinheiro escapa da trava, pois é dele que sai o troco.
   */
  function tecladoDefinir(valorDigitado) {
    const digits = String(valorDigitado || "").replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9);
    const teto = tetoDaForma();
    const valor = Number(digits || 0) / 100;
    if ((!trocoLiberado || formaEhPontos) && teto > 0 && valor > teto + 0.001) {
      setBufferEntrada(String(Math.round(teto * 100)));
      return;
    }
    setBufferEntrada(digits);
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
        valorConta: totalSel,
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
          base: totalSel,
        },
      }));
      setCupomStatusUi({ status: "valido", ...detalhesCupomUi(r) });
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
      valorConta: totalSel,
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
    setCupomStatusUi({ status: "valido", ...detalhesCupomUi(r) });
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

  /** Identificação do cliente no pagamento — habilita acúmulo e resgate. */
  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3 (aba Clientes) — Identificar cliente na conta.
  // ───────────────────────────────────────────────────────────────────────
  async function identificarCliente({ nome, telefone, jaCadastrado }) {
    if (!contaSel) return;
    setAcaoProcessando(true);
    try {
      if (await atualizarClientePedidos(pedidosSel.map((o) => o.id), { customer: nome, clienteTelefone: telefone }) === false) return;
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
   * Convênio exige cliente cadastrado E vinculado a uma empresa conveniada
   * (pedido do usuário, 04/12/2026): cadastra/vincula na hora, pelo telefone,
   * reaproveitando as mesmas funções do cadastro de convênio do admin
   * (criarClienteConvenio/vincularClienteConvenio — migration 258/265).
   */
  async function vincularClienteAoConvenio({ clienteId, nome, telefone, documento, empresaConvenioId }, { onErro } = {}) {
    setAcaoProcessando(true);
    try {
      const cli = clienteId
        ? await vincularClienteConvenio(clienteId, { empresaConvenioId, documento: documento || undefined, nome })
        : await criarClienteConvenio({ nome, telefone, lojaId: lojaInfo?.id ?? null, empresaConvenioId, documento: documento || null });
      if (contaSel) await atualizarClientePedidos(pedidosSel.map((o) => o.id), { customer: cli.nome, clienteTelefone: cli.telefone });
      setModal(null);
      notify("success", `Cliente vinculado ao convênio · ${cli.nome}`);
    } catch (e) {
      onErro?.(e?.message || "Não foi possível vincular o cliente ao convênio.");
    } finally {
      setAcaoProcessando(false);
    }
  }

  /**
   * Estorna um pagamento já lançado nesta visita ao caixa (seção 6/7 da V3:
   * Ctrl+E, sempre com PIN de supervisor — ver pedirEstornoPagamento). Grava
   * auditoria com quem autorizou, a forma e o valor estornado.
   */
  async function removerPagamentoParcial(id, autorizadoPor = null, pin = "") {
    if (!contaSel) return { ok: true };
    const pagamento = pagamentosSel.find((p) => p.id === id);
    if (pagamento?.gravado) {
      try {
        await estornarParcial(supabase, { id: pagamento.parcialId, pin, caixaId: caixaAberto?.id ?? null });
      } catch (e) {
        return { ok: false, erro: e?.message || "Não foi possível estornar." };
      }
      await recarregarParciais();
      recarregarMovimentosCaixa();
    }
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
    return { ok: true };
  }

  /** Abre a autorização de supervisor para estornar um pagamento (botão "x" ou Ctrl+E). */
  function pedirEstornoPagamento(id) {
    if (!id) return;
    setAutorizacaoErro("");
    setAutorizacaoPendente({ tipo: "estornoPagamento", pagamentoId: id });
  }

  const passo = contaSel && passoState.key === contaSel.key ? passoState.passo : 0;
  const setPasso = (n) => setPassoState({ key: contaSel?.key ?? null, passo: n });

  // Versão nova do sistema: o caixa se atualiza sozinho, mas só sem venda em andamento e com a tela parada
  // (ver lib/atualizacaoAutomatica.js). Caso real: iPhone com o caixa aberto há horas lançou kg sem pesar.
  const { versaoApp, auto: autoAtualizacao, emAndamento: emAndamentoAtualizacao } = useAtualizacaoCaixa({
    processando, acaoProcessando, cupomProcessando, autorizacaoProcessando, emissaoFiscalModal, sucesso,
    pagamentosPorConta, cupomPorConta, ajustePorConta, passo, formaSelecionada, bufferEntrada, busca, comandaNovaVenda,
    modal, ajusteModal, excluirPendente, autorizacaoPendente, sangriaModal, fechamentoModal, fitaFechamentoModal,
    paletaAberta, configPdvAberta, ajudaAberta, deliveryMultiAtivo, deliveryIdsSel,
  });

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
      notify("error", `Ainda faltam ${formatCurrency(restanteSel)}. Escolha a forma de pagamento e registre o valor.`);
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
  async function dispensarVendaSemNota(v) {
    if ((await confirmar({ titulo: "Dispensar aviso", mensagem: "Dispensar este aviso? A venda continua paga, mas ficará SEM nota fiscal.", confirmar: "Dispensar" })) === null) return;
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
        // Só para o comprovante: quem pagou e quais produtos (o banco recebe apenas `detalhes`).
        pagamentosCupom: pagamentosSel.map(({ forma, valor, pagador, itens, criadoEm }) => ({ forma, valor, pagador, itens, criadoEm })),
        comandas: [...contaSel.comandas],
        taxaServico: taxaValorSel,
        ...(taxaEntregaSel > 0 ? { taxaEntrega: taxaEntregaSel } : {}),
        acrescimo: acrescimoSel,
        descontoManual: descontoManualSel,
        ...(descontoCupom > 0 ? { desconto: descontoCupom, cupom: cupomSel?.codigo } : {}),
        // O servidor refaz a conta com estes dados e só então grava (migration 218).
        fechamento: {
          pedidoIds: pedidosSel.map((o) => o.id),
          ...(parciaisSel.length ? { parciais: parciaisSel.map((p) => p.id) } : {}),
          // Sem parcial gravado nem nome/produto, o banco recebe os próprios `detalhes`, como antes.
          ...(parciaisSel.length || parcelasLocaisSel.some((p) => p.pagador || p.itens) ? {
            parcelasNovas: parcelasLocaisSel.map(({ forma, valor, pagador, itens }) => ({ forma, valor, pagador, itens })),
          } : {}),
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
          descontoManual: descontoManualSel, descontoCupom, taxaEntrega: taxaEntregaSel,
        }),
      };
      const baixa = await baixarComandas(contaSel.comandas, info);
      recarregarParciais();
      if (baixa?.recusado) { fecharJanelasDeImpressao(janelasNotaFiscalAuto); return; } // nada foi gravado: a conta e os recebimentos continuam na tela
      auditar("finalizar_pagamento", "comanda", null, {
        mesa: info.mesa,
        comandas: contaSel.comandas,
        total: totalCobrar,
        formas: detalhes.map((d) => d.forma),
        // subtotal/taxa (aditivo): base para o Relatório de Fechamento de Caixa (F12, seção 1
        // "Resumo de vendas" do mockup) reconstruir o total bruto em produtos sem adivinhar —
        // antes só dava pra saber o valor líquido cobrado, nunca o subtotal antes dos ajustes.
        subtotal: subtotalSel,
        canal: canalDaConta(contaSel),
        // Mesa/comanda/balcão vêm de categoriaDaConta (mesma da tela Localizar/Mesa); externo
        // sem endereço registrado é retirada por link, com endereço é delivery — não existe
        // campo próprio "tipo de entrega" no pedido (ver pdvHelpers.js), então usa o mesmo
        // sinal real que já decide se a tela mostra "Entregar em:" ou não.
        tipoVenda: categoriaDaConta(contaSel) === "delivery" ? (enderecoDoPedido ? "delivery" : "retirada") : categoriaDaConta(contaSel),
        ...(descontoCupom > 0 ? { cupom: cupomSel?.codigo, descontoCupom } : {}),
        ...(descontoManualSel > 0 ? { descontoManual: descontoManualSel } : {}),
        ...(acrescimoSel > 0 ? { acrescimo: acrescimoSel } : {}),
        ...(motivoAjusteSel.trim() ? { motivo: motivoAjusteSel.trim() } : {}),
        ...(taxaRemovida ? { taxaRemovida: true } : { taxaValor: taxaValorSel }),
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
        // Migration 282: a empresa conveniada pode desligar a impressão do comprovante
        // (padrão true — sem a coluna, ou empresa não encontrada, imprime como sempre).
        if (empresaConv?.imprimirComprovante !== false) {
          imprimirComprovanteConvenio({
            lojaInfo, mesa: mesaFechada, cliente: contaSel.cliente || "", itens: pedidosSel.flatMap((o) => o.items || []),
            subtotal: subtotalSel, total: totalCobrar, taxaServico: taxaValorSel,
            documentoCliente: cliConv?.documento || "",
            empresaRazaoSocial: empresaConv?.razaoSocial || "",
            empresaCnpj: empresaConv?.documentoTipo === "cpf" ? empresaConv?.cpf : empresaConv?.cnpj,
          });
        }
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
        taxaEntrega: taxaEntregaSel,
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
                extras: extrasDoCupomFiscal(codigoPagamento), segundaViaNaoFiscal: { cliente: { nome: dadosSucesso.cliente || "", telefone: dadosSucesso.telefone || "" } },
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
      setItensCanceladosPorConta((cur) => {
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
      parcial: { ...demonstrativoSel, pagamentos: pagamentosSel },
      observacaoGeral: contaSel ? lerObsInterna(lojaInfo?.id, refObsConta(contaSel)) : "",
      // Garçom da conta (dado real, vindo do pedido — ver mesasPainel acima) e CPF
      // já digitado pelo cliente pra NFC-e (notaCaixa.documento), se houver.
      garcom: pedidosSel.find((o) => o.garcom)?.garcom || "",
      cpfCliente: notaCaixa.documento || "",
      financeiros: {
        subtotal: subtotalSel,
        desconto: descontoCupom + descontoManualSel,
        descontoProvisorio: descontoCupom + descontoManualSel,
        cupomCodigo: cupomSel?.codigo || "",
        acrescimo: acrescimoSel,
        taxaServico: taxaValorSel,
        taxaServicoPct: taxaRemovida ? 0 : taxaPct,
        taxaEstimada: taxaValorSel,
        taxaEntrega: taxaEntregaSel,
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
  // Pedido do usuário (04/12/2026): antes de imprimir direto, mostra o cupom
  // renderizado num modal — o operador confere e só então dispara a impressão.
  const [preContaPreview, setPreContaPreview] = useState(null);
  function imprimirPreConta() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para imprimir a pré-conta.");
      return;
    }
    const ctx = ctxCupomConta();
    setPreContaPreview({ titulo: `Pré-conta · ${ctx.mesa || ctx.comanda}`, corpoHtml: htmlPreConta(ctx), mesa: contaSel.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta" });
  }

  /**
   * Pré-conta de UMA PARTE da divisão (achado testando "Dividir a conta" em
   * homologação: o botão existia mas sempre avisava "ainda não disponível").
   * Cada modo de divisão calcula seu próprio valor em PdvReceberDividido —
   * aqui só monta o cupom com o que a tela já calculou (dadosParteAtual).
   */
  function imprimirPreContaPorParte(parte) {
    if (!contaSel || !(parte?.valor > 0)) {
      notify("error", "Escolha a parte ou preencha o valor antes de imprimir a pré-conta.");
      return;
    }
    const ctx = ctxCupomConta();
    setPreContaPreview({
      titulo: `Pré-conta · parte · ${ctx.mesa || ctx.comanda}`,
      corpoHtml: htmlPreContaPorParte({ ...ctx, parte }),
      mesa: contaSel.mesa,
      total: parte.valor,
      acaoAuditoria: "imprimir_pre_conta_por_parte",
    });
  }
  // ── Pagamento parcial (a mesa continua aberta) ──────────────────────────
  function abrirPagamentoParcial() {
    if (!contaSel || pedidosSel.length === 0) { notify("error", "Selecione uma conta com produtos."); return; }
    if (contaSel.multiPagamento) { notify("error", "Pagamento parcial é por conta: desmarque \"Pagar vários\"."); return; }
    if (!caixaAberto) { notify("error", "Abra o caixa para receber um pagamento parcial."); return; }
    if (restanteSel <= 0.001) { notify("error", "Conta já quitada. Feche a conta para concluir."); return; }
    setModal("parcial");
  }
  async function confirmarPagamentoParcial({ troco, ...dados }) {
    const conta = contaSel;
    const gravado = await receberParcial(supabase, { ...dados, pedidoIds: conta.pedidosIds, caixaId: caixaAberto?.id ?? null });
    auditar("receber_pagamento_parcial", "comanda", null, { mesa: conta.mesa, valor: dados.valor, forma: dados.forma, itens: dados.itens.length });
    setModal(null);
    await recarregarParciais();
    recarregarMovimentosCaixa();
    notify("success", troco > 0
      ? `${formatCurrency(dados.valor)} recebido · troco ${formatCurrency(troco)}. A mesa continua aberta.`
      : `${formatCurrency(dados.valor)} recebido. A mesa continua aberta.`);
    // Demonstrativo atualizado na tela, pronto para entregar a quem pagou.
    const ctx = ctxCupomConta();
    const pagamentos = [...pagamentosSel, gravado];
    setPreContaPreview({
      titulo: `Pré-conta · ${ctx.mesa || ctx.comanda}`,
      corpoHtml: htmlPreConta({ ...ctx, parcial: { ...demonstrativoDaConta(pedidosSel, pagamentos), pagamentos } }),
      mesa: conta.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta",
    });
  }
  /** Grava como parciais as parcelas já lançadas na tela, para não se perderem com a mesa aberta. */
  async function guardarParcelasEmAberto() {
    if (!contaSel || parcelasLocaisSel.length === 0) { setModal(null); setPasso(0); return; }
    if (parcelasLocaisSel.some((p) => p.pontos)) { notify("error", "Pontos só no fechamento: estorne a parcela em pontos para guardar o restante."); return; }
    const key = contaSel.key;
    let falta = Math.max(0, totalCobrar - parciaisSel.reduce((s, p) => s + (Number(p.valor) || 0), 0));
    for (const p of parcelasLocaisSel) {
      const valor = Math.min(Number(p.valor) || 0, falta);
      try {
        if (valor > 0) await receberParcial(supabase, { chave: p.id, pedidoIds: contaSel.pedidosIds, forma: p.forma, valor, itens: p.itens, pagador: p.pagador, caixaId: caixaAberto?.id ?? null });
      } catch (e) {
        notify("error", e.message);
        break;
      }
      falta = Math.max(0, Math.round((falta - valor) * 100) / 100);
      setPagamentosPorConta((cur) => ({ ...cur, [key]: (cur[key] || []).filter((x) => x.id !== p.id) }));
    }
    await recarregarParciais();
    recarregarMovimentosCaixa();
    setModal(null);
    setPasso(0);
    notify("success", "Pagamento guardado. A mesa continua aberta com o restante.");
  }
  // Botão de pré-conta na lista de contas: seleciona a conta e abre a pré-conta dela já com os valores certos.
  const [preContaPedida, setPreContaPedida] = useState(null);
  const preContaAtendida = useRef(null);
  function preContaDaLista(conta) {
    selecionarConta(conta, { manterCanal: true });
    setPreContaPedida({ key: conta.key });
  }
  useEffect(() => {
    if (!preContaPedida || preContaAtendida.current === preContaPedida || contaSel?.key !== preContaPedida.key) return;
    preContaAtendida.current = preContaPedida;
    imprimirPreConta();
  });

  async function confirmarImpressaoPreConta() {
    if (!preContaPreview) return;
    const ok = await abrirCupomTermico(preContaPreview.titulo, preContaPreview.corpoHtml);
    if (!ok) {
      notify("error", "Permita pop-ups para imprimir a pré-conta na impressora de cupom.");
      return;
    }
    auditar(preContaPreview.acaoAuditoria || "imprimir_pre_conta", "comanda", null, { mesa: preContaPreview.mesa, total: preContaPreview.total });
    setPreContaPreview(null);
  }
  async function confirmarImpressaoFitaFechamento() {
    if (!fitaFechamentoModal) return;
    const ok = await imprimirRelatorioFechamento(fitaFechamentoModal.relatorio, fitaFechamentoModal.meta);
    if (!ok) { notify("error", "Permita pop-ups para imprimir o fechamento na impressora de cupom."); return; }
    auditar("imprimir_fechamento_caixa", "caixa", null, { codigoConferencia: fitaFechamentoModal.meta?.codigoConferencia });
    setFitaFechamentoModal(null);
  }

  /**
   * Conferência de mesa (modelo 4) ou comprovante de retirada/entrega (modelo 6)
   * quando a conta é externa. Bloqueia alteração dos itens já impressos.
   */
  async function emitirComprovanteMesa() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para emitir o comprovante.");
      return;
    }
    const ctx = ctxCupomConta();
    const ok = await (contaSel.externo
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
      ));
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
  async function imprimirCuponsCozinha() {
    if (!contaSel || pedidosSel.length === 0) {
      notify("error", "Selecione uma conta com produtos para imprimir a cozinha.");
      return;
    }
    const ctx = ctxCupomConta();
    const n = await imprimirPedidosProducaoPorSetor(ctx);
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
  const extrasDoCupomFiscal = (codigoVenda = sucesso?.codigo) => ({
    pdv: "PDV-CAIXA",
    operadorNome: operadorCaixaAtual?.nome || currentUser?.name || "",
    operadorCodigo: operadorCaixaAtual?.codigo || (currentUser?.id != null ? String(currentUser.id) : ""),
    numeroCupom: codigoVenda ? (String(codigoVenda).replace(/\D/g, "").slice(-6) || String(codigoVenda)) : "",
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
      taxaEntrega: Number(dados.taxaEntrega) || 0,
      total: dados.total || 0,
      pagamentos: dados.pagamentosCupom || dados.detalhes || [],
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

    // Pedido do usuário, 06/12/2026: a impressão de 80mm não vai mais pra impressora do
    // Windows pelo nome via QZ Tray — vai pro ACBrMonitor (emulador de impressora não fiscal),
    // que é quem fala com a impressora de verdade. `destino` (cadastro de Setor Impressoras)
    // agora é o valor repassado pra ESCPOS.SetPorta, não mais um nome de impressora do Windows.
    const resolvidoPorAcbr = new Array(listaJanelas.length).fill(false);
    const indicesAcbr = listaQz.map((destino, i) => (destino ? i : -1)).filter((i) => i >= 0);
    if (indicesAcbr.length) {
      const resultados = await Promise.all(indicesAcbr.map((i) => imprimirViaAcbr(html, { destino: listaQz[i] })));
      resultados.forEach((res, k) => { if (res.ok) resolvidoPorAcbr[indicesAcbr[k]] = true; });
    }

    let ok = resolvidoPorAcbr.some(Boolean);
    listaJanelas.forEach((j, i) => {
      if (resolvidoPorAcbr[i]) { fecharJanelaDeImpressao(j); return; }
      if (j && escreverCupomTermico(j, titulo, html)) ok = true;
    });
    if (!listaJanelas.some(Boolean) && !indicesAcbr.length && (await abrirCupomTermico(titulo, html))) ok = true;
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

  /** Ctrl+G (seção 6): abre a gaveta de dinheiro via QZ Tray — achado testando em homologação, o
   * atalho não fazia nada. Usa a(s) mesma(s) impressora(s) marcada(s) "Comprovante (mesa/comanda)"
   * em Setor Impressoras (já é a impressora física do caixa), já que o projeto não tem um
   * cadastro separado de "impressora com gaveta". Sem nenhuma configurada, avisa em vez de fingir. */
  async function abrirGaveta() {
    const destinos = impressorasComprovante.map((i) => i.destino).filter(Boolean);
    if (!destinos.length) {
      notify("error", "Nenhuma impressora de comprovante configurada em Setor Impressoras — não há como abrir a gaveta.");
      return;
    }
    const resultados = await Promise.all(destinos.map((d) => abrirGavetaViaAcbr({ destino: d })));
    if (resultados.some((r) => r.ok)) { notify("success", "Gaveta aberta."); return; }
    const erro = resultados[0]?.erro;
    // "QZ_INDISPONIVEL" é um código interno (ver qzTray.js) — sem ele instalado/aberto não
    // existe outro jeito de pulsar a gaveta (ao contrário da impressão, que cai pra janela do
    // navegador), então o aviso aqui tem de ser o mais claro possível pro operador.
    notify("error", erro === "QZ_INDISPONIVEL"
      ? "QZ Tray não está aberto nesta máquina — sem ele, não dá para abrir a gaveta automaticamente."
      : erro || "Não foi possível abrir a gaveta — confira se o QZ Tray está aberto.");
  }

  /** F12: abre a conferência cega de verdade quando há caixa e a função de fechar foi passada;
   * sem isso, cai no fallback antigo (navegar pro admin genérico) — ver props no topo do arquivo. */
  function abrirFechamentoCaixa() {
    // Achado testando um fechamento completo em homologação: o botão "Abrir caixa" (quando
    // não há caixa aberto) usa o MESMO handler do "Fechar caixa" — sem este desvio, clicar
    // nele pra abrir o turno caía direto no aviso "Nenhum caixa aberto." em vez de navegar
    // pro fluxo de abertura (PdvTopoCaixa.jsx decide o rótulo, não a ação).
    if (!caixaAberto) {
      if (typeof onAbrirFecharCaixa === "function") onAbrirFecharCaixa();
      else notify("error", "Nenhum caixa aberto.");
      return;
    }
    if (typeof fecharCaixa === "function") { recarregarMovimentosCaixa(); setFechamentoModal(true); return; }
    if (typeof onAbrirFecharCaixa === "function") onAbrirFecharCaixa();
  }

  /** Encerra o caixa com o que foi informado às cegas e monta o Relatório de Fechamento
   * (mockup 05/12/2026): o esperado por finalizadora só encontra o informado AQUI, pra ir na
   * fita impressa — nunca na tela de conferência cega (PdvFechamentoCaixa.jsx). A prévia abre
   * num modal (PdvFitaFechamentoCaixa) em vez de imprimir direto, pro operador conferir antes. */
  async function confirmarFechamentoCego(informados, cedulasDinheiro, autorizadoPor) {
    if (!fecharCaixa || !caixaAberto) return;
    // Busca os movimentos direto do banco aqui (não o estado movimentosCaixa, que só recarrega
    // na abertura do caixa ou ao abrir Sangria/F12 — ver recarregarMovimentosCaixa) pra garantir
    // que o esperado e o relatório usam a última venda feita, mesmo a poucos segundos do clique.
    const movimentosFrescos = fetchMovimentosCaixa ? await fetchMovimentosCaixa(caixaAberto.id).catch(() => movimentosCaixa) : movimentosCaixa;
    const resumoFresco = resumoPorFinalizadora(movimentosFrescos, caixaAberto.valorAbertura || 0, formasAtivas);
    const porFormaEsperado = Object.fromEntries(resumoFresco.map((r) => [r.forma, r.esperado]));
    const nomeDinheiro = Object.keys(informados).find((f) => /dinheiro/i.test(f)) || "Dinheiro";
    const dinheiroInformado = informados[nomeDinheiro] ?? 0;
    const dinheiroEsperado = porFormaEsperado[nomeDinheiro] ?? 0;
    const diferencaDinheiro = Math.round((dinheiroInformado - dinheiroEsperado) * 100) / 100;
    const caixaFechado = await fecharCaixa(dinheiroInformado, dinheiroEsperado, diferencaDinheiro, autorizadoPor?.id ?? null, informados);
    if (!caixaFechado) return;
    const fechadoEmISO = new Date().toISOString();
    const auditoriaSessao = auditoria.filter((a) => a.lojaId === lojaInfo?.id && a.criadoEmISO >= (caixaAberto.abertoEmISO || "") && a.criadoEmISO <= fechadoEmISO);
    let notasFiscais = [];
    try { notasFiscais = supabase && lojaInfo?.id != null ? await listarDocumentosFiscais(supabase, lojaInfo.id, { limite: 200 }) : []; } catch { /* sem notas fiscais, segue sem essa parte do relatório */ }
    const relatorio = montarRelatorioFechamento({
      movimentos: movimentosFrescos, valorAbertura: caixaAberto.valorAbertura || 0, formasPagamento: formasAtivas,
      informados, cedulasDinheiro, auditoriaSessao, orders, notasFiscais,
      abertoEmISO: caixaAberto.abertoEmISO, fechadoEmISO,
    });
    setFitaFechamentoModal({
      relatorio,
      meta: {
        lojaInfo,
        caixaNumero: caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : "",
        operadorNome: operadorCaixaAtual?.nome || currentUser?.name || "",
        supervisorNome: autorizadoPor?.nome || "",
        abertoEmISO: caixaAberto.abertoEmISO,
        fechadoEmISO,
        codigoConferencia: caixaFechado.codigoConferencia || "",
      },
    });
    setFechamentoModal(false);
  }

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.4 — Grade de itens: alterar quantidade, cancelar item (exige
  // PIN de supervisor, fica riscado na grade) e incluir produto na conta.
  // ───────────────────────────────────────────────────────────────────────
  async function alterarQtdItem(orderId, index, novaQtd, { autorizado = false } = {}) {
    if (novaQtd <= 0 && !autorizado) {
      pedirExclusaoItem(orderId, index);
      return false;
    }
    if (produtosBloqueados) {
      notify("error", "Comprovante emitido — alteração dos itens atuais bloqueada. Inclua novos produtos pela comanda do cliente.");
      return false;
    }
    const pedido = orders.find((o) => o.id === orderId);
    if (!pedido) return false;
    const itens = [...(pedido.items || [])];
    const alvo = itens[index];
    if (alvo && novaQtd < (Number(alvo.quantity) || 0)) {
      const mesmo = (it) => it.name === alvo.name && Number(it.price) === Number(alvo.price);
      const pago = demonstrativoSel.pagos.find(mesmo ? (p) => p.nome === alvo.name && Number(p.preco) === Number(alvo.price) : () => false);
      const naConta = pedidosSel.reduce((s, o) => s + (o.items || []).filter(mesmo).reduce((t, it) => t + (Number(it.quantity) || 0), 0), 0);
      if (pago && naConta - ((Number(alvo.quantity) || 0) - novaQtd) < pago.qtd - 0.005) {
        notify("error", `${alvo.name} já tem parte paga. Estorne o pagamento parcial antes de retirar.`);
        return false;
      }
    }
    // Peso vem só da balança: item pesado não muda de quantidade à mão (remove e pesa de novo).
    // (o "−" também não remove: a remoção é pelo botão de lixeira/Del, com as regras de cancelamento.)
    // Remover (qtd 0 — cancelamento de item com PIN do supervisor) vale também para o prato pesado.
    if (novaQtd > 0 && itemPorPeso(itens[index])) {
      notify("error", "O peso vem da balança e não pode ser alterado. Remova o item e pese o prato de novo.");
      return false;
    }
    if (novaQtd <= 0) {
      itens.splice(index, 1);
    } else {
      itens[index] = { ...itens[index], quantity: novaQtd };
    }
    if (itens.length === 0) {
      notify("error", "A conta precisa de ao menos um produto. Para desfazer a venda, use \"Cancelar conta\".");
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
      notify("error", "A conta precisa de ao menos um produto. Para desfazer a venda, use \"Cancelar conta\".");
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
      if (await alterarQtdItem(orderId, index, 0, { autorizado: true }) === false) return;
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
      return false;
    }
    const comandaInformada = String(opts.comanda || "").trim().toUpperCase();
    const querPontuar = !!opts.pontuar;
    const novo = itemDeProduto(produto, opts.quantidade, opts.pesagem);
    // Prato pesado nunca se soma a outro: cada pesagem é uma linha (conferência e nota).
    const acharIgual = (itens) => itemPorPeso(novo) ? -1
      : itens.findIndex((it) => !itemPorPeso(it) && it.name === novo.name && Number(it.price) === Number(novo.price) && !it.observation);

    setAcaoProcessando(true);
    try {
      if (produtosBloqueados) {
        if (!comandaInformada) {
          notify("error", "Informe a comanda do cliente para vincular a nova venda.");
          return false;
        }
        // Mescla em pedido aberto da mesma comanda nesta mesa; senão cria nova venda.
        const pedidoComanda = pedidosSel.find((o) => String(o.command || "").toUpperCase() === comandaInformada);
        if (pedidoComanda) {
          const itens = [...(pedidoComanda.items || [])];
          const mesmo = acharIgual(itens);
          if (mesmo >= 0) {
            itens[mesmo] = { ...itens[mesmo], quantity: (Number(itens[mesmo].quantity) || 0) + (Number(novo.quantity) || 1) };
          } else {
            itens.push(novo);
          }
          if (await editarItensPedido(pedidoComanda.id, itens) === false) return false;
          setUltimoItemLancado({ orderId: pedidoComanda.id, index: mesmo >= 0 ? mesmo : itens.length - 1 });
        } else {
          const criado = await criarPedidoCaixa({
            table: contaSel.mesa,
            command: comandaInformada,
            customer: contaSel.cliente,
            clienteTelefone: contaSel.telefone || null,
            items: [novo],
          });
          if (!criado) return false;
          setUltimoItemLancado({ orderId: criado.id, index: 0 });
        }
        notify("success", `${produto.name} vinculado à comanda ${comandaInformada}.`);
      } else {
        if (!pedidosSel.length) {
          notify("error", "Nenhum pedido aberto nesta conta.");
          return false;
        }
        const alvo = [...pedidosSel].sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0))[0];
        const itens = [...(alvo.items || [])];
        const mesmo = acharIgual(itens);
        if (mesmo >= 0) {
          itens[mesmo] = { ...itens[mesmo], quantity: (Number(itens[mesmo].quantity) || 0) + (Number(novo.quantity) || 1) };
        } else {
          itens.push(novo);
        }
        if (await editarItensPedido(alvo.id, itens) === false) return false;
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
      // true/false: a pesagem automática (PdvPesarPrato) precisa saber se o prato entrou na comanda.
      return true;
    } finally {
      setAcaoProcessando(false);
    }
  }

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.2 — "+ Venda balcão" e "+ Comanda" do cabeçalho.
  // ───────────────────────────────────────────────────────────────────────
  function abrirNovaVendaBalcao() {
    setModal("novaVendaBalcao");
  }

  function abrirPesagemComanda() {
    if (!temProdutoPorPeso) { notify("error", "Nenhum produto está marcado como \"Vendido por peso\" no cadastro."); return; }
    setModal("pesagemComanda");
  }

  // Conta já aberta com essa comanda: balcão (mesma chave) → os itens entram nela; mesa → fica separada.
  function contaDaComanda(cmd) {
    const c = contasAbertas.find((x) => x.key === cmd || (x.comandas || []).includes(cmd));
    return c ? { titulo: c.mesa, total: c.total ?? c.subtotal ?? 0, mesmaConta: c.key === cmd } : null;
  }

  /**
   * Pesagem por comanda: grava a venda do cliente na comanda (sem pagamento — ele paga na saída)
   * e a tela continua aberta para o próximo cliente. Devolve true/false.
   */
  async function lancarPesagemNaComanda({ command, items }) {
    if (!items?.length || !command) return false;
    setAcaoProcessando(true);
    try {
      const criado = await criarPedidoCaixa({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items });
      if (!criado) return false;
      auditar("pesagem_comanda", "pedido", criado.id ?? null, { comanda: command, itens: items.length, kg: items.filter((i) => i.unidade === "kg").reduce((s, i) => s + (Number(i.quantity) || 0), 0) });
      return true;
    } finally {
      setAcaoProcessando(false);
    }
  }

  /**
   * Tela cheia "Nova venda" (F4, mockup 04/12/2026) — monta o carrinho local
   * e só grava no banco aqui, de uma vez (criarPedidoCaixa aceita vários
   * itens), ao contrário do fluxo antigo (ModalIncluirProduto) que criava a
   * venda já no primeiro produto clicado.
   */
  async function criarNovaVendaCompleta({ table, command, customer, clienteTelefone, items, observacao, finalizarComo }) {
    if (!items?.length) return;
    setAcaoProcessando(true);
    try {
      const itensComObs = observacao && items[0]
        ? [{ ...items[0], observation: [items[0].observation, observacao].filter(Boolean).join(" — ") }, ...items.slice(1)]
        : items;
      const criado = await criarPedidoCaixa({ table, command: command || undefined, customer, clienteTelefone, items: itensComObs });
      if (!criado) return;
      setModal(null);
      // `criado` é o PEDIDO, não a conta: a conta é achada pela chave (comanda/mesa). Antes ia o pedido
      // direto (sem `.key`) e o caixa caía na conta aberta mais antiga — "Receber" abria o pagamento de
      // OUTRO cliente (achado em HML, 07/12/2026). O passo fica preso à chave da venda nova: se ela ainda
      // não chegou na lista, nada abre para outra conta; quando chega, o Receber abre nela.
      const chave = chaveConta(criado);
      selecionarConta({ key: chave, externo: ehPedidoExterno(criado) });
      if (finalizarComo === "receber") setPassoState({ key: chave, passo: 1 });
      notify("success", finalizarComo === "receber" ? "Venda criada — recebendo pagamento." : "Venda enviada à cozinha.");
    } finally {
      setAcaoProcessando(false);
    }
  }

  function abrirNovaComanda() {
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
      return false;
    }
    setAcaoProcessando(true);
    try {
      const criado = await criarPedidoCaixa({
        table: "Balcão",
        command: comandaInformada,
        customer: "Cliente",
        items: [itemDeProduto(produto, opts.quantidade, opts.pesagem)],
      });
      if (!criado) return false;
      setUltimoItemLancado({ orderId: criado.id, index: 0 });
      notify("success", `Venda aberta — comanda ${comandaInformada}.`);
      setModal(null);
      setMesaLivreSel(null);
      setSelecionadaKey(chaveConta(criado));
      trocarCanal("pedido");
      setPainelMobile("conta");
      return true;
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
      if (await atualizarClientePedidos(pedidosSel.map((o) => o.id), { customer, clienteTelefone }) === false) return;
      setModal(null);
    } finally {
      setAcaoProcessando(false);
    }
  }

  async function confirmarTransferencia(destino) {
    if (!contaSel) return;
    if ((pagamentosPorConta[contaSel.key] || []).length) {
      notify("error", "Esta conta já tem pagamento lançado. Estorne o pagamento antes de transferir.");
      return;
    }
    setAcaoProcessando(true);
    try {
      if (await transferirMesaPedidos(pedidosSel.map((o) => o.id), destino) === false) return;
      // Desconto, cupom e itens riscados ficavam presos à mesa antiga (o próximo cliente herdava).
      const origem = contaSel.key;
      const semOrigem = (cur) => { if (!(origem in cur)) return cur; const next = { ...cur }; delete next[origem]; return next; };
      if (origem !== destino) {
        setAjustePorConta(semOrigem);
        setCupomPorConta(semOrigem);
        setItensCanceladosPorConta(semOrigem);
      }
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

  async function confirmarJuntada(chaves) {
    if (!contaSel || !Array.isArray(chaves) || chaves.length === 0) return;
    const origens = contasAbertas.filter((c) => chaves.includes(c.key) && categoriaDaConta(c) === "mesa");
    if (origens.length === 0) return;
    setAcaoProcessando(true);
    try {
      const juntadas = [];
      for (const origem of origens) {
        const ok = await transferirMesaPedidos(origem.pedidos.map((o) => o.id), contaSel.mesa, { silencioso: true });
        if (ok === false) break;
        juntadas.push(origem);
      }
      if (juntadas.length > 0) {
        // Conta impressa/comprovante emitido em qualquer uma das mesas continua bloqueada para novos produtos.
        setBloqueioProdutos((cur) => {
          const next = { ...cur };
          let algumaBloqueada = false;
          juntadas.forEach((o) => { if (next[o.key]) { algumaBloqueada = true; delete next[o.key]; } });
          if (algumaBloqueada) next[contaSel.key] = true;
          return next;
        });
        auditar("juntar_mesas", "pedido", juntadas[0].pedidos[0]?.id ?? null, {
          destino: contaSel.mesa,
          origens: juntadas.map((o) => o.mesa),
          pedidos: juntadas.reduce((s, o) => s + o.pedidos.length, 0),
        });
        const nomes = juntadas.map((o) => o.mesa);
        notify("success", `${nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0]} ${nomes.length > 1 ? "juntadas" : "juntada"} na ${contaSel.mesa}.`);
      }
      if (juntadas.length < origens.length) notify("error", "Não foi possível juntar todas as mesas. Confira a conta.");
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
        // Conta de comanda de balcão: o histórico é só daquela comanda (não de todo o balcão).
        if (ehMesaBalcao(contaSel.mesa)) {
          if (!contaSel.comandas.includes(o.command)) return false;
        } else if (numeroMesaDe(o.table) !== n && o.table !== contaSel.mesa) return false;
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
      // Com uma janela aberta a tecla não faz nada no PDV, mas F5 não pode recarregar a página
      // (perderia parcelas e desconto). F1 continua valendo para fechar a ajuda.
      if (!e.ctrlKey && !e.altKey && !e.metaKey && atalhoBloqueiaPadraoDoNavegador(e.key)) e.preventDefault();
      const modalAberto = paletaAberta || ajusteModal || ajudaAberta || !!excluirPendente || !!modal || !!sucesso || !!autorizacaoPendente || configPdvAberta
        || sangriaModal || fechamentoModal || !!fitaFechamentoModal || !!preContaPreview;
      // Traduz a tecla pressionada para a tecla PADRÃO equivalente, segundo os
      // overrides de "Atalhos do Caixa" — sem override, é sempre um no-op (ver
      // teclaPadraoEquivalente). O resto desta função nunca precisa saber que a
      // tecla foi remapeada: continua decidindo tudo pela tecla padrão de sempre.
      // As duas traduções são independentes (F2–F12 vs. Ctrl+<letra>): encadear é
      // seguro porque cada uma só mexe nas combinações do seu próprio catálogo.
      const combinacao = teclaPadraoEquivalenteCtrl(
        teclaPadraoEquivalente(resolverAtalho(e, { modalAberto: modalAberto && !(ajudaAberta && e.key === "F1") }), atalhosPdvPersonalizados),
        atalhosCtrlPersonalizados,
      );
      // F1–F12 nunca abrem menu/ajuda do navegador enquanto o PDV está em foco (seção 6),
      // mesmo quando um diálogo modal está aberto e a tecla em si não faz nada aqui.
      if (combinacao && atalhoBloqueiaPadraoDoNavegador(combinacao)) e.preventDefault();
      // Ctrl+B (Pesar prato): o Firefox abriria a barra de favoritos.
      if (combinacao === "ctrl+b") e.preventDefault();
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
      // Esc na tela "Receber pagamento" (passo 1): mesmo "Voltar" do botão — tratado
      // aqui (não só no onKeyDown local do PdvReceberPagamento) porque o foco pode
      // estar fora da tela (ex.: depois de escolher a forma pelas teclas 1–9, sem
      // clique nenhum) e aí o evento nunca chegaria no handler local por bolha.
      if (passo === 1 && combinacao === "esc") {
        setPasso(0);
        return;
      }
      // 1–9 (seção 4.2 da V3): no passo de pagamento, escolhem a forma pela posição —
      // só fora de campo de texto, pra não atrapalhar quem digita cupom/motivo/busca.
      if (/^[1-9]$/.test(combinacao) && passo === 1 && contaSel && foraDeCampoDeTexto(e)) {
        const forma = formasComPontos[Number(combinacao) - 1];
        if (forma) selecionarForma(forma);
        return;
      }
      // ↑↓/+/−/Del (seção 3.4/6, mockup 05/12/2026): seleção de item por teclado — mesmo
      // portão de "edicaoAtiva" que já libera os botões de +/−/remover por linha
      // (PdvVendaCentro): conta aberta, sem multiPagamento, sem comprovante emitido.
      if (contaSel && !contaSel.multiPagamento && !produtosBloqueados && foraDeCampoDeTexto(e)) {
        if (combinacao === "ArrowDown" || combinacao === "ArrowUp") {
          e.preventDefault();
          if (itensParaSeparar.length) {
            setItemFocoKey((atual) => {
              const i = itensParaSeparar.findIndex((it) => it.key === atual);
              const prox = combinacao === "ArrowDown"
                ? Math.min(itensParaSeparar.length - 1, (i < 0 ? -1 : i) + 1)
                : Math.max(0, (i < 0 ? itensParaSeparar.length : i) - 1);
              return itensParaSeparar[prox]?.key ?? null;
            });
          }
          return;
        }
        const itemFoco = itensParaSeparar.find((it) => it.key === itemFocoKey);
        if (itemFoco && (combinacao === "+" || combinacao === "-")) {
          e.preventDefault();
          alterarQtdItem(itemFoco.orderId, itemFoco.index, (Number(itemFoco.quantity) || 1) + (combinacao === "+" ? 1 : -1));
          return;
        }
        if (itemFoco && combinacao === "del") {
          e.preventDefault();
          pedirExclusaoItem(itemFoco.orderId, itemFoco.index);
          return;
        }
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
        acoesPdv.consultarPreco();
        break;
      case "F4":
        abrirNovaVendaBalcao();
        break;
      // F5–F9 remapeadas (mockup do usuário, 04/12/2026): Desconto/Acréscimo/Cupom/Dividir
      // sobem uma posição, e "Pagar" (F9) assume o antigo lugar do Finalizar (F12).
      case "F5":
        acoesPdv.desconto();
        break;
      case "F6":
        acoesPdv.acrescimo();
        break;
      case "F7":
        acoesPdv.cupom();
        break;
      case "F8":
        acoesPdv.dividir();
        break;
      case "F9":
        if (contaSel) acionarFechar();
        break;
      case "F10":
        if (contaSel) imprimirPreConta();
        break;
      // F11 (seção 6, mockup 05/12/2026): sangria de caixa — exige caixa aberto.
      case "F11":
        acoesPdv.sangria();
        break;
      // F12 passa a ser "Fechar caixa" (barra superior) — encerra o turno, não a venda;
      // reaproveita o fluxo real já existente no painel administrativo (CaixaSessaoAdmin).
      case "F12":
        if (typeof fecharCaixa === "function" || typeof onAbrirFecharCaixa === "function") abrirFechamentoCaixa();
        else notify("error", "Fechar caixa não está disponível aqui — abra pelo painel administrativo.");
        break;
      // Alt+M/D/C/A/L (seção 6): filtro da lista única, de qualquer lugar da tela.
      // Alt+A vai para "Todos" (não existe mais aba "Em aberto" separada) e Alt+L
      // foca a busca (não existe mais aba "Clientes" — a busca já localiza por
      // nome/telefone, ver comentário de PdvListaUnica.jsx).
      case "alt+m":
        setPainelMobile("salao");
        listaUnicaRef.current?.irParaFiltro("mesa");
        break;
      case "alt+d":
        setPainelMobile("salao");
        listaUnicaRef.current?.irParaFiltro("delivery");
        break;
      case "alt+c":
        setPainelMobile("salao");
        listaUnicaRef.current?.irParaFiltro("comanda");
        break;
      case "alt+a":
        setPainelMobile("salao");
        listaUnicaRef.current?.irParaFiltro("todos");
        break;
      case "alt+l":
        setPainelMobile("salao");
        listaUnicaRef.current?.focarBusca();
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
      // Ctrl+J (seção 6): juntar mesas — abre o mesmo modal do botão (ou avisa por que não dá).
      case "ctrl+j":
        if (contaSel) acoesPdv.juntarMesas();
        break;
      // Ctrl+O (seção 6, "Observação do item"): achado testando em homologação — o atalho
      // não fazia nada, e o PDV nunca teve observação POR ITEM editável (só na hora de
      // criar a venda). Por decisão do usuário, liga na nota da CONTA (mesa) que já existe
      // de verdade — mais perto do atalho documentado do que deixá-lo sem nenhum efeito.
      case "ctrl+o":
        if (contaSel) acoesPdv.observacoes();
        break;
      // Ctrl+G (seção 6, "Abrir gaveta"): achado testando em homologação — não existia NENHUM
      // jeito de abrir a gaveta no projeto (nem botão, nem comando). Por decisão do usuário,
      // implementado de verdade via QZ Tray (acoesPdv.abrirGaveta já faz o aviso sem caixa aberto).
      case "ctrl+g":
        acoesPdv.abrirGaveta();
        break;
      // Ctrl+B: pesar o prato na balança e lançar na conta aberta (comida por quilo).
      case "ctrl+b":
        acoesPdv.pesarPrato();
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
  const abrirAdmin = (rota) => window.open(rota, "_blank", "noopener");
  const abrirTelaExterna = (id) => abrirAdmin(TELAS_EXTERNAS_FISCAIS.find((t) => t.id === id)?.rota);
  const souAdmin = ehAdministrador(currentUser);
  // Ações reais do PDV, por nome — a paleta (catálogo completo) e as teclas fixas da V3
  // (acionarAtalhoFixo, seção 6) chamam as mesmas funções, para nunca haver dois jeitos
  // de fazer a mesma coisa com comportamentos diferentes.
  const acoesPdv = {
    incluirProduto: () => setModal("incluir"),
    // Cancelar conta: motivo → PIN do supervisor → cancela todos os pedidos da conta (cancelarContaCaixa).
    cancelarConta: () => {
      if (!contaSel || contaSel.multiPagamento) { notify("error", "Selecione a conta que quer cancelar."); return; }
      if (!pedidosSel.length) { notify("error", "Nenhum pedido em aberto nesta conta."); return; }
      if (pagamentosSel.length) { notify("error", "Esta conta tem pagamento lançado. Estorne o pagamento antes de cancelar."); return; }
      setModal("cancelarConta");
    },
    pesarPrato: () => {
      if (!temProdutoPorPeso) { notify("error", "Nenhum produto está marcado como \"Vendido por peso\" no cadastro."); return; }
      if (!contaSel || contaSel.multiPagamento) { notify("error", "Abra a comanda do cliente (leia o QR do cartão) antes de pesar o prato."); return; }
      if (produtosBloqueados) { notify("error", "Esta conta já tem comprovante emitido. Abra a comanda do cliente para pesar um prato novo."); return; }
      setModal("pesar");
    },
    consultarPreco: () => setModal("consultaPreco"),
    buscar: () => document.getElementById("pdv-busca-global")?.focus(),
    transferir: () => setModal("transferir"),
    separar: () => setModal("separar"),
    observacoes: () => setModal("observacoes"),
    historico: () => setModal("historico"),
    dividir: () => { setPasso(1); setModal("dividir"); },
    desconto: () => setAjusteModal("desconto"),
    acrescimo: () => setAjusteModal("acrescimo"),
    alternarTaxa: () => patchAjuste({ taxaRemovida: !taxaRemovida }),
    cupom: () => { setAjusteModal("cupom"); if (cupomSel) prevalidarCupomDigitado(cupomSel.codigo); },
    pontos: () => { setPasso(1); const f = formasComPontos.find((x) => x.pontos); if (f) selecionarForma(f); },
    registrarParcial: () => { setPasso(1); registrarPagamentoParcial(); },
    identificarCliente: () => setModal("identificar"),
    novaComanda: abrirNovaComanda,
    pesagemComanda: abrirPesagemComanda,
    juntarMesas: () => {
      if (!contaSel || contaSel.multiPagamento || categoriaDaConta(contaSel) !== "mesa") { notify("error", "Juntar mesas só vale para conta de mesa: abra uma mesa."); return; }
      if ((pagamentosPorConta[contaSel.key] || []).length > 0) { notify("error", "Esta mesa já tem pagamento. Termine de receber ou estorne antes de juntar."); return; }
      if (mesasParaJuntar.length === 0) { notify("error", "Não há outras mesas ocupadas para juntar."); return; }
      setModal("juntar");
    },
    sangria: () => { if (caixaAberto) { recarregarMovimentosCaixa(); setSangriaModal(true); } else notify("error", "Nenhum caixa aberto."); },
    abrirGaveta: () => { if (caixaAberto) abrirGaveta(); else notify("error", "Nenhum caixa aberto."); },
    cpfNaNota: () => { if (podeFechar) setPasso(2); else notify("error", "Receba o valor total primeiro: o CPF na nota é informado no passo Fechar."); },
    nfe: () => { if (podeFechar) setPasso(2); else notify("error", "Receba o valor total primeiro: a NF-e é informada no passo Fechar."); },
    preConta: imprimirPreConta,
    comprovante: emitirComprovanteMesa,
    cozinha: imprimirCuponsCozinha,
    reimprimirNfce: () => imprimirNotaFiscal({ documentoId: ultimaNota?.documentoId, numero: ultimaNota?.numero }),
    notasEmitidas: () => abrirTelaExterna("notas-fiscais"),
    // Administrador: tela completa do painel. Caixa: janela no PDV com PIN do supervisor (migration 304).
    cancelarNfce: () => (souAdmin ? abrirTelaExterna("cancelamento-nfce") : setModal("cancelarNfce")),
    cancelarNfe: () => abrirTelaExterna("cancelamento-nfe"),
    xmls: () => abrirTelaExterna("xmls-fiscais"),
    fecharConta: acionarFechar,
    resumoTurno: () => setTurnoAberto(true),
    // Mesmo caminho do atalho Alt+M (seção 6) — achado testando a paleta Ctrl+K: este
    // item ("Voltar às mesas") ainda chamava o trocarCanal() vestigial, sem efeito.
    mesas: () => { setPainelMobile("salao"); listaUnicaRef.current?.irParaFiltro("mesa"); },
    ajuda: () => setAjudaAberta(true),
    atalhos: () => setAjudaAberta(true),
  };
  const funcoesPdv = catalogoFuncoes({
    e: {
      temConta, externo: !!contaSel?.externo, contaMulti: !!contaSel?.multiPagamento, temItensParaSeparar: itensParaSeparar.length > 0,
      semRestante: restanteSel <= 0.001, taxaRemovida, semTaxa: !(taxaPct > 0), semPontos: !fidAtiva || !formasComPontos.some((f) => f.pontos),
      emiteNota: emiteNotaTela, nfeDisponivel: nfeNaLoja, temUltimaNota: !!ultimaNota, souAdmin, temProdutoPorPeso,
    },
    a: acoesPdv,
  });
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
  // `tema-claro-area` foi removida daqui (achado comparando localhost x HML,
  // skill paridade-localhost-homologacao): era herdada de uma versão antiga
  // do caixa, anterior ao `.pdv-tema` dedicado, e sua regra geral
  // `.bg-white/10 { background-color: #F5F4F0 !important; }` (pensada pra
  // navbars escuras genéricas tipo slate-800/blue-950 de outras telas)
  // achatava os badges translúcidos do caixa (ex.: status do caixa aberto/
  // fechado) pra um branco opaco só em produção — o preview isolado local
  // não reproduzia isso por não montar o mesmo wrapper. `.pdv-tema` já tem
  // seu próprio teto de peso 600 independente, então nada se perde.
  return (
    <div
      data-theme="light"
      className="pdv-tema pdv-toque fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--pp-surface)]"
      style={{
        height: "100dvh",
        maxHeight: "100dvh",
        paddingTop: "env(safe-area-inset-top)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      {versaoApp.desatualizada && (
        <AvisoVersaoNovaCaixa rodando={versaoApp.rodando} publicada={versaoApp.publicada} auto={autoAtualizacao} emAndamento={emAndamentoAtualizacao} />
      )}
      <PdvTopoCaixa
        caixaAberto={caixaAberto}
        operadorCaixaAtual={operadorCaixaAtual}
        currentUser={currentUser}
        lojaInfo={lojaInfo}
        agora={agora}
        onAbrirAjuda={() => setAjudaAberta(true)}
        onAbrirConfiguracoes={() => setConfigPdvAberta(true)}
        onAbrirFecharCaixa={abrirFechamentoCaixa}
        onVoltarPainelAdmin={onVoltarPainelAdmin}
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
          <p className="text-[12px] font-semibold text-[#8A5200]">Venda sem nota fiscal</p>
          <ul className="mt-1 space-y-1">
            {vendasSemNota.slice(0, 3).map((v) => (
              <li key={v.codigo} className="flex flex-wrap items-center gap-2 text-[12px] text-[#8A5200]">
                <span className="min-w-0 flex-1"><b>{formatCurrency(v.total)}</b>{v.mesa ? ` · ${v.mesa}` : ""} — {v.estado === "emitindo" ? "a emissão foi interrompida" : v.detalhe || "a nota não foi gerada"}</span>
                <button type="button" onClick={() => emitirVendaSemNota(v)} disabled={!!reemitindoSemNota} data-testid="emitir-venda-sem-nota" className="btn-laranja min-h-9 rounded-xl px-3 text-[12px] font-semibold text-[#012E46] disabled:opacity-60">{reemitindoSemNota === v.codigo ? "Emitindo…" : "Emitir agora"}</button>
                <button type="button" onClick={() => dispensarVendaSemNota(v)} disabled={!!reemitindoSemNota} className="min-h-9 rounded-xl border border-[#B26A00]/40 bg-white px-3 text-[12px] font-semibold text-[#8A5200]">Dispensar</button>
              </li>
            ))}
          </ul>
          {vendasSemNota.length > 3 && <p className="mt-1 text-[11px] text-[#8A5200]">e mais {vendasSemNota.length - 3} venda(s) sem nota.</p>}
        </section>
      )}
      {/* Resumo do turno (seção 3.1 do mockup, 04/12/2026): o mockup não tem uma
          faixa fixa ocupando espaço — virou um painel sob demanda, aberto pela
          paleta de funções (código 51 "Resumo do turno", Ctrl+K) ou por
          resumoTurno(); nada de funcionalidade foi perdido, só parou de ocupar
          espaço sempre. */}
      {turnoAberto && (
        <div className="absolute inset-x-0 top-14 z-40 shadow-lg">
          <PdvFaixaTurno
            agora={agora}
            faturamentoDia={faturamentoDia}
            ticketMedio={ticketMedio}
            mesasDisponiveis={mesasDisponiveis}
            pagamentoPendente={pagamentoPendente}
            nfceAtiva={nfceNaLoja || nfeNaLoja}
            alertasFiscais={alertasFiscaisPdv.length}
            aberta
            onAlternar={() => setTurnoAberto(false)}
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
        </div>
      )}

      {!configPdv.modoBalcao && (
        <PdvMobileNav
          ativo={painelMobile}
          onChange={setPainelMobile}
          temConta={temConta}
          totalLabel={temConta ? formatCurrency(recebidoEfetivo > 0 ? restanteSel : totalSel) : ""}
        />
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Esquerda — lista única de pedidos em aberto (reescrita do mockup, 04/12/2026):
            substitui a central de atendimento em abas (Mesas/Delivery/Comandas/Em
            aberto/Clientes) das etapas anteriores. Modo balcão (seção 10 da V3):
            escondida, a grade de itens ocupa a tela inteira — layout da V2. */}
        <main
          className={configPdv.modoBalcao ? "hidden" : `${painelMobile === "salao" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--pp-surface)] p-2 sm:p-2.5 md:flex md:w-[240px] md:flex-none md:p-3 lg:w-[340px]`}
        >
          <PdvListaUnica
            ref={listaUnicaRef}
            contas={contasAbertas}
            busca={busca}
            onBuscaChange={setBusca}
            onBuscar={executarBusca}
            selecionadaKey={contaSel?.key}
            onSelecionar={(c) => selecionarConta(c, { manterCanal: true })}
            onNovaVendaBalcao={abrirNovaVendaBalcao}
            onPesagemComanda={temProdutoPorPeso ? abrirPesagemComanda : undefined}
            agora={agora}
            deliveryMultiAtivo={deliveryMultiAtivo}
            deliveryIdsSel={deliveryIdsEfetivos}
            onToggleDeliveryMulti={toggleDeliveryMulti}
            onSelecionarDelivery={selecionarDelivery}
            parciais={parciais}
            onPreConta={preContaDaLista}
            blocoIfood={blocoIfood}
          />
        </main>

        {/* Centro + direita — "Venda selecionada" (seção 3.4 do mockup): título grande +
            grade de itens em tabela (PdvVendaCentro) e resumo/pagamento (PdvVendaResumo),
            SEMPRE visíveis juntos quando há conta. Sem conta/mesa livre: PdvMesaDetail
            ocupa o espaço inteiro. "Fechamento" (CPF completo/NFC-e, seção 4.2) é a tela
            auxiliar aberta pelo Finalizar/F9 — não mais uma aba que troca de lugar. */}
        <div
          aria-label="Conta"
          data-testid="painel-conta"
          className={configPdv.modoBalcao
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-[var(--pp-surface)] md:overflow-hidden md:flex-row"
            : `${painelMobile === "salao" ? "hidden" : "flex min-h-0 flex-1"} min-w-0 flex-col overflow-y-auto border-t border-[var(--pp-border)] bg-[var(--pp-surface)] md:flex md:overflow-hidden md:border-l md:border-t-0 md:flex-row`}
        >
          {temConta ? (
            <>
              <PdvVendaCentro
                conta={contaSel}
                pedidos={pedidosSel}
                agora={agora}
                enderecoEntrega={enderecoEmLinha(enderecoDoPedido)}
                onEditarCliente={!contaSel?.multiPagamento ? () => setModal("cliente") : undefined}
                onIncluirProduto={!contaSel?.multiPagamento ? () => setModal("incluir") : undefined}
                onPesar={temProdutoPorPeso && !contaSel?.multiPagamento ? acoesPdv.pesarPrato : undefined}
                onAlterarQtd={contaSel?.multiPagamento ? undefined : alterarQtdItem}
                onRemoverItem={contaSel?.multiPagamento ? undefined : removerItem}
                itemFocoKey={itemFocoKey}
                produtosBloqueados={produtosBloqueados}
                itensCancelados={itensCanceladosPorConta[contaSel.key] || []}
                ultimoItemLancado={ultimoItemLancado}
                onTransferir={!contaSel?.multiPagamento ? () => setModal("transferir") : undefined}
                onJuntarMesas={!contaSel?.multiPagamento && categoriaDaConta(contaSel) === "mesa" && mesasParaJuntar.length > 0 ? acoesPdv.juntarMesas : undefined}
                onCancelarConta={!contaSel?.multiPagamento && !produtosBloqueados ? acoesPdv.cancelarConta : undefined}
                despacho={despachoConta.despachos}
                onDespachar={despachoConta.despachaveis.length ? () => setModal("despachar") : undefined}
                rotuloDespachar={despachoConta.rotulo}
                className="md:min-h-0 md:min-w-0 md:flex-1"
              />
              <PdvVendaResumo
                itensCount={pedidosSel.reduce((s, o) => s + (o.items || []).length, 0)}
                subtotal={subtotalSel}
                taxaServico={taxaValorSel}
                taxaEntrega={taxaEntregaSel}
                taxaPct={taxaPct}
                taxaRemovida={taxaRemovida}
                onAlternarTaxa={acoesPdv.alternarTaxa}
                acrescimo={acrescimoSel}
                descontoManual={descontoManualSel}
                descontoCupom={descontoCupom}
                cupomCodigo={cupomSel?.codigo || ""}
                total={totalCobrar > 0 ? totalCobrar : totalSel}
                restante={restanteSel}
                onFinalizar={acionarFechar}
                finalizarDesabilitado={
                  !pedidosSel.some((o) => (o.items || []).length > 0)
                  || processando
                  // A partir do passo "Pagamento" (1), só libera quando o total já estiver
                  // coberto (mesma regra que já existia na barra de ação antiga, seção 4.2).
                  || (passo >= 1 && !podeFechar)
                }
                onAbrirDesconto={acoesPdv.desconto}
                onAbrirAcrescimo={acoesPdv.acrescimo}
                onAbrirCupom={acoesPdv.cupom}
                onDividirConta={restanteSel > 0.001 ? acoesPdv.dividir : undefined}
                cpfNota={notaCaixa.documento || ""}
                onCpfChange={(v) => setNotaCaixa({ ...notaCaixa, documento: v })}
                emiteNota={emiteNotaTela}
                pago={recebidoEfetivo}
                onPreConta={imprimirPreConta}
                onPagamentoParcial={parcialDisponivel && !contaSel?.multiPagamento && restanteSel > 0.001 ? abrirPagamentoParcial : undefined}
                className="md:w-[240px] md:flex-none lg:w-[340px]"
              />
            </>
          ) : (
            <PdvMesaDetail conta={contaSel} mesaLivre={mesaLivreSel} className="min-h-0 min-w-0 flex-1" />
          )}
        </div>
      </div>

      {/* "Fechamento" (seção 4.2 da V3): tela auxiliar sobreposta, aberta pelo
          Finalizar/F12 — Produtos continua visível por baixo, intacto. */}
      {passo > 0 && temConta && (
        <div className="fixed inset-0 z-[116] flex flex-col bg-[var(--pp-surface)]" role="dialog" aria-modal="true" aria-label={passo === 2 ? "Fechar venda" : "Pagamento"}>
          {passo !== 1 && (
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
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            {passo === 1 && (
            <PdvReceberPagamento
              mesa={contaSel?.mesa}
              operadorNome={operadorCaixaAtual?.nome || currentUser?.name || ""}
              caixaNumero={caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : ""}
              totalCobrar={totalCobrar}
              recebido={recebidoEfetivo}
              restante={restanteSel}
              troco={trocoSel}
              permiteTroco={trocoLiberado && !formaEhPontos}
              pagamentos={pagamentosSel}
              formasPagamento={formasComPontos}
              formaSelecionada={formaAtual}
              cliente={contaSel ? { nome: contaSel.cliente, telefone: contaSel.telefone } : null}
              saldoPontos={saldoPontos}
              pontosGanhar={pontosGanhar}
              fidelidadeAtiva={fidAtiva}
              mensagemCliente={mensagemClientePdv}
              seloFiscal={seloFiscal}
              cpfNota={notaCaixa.documento || ""}
              emiteNota={emiteNotaTela}
              bufferEntrada={bufferEntrada}
              confirmarDesabilitado={!contaSel || totalCobrar <= 0 || restanteSel <= 0.001 || !!avisoConvenioPdv}
              dividirDesabilitado={!contaSel || restanteSel <= 0.001}
              finalizarDesabilitado={!podeFechar || processando}
              onSelecionarForma={selecionarForma}
              onRemoverPagamento={pedirEstornoPagamento}
              onDividir={() => setModal("dividir")}
              onIdentificarCliente={temConta ? () => setModal("identificar") : undefined}
              onResolverConvenio={temConta ? () => setModal("convenio") : undefined}
              onDefinirValor={tecladoDefinir}
              onValorTotal={lancarValorTotal}
              onConfirmar={registrarPagamentoParcial}
              onCpfChange={(v) => setNotaCaixa({ ...notaCaixa, documento: v })}
              onFinalizar={acionarFechar}
              onImprimirPreConta={imprimirPreConta}
              onDeixarEmAberto={parcialDisponivel && parcelasLocaisSel.length > 0 && restanteSel > 0.001 ? guardarParcelasEmAberto : undefined}
              onVoltar={() => setPasso(0)}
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
              taxaEntrega={taxaEntregaSel}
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
          {passo === 2 && (
            <div className="shrink-0 border-t border-[var(--pp-border)] p-3">
              <button
                type="button"
                data-testid="btn-concluir-venda"
                onClick={acionarFechar}
                disabled={processando}
                className="btn-laranja flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Concluir venda
              </button>
            </div>
          )}
        </div>
      )}

      <PdvRodapeAtalhos
        onAtalho={onCliqueAtalhoFixo}
        desabilitadas={{ F5: !temConta, F6: !temConta, F7: !temConta, F8: !temConta || restanteSel <= 0.001, F9: !temConta, F10: !temConta, F12: !fecharCaixa && !onAbrirFecharCaixa }}
      />
      {/* Sem rodapé: a conexão só aparece quando há problema. */}
      {!conexaoOk && (
        <p role="status" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full border border-[#F38525] bg-white px-4 py-2 text-xs font-semibold text-[var(--pp-laranja)] shadow-lg">
          Reconectando…
        </p>
      )}

      {modal === "consultaPreco" && (
        <PdvConsultaPreco products={products} onFechar={() => setModal(null)} />
      )}
      {modal === "cancelarConta" && contaSel && (
        <PdvCancelarConta
          titulo={tituloContaPesagem}
          total={contaSel.total ?? contaSel.subtotal}
          qtdPedidos={pedidosSel.length}
          onFechar={() => setModal(null)}
          onContinuar={(motivo) => {
            setModal(null);
            setAutorizacaoErro("");
            setAutorizacaoPendente({ tipo: "cancelarConta", motivo, pedidoIds: pedidosSel.map((o) => o.id), titulo: tituloContaPesagem });
          }}
        />
      )}
      {modal === "cancelarNfce" && (
        <PdvCancelarNfce
          supabase={supabase}
          lojaInfo={lojaInfo}
          onFechar={() => setModal(null)}
          onCancelada={({ nota, motivo, protocolo, autorizadoPor }) => {
            auditar("cancelar_nfce_caixa", "nota_fiscal", null, {
              documentoId: nota.id, numero: nota.numero, serie: nota.serie, valor: nota.valorTotal, motivo, protocolo,
              autorizadoPor: autorizadoPor?.nome || null, autorizadoPorId: autorizadoPor?.id ?? null,
            });
            notify("success", `NFC-e nº ${nota.numero} cancelada.`);
          }}
        />
      )}
      {modal === "pesar" && contaSel && (
        <PdvPesarPrato
          products={products}
          lojaId={lojaInfo?.id}
          contaTitulo={tituloContaPesagem}
          processando={acaoProcessando}
          onLancar={(produto, prato) => incluirProduto(produto, { pesagem: prato })}
          onFechar={() => setModal(null)}
        />
      )}
      {/* Produto por peso clicado em "Adicionar item" ou "+ Comanda": pesa antes de lançar. */}
      {modal === "pesarProduto" && pesagemPendente && (
        <PdvPesarPrato
          products={products}
          produtoFixo={pesagemPendente.produto}
          lojaId={lojaInfo?.id}
          contaTitulo={pesagemPendente.destino === "novaComanda" ? `Nova comanda ${pesagemPendente.comanda}` : tituloContaPesagem}
          processando={acaoProcessando}
          onLancar={(produto, prato) => (pesagemPendente.destino === "novaComanda"
            ? criarVendaAvulsa(produto, { comanda: pesagemPendente.comanda, pesagem: prato })
            : incluirProduto(produto, { comanda: pesagemPendente.comanda, pesagem: prato }))}
          onFechar={() => { setPesagemPendente(null); setModal(null); }}
        />
      )}
      {modal === "incluir" && (
        <ModalIncluirProduto
          products={products}
          onPesarProduto={(produto, { comanda }) => { setPesagemPendente({ produto, comanda, destino: "incluir" }); setModal("pesarProduto"); }}
          onIncluir={incluirProduto}
          onFechar={() => setModal(null)}
          exigeComanda={produtosBloqueados}
          fidelidadeAtiva={fidAtiva}
          clienteIdentificado={clienteIdentificado}
          prefixoLoja={lojaInfo?.prefixo || ""}
          comandasRegistradas={comandasRegistradas}
          lojaId={lojaInfo?.id}
          processando={acaoProcessando}
        />
      )}
      {modal === "novaVendaBalcao" && (
        <PdvNovaVenda
          products={products}
          categories={categories}
          caixaNumero={caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : ""}
          caixaAbertoDesde={caixaAberto?.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}
          operadorNome={operadorCaixaAtual?.nome || currentUser?.name || ""}
          prefixoLoja={lojaInfo?.prefixo || ""}
          lojaId={lojaInfo?.id}
          processando={acaoProcessando}
          onCriar={criarNovaVendaCompleta}
          onFechar={() => setModal(null)}
          onAbrirPedidosAbertos={() => setModal(null)}
          onAbrirAtalhos={() => setAjudaAberta(true)}
          contaDaComanda={contaDaComanda}
          comandasRegistradas={comandasRegistradas}
          onAbrirPesagemComanda={temProdutoPorPeso ? () => setModal("pesagemComanda") : undefined}
        />
      )}
      {modal === "pesagemComanda" && (
        <PdvPesagemComanda
          products={products}
          categories={categories}
          lojaId={lojaInfo?.id}
          prefixoLoja={lojaInfo?.prefixo || ""}
          processando={acaoProcessando}
          contaDaComanda={contaDaComanda}
          comandasRegistradas={comandasRegistradas}
          onLancarNaComanda={lancarPesagemNaComanda}
          onReceberAgora={({ command, items }) => criarNovaVendaCompleta({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items, observacao: "", finalizarComo: "receber" })}
          onFechar={() => setModal(null)}
        />
      )}
      {modal === "novaVenda" && (
        <ModalIncluirProduto
          products={products}
          onIncluir={criarVendaAvulsa}
          onPesarProduto={(produto, { comanda }) => { setPesagemPendente({ produto, comanda, destino: "novaComanda" }); setModal("pesarProduto"); }}
          onFechar={() => setModal(null)}
          exigeComanda
          comandaInicial={comandaNovaVenda}
          tituloPersonalizado="Nova comanda"
          subtituloPersonalizado="Escolha o primeiro produto para abrir a venda"
          avisoComandaPersonalizado="Informe a comanda do cliente."
          fidelidadeAtiva={false}
          clienteIdentificado={false}
          prefixoLoja={lojaInfo?.prefixo || ""}
          comandasRegistradas={comandasRegistradas}
          lojaId={lojaInfo?.id}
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
      {modal === "despachar" && despachoConta.despachaveis.length > 0 && (
        <PdvDespachar pedidos={despachoConta.despachaveis} notify={notify} onFechar={() => setModal(null)} />
      )}

      {modal === "juntar" && contaSel && (
        <ModalJuntarMesas
          mesaAtual={contaSel.mesa}
          comandasAtuais={contaSel.comandas || []}
          totalAtual={contaSel.total}
          candidatas={mesasParaJuntar}
          onConfirmar={confirmarJuntada}
          onFechar={() => setModal(null)}
          processando={acaoProcessando}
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
            <h2 className="text-base font-semibold text-[var(--pp-text)]">Excluir produto?</h2>
            <p className="mt-2 text-sm font-semibold text-[var(--pp-text-body)]">
              Remover <strong className="text-[var(--pp-text)]">{excluirPendente.quantity}x {excluirPendente.name}</strong> desta conta?
              Exige o PIN de um supervisor (seção 7 da V3) e fica registrado na auditoria.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setExcluirPendente(null)} className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
                Cancelar
              </button>
              <button
                type="button"
                disabled={acaoProcessando}
                onClick={() => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "excluirItem" }); }}
                className="min-h-11 rounded-2xl border border-[var(--pp-danger)]/40 bg-[var(--pp-danger-soft)] text-sm font-semibold text-[var(--pp-danger)] disabled:opacity-60"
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
      {modal === "convenio" && contaSel && (
        <PdvVincularConvenio
          telefoneInicial={contaSel.telefone}
          nomeInicial={contaSel.cliente}
          empresasConvenio={empresasConvenio}
          clientes={clientes}
          onConfirmar={vincularClienteAoConvenio}
          onFechar={() => setModal(null)}
          salvando={acaoProcessando}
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
        <PdvReceberDividido
          mesa={contaSel.mesa || "Balcão"}
          operadorNome={operadorCaixaAtual?.nome || currentUser?.name || ""}
          caixaNumero={caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : ""}
          total={totalCobrar}
          recebido={recebidoEfetivo}
          itens={abertoPorLinha(itensParaSeparar, demonstrativoSel.abertos).map((qtdAberta, i) => {
            const it = itensParaSeparar[i];
            return {
              key: it.key,
              name: it.name,
              quantity: it.quantity,
              qtdAberta,
              total: (Number(it.price) || 0) * (Number(it.quantity) || 0) * (1 + (taxaRemovida ? 0 : taxaPct) / 100),
            };
          })}
          formasPagamento={formasDoCaixa}
          pagamentos={pagamentosSel}
          onLancarPagamento={({ forma, formaId, valor, parte, escolhidos = [], rotulo }) => {
            const abertas = abertoPorLinha(itensParaSeparar, demonstrativoSel.abertos);
            const itens = itensDaDivisao(demonstrativoSel.abertos, escolhidos.map(({ key, divisor }) => {
              const i = itensParaSeparar.findIndex((x) => x.key === key);
              const it = itensParaSeparar[i];
              // Nunca mais que o que falta DESTA linha: senão a sobra sairia do mesmo produto de outro pedido.
              return { pedidoId: it?.orderId, nome: it?.name, preco: it?.price, qtd: Math.min((Number(it?.quantity) || 0) / divisor, abertas[i] || 0) };
            }), valor);
            const parcela = {
              id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              forma, formaId: formaId ?? null, valor, ...(parte ? { parte } : {}),
              ...(itens.length ? { itens } : {}), ...(rotulo ? { pagador: rotulo } : {}),
            };
            setPagamentosPorConta((cur) => ({ ...cur, [contaSel.key]: [...(cur[contaSel.key] || []), parcela] }));
            notify("success", `${forma} · ${formatCurrency(valor)} recebido.`);
          }}
          onEstornarPagamento={(id) => pedirEstornoPagamento(id)}
          onImprimirPreContaPorParte={imprimirPreContaPorParte}
          onEmitirUmaNfcePorParte={() => notify("error", "Emitir uma NFC-e por parte ainda não está disponível — a conta fecha numa nota só, no F12/Fechar.")}
          onDeixarParteEmAberto={parcialDisponivel ? guardarParcelasEmAberto : () => { setModal(null); notify("error", "O banco ainda não guarda pagamento parcial (migration 324)."); }}
          onFechar={() => setModal(null)}
        />
      )}
      {modal === "observacoes" && contaSel && (
        <ModalObservacoes
          mesa={contaSel.mesa}
          obsItens={obsItens}
          valorInicial={lerObsInterna(lojaInfo?.id, refObsConta(contaSel))}
          onSalvar={(texto) => {
            salvarObsInterna(lojaInfo?.id, refObsConta(contaSel), texto);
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
      {ajusteModal === "desconto" && (
        <PdvDesconto
          mesa={contaSel?.mesa || "Balcão"}
          pedidoRef={rotuloPedidosDaConta(pedidosSel)}
          itens={itensParaSeparar}
          subtotal={subtotalSel}
          taxaValor={taxaValorSel}
          acrescimo={acrescimoSel}
          descontoAtual={descontoManualSel}
          motivoAtual={motivoAjusteSel}
          limite={parametrosCaixa.desconto}
          cupom={cupomSel}
          totalAntes={totalCobrar}
          onAplicar={(v, motivo) => { aplicarAjusteConfirmado("desconto", v, motivo); setAjusteModal(null); }}
          onRemover={() => { patchAjuste({ desconto: 0 }); setAjusteModal(null); }}
          onFechar={() => setAjusteModal(null)}
          onPedirAutorizacaoSupervisor={(valor, motivo) => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "ajuste", valor, motivo }); }}
        />
      )}
      {ajusteModal === "acrescimo" && (
        <PdvAcrescimo
          mesa={contaSel?.mesa || "Balcão"}
          pedidoRef={rotuloPedidosDaConta(pedidosSel)}
          itens={itensParaSeparar}
          pessoas={contaSel?.pessoas || 0}
          subtotal={subtotalSel}
          taxaValor={taxaValorSel}
          descontoManual={descontoManualSel}
          acrescimoAtual={acrescimoSel}
          motivoAtual={motivoAjusteSel}
          limite={parametrosCaixa.acrescimo}
          cupom={cupomSel}
          totalAntes={totalCobrar}
          onAplicar={(v, motivo) => { aplicarAjusteConfirmado("acrescimo", v, motivo); setAjusteModal(null); }}
          onRemover={() => { patchAjuste({ acrescimo: 0 }); setAjusteModal(null); }}
          onFechar={() => setAjusteModal(null)}
          onPedirAutorizacaoSupervisor={(valor, motivo) => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "ajuste", valor, motivo }); }}
        />
      )}
      {ajusteModal === "cupom" && (
        <PdvCupom
          mesa={contaSel?.mesa || "Balcão"}
          pedidoRef={rotuloPedidosDaConta(pedidosSel)}
          statusUi={cupomStatusUi}
          totalSemCupom={totalSel}
          cupomAtual={cupomSel}
          processando={cupomProcessando}
          onValidar={prevalidarCupomDigitado}
          onAplicar={(v) => aplicarCupom(v, () => setAjusteModal(null))}
          onRemover={() => { removerCupom(); setAjusteModal(null); }}
          onFechar={() => setAjusteModal(null)}
        />
      )}
      {sangriaModal && (
        <PdvSangria
          caixaNumero={caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : ""}
          operadorNome={operadorCaixaAtual?.nome || currentUser?.name || ""}
          dinheiroNaGaveta={resumoCaixaSangria.esperadoEmDinheiro}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          sangriasHojeQtd={sangriasHojeMovs.length}
          sangriasHojeTotal={resumoCaixaSangria.sangrias}
          sangriasHojeUltimaHora={sangriasHojeUltimaHora}
          onConfirmar={(valor, motivo, observacao) => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "sangria", valor, motivo, observacao }); }}
          onFechar={() => setSangriaModal(false)}
        />
      )}
      {fechamentoModal && (
        <PdvFechamentoCaixa
          caixaNumero={caixaAberto?.id != null ? String(caixaAberto.id).slice(-2).padStart(2, "0") : ""}
          operadorNome={operadorCaixaAtual?.nome || currentUser?.name || ""}
          abertoEmISO={caixaAberto?.abertoEmISO}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          formasPagamento={formasAtivas}
          pendencias={pendenciasFechamento}
          processando={autorizacaoProcessando}
          onEncerrar={(informados, cedulasDinheiro) => { setAutorizacaoErro(""); setAutorizacaoPendente({ tipo: "fecharCaixa", informados, cedulasDinheiro }); }}
          onFechar={() => setFechamentoModal(false)}
        />
      )}
      {fitaFechamentoModal && (
        <PdvFitaFechamentoCaixa
          relatorio={fitaFechamentoModal.relatorio}
          meta={fitaFechamentoModal.meta}
          onFechar={() => setFitaFechamentoModal(null)}
          onImprimir={confirmarImpressaoFitaFechamento}
        />
      )}
      {autorizacaoPendente && (
        <PdvSenhaSupervisor
          titulo="Autorização do supervisor"
          descricao={autorizacaoPendente.tipo === "cancelarConta"
            ? `Cancelar a conta ${autorizacaoPendente.titulo} (${autorizacaoPendente.motivo}) exige o PIN de um supervisor.`
            : autorizacaoPendente.tipo === "excluirItem"
            ? "Cancelar este item exige o PIN de um supervisor."
            : autorizacaoPendente.tipo === "estornoPagamento"
              ? "Estornar este pagamento exige o PIN de um supervisor."
              : autorizacaoPendente.tipo === "sangria"
                ? "Sangria de caixa exige o PIN de um supervisor."
                : autorizacaoPendente.tipo === "fecharCaixa"
                  ? "Encerrar o caixa exige o PIN de um supervisor."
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
            <h2 className="mt-3 text-xl font-semibold text-[var(--pp-text)]">Pagamento concluído</h2>
            <p className="text-sm text-[var(--pp-text-body)]">{sucesso.mesa}</p>
            <p className="mt-2 text-2xl font-semibold text-[var(--pp-text)]">{formatCurrency(sucesso.total)}</p>
            {sucesso.desconto > 0 && (
              <p className="text-xs font-semibold text-[#1F7A3D]">Cupom {sucesso.cupom} · −{formatCurrency(sucesso.desconto)}</p>
            )}
            {sucesso.pontosGanhos > 0 && (
              <p className="text-xs font-semibold text-[#1F7A3D]">Cliente ganhou {sucesso.pontosGanhos} pontos</p>
            )}
            {/* Quem pagou: só quando algum pagamento tem nome ou parte; venda simples fica como antes. */}
            {sucesso.pagamentosCupom?.some((p) => p.pagador) && (
              <ul data-testid="sucesso-pagamentos" className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-left">
                {sucesso.pagamentosCupom.map((p, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 text-[12px]">
                    <span className="min-w-0 break-words font-semibold text-[var(--pp-text-body)]">{[p.pagador, p.forma].filter(Boolean).join(" · ")}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                  </li>
                ))}
              </ul>
            )}
            {sucesso.notaFiscal && sucesso.notaFiscal.estado !== "fora" && !notaJaMostradaNoModal && (
              <AvisoNotaFiscal nota={sucesso.notaFiscal} onImprimir={imprimirNotaFiscal} />
            )}
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => imprimirComprovanteAuto(sucesso, sucesso.externo ? "entrega" : "completo")}
                className="btn-imprimir flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
              >
                <IconImpressora width={16} height={16} />
                {sucesso.externo ? "Imprimir retirada / entrega" : "Imprimir comprovante completo"}
                <kbd className="ml-1 rounded border border-white/40 bg-white/15 px-1.5 text-[10px]">P</kbd>
              </button>
              {!sucesso.externo && (
                <button
                  type="button"
                  onClick={() => imprimirComprovanteAuto(sucesso, "simplificado")}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]"
                >
                  <IconImpressora width={16} height={16} /> Cupom simplificado do cliente
                  <kbd className="ml-1 rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">C</kbd>
                </button>
              )}
              <button type="button" onClick={() => setSucesso(null)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
                Voltar ao PDV <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 text-[10px]">Esc</kbd>
              </button>
            </div>
          </div>
        </div>
      )}

      {modal === "parcial" && contaSel && (
        <PdvPagamentoParcial
          titulo={contaSel.mesa || contaSel.comandas?.[0] || ""}
          demonstrativo={demonstrativoSel}
          subtotal={subtotalSel}
          totalSemEntrega={Math.max(0, totalCobrar - taxaEntregaSel)}
          total={totalCobrar}
          restante={Math.round(restanteSel * 100) / 100}
          formasPagamento={formasDoCaixa}
          onConfirmar={confirmarPagamentoParcial}
          onFechar={() => setModal(null)}
        />
      )}

      {preContaPreview && (
        <PdvPreContaModal
          titulo={preContaPreview.titulo}
          corpoHtml={preContaPreview.corpoHtml}
          onFechar={() => setPreContaPreview(null)}
          onImprimir={confirmarImpressaoPreConta}
        />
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
