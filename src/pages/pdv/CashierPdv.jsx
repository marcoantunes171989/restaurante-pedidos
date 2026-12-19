// Pacotes externos
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { confirmar } from "../../lib/confirmar.js";
import { semFormaIfood } from "../../lib/ifood";
import {
  demonstrativoDaConta,
  estornarParcial,
  parciaisDaConta,
  receberParcial,
  useContaParciais,
} from "../../lib/contaParcial";
import {
  ehAdministrador,
  TELAS_EXTERNAS_FISCAIS,
} from "../../lib/telasExternasFiscais";
import {
  lerAtalhosPersonalizadosPdv,
  teclaPadraoEquivalente,
  lerAtalhosCtrlPersonalizados,
  teclaPadraoEquivalenteCtrl,
} from "../../lib/pdvAtalhosLayout";
import {
  resumoDoCaixa,
  resumoPorFinalizadora,
} from "../../lib/caixaResumo";
import { montarRelatorioFechamento } from "../../lib/relatorioFechamentoCaixa";
import { verificarPinSupervisor } from "../../lib/supervisorPdv";
import { useAtualizacaoCaixa } from "../../lib/useAtualizacaoCaixa";
import { AvisoVersaoNovaCaixa } from "../../components/AvisoVersaoNova";
import {
  criarClienteConvenio,
  vincularClienteConvenio,
} from "../../lib/supabase";
import { composicaoDaConta } from "../../lib/fiscal/vendaFiscal";
import {
  seloFiscalDaConta,
  PREVIA_FISCAL_PDV_ATIVA,
} from "../../lib/fiscal/seloFiscal";
import {
  emitirNotaDaVenda,
  EMISSAO_FISCAL_PDV_ATIVA,
  ambienteNfceDaLoja,
  ambienteNfeDaLoja,
  postarApiFiscal,
  dadosDaNotaNoCaixa,
  motivoSemNota,
  NOTA_VAZIA,
  upsertPasso,
} from "../../lib/fiscal/emissaoPdv";
import { registrarVendaCaixa } from "../../lib/fiscal/vendaCaixa";
import { normalizarEntregaNfce } from "../../lib/fiscal/entregaNfce";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { useEnderecoDoPedido } from "../../hooks/useEnderecoDoPedido";
import {
  buscarEmitenteFiscal,
  buscarConfigFiscalVenda,
  configVendaParaSelo,
  buscarVinculosFiscaisDosProdutos,
  buscarLojaFiscalRegrasFrescas,
} from "../../lib/fiscal/fiscalApi";
import { useEnvioFiscalAutomatico } from "../../hooks/useEnvioFiscalAutomatico";
import { useAlertasFiscais } from "../../hooks/useAlertasFiscais";
import { listarDocumentosFiscais } from "../../lib/fiscal/notasFiscais";
import {
  comPrazo,
  guardarVendaPendente,
  listarVendasPendentes,
  marcarVendaPendente,
  removerVendaPendente,
  vendasParaAvisar,
} from "../../lib/fiscal/vendaPendenteNota";
import { AvisoFiscalPdv } from "../../components/fiscal/AlertasFiscais";
import {
  imprimirNotaFiscal as imprimirDanfe,
  abrirJanelaDeImpressao,
  fecharJanelasDeImpressao,
} from "../../lib/fiscal/imprimirNota";
import { abrirGavetaViaAcbr } from "../../lib/fiscal/acbrEscPos";
import {
  emCentavos,
  limiteEmReais,
} from "../../lib/parametrosCaixa";
import { useParametrosCaixa } from "../../hooks/useParametrosCaixa";
import { despachoDaConta } from "../../lib/entregadoresApi";
import { numeroPedido } from "../../lib/numeroPedido";

// Módulos do PDV
import PdvTopoCaixa from "./PdvTopoCaixa";
import PdvListaUnica from "./PdvListaUnica";
import PdvStatsBar from "./PdvStatsBar";
import PdvMobileNav from "./PdvMobileNav";
import PdvVendaConcluida from "./PdvVendaConcluida";
import {
  itensComObservacao,
  itensComQuantidade,
  linhasDaDivisao,
  lerObsInterna,
  parcelaDaDivisao,
  quantidadeManualEmItemPesado,
  refObsConta,
  retiradaAtingeParteJaPaga,
  salvarObsInterna,
  totalEmKg,
} from "./pdvCaixaApoio";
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
import PdvPaletaFuncoes from "./PdvPaletaFuncoes";
import {
  catalogoFuncoes,
  teclaAbrePaleta,
  lerAtalhoFuncoes,
  salvarAtalhoFuncoes,
} from "./pdvFuncoes";
import PdvPassos from "./PdvPassos";
import PdvPassoFechar from "./PdvPassoFechar";
import PdvRodapeAtalhos from "./PdvRodapeAtalhos";
import {
  resolverAtalho,
  atalhoBloqueiaPadraoDoNavegador,
  foraDeCampoDeTexto,
} from "./pdvAtalhos";
import PdvDesconto from "./PdvDesconto";
import PdvAcrescimo from "./PdvAcrescimo";
import PdvSangria from "./PdvSangria";
import PdvFechamentoCaixa from "./PdvFechamentoCaixa";
import PdvFitaFechamentoCaixa from "./PdvFitaFechamentoCaixa";
import PdvNovaVenda from "./PdvNovaVenda";
import PdvCupom from "./PdvCupom";
import PdvConfiguracoes from "./PdvConfiguracoes";
import {
  lerConfigPdv,
  salvarConfigPdv,
} from "./pdvConfigEstabelecimento";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";
import PdvFaixaTurno from "./PdvFaixaTurno";
import PdvReceberDividido from "./PdvReceberDividido";
import PdvConsultaPreco from "./PdvConsultaPreco";
import ModalIdentificarCliente from "./PdvIdentificarCliente";
import PdvVincularConvenio from "./PdvVincularConvenio";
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
  categoriaDaConta,
  ehPedidoExterno,
  formaPermiteTroco,
  formatCurrency,
  produtoPorPeso,
  numeroMesaDe,
  resumoCozinha,
  rotuloMesa,
  rotuloPedidosDaConta,
} from "./pdvHelpers";
import {
  escolherConta,
  filtrarMesas,
  formaEmUso,
  formaPadraoDe,
  formasAtivasDe,
  mesasQuePodemJuntar,
  montarContaDeVarios,
  montarContasAbertas,
  montarMesas,
  pedidosDaContaEscolhida,
  pedidosPagosNoDia,
  pendenciasDoFechamento,
  resumoDoDia,
  somaDosPagamentos,
  valoresDaConta,
} from "./pdvContas";
import {
  acoesDaMesa,
  historicoDaMesa,
  itensDosPedidos,
  observacoesDosItens,
  semConta,
} from "./pdvAcoesMesa";
import {
  acoesDeSelecao,
  fichaDaMesa,
} from "./pdvSelecao";
import {
  auditoriaDaVenda,
  dadosDaVendaConcluida,
  impedimentoDoFechamento,
  montarBaixa,
} from "./pdvFechamento";
import { exclusaoDeItem } from "./pdvExclusaoItem";
import PdvExcluirItem from "./PdvExcluirItem";
import { acoesDeLancamento } from "./pdvLancamento";
import {
  desfechoDaReemissao,
  extrasDoCupomFiscal as extrasFiscaisDoCupom,
  mesclarVinculosFiscais,
  motivoSemPagamentoParcial,
  planoDeParcelasAGuardar,
  proximaAcaoDoFechar,
  textoDaNota,
} from "./pdvFechamentoApoio";
import {
  useAutorizacaoSupervisor,
  useEntradaDePagamento,
  useJanelasDoCaixa,
  useMapasPorConta,
  usePagarVarios,
} from "./useEstadoDoCaixa";
import {
  alterarDaConta,
  avisoDoConvenio,
  daConta,
  dadosDoAutorizador,
  dinheiroAposSangria,
  ESTILO_RAIZ_PDV,
  fidelidadeDaConta,
  horaDaUltimaSangria,
  idsAindaEmAberto,
  impressorasAutomaticas,
  indicadoresDoPainel,
  mensagemClienteDoCaixa,
  numeroDoCaixa,
  numerosDeMesasOcupadas,
  pontosAGanhar,
  proximoItemEmFoco,
} from "./pdvPainelCaixa";
import {
  comprovanteDaVenda,
  contextoDoCupom,
  enviarCupom,
  impressoesDaConta,
} from "./pdvImpressoes";
import { acoesDeProduto } from "./pdvProdutos";
import { useChamadosMesaPdv } from "./useChamadosMesaPdv";
import { useCupomDoCaixa } from "./useCupomDoCaixa";
import PdvEmissaoFiscalModal from "./PdvEmissaoFiscalModal";
import PdvDespachar from "./PdvDespachar.jsx";
import {
  abrirCupomTermico,
  htmlPreConta,
  htmlPreContaPorParte,
  imprimirComprovanteConvenio,
  imprimirComprovanteSangria,
  imprimirRelatorioFechamento,
} from "./pdvCuponsTermicos";

/** Relógio da tela: uma data nova a cada `intervaloMs`. */
function useAgora(intervaloMs) {
  const [horaAtual, setHoraAtual] = useState(() => new Date());
  useEffect(() => {
    const relogio = setInterval(() => setHoraAtual(new Date()), intervaloMs);
    return () => clearInterval(relogio);
  }, [intervaloMs]);
  return horaAtual;
}

// Objetos vazios congelados e compartilhados: mantêm a mesma referência entre
// renders e assim o selo fiscal não é recalculado à toa.
const SEM_CTX_FISCAL = Object.freeze({});
const SEM_CONFIG_FISCAL = Object.freeze({});

// Intervalos e prazos da tela, em milissegundos.
const INTERVALO_RELOGIO_MS = 30000;
const DURACAO_DESTAQUE_ULTIMO_ITEM_MS = 4000;
const PRAZO_EMISSAO_NOTA_MS = 90000;

// Código curto do pagamento (últimos 8 dígitos do relógio). Depende de Date.now,
// por isso só é chamado quando o operador fecha a venda, nunca durante o render.
const novoCodigoDePagamento = () => `PAG-${Date.now().toString().slice(-8)}`;

// Avisos repetidos mais de uma vez nesta tela.
const AVISO_SEM_CAIXA_ABERTO = "Nenhum caixa aberto.";
const AVISO_SEM_PRODUTO_POR_PESO = "Nenhum produto está marcado como \"Vendido por peso\" no cadastro.";

// Nome da forma de pagamento para comparar: sem espaços nas pontas e em minúsculas.
const nomeNormalizadoDaForma = (nome) => String(nome || "").trim().toLowerCase();

// Número do caixa para exibição: os dois últimos dígitos do id, com zero à esquerda.
const numeroDoCaixaParaExibir = (caixa) => (caixa?.id != null ? String(caixa.id).slice(-2).padStart(2, "0") : "");

// Texto da janela de PIN do supervisor, conforme a ação que está esperando autorização.
function descricaoDaAutorizacao(pendencia) {
  switch (pendencia.tipo) {
    case "cancelarConta":
      return `Cancelar a conta ${pendencia.titulo} (${pendencia.motivo}) exige o PIN de um supervisor.`;
    case "excluirItem":
      return "Cancelar este item exige o PIN de um supervisor.";
    case "estornoPagamento":
      return "Estornar este pagamento exige o PIN de um supervisor.";
    case "sangria":
      return "Sangria de caixa exige o PIN de um supervisor.";
    case "fecharCaixa":
      return "Encerrar o caixa exige o PIN de um supervisor.";
    default:
      return "Valor acima do limite — exige o PIN de um supervisor.";
  }
}

// ════════════════════════════════════════════════════════════════════════
// Orquestrador do PDV. A ordem do arquivo segue a especificação V3 Premium
// (PDV-Premium-V3-especificacao.md): primeiro o estado e as ações, cada um
// ligado à sua seção do documento, e por último o JSX, na ordem das seções
// 3 e 4. A lógica fiscal, de pagamento e de auditoria é a que já roda em
// produção; aqui ela só recebe comentários dizendo a que seção atende.
// ════════════════════════════════════════════════════════════════════════
/**
 * Tela do PDV do Pedido Prime. Monta o layout do mockup com os dados do
 * sistema (pedidos, mesas, formas de pagamento e clientes da loja) e fecha
 * as vendas por `baixarComandas`.
 */
export default function CashierPdv({
  // ── Dados da loja ──
  orders = [],
  blocoIfood,
  mesas = [],
  clientes = [],
  products = [],
  categories = [],
  setores = [],
  formasPagamento = [],
  lojaInfo,
  // Cadastro de comandas da loja (tab_comandas): Nova venda e Pesagem por comanda conferem a comanda lida.
  comandasRegistradas = [],
  // Migration 258/267: razão social e CNPJ para o comprovante de convênio assinado.
  empresasConvenio = [],
  fidCaixa = null,
  impressoras = [],
  // ── Usuário e caixa ──
  currentUser,
  caixaAberto = null,
  operadorCaixaAtual = null,
  fetchMovimentosCaixa = null,
  registrarMovimentoCaixa = null,
  // ── Ações vindas do App ──
  baixarComandas = async () => {},
  editarItensPedido = async () => {},
  criarPedidoCaixa = async () => null,
  atualizarClientePedidos = async () => {},
  transferirMesaPedidos = async () => {},
  separarItensPedidos = async () => {},
  // Cancela a conta inteira (App.jsx → app_pedido_atualizar_status), só depois do PIN do supervisor.
  cancelarContaCaixa = async () => ({ ok: false, erro: "Cancelar conta indisponível." }),
  validarCupom = async () => ({ ok: false, motivo: "Cupons indisponíveis." }),
  auditar = () => {},
  notify = () => {},
  conexaoOk = true,
  supabase = null,
  // ── Navegação ──
  onSair,
  onVoltarPainelAdmin,
  // Atalho do aviso de nota com problema (AvisoFiscalPdv) direto para Fiscal › Notas Emitidas.
  onAbrirNotasFiscais = null,
  // F12 / barra superior: com `fecharCaixa`, abre a conferência cega (PdvFechamentoCaixa)
  // sem sair do PDV. `onAbrirFecharCaixa` é o plano B (ex.: ainda não há caixa aberto) e
  // também é o que liga o "F12" do rodapé quando `fecharCaixa` não foi passada.
  onAbrirFecharCaixa = null,
  fecharCaixa = null,
  // ── Fiscal (etapa 1c): emitente, regras e configuração da venda ──
  emitenteFiscal = null,
  ctxFiscal = SEM_CTX_FISCAL,
  configFiscalVenda = SEM_CONFIG_FISCAL,
  // Auditoria da loja (App.jsx, fetchAuditoria), usada só para o Relatório de Fechamento
  // (F12) remontar descontos, cupons, cancelamentos e reimpressões da sessão. Vem limitada
  // às últimas 500 entradas: num caixa muito movimentado as mais antigas podem faltar, e
  // isso nunca vira número inventado.
  auditoria = [],
}) {
  // ───────────────────────────────────────────────────────────────────────
  // ESTADO LOCAL DA TELA — cada bloco indica a seção da V3 que ele atende.
  // ───────────────────────────────────────────────────────────────────────
  // Taxa de serviço e limites vêm da empresa (migration 218); o servidor confere tudo de novo no fechamento.
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const SERVICE_FEE = parametrosCaixa.taxaServico;
  const cobraTaxaDeServico = SERVICE_FEE.enabled && SERVICE_FEE.chargingRule !== "nao_cobrar";
  const taxaPct = cobraTaxaDeServico ? SERVICE_FEE.percent : 0;

  // Configurações por estabelecimento (seção 10 da V3): aba inicial da central e modo
  // balcão — guardadas por aparelho/loja (ver pdvConfigEstabelecimento.js).
  const [configPdv, setConfigPdv] = useState(() => lerConfigPdv(lojaInfo?.id));
  const [configPdvAberta, setConfigPdvAberta] = useState(false);
  // Mapas por conta, campos do pagamento, "Pagar vários", PIN do supervisor e janelas do fechamento (useEstadoDoCaixa.js).
  const {
    pagamentosPorConta, setPagamentosPorConta, cupomPorConta, setCupomPorConta, ajustePorConta, setAjustePorConta,
    bloqueioProdutos, setBloqueioProdutos, itensCanceladosPorConta, setItensCanceladosPorConta,
  } = useMapasPorConta();
  const {
    formaSelecionada, setFormaSelecionada, bufferEntrada: valorDigitado, setBufferEntrada: definirValorDigitado, cupomProcessando, setCupomProcessando,
    cupomStatusUi, setCupomStatusUi, avisoCliente, setAvisoCliente,
  } = useEntradaDePagamento();
  const { deliveryMultiAtivo: pagarVariosAtivo, setDeliveryMultiAtivo: definirPagarVariosAtivo, deliveryIdsSel: idsParaPagarJuntos, setDeliveryIdsSel: definirIdsParaPagarJuntos } = usePagarVarios();
  const {
    autorizacaoPendente, setAutorizacaoPendente, autorizacaoErro, setAutorizacaoErro,
    autorizacaoProcessando, setAutorizacaoProcessando,
  } = useAutorizacaoSupervisor();
  const {
    sangriaModal, setSangriaModal, fechamentoModal, setFechamentoModal, fitaFechamentoModal, setFitaFechamentoModal,
  } = useJanelasDoCaixa();
  // ── Seleção da conta e busca ──
  const [termoBusca, definirTermoBusca] = useState("");
  const [chaveSelecionada, definirChaveSelecionada] = useState(null);
  // Mesa livre em foco (sem conta aberta): a coluna esquerda mostra a ficha da mesa.
  const [mesaLivreEmFoco, definirMesaLivreEmFoco] = useState(null);
  // O passo é por conta: ao trocar de conta a tela volta ao 1º (Produtos).
  const [passoState, setPassoState] = useState({ key: null, passo: 0 });
  // ── Janelas e painéis abertos ──
  const [ajudaVisivel, definirAjudaVisivel] = useState(false);
  // Paleta de funções (tecla *): catálogo completo de ações do caixa.
  const [paletaVisivel, definirPaletaVisivel] = useState(false);
  const [turnoVisivel, definirTurnoVisivel] = useState(false);
  // null | desconto | acrescimo | cupom
  const [ajusteAberto, definirAjusteAberto] = useState(null);
  // null | incluir | cliente | transferir | separar | historico | observacoes | dividir | identificar | novaVenda
  const [janelaAtual, definirJanela] = useState(null);
  // Modal do log da SEFAZ durante a emissão de NF-e/NFC-e: { codigo, nfe, numero, passos: [], resultado }.
  const [emissaoFiscalModal, setEmissaoFiscalModal] = useState(null);
  // ── Atalhos configuráveis (preferências do aparelho, guardadas no localStorage) ──
  // Tecla única que abre a paleta (padrão "f"); *, F12 e Ctrl+K valem sempre.
  const [teclaDaPaleta, definirTeclaDaPaleta] = useState(() => lerAtalhoFuncoes());
  // Atalhos fixos (F2–F12 e Ctrl+letra) remapeados em Configurações → Financeiro → "Atalhos do Caixa"
  // (ver src/lib/pdvAtalhosLayout.js).
  const [atalhosPdvPersonalizados] = useState(() => lerAtalhosPersonalizadosPdv(lojaInfo?.id));
  const [atalhosCtrlPersonalizados] = useState(() => lerAtalhosCtrlPersonalizados(lojaInfo?.id));
  // ── Venda em andamento ──
  const [vendaEmAndamento, definirVendaEmAndamento] = useState(false);
  // Dados da venda recém-concluída (tela "Pagamento concluído").
  const [vendaConcluida, setSucesso] = useState(null);
  // Última NFC-e emitida nesta sessão, para reimprimir (função 33): { documentoId, numero }.
  const [ultimaNota, setUltimaNota] = useState(null);
  // Último item lançado: ganha faixa laranja por alguns segundos (seção 3.4 da V3): { orderId, index } | null.
  const [ultimoItemLancado, setUltimoItemLancado] = useState(null);
  // Item escolhido pelo teclado (seção 3.4/6): ↑↓ move, +/− muda a quantidade, Del cancela.
  // Guarda a `key` no formato "<orderId>-<index>" (o mesmo de itensParaSeparar/PdvVendaCentro) e
  // some sozinha quando o item sai da lista ou a conta muda, porque a chave deixa de bater.
  const [itemFocoKey, setItemFocoKey] = useState(null);
  // Comanda digitada em "+ Comanda" (a "+ Venda balcão" gera a dela sozinha), seção 3.2 da V3.
  const [comandaNovaVenda, setComandaNovaVenda] = useState("");
  // Item que aguarda confirmação de cancelamento: { orderId, index, name, quantity }.
  const [itemParaExcluir, definirItemParaExcluir] = useState(null);
  // Ação (cliente, item, venda nova…) rodando em segundo plano; bloqueia os botões da janela aberta.
  const [acaoEmAndamento, definirAcaoEmAndamento] = useState(false);
  // Movimentos do caixa aberto (sangria F11, fechamento F12): recarregados quando o caixa
  // muda, com a mesma conta da tela de Fechamento de Caixa (caixaResumo.js).
  const [movimentosCaixa, setMovimentosCaixa] = useState([]);
  useEffect(() => {
    let vivo = true;
    const carregar = caixaAberto?.id && fetchMovimentosCaixa
      ? fetchMovimentosCaixa(caixaAberto.id).catch(() => [])
      : Promise.resolve([]);
    carregar.then((m) => { if (vivo) setMovimentosCaixa(m || []); });
    return () => { vivo = false; };
  }, [caixaAberto?.id, fetchMovimentosCaixa]);
  // O efeito acima só lê os movimentos quando o caixa abre; uma venda feita no meio do turno
  // não os atualizava, e o "esperado" da Sangria (F11) e do Fechamento (F12) aparecia defasado
  // (já mostrou "0 vendas" com uma venda gravada no banco). Por isso esta função roda antes
  // de abrir as duas janelas: elas partem do que está no banco agora.
  function recarregarMovimentosCaixa() {
    if (!fetchMovimentosCaixa || !caixaAberto?.id) return Promise.resolve();
    return fetchMovimentosCaixa(caixaAberto.id).then((m) => setMovimentosCaixa(m || [])).catch(() => {});
  }
  const resumoCaixaSangria = useMemo(() => resumoDoCaixa(movimentosCaixa, caixaAberto?.valorAbertura || 0), [movimentosCaixa, caixaAberto?.valorAbertura]);
  const sangriasHojeMovs = useMemo(() => movimentosCaixa.filter((m) => m.tipo === "sangria"), [movimentosCaixa]);
  const sangriasHojeUltimaHora = useMemo(() => horaDaUltimaSangria(sangriasHojeMovs), [sangriasHojeMovs]);
  // Celular/tablet: painel visível entre Conta (produtos), Mesa e Pagar; abre em Conta.
  const [painelCelular, definirPainelCelular] = useState("conta");
  // Trava de fechamento em andamento. É ref (não estado) para valer já no mesmo clique, antes do re-render.
  const fechamentoEmCursoRef = useRef(false);
  // Ponte para os atalhos Alt+M/D/C/A/L (seção 6): o filtro da lista única mora dentro
  // dela (PdvListaUnica.jsx), então os atalhos o acionam por este ref.
  const refListaUnica = useRef(null);

  const agora = useAgora(INTERVALO_RELOGIO_MS);
  // Vendas já pagas sem NFC-e (emissão interrompida ou com falha): ficam na fila do aparelho até a nota sair.
  const [vendasSemNotaVersao, setVendasSemNotaVersao] = useState(0);
  const [reemitindoSemNota, setReemitindoSemNota] = useState("");
  const vendasSemNota = useMemo(
    () => vendasParaAvisar(listarVendasPendentes(lojaInfo?.id), { agora: agora.getTime() }).filter((v) => !(vendaConcluida && vendaConcluida.codigo === v.codigo)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lojaInfo?.id, vendasSemNotaVersao, agora, vendaConcluida],
  );

  // A faixa laranja do último item lançado (seção 3.4 da V3) some sozinha.
  useEffect(() => {
    if (!ultimoItemLancado) return undefined;
    const apagarDestaque = setTimeout(() => setUltimoItemLancado(null), DURACAO_DESTAQUE_ULTIMO_ITEM_MS);
    return () => clearTimeout(apagarDestaque);
  }, [ultimoItemLancado]);

  // "Pagar vários" só enxerga pedidos que continuam em aberto.
  const deliveryIdsEfetivos = useMemo(() => idsAindaEmAberto(idsParaPagarJuntos, orders), [idsParaPagarJuntos, orders]);

  const formasAtivas = useMemo(() => formasAtivasDe(formasPagamento), [formasPagamento]);
  // A finalizadora "iFood" é só da integração: não é opção de recebimento (mas entra no fechamento).
  const formasDoCaixa = useMemo(() => semFormaIfood(formasAtivas), [formasAtivas]);
  const formaPadrao = useMemo(() => formaPadraoDe(formasDoCaixa), [formasDoCaixa]);
  const formaEscolhida = formaEmUso(formaSelecionada, formasDoCaixa, formaPadrao);

  // Contas em aberto e a conta da vez (regras em pdvContas.js).
  const contasAbertas = useMemo(
    () => montarContasAbertas({ orders, taxaPct, clientes, configCrm: lojaInfo?.configCrm, mesas }),
    [orders, taxaPct, clientes, lojaInfo?.configCrm, mesas],
  );

  const selecionadaEfetiva = useMemo(
    () => escolherConta({ escolhida: chaveSelecionada, contas: contasAbertas, mesaLivreEmFoco: !!mesaLivreEmFoco, pagandoVarios: pagarVariosAtivo }),
    [chaveSelecionada, contasAbertas, mesaLivreEmFoco, pagarVariosAtivo],
  );

  const contaDaListaSimples = contasAbertas.find((conta) => conta.key === selecionadaEfetiva) || null;

  const contaMultiDelivery = useMemo(
    () => (pagarVariosAtivo
      ? montarContaDeVarios({ ids: deliveryIdsEfetivos, orders, taxaPct, clientes, configCrm: lojaInfo?.configCrm })
      : null),
    [pagarVariosAtivo, deliveryIdsEfetivos, orders, taxaPct, clientes, lojaInfo?.configCrm],
  );

  const contaAtual = contaMultiDelivery || (pagarVariosAtivo ? null : contaDaListaSimples);
  const pedidosDaConta = useMemo(() => pedidosDaContaEscolhida(contaAtual, orders), [orders, contaAtual]);
  // Despacho da entrega (fora do "Pagar vários"): é feito por PEDIDO. Um cliente com 2 pedidos
  // de entrega cai na mesma conta (comanda EXT-…), mas cada pedido pronto sai com o seu
  // entregador e o seu código; havendo mais de um, o botão abre a escolha do pedido.
  const despachoConta = despachoDaConta({ multiPagamento: !!contaAtual?.multiPagamento, pedidos: pedidosDaConta, numero: numeroPedido });
  const ajusteDaConta = daConta(ajustePorConta, contaAtual, {});
  // Cupom já validado desta conta: o desconto dele reduz o valor cobrado.
  const cupomDaConta = daConta(cupomPorConta, contaAtual, null);
  const valoresDaContaAtual = valoresDaConta({ conta: contaAtual, ajuste: ajusteDaConta, cupom: cupomDaConta, pedidos: pedidosDaConta, taxaPct });
  // Number()/Boolean() avisam o analisador do React que são valores simples; sem eles ele os trata como mutáveis.
  const taxaRemovida = Boolean(valoresDaContaAtual.taxaRemovida);
  const subtotalDaConta = Number(valoresDaContaAtual.subtotal);
  const acrescimoDaConta = Number(valoresDaContaAtual.acrescimo);
  const descontoDaConta = Number(valoresDaContaAtual.descontoManual);
  const valorTaxaServico = Number(valoresDaContaAtual.taxaValor);
  const totalDaConta = Number(valoresDaContaAtual.total);
  const descontoCupom = Number(valoresDaContaAtual.descontoCupom);
  const taxaEntregaDaConta = Number(valoresDaContaAtual.taxaEntrega);
  const valorACobrar = Number(valoresDaContaAtual.totalCobrar);
  const limiteDescontoSel = limiteEmReais(parametrosCaixa.desconto, subtotalDaConta);
  const limiteAcrescimoSel = limiteEmReais(parametrosCaixa.acrescimo, subtotalDaConta);
  const motivoAjusteSel = String(ajusteDaConta.motivo || "");

  // Cupom: aplicar, remover e conferir de novo quando a conta muda (useCupomDoCaixa.js).
  const { aplicarCupom, prevalidarCupomDigitado, removerCupom } = useCupomDoCaixa({
    conta: contaAtual, cupom: cupomDaConta, total: totalDaConta, validarCupom, notify,
    setCupomPorConta, setStatus: setCupomStatusUi, setProcessando: setCupomProcessando, setBufferEntrada: definirValorDigitado,
  });

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.3 — Desconto e acréscimo (venda inteira ou item, com motivo e
  // limite por perfil) · SEÇÃO 7 — Autorização do supervisor por PIN.
  // ───────────────────────────────────────────────────────────────────────
  /** Marca "ação em andamento" enquanto a tarefa roda e devolve o que ela devolver. */
  async function comAcaoEmAndamento(tarefa) {
    definirAcaoEmAndamento(true);
    try {
      return await tarefa();
    } finally {
      definirAcaoEmAndamento(false);
    }
  }

  /** Mescla `alteracoes` no ajuste (desconto/acréscimo/taxa) da conta aberta e limpa o valor digitado. */
  function patchAjuste(alteracoes) {
    if (!contaAtual) return;
    setAjustePorConta(alterarDaConta(contaAtual.key, (ajusteAtual) => ({ ...ajusteAtual, ...alteracoes })));
    definirValorDigitado("");
  }

  /**
   * Aplica desconto/acréscimo e grava a auditoria (seção 7 da V3: usuário,
   * valor anterior, valor novo, motivo — e quem autorizou, quando acima do
   * limite). `tipo` é "desconto" ou "acrescimo" (não "cupom", que tem seu
   * próprio fluxo em aplicarCupom).
   */
  function aplicarAjusteConfirmado(tipo, valor, motivo, autorizadoPor = null) {
    const campo = tipo === "desconto" ? "desconto" : "acrescimo";
    const valorAnterior = tipo === "desconto" ? descontoDaConta : acrescimoDaConta;
    patchAjuste({ [campo]: valor, motivo });
    auditar(tipo === "desconto" ? "aplicar_desconto" : "aplicar_acrescimo", "pedido", contaAtual?.pedidosIds?.[0] ?? null, {
      mesa: contaAtual?.mesa,
      valorAnterior,
      valorNovo: valor,
      motivo,
      ...dadosDoAutorizador(autorizadoPor),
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
      fetchMovimentosCaixa(caixaAberto.id).then((movimentos) => setMovimentosCaixa(movimentos || [])).catch(() => {});
    }
    imprimirComprovanteSangria({
      lojaInfo,
      caixaNumero: numeroDoCaixa(caixaAberto),
      operadorNome: nomeOperadorTela,
      autorizadoPorNome: autorizadoPor?.nome || "",
      valor,
      motivo,
      observacao,
      dinheiroAntes,
      dinheiroDepois: dinheiroAposSangria(dinheiroAntes, valor),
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
        if (contaAtual) limparEstadoDaConta(contaAtual.key);
        setAutorizacaoPendente(null);
        definirChaveSelecionada(null);
        return;
      }
      if (autorizacaoPendente.tipo === "ajuste") {
        aplicarAjusteConfirmado(ajusteAberto, autorizacaoPendente.valor, autorizacaoPendente.motivo, r.usuario);
        definirAjusteAberto(null);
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

  // Fidelidade: só o cliente identificado acumula e resgata pontos.
  const fidelidade = fidelidadeDaConta(fidCaixa, contaAtual);
  const fidelidadeLigada = Boolean(fidelidade.ativa);
  const telefoneConta = String(fidelidade.telefone);
  const pontosPorReal = Number(fidelidade.pontosPorReal);
  const valorPorPonto = Number(fidelidade.valorPorPonto);
  const clienteIdentificado = Boolean(fidelidade.clienteIdentificado);
  const saldoPontos = Number(fidelidade.saldo);
  const pontosEmReais = Number(fidelidade.saldoEmReais);

  // Convênio (migration 258): quando a forma escolhida é do tipo 'convenio', o cliente da conta
  // precisa existir e estar vinculado a uma empresa, senão app_fechar_conta recusa no servidor.
  // Nomes das formas tipo 'convenio' (mesmo padrão de CentralDoCaixa.jsx): depois de fechar a
  // conta, decidem se sai o comprovante de convênio (2 vias, assinado).
  const formasConvenioNomes = useMemo(() => {
    const formasDeConvenio = (formasPagamento || []).filter((forma) => forma.tipo === "convenio");
    return new Set(formasDeConvenio.map((forma) => nomeNormalizadoDaForma(forma.nome)));
  }, [formasPagamento]);
  const avisoConvenioPdv = avisoDoConvenio({ forma: formaEscolhida, telefone: telefoneConta, clientes });
  // Convênio exige cliente vinculado (pedido de 04/12/2026): este aviso trava o "Registrar"
  // (confirmarDesabilitado) e oferece o botão que abre o cadastro/vínculo na hora.
  const mensagemClientePdv = mensagemClienteDoCaixa({ avisoConvenio: avisoConvenioPdv, avisoCliente, conta: contaAtual, clienteIdentificado });

  // Pagamento dividido: cada OK vira uma parcela e o painel cobra só o restante.
  // Os parciais gravados no banco (migration 324) valem em qualquer aparelho e somam com as
  // parcelas lançadas agora nesta tela.
  const { disponivel: pagamentoParcialDisponivel, parciais, recarregar: recarregarParciais } = useContaParciais(supabase, lojaInfo?.id ?? null, orders);
  const parciaisGravadas = contaAtual ? parciaisDaConta(parciais, contaAtual.pedidosIds) : [];
  // Parciais do servidor entram na lista com id "srv-…", marcados como já gravados.
  const parcelasLocaisSel = daConta(pagamentosPorConta, contaAtual, []);
  const pagamentosDaConta = [
    ...parciaisGravadas.map((p) => ({ ...p, id: `srv-${p.id}`, parcialId: p.id, gravado: true })),
    ...parcelasLocaisSel,
  ];
  const demonstrativoAtual = demonstrativoDaConta(pedidosDaConta, pagamentosDaConta);
  const {
    recebido: totalRecebido, pontosUsados: pontosJaUsados, restante: restanteDaConta, troco: trocoDaConta,
  } = somaDosPagamentos(pagamentosDaConta, valorACobrar);
  const trocoLiberado = formaPermiteTroco(formaEscolhida);
  const pontosDisponiveisReais = Math.max(0, emCentavos(pontosEmReais) - emCentavos(pontosJaUsados)) / 100;

  // Etapa 1c: selo "Nota fiscal" da conta (só prévia; fica null quando a loja não emite nota).
  const seloNotaFiscal = useMemo(() => seloFiscalDaConta({
    ativo: PREVIA_FISCAL_PDV_ATIVA,
    emitente: emitenteFiscal,
    pedidos: pedidosDaConta,
    produtos: products,
    composicao: composicaoDaConta({
      subtotal: subtotalDaConta, taxaServico: valorTaxaServico, acrescimo: acrescimoDaConta,
      descontoManual: descontoDaConta, descontoCupom, taxaEntrega: taxaEntregaDaConta,
    }),
    pagamentos: [...(contaAtual ? parciaisDaConta(parciais, contaAtual.pedidosIds) : []), ...daConta(pagamentosPorConta, contaAtual, [])],
    formas: formasPagamento,
    config: configFiscalVenda,
    ctxFiscal,
  }), [emitenteFiscal, pedidosDaConta, products, subtotalDaConta, valorTaxaServico, acrescimoDaConta, descontoDaConta, descontoCupom, taxaEntregaDaConta, contaAtual, pagamentosPorConta, parciais, formasPagamento, configFiscalVenda, ctxFiscal]);

  // E8: dados da nota fiscal da venda (CPF/CNPJ na nota e NF-e para empresa).
  // Valem só para a conta em que foram digitados: o CPF e o endereço de um cliente não vão para outra conta.
  const [notaState, setNotaState] = useState({ key: null, valor: NOTA_VAZIA });
  const chaveDaNota = contaAtual?.key ?? null;
  const dadosDaNota = notaState.key === chaveDaNota ? notaState.valor : NOTA_VAZIA;
  const definirDadosDaNota = (valor) => setNotaState({ key: chaveDaNota, valor });
  const lojaEmiteNfce = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfceDaLoja(emitenteFiscal);
  const lojaEmiteNfe = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfeDaLoja(emitenteFiscal);
  // NFC-e de entrega a domicílio: exige que a loja tenha ligado em Configurações › Emissão (migration 206).
  const entregaNaLoja = lojaEmiteNfce && normalizarEntregaNfce(configFiscalVenda?.entregaNfce).ativo;
  // Impressoras marcadas em Setor Impressoras (migration 241, aceita mais de uma por finalidade).
  // Venda Balcão não fala com a SEFAZ: imprime sozinha, uma cópia por impressora marcada, ao fechar a conta.
  const {
    vendaBalcao: impressorasVendaBalcao, comprovante: impressorasComprovante, nfce: impressorasNfce, nfe: impressorasNfe,
  } = impressorasAutomaticas(impressoras);
  // Comprovante de pagamento (mesa/comanda), pelo botão ou pelas teclas P e C da tela "Pagamento
  // concluído", passa pelo QZ Tray quando há impressora marcada; sem isso abre a janela com o
  // diálogo do sistema. NFC-e/NF-e seguem a mesma regra: com impressora ativa marcada como
  // "imprime sozinho" em Setor Impressoras, a nota sai na térmica de 80mm (uma cópia por impressora)
  // assim que a SEFAZ autoriza, sem esperar o "Sim, visualizar" do modal de emissão. Sem impressora
  // marcada o modal continua perguntando.
  // Endereço que o cliente informou no cardápio; no pagamento de várias entregas juntas não vale (são clientes diferentes).
  const enderecoInformado = useEnderecoDoPedido(supabase, contaAtual?.multiPagamento ? [] : pedidosDaConta);
  // E9 parte 2: alertas fiscais (prazos, notas rejeitadas, certificado) exibidos no topo do PDV.
  const alertasFiscaisDoCaixa = useAlertasFiscais({ supabase, lojaId: lojaInfo?.id ?? emitenteFiscal?.lojaId ?? null, ativo: lojaEmiteNfce || lojaEmiteNfe });
  // E8 parte 4: com o caixa aberto, as notas emitidas em contingência são enviadas sozinhas.
  useEnvioFiscalAutomatico({
    ativo: (lojaEmiteNfce || lojaEmiteNfe) && !!caixaAberto,
    lojaId: lojaInfo?.id ?? emitenteFiscal?.lojaId ?? null,
    buscar: (corpo) => postarApiFiscal(supabase, corpo),
    // U1: também tenta de novo as notas que ficaram reservadas sem envio.
    listarNotas: () => listarDocumentosFiscais(supabase, lojaInfo?.id ?? emitenteFiscal?.lojaId, { limite: 50 }),
    onResultado: (r) => {
      if (r.autorizadas) notify("success", `${r.autorizadas} nota(s) de contingência autorizada(s) pela SEFAZ.`);
      if (r.rejeitadas) notify("error", `${r.rejeitadas} nota(s) de contingência rejeitada(s): veja em Notas emitidas.`);
    },
  });

  // Forma virtual "Pontos": só existe com cliente identificado e saldo disponível.
  const formasComPontos = useMemo(() => {
    const semPontosParaUsar = !fidelidadeLigada || !telefoneConta || pontosDisponiveisReais <= 0;
    if (semPontosParaUsar) return formasDoCaixa;
    const formaPontos = {
      id: "__pontos",
      nome: "Pontos",
      tipo: "pontos",
      pontos: true,
      maxValor: pontosDisponiveisReais,
    };
    return [...formasDoCaixa, formaPontos];
  }, [formasDoCaixa, fidelidadeLigada, telefoneConta, pontosDisponiveisReais]);

  // Base consultada na identificação do cliente: cadastro da loja + saldo de pontos.
  const clientesComPontos = useMemo(
    () => clientes.map((cliente) => ({ ...cliente, pontos: fidCaixa?.saldoPorTelefone?.[cliente.telefone] ?? null })),
    [clientes, fidCaixa],
  );

  const formaEhPontos = !!formaEscolhida?.pontos;
  // Pontos a ganhar: calculados sobre o total pago (sem a parte paga em pontos), a mesma conta do crédito.
  const pontosGanhar = pontosAGanhar({
    ativa: fidelidadeLigada, telefone: telefoneConta, valorPorPonto, conta: contaAtual, recebido: totalRecebido, totalCobrar: valorACobrar, taxaEntrega: taxaEntregaDaConta,
    pontosUsados: pontosJaUsados, taxaServico: SERVICE_FEE,
  });

  // Só fecha com o total coberto pelas parcelas já registradas (tolerância de 1 milésimo).
  const podeFechar = !!contaAtual
    && formasAtivas.length > 0
    && valorACobrar > 0
    && totalRecebido + 0.001 >= valorACobrar;

  const edicaoBloqueada = !!daConta(bloqueioProdutos, contaAtual, false);
  // Produto por peso escolhido em "Adicionar item" ou "+ Comanda", aguardando a pesagem: { produto, comanda, destino }.
  const [pesagemPendente, setPesagemPendente] = useState(null);
  // Loja de comida por quilo (algum produto "Vendido por peso"): é o que mostra o "Pesar prato".
  const temProdutoPorPeso = useMemo(() => (products || []).some((p) => p.active !== false && produtoPorPeso(p)), [products]);
  // "Lançar em" da pesagem: mesa/balcão + código da comanda (o operador confere com o cartão).
  const comandasDaConta = (contaAtual?.comandas || []).filter((c) => c && c !== contaAtual?.mesa);
  const tituloContaPesagem = [contaAtual?.mesa || "Conta", comandasDaConta.length ? `comanda ${comandasDaConta.join(", ")}` : ""].filter(Boolean).join(" · ");

  // Chamados de mesa (migration 044) pendentes desta loja — base do estado
  // "chamando garçom" da seção 3.3 da V3. Tempo real quando o supabase
  // recebido oferece `channel()`; poll curto como rede de segurança.
  const chamadosAbertos = useChamadosMesaPdv({ supabase, lojaId: lojaInfo?.id ?? null, ativo: true });

  const mesasDoPainel = useMemo(
    () => montarMesas({ mesas, orders, contas: contasAbertas, chamados: chamadosAbertos, pagamentosPorConta }),
    [mesas, orders, contasAbertas, chamadosAbertos, pagamentosPorConta],
  );
  const mesasFiltradas = useMemo(() => filtrarMesas(mesasDoPainel, termoBusca), [mesasDoPainel, termoBusca]);
  // Painel em modo "caixa aberto": número e operador mostrados nas janelas do caixa.
  const numeroCaixaTela = numeroDoCaixaParaExibir(caixaAberto);
  const nomeOperadorTela = operadorCaixaAtual?.nome || currentUser?.name || "";

  const pagosHoje = useMemo(() => pedidosPagosNoDia(orders), [orders]);
  const { faturamento: faturamentoDia, ticketMedio } = resumoDoDia(pagosHoje, taxaPct);
  // Contagens do painel de turno: mesas livres/ocupadas e situação dos pagamentos.
  const statusCozinha = useMemo(() => resumoCozinha(orders), [orders]);
  const { mesasDisponiveis, mesasOcupadas, pagamentoPendente, pagamentoFinalizado } = indicadoresDoPainel({ contasAbertas, mesasPainel: mesasDoPainel, pagosHoje });
  // Pendências do Fechamento de Caixa (F12, mockup 05/12/2026): o mockup original tinha
  // "mesas abertas / pedidos por link / delivery a receber", mas o projeto não distingue
  // "por link" de delivery (mesmo ajuste já feito em PdvListaUnica.jsx) — aqui ficam os três
  // grupos que o sistema realmente sabe separar, com contagem real, nunca inventada. Reaproveita
  // categoriaDaConta (mesma classificação da tela Localizar/Mesa) — achado testando em
  // homologação: um `c.mesa` truthy sozinho não basta (comandas também têm texto em `mesa`),
  // contar assim marcava comanda aberta como "mesa aberta".
  const pendenciasFechamento = useMemo(() => pendenciasDoFechamento(contasAbertas), [contasAbertas]);

  const mesasOcupadasNums = useMemo(() => numerosDeMesasOcupadas(contasAbertas), [contasAbertas]);

  // Juntar mesas (plano em docs/dev/juntar-mesas.md): outras contas de MESA abertas. A mesa com
  // pagamento parcial já lançado aparece apagada (o pago ficaria preso na conta antiga).
  const mesasParaJuntar = useMemo(
    () => mesasQuePodemJuntar(contasAbertas, contaAtual?.key, pagamentosPorConta),
    [contasAbertas, contaAtual?.key, pagamentosPorConta],
  );

  /** Configurações do PDV (seção 10 da V3) — salva e aplica na hora. */
  function salvarConfigPdvNoAparelho(patch) {
    const novo = salvarConfigPdv(lojaInfo?.id, patch);
    setConfigPdv(novo);
  }

  function limparEstadoDaConta(chave) {
    const semChave = semConta(chave);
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
    if (fechamentoEmCursoRef.current || vendaEmAndamento || acaoEmAndamento) return;
    const abertos = new Map();
    const conhecidos = new Set();
    orders.forEach((o) => {
      conhecidos.add(o.id);
      const contaJaEncerrada = o.status === "cancelled" || o.paymentStatus === "paid";
      if (contaJaEncerrada) return;
      const chave = chaveConta(o) || "-";
      abertos.set(chave, [...(abertos.get(chave) || []), o.id]);
      // Cada chave guarda os ids dos pedidos ainda abertos daquela conta.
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
  }, [orders, vendaEmAndamento, acaoEmAndamento]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escolha da conta, "Pagar vários" e busca (pdvSelecao.js).
  const { sairDeVarios, selecionarConta, selecionarDelivery, toggleDeliveryMulti, executarBusca } = acoesDeSelecao({
    contasAbertas, contaSelSimples: contaDaListaSimples, orders, mesas: mesasFiltradas, busca: termoBusca, selecionadaKey: chaveSelecionada, deliveryMultiAtivo: pagarVariosAtivo, deliveryIdsEfetivos,
    setFormaSelecionada, setAvisoCliente, setCupomStatusUi, setSelecionadaKey: definirChaveSelecionada, setMesaLivreSel: definirMesaLivreEmFoco, setBufferEntrada: definirValorDigitado,
    setModal: definirJanela, setPainelMobile: definirPainelCelular, setDeliveryMultiAtivo: definirPagarVariosAtivo, setDeliveryIdsSel: definirIdsParaPagarJuntos,
  });

  // Escolher a forma, digitar e lançar cada pagamento (pdvLancamento.js).
  const { selecionarForma, tecladoDefinir, lancarValorTotal, registrarPagamentoParcial } = acoesDeLancamento({
    conta: contaAtual, formaAtual: formaEscolhida, restante: restanteDaConta, digitado: valorDigitado, pontosDisponiveis: pontosDisponiveisReais,
    aceitaTroco: trocoLiberado, pontosPorReal, telefone: telefoneConta,
    setFormaSelecionada, setPainelMobile: definirPainelCelular, setBufferEntrada: definirValorDigitado, setPagamentosPorConta, notify, auditar,
  });

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.3 (aba Clientes) — Identificar cliente na conta.
  // ───────────────────────────────────────────────────────────────────────
  /**
   * Convênio exige cliente cadastrado E vinculado a uma empresa conveniada
   * (pedido do usuário, 04/12/2026): cadastra/vincula na hora, pelo telefone,
   * reaproveitando as mesmas funções do cadastro de convênio do admin
   * (criarClienteConvenio/vincularClienteConvenio — migration 258/265).
   */
  async function vincularClienteAoConvenio({ clienteId, nome, telefone, documento, empresaConvenioId }, { onErro } = {}) {
    await comAcaoEmAndamento(async () => {
      try {
        const cli = clienteId
          ? await vincularClienteConvenio(clienteId, { empresaConvenioId, documento: documento || undefined, nome })
          : await criarClienteConvenio({ nome, telefone, lojaId: lojaInfo?.id ?? null, empresaConvenioId, documento: documento || null });
        if (contaAtual) await atualizarClientePedidos(pedidosDaConta.map((o) => o.id), { customer: cli.nome, clienteTelefone: cli.telefone });
        definirJanela(null);
        notify("success", `Cliente vinculado ao convênio · ${cli.nome}`);
      } catch (e) {
        onErro?.(e?.message || "Não foi possível vincular o cliente ao convênio.");
      }
    });
  }

  /**
   * Estorna um pagamento já lançado nesta visita ao caixa (seção 6/7 da V3:
   * Ctrl+E, sempre com PIN de supervisor — ver pedirEstornoPagamento). Grava
   * auditoria com quem autorizou, a forma e o valor estornado.
   */
  async function removerPagamentoParcial(id, autorizadoPor = null, pin = "") {
    if (!contaAtual) return { ok: true };
    const pagamento = pagamentosDaConta.find((p) => p.id === id);
    if (pagamento?.gravado) {
      try {
        await estornarParcial(supabase, { id: pagamento.parcialId, pin, caixaId: caixaAberto?.id ?? null });
      } catch (e) {
        return { ok: false, erro: e?.message || "Não foi possível estornar." };
      }
      await recarregarParciais();
      recarregarMovimentosCaixa();
    }
    setPagamentosPorConta(alterarDaConta(contaAtual.key, (lista) => (lista || []).filter((parcela) => parcela.id !== id)));
    definirValorDigitado("");
    if (pagamento) {
      auditar("estornar_pagamento", "pedido", contaAtual.pedidosIds?.[0] ?? null, {
        mesa: contaAtual.mesa,
        forma: pagamento.forma,
        valor: pagamento.valor,
        ...dadosDoAutorizador(autorizadoPor),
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

  // O passo só vale para a conta em que foi definido; em outra conta volta a ser 0 (Produtos).
  const passo = contaAtual && passoState.key === contaAtual.key ? passoState.passo : 0;
  const setPasso = (numeroDoPasso) => setPassoState({ key: contaAtual?.key ?? null, passo: numeroDoPasso });

  // Versão nova do sistema: o caixa se atualiza sozinho, mas só sem venda em andamento e com a tela
  // parada (ver lib/atualizacaoAutomatica.js). Motivo real: um iPhone com o caixa aberto havia horas lançou kg sem pesar.
  const { versaoApp, auto: autoAtualizacao, emAndamento: emAndamentoAtualizacao } = useAtualizacaoCaixa({
    processando: vendaEmAndamento, acaoProcessando: acaoEmAndamento, cupomProcessando, autorizacaoProcessando, emissaoFiscalModal, sucesso: vendaConcluida,
    pagamentosPorConta, cupomPorConta, ajustePorConta, passo, formaSelecionada, bufferEntrada: valorDigitado, busca: termoBusca, comandaNovaVenda,
    modal: janelaAtual, ajusteModal: ajusteAberto, excluirPendente: itemParaExcluir, autorizacaoPendente, sangriaModal, fechamentoModal, fitaFechamentoModal,
    paletaAberta: paletaVisivel, configPdvAberta, ajudaAberta: ajudaVisivel, deliveryMultiAtivo: pagarVariosAtivo, deliveryIdsSel: idsParaPagarJuntos,
  });

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.2 — Fechamento da venda. F9 e a função 50 da paleta: com o total
  // coberto levam ao passo Fechar; já no passo Fechar, fecham a conta (emitem
  // e imprimem a NFC-e).
  // ───────────────────────────────────────────────────────────────────────
  /** Botão de fechar: sem o total coberto leva ao pagamento; antes do último passo avança; no último conclui. */
  function acionarFechar() {
    if (fechamentoEmCursoRef.current) return;
    const proximaAcao = proximaAcaoDoFechar({ conta: contaAtual, podeFechar, passo });
    switch (proximaAcao) {
      case "sem-conta":
        notify("error", "Selecione uma conta para fechar.");
        break;
      case "pagar":
        notify("error", `Ainda faltam ${formatCurrency(restanteDaConta)}. Escolha a forma de pagamento e registre o valor.`);
        setPasso(1);
        break;
      case "avancar":
        setPasso(2);
        break;
      default:
        confirmarEFinalizar();
    }
  }
  // Lê AGORA do banco o vínculo fiscal dos produtos, em vez de confiar no que está em memória desde o
  // login: ele pode ter sido cadastrado depois da carga inicial, e sem reler a emissão recusaria a venda
  // por "pendência fiscal" num produto que já tem NCM (o realtime de produtos não alcança a aba admin).
  // É o mesmo cuidado aplicado abaixo ao emitente e à configuração fiscal. Nunca lança: sem conexão
  // mantém o `products` que já está em memória.
  async function produtosFrescosParaEmissao() {
    if (!supabase?.rpc || lojaInfo?.id == null) return products;
    const vinculos = await buscarVinculosFiscaisDosProdutos(supabase, lojaInfo.id);
    return mesclarVinculosFiscais(products, vinculos);
  }
  // Mesmo motivo da função acima, agora para as regras fiscais da loja (ctxFiscal.lojaFiscalRegras).
  // Elas só chegam por assinatura realtime desde o login; se a assinatura cair em silêncio numa aba
  // aberta há muito tempo, a emissão recusaria a venda por "Sem configuração fiscal" mesmo com a
  // regra correta no banco. Nunca lança: sem conexão ou com lista vazia mantém o `ctxFiscal` da memória.
  async function ctxFiscalFrescoParaEmissao() {
    if (!supabase?.from || lojaInfo?.id == null) return ctxFiscal;
    const regras = await buscarLojaFiscalRegrasFrescas(supabase, lojaInfo.id);
    if (!regras || !regras.length) return ctxFiscal;
    return { ...ctxFiscal, lojaFiscalRegras: regras };
  }
  // Venda paga que ficou sem nota: emite de novo com os mesmos dados. A chave de idempotência vem dos pedidos, então nunca duplica.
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
      }), PRAZO_EMISSAO_NOTA_MS, () => ({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A emissão demorou demais. Tente de novo." }));
      const desfecho = desfechoDaReemissao(n);
      if (desfecho.sairDaFila) {
        removerVendaPendente(lojaInfo?.id, v.codigo);
        if (desfecho.geradaComSucesso) setUltimaNota({ documentoId: n.documentoId, numero: n.numero ?? null });
      } else {
        marcarVendaPendente(lojaInfo?.id, v.codigo, n.estado === "pendente" ? "pendente" : "erro", textoDaNota(n));
      }
      notify(desfecho.tipo, desfecho.mensagem);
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

  /** Venda gravada: a tela esquece tudo o que era desta conta e passa a mostrar a mesa livre. */
  function esquecerContaFechada(contaKey, mesaFechada) {
    definirDadosDaNota(NOTA_VAZIA);
    definirValorDigitado("");
    setFormaSelecionada(null);
    setAvisoCliente(null);
    setCupomStatusUi({ status: "vazio" });
    limparEstadoDaConta(contaKey);
    definirChaveSelecionada(null);
    definirIdsParaPagarJuntos([]);
    const numero = numeroMesaDe(mesaFechada);
    if (!numero) return;
    const cadastro = mesasDoPainel.find((mesa) => mesa.numero === numero);
    const rotulo = rotuloMesa(numero);
    definirMesaLivreEmFoco(fichaDaMesa({
      key: rotulo, label: rotulo, numero, nome: cadastro?.nome || "",
      capacidade: cadastro?.capacidade || null, localizacao: cadastro?.localizacao || "",
    }));
  }

  async function confirmarEFinalizar() {
    if (fechamentoEmCursoRef.current || !contaAtual) return;
    const impedimento = impedimentoDoFechamento({
      recebido: totalRecebido, totalCobrar: valorACobrar, desconto: descontoDaConta, limiteDesconto: limiteDescontoSel,
      acrescimo: acrescimoDaConta, limiteAcrescimo: limiteAcrescimoSel, motivo: motivoAjusteSel,
    });
    if (impedimento) {
      notify("error", impedimento.erro);
      if (impedimento.abrirAjuste) definirAjusteAberto(impedimento.abrirAjuste);
      return;
    }
    // E8: confere CPF/CNPJ (e a NF-e) antes de fechar; corrigir ou apagar o campo libera o fechamento.
    const notaCx = lojaEmiteNfce || lojaEmiteNfe ? dadosDaNotaNoCaixa(dadosDaNota, { nfceDisponivel: lojaEmiteNfce, nfeDisponivel: lojaEmiteNfe, entregaDisponivel: entregaNaLoja, ufEmitente: emitenteFiscal?.uf }) : { ok: true, modelo: 65, cpf: "", destinatario: null };
    if (!notaCx.ok) {
      notify("error", notaCx.erro);
      return;
    }
    fechamentoEmCursoRef.current = true;
    definirVendaEmAndamento(true);
    // NFC-e/NF-e não imprimem sozinhas pelo navegador: o modal de emissão pergunta se o operador
    // quer ver o DANFE/cupom (onVisualizarNota) ou só deixar salvo em Notas Emitidas.
    // Na Venda Balcão a janela tem de abrir AGORA, no clique; depois do "await" da baixa o
    // navegador bloquearia o pop-up.
    const vaiAutoImprimirBalcao = notaCx.balcao === true && impressorasVendaBalcao.length > 0;
    const janelasBalcao = vaiAutoImprimirBalcao ? impressorasVendaBalcao.map(() => abrirJanelaDeImpressao()) : [];
    if (vaiAutoImprimirBalcao && !janelasBalcao.some(Boolean)) notify("error", "Permita pop-ups para o cupom da Venda Balcão imprimir sozinho. Use o botão Imprimir comprovante ao final.");
    let janelaBalcaoEmUso = false;
    // NFC-e/NF-e com impressora marcada: as janelas também abrem JÁ NO CLIQUE, porque a SEFAZ
    // demora alguns segundos e um pop-up aberto depois desse "await" seria bloqueado. A janela só
    // passa a ser usada (e imprime sozinha) se a venda realmente emitir nota (ver `emiteNota`
    // adiante); caso contrário é fechada sem nunca ter sido escrita.
    const ehNfeAntecipado = notaCx.modelo === 55;
    const impressorasAlvoNota = notaCx.balcao !== true ? (ehNfeAntecipado ? impressorasNfe : impressorasNfce) : [];
    const vaiAutoImprimirNota = impressorasAlvoNota.length > 0;
    const janelasNotaFiscalAuto = vaiAutoImprimirNota ? impressorasAlvoNota.map(() => abrirJanelaDeImpressao()) : [];
    if (vaiAutoImprimirNota && !janelasNotaFiscalAuto.some(Boolean)) notify("error", "Permita pop-ups para a nota fiscal imprimir sozinha. Use \"Imprimir nota fiscal\" ao final.");
    let janelaNotaFiscalAutoEmUso = false;
    const contaKey = contaAtual.key;
    const mesaFechada = contaAtual.mesa;
    try {
      const valores = {
        subtotal: subtotalDaConta, taxaValor: valorTaxaServico, taxaRemovida, acrescimo: acrescimoDaConta, descontoManual: descontoDaConta,
        total: totalDaConta, descontoCupom, taxaEntrega: taxaEntregaDaConta, totalCobrar: valorACobrar,
      };
      const info = montarBaixa({
        conta: contaAtual, pedidos: pedidosDaConta, pagamentos: pagamentosDaConta, parciais: parciaisGravadas, parcelasLocais: parcelasLocaisSel,
        valores, troco: trocoDaConta, motivo: motivoAjusteSel, cupom: cupomDaConta,
      });
      const { detalhes } = info;
      const baixa = await baixarComandas(contaAtual.comandas, info);
      recarregarParciais();
      // Baixa recusada: nada foi gravado, a conta e os recebimentos continuam na tela.
      if (baixa?.recusado) { fecharJanelasDeImpressao(janelasNotaFiscalAuto); return; }
      auditar("finalizar_pagamento", "comanda", null, auditoriaDaVenda({
        conta: contaAtual, info, valores, motivo: motivoAjusteSel, cupom: cupomDaConta, temEndereco: !!enderecoInformado,
      }));
      const codigoPagamento = novoCodigoDePagamento();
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
      // Há nota sempre que o PAGAMENTO foi gravado (os pedidos já constam como pagos): uma falha só
      // no estoque, no histórico ou no caixa não pode impedir a NFC-e. Com o pagamento recusado
      // (sem retorno) ou não gravado não há nota, e nenhum número é reservado.
      const vendaGravada = !!baixa && typeof baixa === "object" && (!baixa.erro || baixa.pagamentoGravado === true);
      // Convênio: além da NFC-e/NF-e normal da venda (que segue o fluxo abaixo como em qualquer
      // outra forma), sempre saem as 2 vias do comprovante de convênio: a 1ª o cliente assina e a
      // 2ª fica assinada com o estabelecimento. É a regra de CentralDoCaixa.jsx (Operação Mobile),
      // que faltava neste PDV principal.
      if (vendaGravada && detalhes.some((detalhe) => formasConvenioNomes.has(nomeNormalizadoDaForma(detalhe.forma)))) {
        const telCli = String(contaAtual?.telefone || "").replace(/\D/g, "");
        const cliConv = telCli ? clientes.find((c) => String(c.telefone || "").replace(/\D/g, "") === telCli) : null;
        const empresaConv = cliConv?.empresaConvenioId != null ? empresasConvenio.find((e) => e.id === cliConv.empresaConvenioId) : null;
        // Migration 282: a empresa conveniada pode desligar o comprovante. O padrão é imprimir:
        // sem a coluna, ou sem a empresa encontrada, imprime como sempre.
        if (empresaConv?.imprimirComprovante !== false) {
          imprimirComprovanteConvenio({
            lojaInfo, mesa: mesaFechada, cliente: contaAtual.cliente || "", itens: pedidosDaConta.flatMap((pedido) => pedido.items || []),
            subtotal: subtotalDaConta, total: valorACobrar, taxaServico: valorTaxaServico,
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
          pedidos: pedidosDaConta, composicao: info.composicao, pagamento: { total: valorACobrar, troco: trocoDaConta, detalhes },
          // CPF/CNPJ, endereço de entrega etc digitados aqui no caixa — vai junto pra pré-preencher a
          // emissão manual em Venda Balcão (sem isso, o operador tinha que digitar tudo de novo).
          dadosDaNota,
        }).then((r) => { if (!r.ok && balcao) notify("error", `A venda foi paga, mas não ficou guardada para emitir a nota depois: ${r.erro}`); });
      }
      const dadosSucesso = dadosDaVendaConcluida({
        conta: contaAtual, pedidos: pedidosDaConta, info, valores, pontosGanhos: pontosGanhar, codigo: codigoPagamento, baixa,
        notaFiscal: emiteNota ? { estado: "emitindo", titulo: "Emitindo nota fiscal…" }
          : balcao && vendaGravada ? { estado: "balcao", titulo: "Venda Balcão: sem nota fiscal", detalhe: "Para emitir depois, abra Fiscal › Venda Balcão." }
          : motivoSem ? { estado: "desligada", titulo: "Nota fiscal não emitida", detalhe: motivoSem } : null,
        // No comprovante de entrega vale o endereço conferido na nota; sem ele, o do pedido.
        endereco: enderecoEmLinha(notaCx.entrega ? notaCx.destinatario?.ender : enderecoInformado),
      });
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
          codigo: codigoPagamento, total: valorACobrar, mesa: mesaFechada, pedidos: pedidosDaConta, composicao: info.composicao,
          pagamento: { total: valorACobrar, troco: trocoDaConta, detalhes }, cpf: notaCx.cpf, modelo: notaCx.modelo, destinatario: notaCx.destinatario, entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes,
        });
        setVendasSemNotaVersao((v) => v + 1);
        // A emissão nunca fica eternamente em "Emitindo…": passou do prazo, a venda segue na fila para emitir de novo (sem duplicar).
        comPrazo(emitirNotaDaVenda({
          supabase, emitente: emitenteVenda, pedidos: pedidosDaConta, produtos: produtosVenda, composicao: info.composicao,
          pagamento: { total: valorACobrar, troco: trocoDaConta, detalhes }, formas: formasPagamento,
          config: configVenda, ctxFiscal: ctxFiscalVenda, modelo: notaCx.modelo, cpf: notaCx.cpf, destinatario: notaCx.destinatario, entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes,
          onPasso: atualizarPasso,
        }), PRAZO_EMISSAO_NOTA_MS, () => ({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A emissão demorou demais. A venda ficou em \"Venda sem nota fiscal\": use Emitir agora (não duplica a nota)." })).then((n) => {
          // A nota existe (ou o documento está reservado em Notas emitidas): sai da fila. Senão, a venda fica com o motivo.
          if (n.documentoId || ["autorizada", "contingencia", "fora"].includes(n.estado)) removerVendaPendente(lojaIdFila, codigoPagamento);
          else marcarVendaPendente(lojaIdFila, codigoPagamento, n.estado === "pendente" ? "pendente" : "erro", textoDaNota(n));
          setVendasSemNotaVersao((v) => v + 1);
          atualizarNota(n);
          concluirModal(n);
          const notaAutorizada = n.documentoId && ["autorizada", "contingencia"].includes(n.estado);
          if (notaAutorizada) setUltimaNota({ documentoId: n.documentoId, numero: n.numero ?? null });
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
      esquecerContaFechada(contaKey, mesaFechada);
    } catch (err) {
      // baixarComandas propaga a falha terminal do checkout (o Operation Registry esgotou o
      // contrato). Sem este catch o pagamento falharia em silêncio e o botão só reabilitaria,
      // sem avisar o operador.
      notify("error", "Não foi possível finalizar o pagamento: " + (err?.message || "tente novamente."));
    } finally {
      // Venda recusada ou não gravada: nenhuma janela de cupom (balcão ou DANFE) fica em branco.
      if (!janelaBalcaoEmUso) fecharJanelasDeImpressao(janelasBalcao);
      if (!janelaNotaFiscalAutoEmUso) fecharJanelasDeImpressao(janelasNotaFiscalAuto);
      fechamentoEmCursoRef.current = false;
      definirVendaEmAndamento(false);
    }
  }

  /** Contexto dos cupons de 80mm da conta aberta (montado em pdvImpressoes.js). */
  function ctxCupomConta(extras = {}) {
    return contextoDoCupom({
      lojaInfo, conta: contaAtual, pedidos: pedidosDaConta, products, categories, setores, currentUser, caixaAberto, mesas, formasAtivas: formasDoCaixa,
      demonstrativo: demonstrativoAtual, pagamentos: pagamentosDaConta,
      observacao: contaAtual ? lerObsInterna(lojaInfo?.id, refObsConta(contaAtual)) : "",
      documentoNaNota: dadosDaNota.documento,
      valores: {
        subtotal: subtotalDaConta, taxaValor: valorTaxaServico, taxaRemovida, acrescimo: acrescimoDaConta, descontoManual: descontoDaConta,
        descontoCupom, taxaEntrega: taxaEntregaDaConta, total: totalDaConta, totalCobrar: valorACobrar,
      },
      cupom: cupomDaConta, taxaPct, extras,
    });
  }

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 4.5 — Pré-conta, comprovantes e cupons de cozinha.
  // ───────────────────────────────────────────────────────────────────────
  // Pedido de 04/12/2026: em vez de imprimir direto, mostra o cupom renderizado num
  // modal, para o operador conferir e só então mandar imprimir.
  const [preContaPreview, setPreContaPreview] = useState(null);
  /** Pré-conta (modelo 5): documento sem valor fiscal entregue ao cliente. */
  function imprimirPreConta() {
    if (!contaAtual || pedidosDaConta.length === 0) {
      notify("error", "Selecione uma conta com produtos para imprimir a pré-conta.");
      return;
    }
    const ctx = ctxCupomConta();
    setPreContaPreview({ titulo: `Pré-conta · ${ctx.mesa || ctx.comanda}`, corpoHtml: htmlPreConta(ctx), mesa: contaAtual.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta" });
  }

  /**
   * Pré-conta de UMA PARTE da divisão. Cada modo de divisão calcula o próprio valor em
   * PdvReceberDividido; aqui só se monta o cupom com o que a tela já calculou (dadosParteAtual).
   */
  function imprimirPreContaPorParte(parte) {
    if (!contaAtual || !(parte?.valor > 0)) {
      notify("error", "Escolha a parte ou preencha o valor antes de imprimir a pré-conta.");
      return;
    }
    const ctx = ctxCupomConta();
    setPreContaPreview({
      titulo: `Pré-conta · parte · ${ctx.mesa || ctx.comanda}`,
      corpoHtml: htmlPreContaPorParte({ ...ctx, parte }),
      mesa: contaAtual.mesa,
      total: parte.valor,
      acaoAuditoria: "imprimir_pre_conta_por_parte",
    });
  }
  // ── Pagamento parcial (a mesa continua aberta) ──────────────────────────
  function abrirPagamentoParcial() {
    const motivo = motivoSemPagamentoParcial({ conta: contaAtual, pedidos: pedidosDaConta, caixaAberto, restante: restanteDaConta });
    if (motivo) { notify("error", motivo); return; }
    definirJanela("parcial");
  }
  async function confirmarPagamentoParcial({ troco, ...dados }) {
    const conta = contaAtual;
    const gravado = await receberParcial(supabase, { ...dados, pedidoIds: conta.pedidosIds, caixaId: caixaAberto?.id ?? null });
    auditar("receber_pagamento_parcial", "comanda", null, { mesa: conta.mesa, valor: dados.valor, forma: dados.forma, itens: dados.itens.length });
    definirJanela(null);
    await recarregarParciais();
    recarregarMovimentosCaixa();
    notify("success", troco > 0
      ? `${formatCurrency(dados.valor)} recebido · troco ${formatCurrency(troco)}. A mesa continua aberta.`
      : `${formatCurrency(dados.valor)} recebido. A mesa continua aberta.`);
    // Abre o demonstrativo já atualizado, pronto para entregar a quem pagou.
    const ctx = ctxCupomConta();
    const pagamentos = [...pagamentosDaConta, gravado];
    setPreContaPreview({
      titulo: `Pré-conta · ${ctx.mesa || ctx.comanda}`,
      corpoHtml: htmlPreConta({ ...ctx, parcial: { ...demonstrativoDaConta(pedidosDaConta, pagamentos), pagamentos } }),
      mesa: conta.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta",
    });
  }
  /** Grava como parciais as parcelas já lançadas na tela, para não se perderem com a mesa aberta. */
  async function guardarParcelasEmAberto() {
    if (!contaAtual || parcelasLocaisSel.length === 0) { definirJanela(null); setPasso(0); return; }
    if (parcelasLocaisSel.some((p) => p.pontos)) { notify("error", "Pontos só no fechamento: estorne a parcela em pontos para guardar o restante."); return; }
    const key = contaAtual.key;
    const plano = planoDeParcelasAGuardar({ parcelas: parcelasLocaisSel, totalCobrar: valorACobrar, jaGravadas: parciaisGravadas });
    for (const { parcela: p, valor } of plano) {
      try {
        if (valor > 0) {
          await receberParcial(supabase, {
            chave: p.id, pedidoIds: contaAtual.pedidosIds, forma: p.forma, valor, itens: p.itens, pagador: p.pagador,
            caixaId: caixaAberto?.id ?? null,
          });
        }
      } catch (e) {
        notify("error", e.message);
        break;
      }
      setPagamentosPorConta(alterarDaConta(key, (lista) => (lista || []).filter((x) => x.id !== p.id)));
    }
    await recarregarParciais();
    recarregarMovimentosCaixa();
    definirJanela(null);
    setPasso(0);
    notify("success", "Pagamento guardado. A mesa continua aberta com o restante.");
  }
  // Botão de pré-conta da lista de contas: seleciona a conta e abre a pré-conta dela com os valores certos.
  const [preContaPedida, setPreContaPedida] = useState(null);
  const preContaAtendida = useRef(null);
  function preContaDaLista(conta) {
    selecionarConta(conta, { manterCanal: true });
    setPreContaPedida({ key: conta.key });
  }
  useEffect(() => {
    if (!preContaPedida || preContaAtendida.current === preContaPedida || contaAtual?.key !== preContaPedida.key) return;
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
    const { acaoAuditoria, mesa, total } = preContaPreview;
    auditar(acaoAuditoria || "imprimir_pre_conta", "comanda", null, { mesa, total });
    setPreContaPreview(null);
  }
  async function confirmarImpressaoFitaFechamento() {
    if (!fitaFechamentoModal) return;
    const ok = await imprimirRelatorioFechamento(fitaFechamentoModal.relatorio, fitaFechamentoModal.meta);
    if (!ok) { notify("error", "Permita pop-ups para imprimir o fechamento na impressora de cupom."); return; }
    auditar("imprimir_fechamento_caixa", "caixa", null, { codigoConferencia: fitaFechamentoModal.meta?.codigoConferencia });
    setFitaFechamentoModal(null);
  }

  // Conferência/retirada e cupons da cozinha (pdvImpressoes.js).
  const { emitirComprovanteMesa, imprimirCuponsCozinha } = impressoesDaConta({
    conta: contaAtual, pedidos: pedidosDaConta, montarContexto: ctxCupomConta, operador: currentUser?.name || "",
    enderecoDoPedido: enderecoInformado, setBloqueioProdutos, notify, auditar,
  });

  // Dados de controle do estabelecimento impressos junto do cupom da NFC-e (nunca entram no
  // XML nem no protocolo da SEFAZ): PDV fixo do caixa, operador e nº do cupom interno, que usa
  // o código da venda/pagamento (a mesma referência do "Ver venda" no financeiro/convênio).
  // O operador do caixa (migration 266) tem prioridade sobre o usuário do painel, pois é quem
  // está de fato na frente da gaveta; currentUser só entra se o caixa não tiver operador.
  const extrasDoCupomFiscal = (codigoVenda = vendaConcluida?.codigo) => extrasFiscaisDoCupom({
    operadorCaixa: operadorCaixaAtual, usuario: currentUser, codigoVenda,
  });

  /** E8: imprime o DANFE NFC-e da venda (a janela abre no clique; os dados vêm do XML, no servidor). */
  async function imprimirNotaFiscal(nota) {
    const resultado = await imprimirDanfe({
      documentoId: nota.documentoId,
      buscar: (corpo) => postarApiFiscal(supabase, corpo),
      extras: extrasDoCupomFiscal(),
      // 2ª via "cupom não fiscal", assinada pelo cliente, que o estabelecimento guarda como
      // prova do consumo caso precise comprovar algo depois.
      segundaViaNaoFiscal: { cliente: { nome: vendaConcluida?.cliente || "", telefone: vendaConcluida?.telefone || "" } },
    });
    if (!resultado.ok) notify("error", resultado.erro);
    else auditar("imprimir_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /** Modal de emissão, "Sim, visualizar": mostra o DANFE/cupom na tela sem disparar a impressão. */
  async function visualizarNotaFiscal(nota) {
    const resultado = await imprimirDanfe({
      documentoId: nota.documentoId,
      buscar: (corpo) => postarApiFiscal(supabase, corpo),
      imprimir: false,
      extras: extrasDoCupomFiscal(),
    });
    if (!resultado.ok) notify("error", resultado.erro);
    else auditar("visualizar_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /** Modal de emissão, "Não, só salvar": a nota já está gravada, então só registra a escolha, sem abrir janela. */
  function salvarNotaFiscal(nota) {
    const { numero } = nota;
    auditar("salvar_nota_fiscal", "comanda", null, { numero: numero ?? null });
  }

  /**
   * Imprime o comprovante da venda concluída. `janela` traz a(s) janela(s) abertas no clique
   * (abrir depois de esperar a gravação seria bloqueado pelo navegador) e `destinos` as
   * impressoras, na mesma ordem das janelas.
   */
  async function imprimirComprovante(dados, variante = "completo", janela = null, destinos = null) {
    if (!dados) return;
    const { titulo, html } = comprovanteDaVenda({
      dados, variante, lojaInfo, operador: currentUser?.name || "", caixaId: caixaAberto?.id,
    });
    if (!(await enviarCupom({ titulo, html, janela, destinos }))) notify("error", "Permita pop-ups para imprimir na impressora de cupom.");
  }

  /**
   * Chamado pelo botão ou pelas teclas P e C da tela "Pagamento concluído". Havendo impressora
   * marcada em Setor Impressoras → "Comprovante (mesa/comanda)", abre as janelas JÁ no clique (o
   * QZ Tray só responde depois de um await e o navegador bloquearia o pop-up) e tenta o QZ Tray
   * primeiro. Sem nenhuma marcada, segue o caminho de sempre: janela com o diálogo do sistema.
   */
  function imprimirComprovanteAuto(dados, variante) {
    const destinos = impressorasComprovante.map((impressora) => impressora.destino);
    const janelasJaAbertas = destinos.length ? destinos.map(() => abrirJanelaDeImpressao()) : null;
    imprimirComprovante(dados, variante, janelasJaAbertas, destinos);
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
    const auditoriaSessao = auditoria.filter((registro) => registro.lojaId === lojaInfo?.id
      && registro.criadoEmISO >= (caixaAberto.abertoEmISO || "")
      && registro.criadoEmISO <= fechadoEmISO);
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
        caixaNumero: numeroDoCaixa(caixaAberto),
        operadorNome: nomeOperadorTela,
        supervisorNome: autorizadoPor?.nome || "",
        abertoEmISO: caixaAberto.abertoEmISO,
        fechadoEmISO,
        codigoConferencia: caixaFechado.codigoConferencia || "",
      },
    });
    setFechamentoModal(false);
  }

  // Cancelar item, com PIN do supervisor (pdvExclusaoItem.js).
  const { pedirExclusaoItem, confirmarExclusaoItem } = exclusaoDeItem({
    orders, produtosBloqueados: edicaoBloqueada, conta: contaAtual, pendente: itemParaExcluir, alterarQtdItem, notify, auditar,
    setPendente: definirItemParaExcluir, setProcessando: definirAcaoEmAndamento, setItensCancelados: setItensCanceladosPorConta,
  });

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.4 — Grade de itens: alterar quantidade, cancelar item (exige
  // PIN de supervisor, fica riscado na grade) e incluir produto na conta.
  // ───────────────────────────────────────────────────────────────────────
  async function alterarQtdItem(orderId, index, novaQtd, { autorizado = false } = {}) {
    // Quantidade zerada é cancelamento: passa pelo PIN do supervisor (salvo se já veio autorizado).
    if (novaQtd <= 0 && !autorizado) {
      pedirExclusaoItem(orderId, index);
      return false;
    }
    if (edicaoBloqueada) {
      notify("error", "Comprovante emitido — alteração dos itens atuais bloqueada. Inclua novos produtos pela comanda do cliente.");
      return false;
    }
    const pedido = orders.find((pedidoDaLista) => pedidoDaLista.id === orderId);
    if (!pedido) return false;
    const itensAtuais = pedido.items || [];
    const alvo = itensAtuais[index];
    if (retiradaAtingeParteJaPaga({ alvo, novaQtd, pagos: demonstrativoAtual.pagos, pedidos: pedidosDaConta })) {
      notify("error", `${alvo.name} já tem parte paga. Estorne o pagamento parcial antes de retirar.`);
      return false;
    }
    // Peso vem só da balança: item pesado não muda de quantidade à mão (remove e pesa de novo).
    // (o "−" também não remove: a remoção é pelo botão de lixeira/Del, com as regras de cancelamento.)
    // Remover (qtd 0 — cancelamento de item com PIN do supervisor) vale também para o prato pesado.
    if (quantidadeManualEmItemPesado(alvo, novaQtd)) {
      notify("error", "O peso vem da balança e não pode ser alterado. Remova o item e pese o prato de novo.");
      return false;
    }
    const itens = itensComQuantidade(itensAtuais, index, novaQtd);
    if (itens.length === 0) {
      // Remover o último item deixaria a conta vazia; o caminho certo é cancelar a conta.
      notify("error", "A conta precisa de ao menos um produto. Para desfazer a venda, use \"Cancelar conta\".");
      return false;
    }
    return editarItensPedido(orderId, itens);
  }

  // Lançar produto na conta ou em venda nova (pdvProdutos.js).
  const { incluirProduto, criarVendaAvulsa } = acoesDeProduto({
    conta: contaAtual, pedidos: pedidosDaConta, produtosBloqueados: edicaoBloqueada, fidelidadeAtiva: fidelidadeLigada, clienteIdentificado,
    editarItensPedido, criarPedidoCaixa, notify, setProcessando: definirAcaoEmAndamento, setUltimoItemLancado, setModal: definirJanela, setAvisoCliente,
    setMesaLivreSel: definirMesaLivreEmFoco, setSelecionadaKey: definirChaveSelecionada, sairDeVarios, setPainelMobile: definirPainelCelular,
  });

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.2 — "+ Venda balcão" e "+ Comanda" do cabeçalho.
  // ───────────────────────────────────────────────────────────────────────
  function abrirNovaVendaBalcao() {
    definirJanela("novaVendaBalcao");
  }

  function abrirPesagemComanda() {
    if (!temProdutoPorPeso) { notify("error", AVISO_SEM_PRODUTO_POR_PESO); return; }
    definirJanela("pesagemComanda");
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
    return comAcaoEmAndamento(async () => {
      const criado = await criarPedidoCaixa({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items });
      if (!criado) return false;
      auditar("pesagem_comanda", "pedido", criado.id ?? null, { comanda: command, itens: items.length, kg: totalEmKg(items) });
      return true;
    });
  }

  /**
   * Tela cheia "Nova venda" (F4, mockup 04/12/2026) — monta o carrinho local
   * e só grava no banco aqui, de uma vez (criarPedidoCaixa aceita vários
   * itens), ao contrário do fluxo antigo (ModalIncluirProduto) que criava a
   * venda já no primeiro produto clicado.
   */
  async function criarNovaVendaCompleta({ table, command, customer, clienteTelefone, items, observacao, finalizarComo }) {
    if (!items?.length) return;
    await comAcaoEmAndamento(async () => {
      const criado = await criarPedidoCaixa({ table, command: command || undefined, customer, clienteTelefone, items: itensComObservacao(items, observacao) });
      if (!criado) return;
      definirJanela(null);
      // `criado` é o PEDIDO, não a conta: a conta é achada pela chave (comanda/mesa). Antes ia o pedido
      // direto (sem `.key`) e o caixa caía na conta aberta mais antiga — "Receber" abria o pagamento de
      // OUTRO cliente (achado em HML, 07/12/2026). O passo fica preso à chave da venda nova: se ela ainda
      // não chegou na lista, nada abre para outra conta; quando chega, o Receber abre nela.
      const chave = chaveConta(criado);
      selecionarConta({ key: chave, externo: ehPedidoExterno(criado) });
      if (finalizarComo === "receber") setPassoState({ key: chave, passo: 1 });
      notify("success", finalizarComo === "receber" ? "Venda criada — recebendo pagamento." : "Venda enviada à cozinha.");
    });
  }

  function abrirNovaComanda() {
    setComandaNovaVenda("");
    definirJanela("novaVenda");
  }

  /** Produto por peso escolhido nas janelas de lançar: guarda o destino e abre a pesagem antes de lançar. */
  function pedirPesagemDoProduto(produto, comanda, destino) {
    setPesagemPendente({ produto, comanda, destino });
    definirJanela("pesarProduto");
  }

  // Cliente, transferir, juntar e separar (pdvAcoesMesa.js). Ctrl+J abre o juntar mesas.
  const { salvarCliente, identificarCliente, confirmarTransferencia, confirmarJuntada, confirmarSeparacao } = acoesDaMesa({
    contaSel: contaAtual, pedidosSel: pedidosDaConta, contasAbertas, pagamentosPorConta,
    atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos, notify, auditar, setAvisoCliente,
    setProcessando: definirAcaoEmAndamento, setModal: definirJanela, setSelecionadaKey: definirChaveSelecionada,
    setAjustePorConta, setCupomPorConta, setItensCanceladosPorConta, setBloqueioProdutos,
  });

  const pedidosDoHistorico = useMemo(() => historicoDaMesa(contaAtual, orders), [orders, contaAtual]);
  const itensDaConta = useMemo(() => itensDosPedidos(pedidosDaConta), [pedidosDaConta]);
  const obsItens = useMemo(() => observacoesDosItens(pedidosDaConta), [pedidosDaConta]);

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 6 — Mapa de atalhos: captura o teclado, bloqueia o comportamento
  // padrão do navegador em F1–F12 e resolve cada tecla fixa da especificação.
  // ───────────────────────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e) {
      // Paleta com o catálogo completo de funções: * (teclado numérico), Ctrl+K ou o atalho
      // configurável (ex.: "f"). Pela V3 (seção 6) o F12 é a tecla fixa de fechar o caixa e
      // não abre a paleta (ver pdvFuncoes.teclaAbrePaleta).
      if (teclaAbrePaleta(e, teclaDaPaleta)) {
        e.preventDefault();
        const haJanelaAberta = paletaVisivel || ajudaVisivel || janelaAtual || ajusteAberto || vendaConcluida || itemParaExcluir || configPdvAberta;
        if (!haJanelaAberta) definirPaletaVisivel(true);
        return;
      }
      // Com uma janela aberta a tecla não faz nada no PDV, mas o F5 não pode recarregar a página
      // (perderia parcelas e desconto). O F1 continua valendo para fechar a ajuda.
      if (!e.ctrlKey && !e.altKey && !e.metaKey && atalhoBloqueiaPadraoDoNavegador(e.key)) e.preventDefault();
      const modalAberto = paletaVisivel || ajusteAberto || ajudaVisivel || !!itemParaExcluir || !!janelaAtual || !!vendaConcluida || !!autorizacaoPendente || configPdvAberta
        || sangriaModal || fechamentoModal || !!fitaFechamentoModal || !!preContaPreview;
      // Converte a tecla apertada na tecla PADRÃO equivalente, conforme os remapeamentos de
      // "Atalhos do Caixa"; sem remapeamento nada muda (ver teclaPadraoEquivalente). O resto desta
      // função decide tudo pela tecla padrão e nem sabe que houve remapeamento. As duas traduções
      // são independentes (F2–F12 e Ctrl+letra), então podem ser encadeadas: cada uma só mexe nas
      // combinações do seu próprio catálogo.
      const combinacao = teclaPadraoEquivalenteCtrl(
        teclaPadraoEquivalente(resolverAtalho(e, { modalAberto: modalAberto && !(ajudaVisivel && e.key === "F1") }), atalhosPdvPersonalizados),
        atalhosCtrlPersonalizados,
      );
      // Enquanto o PDV está em foco, F1–F12 nunca abrem menu/ajuda do navegador (seção 6),
      // nem com uma janela modal aberta e a tecla sem função aqui.
      if (combinacao && atalhoBloqueiaPadraoDoNavegador(combinacao)) e.preventDefault();
      // Ctrl+B (Pesar prato): o Firefox abriria a barra de favoritos.
      if (combinacao === "ctrl+b") e.preventDefault();
      // Paleta e janelas de ajuste (desconto/acréscimo/cupom) cuidam do próprio teclado.
      if (paletaVisivel || ajusteAberto) return;
      if (combinacao === "F1") {
        definirAjudaVisivel((aberta) => !aberta);
        return;
      }
      if (ajudaVisivel) {
        if (combinacao === "esc") definirAjudaVisivel(false);
        return;
      }
      if (itemParaExcluir) {
        if (combinacao === "esc") definirItemParaExcluir(null);
        return;
      }
      if (janelaAtual || vendaConcluida) {
        if (combinacao === "esc") {
          definirJanela(null);
          setSucesso(null);
        } else if (vendaConcluida && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // Na tela "Pagamento concluído", P imprime o comprovante principal (completo, ou de
          // retirada/entrega) e C o cupom simplificado do cliente, sem precisar do mouse.
          // O Esc (acima) fecha e volta ao PDV.
          const tecla = String(e.key).toLowerCase();
          if (tecla === "p") { e.preventDefault(); imprimirComprovanteAuto(vendaConcluida, vendaConcluida.externo ? "entrega" : "completo"); }
          else if (tecla === "c" && !vendaConcluida.externo) { e.preventDefault(); imprimirComprovanteAuto(vendaConcluida, "simplificado"); }
        }
        return;
      }
      // Esc na tela "Receber pagamento" (passo 1) faz o mesmo que o botão "Voltar". Fica aqui, e
      // não só no onKeyDown de PdvReceberPagamento, porque o foco pode estar fora dela (por
      // exemplo após escolher a forma com as teclas 1–9, sem clicar em nada) e então o evento
      // nunca chegaria ao handler local por propagação.
      if (passo === 1 && combinacao === "esc") {
        setPasso(0);
        return;
      }
      // 1–9 (seção 4.2 da V3): no passo de pagamento escolhem a forma pela posição, mas só
      // fora de campo de texto, para não atrapalhar quem digita cupom, motivo ou busca.
      if (/^[1-9]$/.test(combinacao) && passo === 1 && contaAtual && foraDeCampoDeTexto(e)) {
        const forma = formasComPontos[Number(combinacao) - 1];
        if (forma) selecionarForma(forma);
        return;
      }
      // ↑↓, +, − e Del (seção 3.4/6): escolha de item pelo teclado, com a mesma condição de
      // "edicaoAtiva" que libera os botões +/−/remover de cada linha (PdvVendaCentro): conta
      // aberta, sem multiPagamento e sem comprovante emitido.
      if (contaAtual && !contaAtual.multiPagamento && !edicaoBloqueada && foraDeCampoDeTexto(e)) {
        if (combinacao === "ArrowDown" || combinacao === "ArrowUp") {
          e.preventDefault();
          if (itensDaConta.length) setItemFocoKey((atual) => proximoItemEmFoco(itensDaConta, atual, combinacao));
          return;
        }
        const itemFoco = itensDaConta.find((it) => it.key === itemFocoKey);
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
      // A função é declarada logo abaixo e só é chamada quando uma tecla é apertada.
      // eslint-disable-next-line react-hooks/immutability
      acionarAtalhoFixo(combinacao);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Sem lista de dependências de propósito: o atalho (fechar a conta etc.) precisa enxergar SEMPRE o estado
    // atual. Com a lista antiga ele usava o CPF/CNPJ de antes (vazio) e a nota saía sem o documento do
    // consumidor digitado no passo Fechar.
  });

  /**
   * Teclas fixas da seção 6 (F2–F12 e combinações), exceto o que já foi tratado acima (F1 e o
   * Esc por contexto). O clique no rodapé de atalhos (PdvRodapeAtalhos) também passa por aqui,
   * então teclado e toque disparam sempre a mesma ação.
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
      // F5–F9 seguem o mockup de 04/12/2026: Desconto, Acréscimo, Cupom e Dividir subiram uma
      // posição e o "Pagar" (F9) ficou com o lugar que era do Finalizar (F12).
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
        if (contaAtual) acionarFechar();
        break;
      case "F10":
        if (contaAtual) imprimirPreConta();
        break;
      // F11 (seção 6): sangria de caixa; exige caixa aberto.
      case "F11":
        acoesPdv.sangria();
        break;
      // F12 é "Fechar caixa" (barra superior): encerra o turno, não a venda, e reaproveita o
      // fluxo que já existe no painel administrativo (CaixaSessaoAdmin).
      case "F12":
        if (typeof fecharCaixa === "function" || typeof onAbrirFecharCaixa === "function") abrirFechamentoCaixa();
        else notify("error", "Fechar caixa não está disponível aqui — abra pelo painel administrativo.");
        break;
      // Alt+M/D/C/A/L (seção 6): escolhem o filtro da lista única de qualquer ponto da tela.
      // O Alt+A leva a "Todos" (não há mais aba "Em aberto" separada) e o Alt+L foca a busca
      // (não há mais aba "Clientes": a busca já acha por nome/telefone, ver PdvListaUnica.jsx).
      case "alt+m":
        definirPainelCelular("salao");
        refListaUnica.current?.irParaFiltro("mesa");
        break;
      case "alt+d":
        definirPainelCelular("salao");
        refListaUnica.current?.irParaFiltro("delivery");
        break;
      case "alt+c":
        definirPainelCelular("salao");
        refListaUnica.current?.irParaFiltro("comanda");
        break;
      case "alt+a":
        definirPainelCelular("salao");
        refListaUnica.current?.irParaFiltro("todos");
        break;
      case "alt+l":
        definirPainelCelular("salao");
        refListaUnica.current?.focarBusca();
        break;
      // Ctrl+T (seção 6): liga ou desliga a taxa de serviço da conta aberta.
      case "ctrl+t":
        if (contaAtual && taxaPct > 0) acoesPdv.alternarTaxa();
        break;
      // Ctrl+E (seção 6): estorna um pagamento. Como a tela não tem pagamento "selecionado",
      // estorna o último lançado, sempre com PIN de supervisor.
      case "ctrl+e":
        if (pagamentosDaConta.length > 0) pedirEstornoPagamento(pagamentosDaConta[pagamentosDaConta.length - 1].id);
        break;
      // Ctrl+J (seção 6): juntar mesas. Abre a mesma janela do botão (ou avisa por que não dá).
      case "ctrl+j":
        if (contaAtual) acoesPdv.juntarMesas();
        break;
      // Ctrl+O (seção 6, "Observação do item"): o PDV nunca teve observação POR ITEM editável
      // (só na criação da venda). Por decisão do usuário, o atalho abre a observação da CONTA
      // (mesa), que já existe; fica mais perto do documentado do que um atalho sem efeito.
      case "ctrl+o":
        if (contaAtual) acoesPdv.observacoes();
        break;
      // Ctrl+G (seção 6, "Abrir gaveta"): o projeto não tinha nenhum modo de abrir a gaveta.
      // Por decisão do usuário, abre de verdade via QZ Tray (acoesPdv.abrirGaveta já avisa
      // quando não há caixa aberto).
      case "ctrl+g":
        acoesPdv.abrirGaveta();
        break;
      // Ctrl+B: pesa o prato na balança e lança na conta aberta (comida por quilo).
      case "ctrl+b":
        acoesPdv.pesarPrato();
        break;
      default:
        break;
    }
  }

  /** Mesmo mapa de acionarAtalhoFixo, agora para o clique no rodapé (seção 3.6); F1 e Esc têm regra própria conforme a janela aberta. */
  function onCliqueAtalhoFixo(tecla) {
    if (tecla === "F1") { definirAjudaVisivel((aberta) => !aberta); return; }
    if (tecla === "Esc") {
      if (ajudaVisivel) definirAjudaVisivel(false);
      else if (itemParaExcluir) definirItemParaExcluir(null);
      else if (janelaAtual || vendaConcluida) { definirJanela(null); setSucesso(null); }
      return;
    }
    acionarAtalhoFixo(tecla);
  }

  const haContaAberta = !!contaAtual;
  const emiteNotaTela = lojaEmiteNfce || lojaEmiteNfe;
  // Várias ações da venda não valem no "Pagar vários" (conta com vários pedidos).
  const emPagarVarios = !!contaAtual?.multiPagamento;
  const fecharModal = () => definirJanela(null);
  const prefixoDaLoja = lojaInfo?.prefixo || "";
  // Valores da venda que o resumo e o passo "Fechar" exibem do mesmo jeito.
  const valoresDaVendaProps = {
    taxaPct, taxaRemovida, acrescimo: acrescimoDaConta, descontoManual: descontoDaConta, descontoCupom,
    cupomCodigo: cupomDaConta?.codigo || "",
  };
  const resumoDoTurnoProps = { agora, faturamentoDia, ticketMedio, mesasDisponiveis, pagamentoPendente };
  // Abre a rota numa aba nova, sem dar acesso à janela de origem.
  const abrirAdmin = (rota) => window.open(rota, "_blank", "noopener");
  // Pede ao supervisor o PIN de uma ação que o exige (a janela de PIN mostra o texto conforme o tipo).
  const pedirAutorizacaoSupervisor = (pendencia) => { setAutorizacaoErro(""); setAutorizacaoPendente(pendencia); };
  const abrirTelaExterna = (id) => abrirAdmin(TELAS_EXTERNAS_FISCAIS.find((t) => t.id === id)?.rota);
  const souAdmin = ehAdministrador(currentUser);
  // Ações reais do PDV, por nome. A paleta (catálogo completo) e as teclas fixas da V3
  // (acionarAtalhoFixo, seção 6) chamam as mesmas funções, para nunca existirem dois
  // caminhos com comportamentos diferentes para a mesma tarefa.
  const acoesPdv = {
    incluirProduto: () => definirJanela("incluir"),
    // Cancelar conta: motivo, depois PIN do supervisor, depois cancela todos os pedidos da conta (cancelarContaCaixa).
    cancelarConta: () => {
      if (!contaAtual || contaAtual.multiPagamento) { notify("error", "Selecione a conta que quer cancelar."); return; }
      if (!pedidosDaConta.length) { notify("error", "Nenhum pedido em aberto nesta conta."); return; }
      if (pagamentosDaConta.length) { notify("error", "Esta conta tem pagamento lançado. Estorne o pagamento antes de cancelar."); return; }
      definirJanela("cancelarConta");
    },
    pesarPrato: () => {
      if (!temProdutoPorPeso) { notify("error", AVISO_SEM_PRODUTO_POR_PESO); return; }
      if (!contaAtual || contaAtual.multiPagamento) { notify("error", "Abra a comanda do cliente (leia o QR do cartão) antes de pesar o prato."); return; }
      if (edicaoBloqueada) { notify("error", "Esta conta já tem comprovante emitido. Abra a comanda do cliente para pesar um prato novo."); return; }
      definirJanela("pesar");
    },
    consultarPreco: () => definirJanela("consultaPreco"),
    buscar: () => document.getElementById("pdv-busca-global")?.focus(),
    transferir: () => definirJanela("transferir"),
    separar: () => definirJanela("separar"),
    observacoes: () => definirJanela("observacoes"),
    historico: () => definirJanela("historico"),
    dividir: () => { setPasso(1); definirJanela("dividir"); },
    desconto: () => definirAjusteAberto("desconto"),
    acrescimo: () => definirAjusteAberto("acrescimo"),
    alternarTaxa: () => patchAjuste({ taxaRemovida: !taxaRemovida }),
    cupom: () => { definirAjusteAberto("cupom"); if (cupomDaConta) prevalidarCupomDigitado(cupomDaConta.codigo); },
    pontos: () => {
      setPasso(1);
      const formaPontos = formasComPontos.find((forma) => forma.pontos);
      if (formaPontos) selecionarForma(formaPontos);
    },
    registrarParcial: () => { setPasso(1); registrarPagamentoParcial(); },
    identificarCliente: () => definirJanela("identificar"),
    novaComanda: abrirNovaComanda,
    pesagemComanda: abrirPesagemComanda,
    juntarMesas: () => {
      if (!contaAtual || contaAtual.multiPagamento || categoriaDaConta(contaAtual) !== "mesa") { notify("error", "Juntar mesas só vale para conta de mesa: abra uma mesa."); return; }
      if ((pagamentosPorConta[contaAtual.key] || []).length > 0) { notify("error", "Esta mesa já tem pagamento. Termine de receber ou estorne antes de juntar."); return; }
      if (mesasParaJuntar.length === 0) { notify("error", "Não há outras mesas ocupadas para juntar."); return; }
      definirJanela("juntar");
    },
    sangria: () => { if (caixaAberto) { recarregarMovimentosCaixa(); setSangriaModal(true); } else notify("error", AVISO_SEM_CAIXA_ABERTO); },
    abrirGaveta: () => { if (caixaAberto) abrirGaveta(); else notify("error", AVISO_SEM_CAIXA_ABERTO); },
    cpfNaNota: () => irParaFecharSePago("Receba o valor total primeiro: o CPF na nota é informado no passo Fechar."),
    nfe: () => irParaFecharSePago("Receba o valor total primeiro: a NF-e é informada no passo Fechar."),
    preConta: imprimirPreConta,
    comprovante: emitirComprovanteMesa,
    cozinha: imprimirCuponsCozinha,
    reimprimirNfce: () => imprimirNotaFiscal({ documentoId: ultimaNota?.documentoId, numero: ultimaNota?.numero }),
    notasEmitidas: () => abrirTelaExterna("notas-fiscais"),
    // Administrador: tela completa do painel. Caixa: janela no PDV com PIN do supervisor (migration 304).
    cancelarNfce: () => (souAdmin ? abrirTelaExterna("cancelamento-nfce") : definirJanela("cancelarNfce")),
    cancelarNfe: () => abrirTelaExterna("cancelamento-nfe"),
    xmls: () => abrirTelaExterna("xmls-fiscais"),
    fecharConta: acionarFechar,
    resumoTurno: () => definirTurnoVisivel(true),
    // "Voltar às mesas": segue o mesmo caminho do atalho Alt+M (seção 6).
    mesas: () => { definirPainelCelular("salao"); refListaUnica.current?.irParaFiltro("mesa"); },
    ajuda: () => definirAjudaVisivel(true),
    atalhos: () => definirAjudaVisivel(true),
  };
  // CPF/NF-e só são informados no passo Fechar, que exige o total já recebido.
  function irParaFecharSePago(avisoSePendente) {
    if (podeFechar) setPasso(2);
    else notify("error", avisoSePendente);
  }
  // O catálogo só guarda as ações; os refs que elas usam são lidos quando o operador escolhe uma função.
  // eslint-disable-next-line react-hooks/refs
  const funcoesPdv = catalogoFuncoes({
    e: {
      temConta: haContaAberta, externo: !!contaAtual?.externo, contaMulti: !!contaAtual?.multiPagamento, temItensParaSeparar: itensDaConta.length > 0,
      semRestante: restanteDaConta <= 0.001, taxaRemovida, semTaxa: !(taxaPct > 0), semPontos: !fidelidadeLigada || !formasComPontos.some((f) => f.pontos),
      emiteNota: emiteNotaTela, nfeDisponivel: lojaEmiteNfe, temUltimaNota: !!ultimaNota, souAdmin, temProdutoPorPeso,
    },
    a: acoesPdv,
  });
  // Em NF-e/NFC-e de verdade (não "balcao" nem "desligada") o modal de emissão (passos da SEFAZ e
  // "Deseja visualizar?") já mostra o resultado da nota e o botão do DANFE/cupom; repetir isso na
  // tela "Pagamento concluído" só duplicaria a informação.
  const notaJaMostradaNoModal = !!vendaConcluida?.notaFiscal && !["balcao", "desligada"].includes(vendaConcluida.notaFiscal.estado);

  // ═══════════════════════════════════════════════════════════════════════
  // SEÇÃO 3 — LAYOUT DA TELA: barra de status (3.1), cabeçalho com busca
  // universal (3.2), central de atendimento (3.3) + venda selecionada (3.4),
  // linha de mensagens (3.5) e rodapé de atalhos (3.6). "Fechamento" (4.2) e
  // as demais telas auxiliares (4.1/4.3/4.4/4.5) aparecem como overlays.
  // ═══════════════════════════════════════════════════════════════════════
  // A classe `tema-claro-area` não é mais usada nesta raiz. Ela vinha de uma versão antiga do
  // caixa, anterior ao `.pdv-tema`, e a regra geral `.bg-white/10 { background-color: #F5F4F0
  // !important; }` (feita para navbars escuras de outras telas) deixava os badges translúcidos
  // do caixa, como o status aberto/fechado, num branco opaco só em produção; o preview local
  // não mostrava isso porque não monta o mesmo wrapper. O `.pdv-tema` já tem o próprio teto de
  // peso 600, então nada se perde.
  return (
    <div
      data-theme="light"
      className="pdv-tema pdv-toque fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--pp-surface)]"
      style={ESTILO_RAIZ_PDV}
    >
      {versaoApp.desatualizada && (
        <AvisoVersaoNovaCaixa rodando={versaoApp.rodando} publicada={versaoApp.publicada} auto={autoAtualizacao} emAndamento={emAndamentoAtualizacao} />
      )}
      <PdvTopoCaixa
        agora={agora}
        caixaAberto={caixaAberto}
        currentUser={currentUser}
        lojaInfo={lojaInfo}
        operadorCaixaAtual={operadorCaixaAtual}
        onAbrirAjuda={() => definirAjudaVisivel(true)}
        onAbrirConfiguracoes={() => setConfigPdvAberta(true)}
        onAbrirFecharCaixa={abrirFechamentoCaixa}
        onSair={onSair}
        onVoltarPainelAdmin={onVoltarPainelAdmin}
      />
      {configPdvAberta && (
        <PdvConfiguracoes
          config={configPdv}
          onFechar={() => setConfigPdvAberta(false)}
          onSalvar={salvarConfigPdvNoAparelho}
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
      {/* Resumo do turno (seção 3.1 do mockup de 04/12/2026): em vez de uma faixa fixa que
          ocupa espaço o tempo todo, é um painel sob demanda, aberto pela paleta de funções
          (código 51 "Resumo do turno", Ctrl+K) ou por resumoTurno(). A informação é a mesma. */}
      {turnoVisivel && (
        <div className="absolute inset-x-0 top-14 z-40 shadow-lg">
          <PdvFaixaTurno
            {...resumoDoTurnoProps}
            nfceAtiva={emiteNotaTela}
            alertasFiscais={alertasFiscaisDoCaixa.length}
            aberta
            onAlternar={() => definirTurnoVisivel(false)}
            versao={versaoApp.rodando}
          >
            <AvisoFiscalPdv alertas={alertasFiscaisDoCaixa} onAbrirNotasFiscais={onAbrirNotasFiscais} />
            <PdvStatsBar
              {...resumoDoTurnoProps}
              taxaPct={taxaPct}
              cozinha={statusCozinha}
              contasAbertas={contasAbertas}
              pagosHoje={pagosHoje}
              mesasOcupadas={mesasOcupadas}
              totalMesas={mesasDoPainel.length}
              pagamentoFinalizado={pagamentoFinalizado}
            />
          </PdvFaixaTurno>
        </div>
      )}

      {!configPdv.modoBalcao && (
        <PdvMobileNav
          ativo={painelCelular}
          temConta={haContaAberta}
          totalLabel={haContaAberta ? formatCurrency(totalRecebido > 0 ? restanteDaConta : totalDaConta) : ""}
          onChange={definirPainelCelular}
        />
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Coluna esquerda: lista única de pedidos em aberto (mockup de 04/12/2026), no lugar da
            central de atendimento em abas (Mesas/Delivery/Comandas/Em aberto/Clientes) das
            etapas anteriores. No modo balcão (seção 10 da V3) fica escondida e a grade de itens
            ocupa a tela toda, como no layout da V2. */}
        <main
          className={configPdv.modoBalcao ? "hidden" : `${painelCelular === "salao" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--pp-surface)] p-2 sm:p-2.5 md:flex md:w-[240px] md:flex-none md:p-3 lg:w-[340px]`}
        >
          <PdvListaUnica
            ref={refListaUnica}
            agora={agora}
            blocoIfood={blocoIfood}
            busca={termoBusca}
            contas={contasAbertas}
            deliveryIdsSel={deliveryIdsEfetivos}
            deliveryMultiAtivo={pagarVariosAtivo}
            parciais={parciais}
            selecionadaKey={contaAtual?.key}
            onBuscaChange={definirTermoBusca}
            onBuscar={executarBusca}
            onNovaVendaBalcao={abrirNovaVendaBalcao}
            onPesagemComanda={temProdutoPorPeso ? abrirPesagemComanda : undefined}
            onPreConta={preContaDaLista}
            onSelecionar={(c) => selecionarConta(c, { manterCanal: true })}
            onSelecionarDelivery={selecionarDelivery}
            onToggleDeliveryMulti={toggleDeliveryMulti}
          />
        </main>

        {/* Centro e direita: "Venda selecionada" (seção 3.4 do mockup), com o título grande, a grade
            de itens em tabela (PdvVendaCentro) e o resumo/pagamento (PdvVendaResumo), sempre juntos
            quando há conta. Sem conta, ou com mesa livre, o PdvMesaDetail ocupa o espaço todo. O
            "Fechamento" (CPF completo e NFC-e, seção 4.2) é a tela auxiliar aberta pelo Finalizar/F9,
            e não mais uma aba que troca de lugar. */}
        <div
          aria-label="Conta"
          data-testid="painel-conta"
          className={configPdv.modoBalcao
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-[var(--pp-surface)] md:overflow-hidden md:flex-row"
            : `${painelCelular === "salao" ? "hidden" : "flex min-h-0 flex-1"} min-w-0 flex-col overflow-y-auto border-t border-[var(--pp-border)] bg-[var(--pp-surface)] md:flex md:overflow-hidden md:border-l md:border-t-0 md:flex-row`}
        >
          {haContaAberta ? (
            <>
              <PdvVendaCentro
                agora={agora}
                conta={contaAtual}
                despacho={despachoConta.despachos}
                // Linha única do endereço que o cliente informou no cardápio.
                enderecoEntrega={enderecoEmLinha(enderecoInformado)}
                itemFocoKey={itemFocoKey}
                itensCancelados={itensCanceladosPorConta[contaAtual.key] || []}
                pedidos={pedidosDaConta}
                produtosBloqueados={edicaoBloqueada}
                rotuloDespachar={despachoConta.rotulo}
                ultimoItemLancado={ultimoItemLancado}
                onAlterarQtd={emPagarVarios ? undefined : alterarQtdItem}
                onCancelarConta={emPagarVarios || edicaoBloqueada ? undefined : acoesPdv.cancelarConta}
                onDespachar={despachoConta.despachaveis.length ? () => definirJanela("despachar") : undefined}
                onEditarCliente={emPagarVarios ? undefined : () => definirJanela("cliente")}
                onIncluirProduto={emPagarVarios ? undefined : () => definirJanela("incluir")}
                onJuntarMesas={!emPagarVarios && categoriaDaConta(contaAtual) === "mesa" && mesasParaJuntar.length > 0 ? acoesPdv.juntarMesas : undefined}
                onPesar={temProdutoPorPeso && !emPagarVarios ? acoesPdv.pesarPrato : undefined}
                onRemoverItem={emPagarVarios ? undefined : pedirExclusaoItem}
                onTransferir={emPagarVarios ? undefined : () => definirJanela("transferir")}
                className="md:min-h-0 md:min-w-0 md:flex-1"
              />
              <PdvVendaResumo
                itensCount={pedidosDaConta.reduce((soma, pedido) => soma + (pedido.items || []).length, 0)}
                subtotal={subtotalDaConta}
                taxaServico={valorTaxaServico}
                taxaEntrega={taxaEntregaDaConta}
                {...valoresDaVendaProps}
                onAlternarTaxa={acoesPdv.alternarTaxa}
                total={valorACobrar > 0 ? valorACobrar : totalDaConta}
                restante={restanteDaConta}
                onFinalizar={acionarFechar}
                finalizarDesabilitado={
                  !pedidosDaConta.some((pedido) => (pedido.items || []).length > 0)
                  || vendaEmAndamento
                  // Do passo "Pagamento" (1) em diante só libera com o total já coberto
                  // (regra da antiga barra de ação, seção 4.2).
                  || (passo >= 1 && !podeFechar)
                }
                onAbrirDesconto={acoesPdv.desconto}
                onAbrirAcrescimo={acoesPdv.acrescimo}
                onAbrirCupom={acoesPdv.cupom}
                onDividirConta={restanteDaConta > 0.001 ? acoesPdv.dividir : undefined}
                cpfNota={dadosDaNota.documento || ""}
                onCpfChange={(v) => definirDadosDaNota({ ...dadosDaNota, documento: v })}
                emiteNota={emiteNotaTela}
                pago={totalRecebido}
                onPreConta={imprimirPreConta}
                onPagamentoParcial={pagamentoParcialDisponivel && !emPagarVarios && restanteDaConta > 0.001 ? abrirPagamentoParcial : undefined}
                className="md:w-[240px] md:flex-none lg:w-[340px]"
              />
            </>
          ) : (
            <PdvMesaDetail conta={contaAtual} mesaLivre={mesaLivreEmFoco} className="min-h-0 min-w-0 flex-1" />
          )}
        </div>
      </div>

      {/* "Fechamento" (seção 4.2 da V3): tela auxiliar sobreposta, aberta pelo Finalizar;
          a lista de produtos continua intacta por baixo. */}
      {passo > 0 && haContaAberta && (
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
              desabilitado={false}
              maxPasso={podeFechar ? 2 : 1}
              passo={passo}
              onPasso={setPasso}
            />
          </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            {passo === 1 && (
            <PdvReceberPagamento
              bufferEntrada={valorDigitado}
              caixaNumero={numeroCaixaTela}
              cliente={contaAtual ? { nome: contaAtual.cliente, telefone: contaAtual.telefone } : null}
              confirmarDesabilitado={!contaAtual || valorACobrar <= 0 || restanteDaConta <= 0.001 || !!avisoConvenioPdv}
              cpfNota={dadosDaNota.documento || ""}
              dividirDesabilitado={!contaAtual || restanteDaConta <= 0.001}
              emiteNota={emiteNotaTela}
              fidelidadeAtiva={fidelidadeLigada}
              finalizarDesabilitado={!podeFechar || vendaEmAndamento}
              formaSelecionada={formaEscolhida}
              formasPagamento={formasComPontos}
              mensagemCliente={mensagemClientePdv}
              mesa={contaAtual?.mesa}
              operadorNome={nomeOperadorTela}
              pagamentos={pagamentosDaConta}
              permiteTroco={trocoLiberado && !formaEhPontos}
              pontosGanhar={pontosGanhar}
              recebido={totalRecebido}
              restante={restanteDaConta}
              saldoPontos={saldoPontos}
              seloFiscal={seloNotaFiscal}
              totalCobrar={valorACobrar}
              troco={trocoDaConta}
              onConfirmar={registrarPagamentoParcial}
              onCpfChange={(v) => definirDadosDaNota({ ...dadosDaNota, documento: v })}
              onDefinirValor={tecladoDefinir}
              onDeixarEmAberto={pagamentoParcialDisponivel && parcelasLocaisSel.length > 0 && restanteDaConta > 0.001 ? guardarParcelasEmAberto : undefined}
              onDividir={() => definirJanela("dividir")}
              onFinalizar={acionarFechar}
              onIdentificarCliente={haContaAberta ? () => definirJanela("identificar") : undefined}
              onImprimirPreConta={imprimirPreConta}
              onRemoverPagamento={pedirEstornoPagamento}
              onResolverConvenio={haContaAberta ? () => definirJanela("convenio") : undefined}
              onSelecionarForma={selecionarForma}
              onValorTotal={lancarValorTotal}
              onVoltar={() => setPasso(0)}
            />
          )}
          {passo === 2 && (
            <PdvPassoFechar
              pedidoComEndereco={enderecoInformado ? { endereco: enderecoInformado, cliente: contaAtual?.cliente } : null}
              entregaConfig={configFiscalVenda?.entregaNfce}
              conta={contaAtual}
              subtotal={subtotalDaConta}
              {...valoresDaVendaProps}
              taxaValor={valorTaxaServico}
              taxaEntrega={taxaEntregaDaConta}
              total={valorACobrar}
              pagamentos={pagamentosDaConta}
              recebido={totalRecebido}
              troco={trocoDaConta}
              pontosGanhar={pontosGanhar}
              mostraNota={lojaEmiteNfce || lojaEmiteNfe}
              notaCaixa={dadosDaNota}
              onNotaChange={definirDadosDaNota}
              nfeDisponivel={lojaEmiteNfe}
              entregaDisponivel={entregaNaLoja}
              emiteNota={lojaEmiteNfce}
            />
            )}
          </div>
          {passo === 2 && (
            <div className="shrink-0 border-t border-[var(--pp-border)] p-3">
              <button
                type="button"
                data-testid="btn-concluir-venda"
                onClick={acionarFechar}
                disabled={vendaEmAndamento}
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
        desabilitadas={{ F5: !haContaAberta, F6: !haContaAberta, F7: !haContaAberta, F8: !haContaAberta || restanteDaConta <= 0.001, F9: !haContaAberta, F10: !haContaAberta, F12: !fecharCaixa && !onAbrirFecharCaixa }}
      />
      {/* Não há rodapé de conexão: o aviso só aparece quando a conexão cai. */}
      {!conexaoOk && (
        <p role="status" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full border border-[#F38525] bg-white px-4 py-2 text-xs font-semibold text-[var(--pp-laranja)] shadow-lg">
          Reconectando…
        </p>
      )}

      {janelaAtual === "consultaPreco" && (
        <PdvConsultaPreco products={products} onFechar={fecharModal} />
      )}
      {janelaAtual === "cancelarConta" && contaAtual && (
        <PdvCancelarConta
          titulo={tituloContaPesagem}
          total={contaAtual.total ?? contaAtual.subtotal}
          qtdPedidos={pedidosDaConta.length}
          onFechar={fecharModal}
          onContinuar={(motivo) => {
            definirJanela(null);
            pedirAutorizacaoSupervisor({ tipo: "cancelarConta", motivo, pedidoIds: pedidosDaConta.map((pedido) => pedido.id), titulo: tituloContaPesagem });
          }}
        />
      )}
      {janelaAtual === "cancelarNfce" && (
        <PdvCancelarNfce
          supabase={supabase}
          lojaInfo={lojaInfo}
          onFechar={fecharModal}
          onCancelada={({ nota, motivo, protocolo, autorizadoPor }) => {
            auditar("cancelar_nfce_caixa", "nota_fiscal", null, {
              documentoId: nota.id, numero: nota.numero, serie: nota.serie, valor: nota.valorTotal, motivo, protocolo,
              autorizadoPor: autorizadoPor?.nome || null, autorizadoPorId: autorizadoPor?.id ?? null,
            });
            notify("success", `NFC-e nº ${nota.numero} cancelada.`);
          }}
        />
      )}
      {janelaAtual === "pesar" && contaAtual && (
        <PdvPesarPrato
          contaTitulo={tituloContaPesagem}
          lojaId={lojaInfo?.id}
          processando={acaoEmAndamento}
          products={products}
          onFechar={fecharModal}
          onLancar={(produto, prato) => incluirProduto(produto, { pesagem: prato })}
        />
      )}
      {/* Produto por peso escolhido em "Adicionar item" ou "+ Comanda": é pesado antes de ser lançado. */}
      {janelaAtual === "pesarProduto" && pesagemPendente && (
        <PdvPesarPrato
          contaTitulo={pesagemPendente.destino === "novaComanda" ? `Nova comanda ${pesagemPendente.comanda}` : tituloContaPesagem}
          lojaId={lojaInfo?.id}
          processando={acaoEmAndamento}
          products={products}
          produtoFixo={pesagemPendente.produto}
          onFechar={() => { setPesagemPendente(null); definirJanela(null); }}
          onLancar={(produto, prato) => (pesagemPendente.destino === "novaComanda"
            ? criarVendaAvulsa(produto, { comanda: pesagemPendente.comanda, pesagem: prato })
            : incluirProduto(produto, { comanda: pesagemPendente.comanda, pesagem: prato }))}
        />
      )}
      {janelaAtual === "incluir" && (
        <ModalIncluirProduto
          clienteIdentificado={clienteIdentificado}
          comandasRegistradas={comandasRegistradas}
          exigeComanda={edicaoBloqueada}
          fidelidadeAtiva={fidelidadeLigada}
          lojaId={lojaInfo?.id}
          prefixoLoja={prefixoDaLoja}
          processando={acaoEmAndamento}
          products={products}
          onFechar={fecharModal}
          onIncluir={incluirProduto}
          onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "incluir")}
        />
      )}
      {janelaAtual === "novaVendaBalcao" && (
        <PdvNovaVenda
          caixaAbertoDesde={caixaAberto?.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}
          caixaNumero={numeroCaixaTela}
          categories={categories}
          comandasRegistradas={comandasRegistradas}
          contaDaComanda={contaDaComanda}
          lojaId={lojaInfo?.id}
          operadorNome={nomeOperadorTela}
          prefixoLoja={prefixoDaLoja}
          processando={acaoEmAndamento}
          products={products}
          onAbrirAtalhos={() => definirAjudaVisivel(true)}
          onAbrirPedidosAbertos={() => definirJanela(null)}
          onAbrirPesagemComanda={temProdutoPorPeso ? () => definirJanela("pesagemComanda") : undefined}
          onCriar={criarNovaVendaCompleta}
          onFechar={fecharModal}
        />
      )}
      {janelaAtual === "pesagemComanda" && (
        <PdvPesagemComanda
          categories={categories}
          comandasRegistradas={comandasRegistradas}
          contaDaComanda={contaDaComanda}
          lojaId={lojaInfo?.id}
          prefixoLoja={prefixoDaLoja}
          processando={acaoEmAndamento}
          products={products}
          onFechar={fecharModal}
          onLancarNaComanda={lancarPesagemNaComanda}
          onReceberAgora={({ command, items }) => criarNovaVendaCompleta({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items, observacao: "", finalizarComo: "receber" })}
        />
      )}
      {janelaAtual === "novaVenda" && (
        <ModalIncluirProduto
          avisoComandaPersonalizado="Informe a comanda do cliente."
          clienteIdentificado={false}
          comandaInicial={comandaNovaVenda}
          comandasRegistradas={comandasRegistradas}
          exigeComanda
          fidelidadeAtiva={false}
          lojaId={lojaInfo?.id}
          prefixoLoja={prefixoDaLoja}
          processando={acaoEmAndamento}
          products={products}
          subtituloPersonalizado="Escolha o primeiro produto para abrir a venda"
          tituloPersonalizado="Nova comanda"
          onFechar={fecharModal}
          onIncluir={criarVendaAvulsa}
          onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "novaComanda")}
        />
      )}
      {janelaAtual === "cliente" && contaAtual && (
        <ModalCliente
          cliente={contaAtual.cliente}
          salvando={acaoEmAndamento}
          telefone={contaAtual.telefone}
          onFechar={fecharModal}
          onSalvar={salvarCliente}
        />
      )}
      {janelaAtual === "despachar" && despachoConta.despachaveis.length > 0 && (
        <PdvDespachar pedidos={despachoConta.despachaveis} notify={notify} onFechar={fecharModal} />
      )}

      {janelaAtual === "juntar" && contaAtual && (
        <ModalJuntarMesas
          candidatas={mesasParaJuntar}
          comandasAtuais={contaAtual.comandas || []}
          mesaAtual={contaAtual.mesa}
          processando={acaoEmAndamento}
          totalAtual={contaAtual.total}
          onConfirmar={confirmarJuntada}
          onFechar={fecharModal}
        />
      )}

      {janelaAtual === "transferir" && contaAtual && (
        <ModalTransferirMesa
          mesaAtual={contaAtual.mesa}
          mesas={mesas}
          mesasOcupadas={mesasOcupadasNums}
          processando={acaoEmAndamento}
          onConfirmar={confirmarTransferencia}
          onFechar={fecharModal}
        />
      )}
      {janelaAtual === "separar" && contaAtual && (
        <ModalSepararItens
          itens={itensDaConta}
          mesaAtual={contaAtual.mesa}
          mesas={mesas}
          mesasOcupadas={mesasOcupadasNums}
          processando={acaoEmAndamento}
          onConfirmar={confirmarSeparacao}
          onFechar={fecharModal}
        />
      )}
      {itemParaExcluir && (
        <PdvExcluirItem
          item={itemParaExcluir}
          removendo={acaoEmAndamento}
          onExcluir={() => pedirAutorizacaoSupervisor({ tipo: "excluirItem" })}
          onFechar={() => definirItemParaExcluir(null)}
        />
      )}
      {janelaAtual === "historico" && contaAtual && (
        <ModalHistoricoMesa
          mesa={contaAtual.mesa}
          pedidos={pedidosDoHistorico}
          onFechar={fecharModal}
        />
      )}
      {ajudaVisivel && (
        <PdvAjuda
          contexto={{
            nomeLoja: lojaInfo?.nome,
            formasPagamento: formasAtivas,
            fidelidadeAtiva: fidelidadeLigada,
            pontosPorReal,
            valorPorPonto,
            totalMesas: mesasDoPainel.length,
            taxaServico: taxaPct,
          }}
          onFechar={() => definirAjudaVisivel(false)}
        />
      )}
      {janelaAtual === "convenio" && contaAtual && (
        <PdvVincularConvenio
          clientes={clientes}
          empresasConvenio={empresasConvenio}
          nomeInicial={contaAtual.cliente}
          salvando={acaoEmAndamento}
          telefoneInicial={contaAtual.telefone}
          onConfirmar={vincularClienteAoConvenio}
          onFechar={fecharModal}
        />
      )}
      {janelaAtual === "identificar" && contaAtual && (
        <ModalIdentificarCliente
          clientes={clientesComPontos}
          nomeInicial={contaAtual.cliente}
          pontosPorReal={pontosPorReal}
          salvando={acaoEmAndamento}
          telefoneInicial={contaAtual.telefone}
          onConfirmar={identificarCliente}
          onFechar={fecharModal}
        />
      )}
      {janelaAtual === "dividir" && contaAtual && (
        <PdvReceberDividido
          mesa={contaAtual.mesa || "Balcão"}
          operadorNome={nomeOperadorTela}
          caixaNumero={numeroCaixaTela}
          total={valorACobrar}
          recebido={totalRecebido}
          itens={linhasDaDivisao(itensDaConta, demonstrativoAtual.abertos, { taxaPct, taxaRemovida })}
          formasPagamento={formasDoCaixa}
          pagamentos={pagamentosDaConta}
          onLancarPagamento={(lancamento) => {
            const { forma, valor } = lancamento;
            const parcela = parcelaDaDivisao(lancamento, {
              itens: itensDaConta,
              abertos: demonstrativoAtual.abertos,
              id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            });
            setPagamentosPorConta((cur) => ({ ...cur, [contaAtual.key]: [...(cur[contaAtual.key] || []), parcela] }));
            notify("success", `${forma} · ${formatCurrency(valor)} recebido.`);
          }}
          onEstornarPagamento={(id) => pedirEstornoPagamento(id)}
          onImprimirPreContaPorParte={imprimirPreContaPorParte}
          onEmitirUmaNfcePorParte={() => notify("error", "Emitir uma NFC-e por parte ainda não está disponível — a conta fecha numa nota só, no F12/Fechar.")}
          onDeixarParteEmAberto={pagamentoParcialDisponivel ? guardarParcelasEmAberto : () => { definirJanela(null); notify("error", "O banco ainda não guarda pagamento parcial (migration 324)."); }}
          onFechar={fecharModal}
        />
      )}
      {janelaAtual === "observacoes" && contaAtual && (
        <ModalObservacoes
          mesa={contaAtual.mesa}
          obsItens={obsItens}
          valorInicial={lerObsInterna(lojaInfo?.id, refObsConta(contaAtual))}
          onSalvar={(texto) => {
            salvarObsInterna(lojaInfo?.id, refObsConta(contaAtual), texto);
            notify("success", "Observação interna salva.");
            definirJanela(null);
          }}
          onFechar={fecharModal}
        />
      )}

      <PdvPaletaFuncoes
        aberta={paletaVisivel}
        atalho={teclaDaPaleta}
        funcoes={funcoesPdv}
        onAtalhoChange={(tecla) => { if (salvarAtalhoFuncoes(tecla)) { definirTeclaDaPaleta(tecla); notify("success", `Atalho da paleta: tecla "${tecla.toUpperCase()}".`); } }}
        onBloqueada={(txt) => notify("error", txt)}
        onExecutar={(f) => { definirPaletaVisivel(false); f.executar(); }}
        onFechar={() => definirPaletaVisivel(false)}
      />
      {ajusteAberto === "desconto" && (
        <PdvDesconto
          acrescimo={acrescimoDaConta}
          cupom={cupomDaConta}
          descontoAtual={descontoDaConta}
          itens={itensDaConta}
          limite={parametrosCaixa.desconto}
          mesa={contaAtual?.mesa || "Balcão"}
          motivoAtual={motivoAjusteSel}
          pedidoRef={rotuloPedidosDaConta(pedidosDaConta)}
          subtotal={subtotalDaConta}
          taxaValor={valorTaxaServico}
          totalAntes={valorACobrar}
          onAplicar={(v, motivo) => { aplicarAjusteConfirmado("desconto", v, motivo); definirAjusteAberto(null); }}
          onFechar={() => definirAjusteAberto(null)}
          onPedirAutorizacaoSupervisor={(valor, motivo) => pedirAutorizacaoSupervisor({ tipo: "ajuste", valor, motivo })}
          onRemover={() => { patchAjuste({ desconto: 0 }); definirAjusteAberto(null); }}
        />
      )}
      {ajusteAberto === "acrescimo" && (
        <PdvAcrescimo
          acrescimoAtual={acrescimoDaConta}
          cupom={cupomDaConta}
          descontoManual={descontoDaConta}
          itens={itensDaConta}
          limite={parametrosCaixa.acrescimo}
          mesa={contaAtual?.mesa || "Balcão"}
          motivoAtual={motivoAjusteSel}
          pedidoRef={rotuloPedidosDaConta(pedidosDaConta)}
          pessoas={contaAtual?.pessoas || 0}
          subtotal={subtotalDaConta}
          taxaValor={valorTaxaServico}
          totalAntes={valorACobrar}
          onAplicar={(v, motivo) => { aplicarAjusteConfirmado("acrescimo", v, motivo); definirAjusteAberto(null); }}
          onFechar={() => definirAjusteAberto(null)}
          onPedirAutorizacaoSupervisor={(valor, motivo) => pedirAutorizacaoSupervisor({ tipo: "ajuste", valor, motivo })}
          onRemover={() => { patchAjuste({ acrescimo: 0 }); definirAjusteAberto(null); }}
        />
      )}
      {ajusteAberto === "cupom" && (
        <PdvCupom
          cupomAtual={cupomDaConta}
          mesa={contaAtual?.mesa || "Balcão"}
          pedidoRef={rotuloPedidosDaConta(pedidosDaConta)}
          processando={cupomProcessando}
          statusUi={cupomStatusUi}
          totalSemCupom={totalDaConta}
          onAplicar={(v) => aplicarCupom(v, () => definirAjusteAberto(null))}
          onFechar={() => definirAjusteAberto(null)}
          onRemover={() => { removerCupom(); definirAjusteAberto(null); }}
          onValidar={prevalidarCupomDigitado}
        />
      )}
      {sangriaModal && (
        <PdvSangria
          caixaNumero={numeroCaixaTela}
          dinheiroNaGaveta={resumoCaixaSangria.esperadoEmDinheiro}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          operadorNome={nomeOperadorTela}
          sangriasHojeQtd={sangriasHojeMovs.length}
          sangriasHojeTotal={resumoCaixaSangria.sangrias}
          sangriasHojeUltimaHora={sangriasHojeUltimaHora}
          onConfirmar={(valor, motivo, observacao) => pedirAutorizacaoSupervisor({ tipo: "sangria", valor, motivo, observacao })}
          onFechar={() => setSangriaModal(false)}
        />
      )}
      {fechamentoModal && (
        <PdvFechamentoCaixa
          abertoEmISO={caixaAberto?.abertoEmISO}
          caixaNumero={numeroCaixaTela}
          formasPagamento={formasAtivas}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          operadorNome={nomeOperadorTela}
          pendencias={pendenciasFechamento}
          processando={autorizacaoProcessando}
          onEncerrar={(informados, cedulasDinheiro) => pedirAutorizacaoSupervisor({ tipo: "fecharCaixa", informados, cedulasDinheiro })}
          onFechar={() => setFechamentoModal(false)}
        />
      )}
      {fitaFechamentoModal && (
        <PdvFitaFechamentoCaixa
          meta={fitaFechamentoModal.meta}
          relatorio={fitaFechamentoModal.relatorio}
          onFechar={() => setFitaFechamentoModal(null)}
          onImprimir={confirmarImpressaoFitaFechamento}
        />
      )}
      {autorizacaoPendente && (
        <PdvSenhaSupervisor
          descricao={descricaoDaAutorizacao(autorizacaoPendente)}
          erro={autorizacaoErro}
          processando={autorizacaoProcessando}
          titulo="Autorização do supervisor"
          onConfirmar={confirmarAutorizacaoSupervisor}
          onFechar={() => { setAutorizacaoPendente(null); setAutorizacaoErro(""); }}
        />
      )}

      {vendaConcluida && (
        <PdvVendaConcluida
          aoImprimir={(modelo) => imprimirComprovanteAuto(vendaConcluida, modelo)}
          aoImprimirNota={imprimirNotaFiscal}
          aoVoltar={() => setSucesso(null)}
          notaJaNaJanela={notaJaMostradaNoModal}
          venda={vendaConcluida}
        />
      )}

      {janelaAtual === "parcial" && contaAtual && (
        <PdvPagamentoParcial
          demonstrativo={demonstrativoAtual}
          formasPagamento={formasDoCaixa}
          restante={Math.round(restanteDaConta * 100) / 100}
          subtotal={subtotalDaConta}
          titulo={contaAtual.mesa || contaAtual.comandas?.[0] || ""}
          total={valorACobrar}
          totalSemEntrega={Math.max(0, valorACobrar - taxaEntregaDaConta)}
          onConfirmar={confirmarPagamentoParcial}
          onFechar={fecharModal}
        />
      )}

      {preContaPreview && (
        <PdvPreContaModal
          corpoHtml={preContaPreview.corpoHtml}
          titulo={preContaPreview.titulo}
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
          onFechar={() => setEmissaoFiscalModal(null)}
          onSalvar={salvarNotaFiscal}
          onVisualizar={visualizarNotaFiscal}
        />
      )}
    </div>
  );
}
