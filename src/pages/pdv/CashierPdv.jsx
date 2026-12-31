// Pacotes externos
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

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
  lerAtalhosCtrlPersonalizados,
  lerAtalhosPersonalizadosPdv,
  lerAtalhosNotaPersonalizados,
  mapaAtalhosNotaAtual,
  teclaDaAcao,
} from "../../lib/pdvAtalhosLayout";
import {
  resumoDoCaixa,
  resumoPorFinalizadora,
} from "../../lib/caixaResumo";
import { fimDoPeriodoCaixa, montarRelatorioFechamento, notasDoCaixa, registrosDaSessaoDoCaixa } from "../../lib/relatorioFechamentoCaixa";
import { autorizarAjuste, verificarPinSupervisor } from "../../lib/supervisorPdv";
import { useAtualizacaoCaixa } from "../../lib/useAtualizacaoCaixa";
import { AvisoVersaoNovaCaixa } from "../../components/AvisoVersaoNova";
import {
  criarClienteConvenio,
  vincularClienteConvenio,
  empresaConvenioBloqueada,
} from "../../lib/supabase";
import { composicaoDaConta } from "../../lib/fiscal/vendaFiscal";
import {
  PREVIA_FISCAL_PDV_ATIVA,
  seloFiscalDaConta,
} from "../../lib/fiscal/seloFiscal";
import {
  ambienteNfceDaLoja,
  ambienteNfeDaLoja,
  dadosDaNotaNoCaixa,
  EMISSAO_FISCAL_PDV_ATIVA,
  emitirNotaDaVenda,
  motivoSemNota,
  NOTA_VAZIA,
  postarApiFiscal,
  upsertPasso,
} from "../../lib/fiscal/emissaoPdv";
import { registrarVendaCaixa } from "../../lib/fiscal/vendaCaixa";
import { normalizarEntregaNfce } from "../../lib/fiscal/entregaNfce";
import { enderecoEmLinha } from "../../lib/enderecoEntrega";
import { useEnderecoDoPedido } from "../../hooks/useEnderecoDoPedido";
import {
  buscarConfigFiscalVenda,
  buscarEmitenteFiscal,
  buscarLojaFiscalRegrasFrescas,
  buscarVinculosFiscaisDosProdutos,
  configVendaParaSelo,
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
  abrirJanelaDeImpressao,
  fecharJanelasDeImpressao,
  imprimirNotaFiscal as imprimirDanfe,
} from "../../lib/fiscal/imprimirNota";
import { abrirGavetaViaAcbr } from "../../lib/fiscal/acbrEscPos";
import {
  emCentavos,
  limiteEmReais,
} from "../../lib/parametrosCaixa";
import { useParametrosCaixa } from "../../hooks/useParametrosCaixa";
import { useExigirPinSupervisor } from "../../hooks/useExigirPinSupervisor";
import { useModoComprovante } from "../../hooks/useModoComprovante";
import { MODO_DIRETA } from "../../lib/comprovanteImpressaoParametro";
import { useAtendimentoCaixa } from "../../hooks/useAtendimentoCaixa";
import { ATENDIMENTO_COMANDA, ATENDIMENTO_COMPLETO, ATENDIMENTO_MESA, comandaDaMesa, ehComandaDaMesa } from "../../lib/atendimentoCaixa";
import { despachoDaConta } from "../../lib/entregadoresApi";
import { numeroPedido } from "../../lib/numeroPedido";

// Módulos do PDV
import PdvTopoCaixa from "./PdvTopoCaixa";
import PdvBarraAcoes from "./PdvBarraAcoes.jsx";
import PdvTurnoFinanceiro from "./PdvTurnoFinanceiro.jsx";
import PdvAvisoVendaSemNota from "./PdvAvisoVendaSemNota.jsx";
import PdvJanelasDeAjuste from "./PdvJanelasDeAjuste.jsx";
import PdvTelaRecebimento from "./PdvTelaRecebimento.jsx";
import PdvListaUnica from "./PdvListaUnica";
import PdvMapaDeMesas from "./PdvMapaDeMesas.jsx";
import PdvEntradaComanda from "./PdvEntradaComanda.jsx";
import PdvStatsBar from "./PdvStatsBar.jsx";
import PdvMobileNav from "./PdvMobileNav.jsx";
import PdvVendaConcluida from "./PdvVendaConcluida";
import {
  itensComObservacao,
  itensComQuantidade,
  lerObsInterna,
  quantidadeManualEmItemPesado,
  refObsConta,
  retiradaAtingeParteJaPaga,
  totalEmKg,
} from "./pdvCaixaApoio";
import PdvMesaDetail from "./PdvMesaDetail.jsx";
import PdvVendaCentro from "./PdvVendaCentro";
import PdvPesarPrato from "./PdvPesarPrato";
import PdvCancelarConta from "./PdvCancelarConta";
import PdvCancelarNfce from "./PdvCancelarNfce";
import PdvVendaResumo from "./PdvVendaResumo";
import PdvPreContaModal from "./PdvPreContaModal";
import PdvRecuperarCupom from "./PdvRecuperarCupom";
import { guardarCupomRecente, listarCuponsRecentes } from "./pdvCuponsRecentes";
import PdvPagamentoParcial from "./PdvPagamentoParcial";
import PdvPaletaFuncoes from "./PdvPaletaFuncoes.jsx";
import {
  catalogoFuncoes,
  lerAtalhoFuncoes,
  salvarAtalhoFuncoes,
} from "./pdvFuncoes";
import PdvJanelasDaConta from "./PdvJanelasDaConta";
import { acoesDeRodada, contaAceitaCozinha } from "./pdvRodadaNaConta";
import { clientesComSaldoDePontos, formasComFormaPontos } from "./pdvPontosCaixa";
import { pagamentoDaBaixaFoiGravado } from "./pdvRetornoDaBaixa";
import { montarAcoesDoCaixa } from "./pdvAcoesDoCaixa";
import { cliqueNoAtalhoDoRodape, tratarTeclaDoCaixa } from "./pdvTecladoDoCaixa";
import PdvRodapeAtalhos from "./PdvRodapeAtalhos";
import PdvSangria from "./PdvSangria";
import PdvFechamentoCaixa from "./PdvFechamentoCaixa";
import { controlaFinanceiroCaixa, semControleDeCaixa, operadorPorCodigo } from "../../lib/caixaControle.js";
import PdvFitaFechamentoCaixa from "./PdvFitaFechamentoCaixa";
import PdvConfiguracoes from "./PdvConfiguracoes";
import {
  filtroDaAbaInicial,
  lerConfigPdv,
  salvarConfigPdv,
} from "./pdvConfigEstabelecimento";
import PdvSenhaSupervisor from "./PdvSenhaSupervisor";
import PdvFaixaTurno from "./PdvFaixaTurno.jsx";
import PdvConsultaPreco from "./PdvConsultaPreco.jsx";
import { situacaoComanda } from "../../lib/comandaCadastro.js";
import { validarMesaCadastrada } from "./pdvValidacaoVenda.js";
import { categoriaDaConta, chaveConta, ehMesaBalcao, ehPedidoExterno, formaPermiteTroco, formatCurrency, numeroMesaDe, produtoPorPeso, resumoCozinha, rotuloMesa, rotuloPedidosDaConta } from "./pdvHelpers.js";
import {
  escolherConta,
  SEM_CONTA_EM_FOCO,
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
  avisoDeLimiteDoConvenio,
  avisoDoConvenio,
  recusaDoConvenio,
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
} from "./pdvPainelCaixa";
import { limiteDoConvenio, passaDoLimite } from "../../lib/convenioControle";
import { useTitulosAbertosDoConvenio } from "../../lib/useTitulosAbertosDoConvenio";
import { hojeISO } from "../../lib/periodos.js";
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
import { abrirCupomTermico, htmlPreConta, htmlPreContaPorParte, imprimirComprovanteConvenio, imprimirComprovanteSangria, imprimirRelatorioFechamento } from "./pdvCuponsTermicos.js";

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
/** Cronômetro da emissão: devolve os ms passados desde que foi criado. */
const iniciarCronometro = () => { const inicio = Date.now(); return () => Date.now() - inicio; };

// Código curto do pagamento (últimos 8 dígitos do relógio). Depende de Date.now,
// por isso só é chamado quando o operador fecha a venda, nunca durante o render.
const novoCodigoDePagamento = () => `PAG-${Date.now().toString().slice(-8)}`;

// Avisos repetidos mais de uma vez nesta tela.
const CLASSE_RAIZ_PDV = "pdv-tema pdv-toque fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--pp-surface)]";
const CLASSE_AREA_PRINCIPAL_PDV = "flex min-h-0 flex-1 flex-col md:flex-row";
const AVISO_PRE_CONTA_SEM_PRODUTOS = "Selecione uma conta com produtos para imprimir a pré-conta.";
const AVISO_POPUP_PRE_CONTA = "Permita pop-ups para imprimir a pré-conta na impressora de cupom.";
const AVISO_EDICAO_BLOQUEADA = "Comprovante emitido — alteração dos itens atuais bloqueada. Inclua novos produtos pela comanda do cliente.";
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
    case "suprimento":
      return "Suprimento de caixa exige o PIN de um supervisor.";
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
// Caixa (PDV) do Pedido Prime. Reúne pedidos, mesas, formas de pagamento e clientes da
// loja no layout do mockup e fecha cada venda por `baixarComandas`.
function CashierPdv({
  // ── Navegação ──
  onVoltarPainelAdmin,
  onSair,
  // O aviso de nota com problema (AvisoFiscalPdv) leva direto a Fiscal › Notas Emitidas por aqui.
  onAbrirNotasFiscais = null,
  // F12 e barra superior: com `fecharCaixa`, a conferência cega (PdvFechamentoCaixa) abre sem sair
  // do PDV. `onAbrirFecharCaixa` é a alternativa (por exemplo, quando ainda não há caixa aberto)
  // e também passa a ser o destino do "F12" do rodapé quando `fecharCaixa` não vem.
  fecharCaixa = null,
  onAbrirFecharCaixa = null,
  // Janela do App por cima do PDV (abertura do caixa): os atalhos da venda ficam parados.
  janelaExternaAberta = false,
  // ── Usuário e caixa ──
  registrarMovimentoCaixa = null,
  fetchMovimentosCaixa = null,
  operadorCaixaAtual = null,
  caixaAberto = null,
  // Vários caixas abertos na loja: { varios, curto, nome, trocar, abrirOutro }.
  caixaDoPc = null,
  // Controle financeiro do caixa por loja (migration 360): null = loja ainda não definiu (como antes).
  politicaCaixa = null,
  operadoresCaixa = [],
  pdvAtual = null,
  currentUser,
  // ── Dados da loja ──
  lojaInfo,
  formasPagamento = [],
  setores = [],
  categories = [],
  products = [],
  // Grupos de opções e opções do cadastro: lançar e editar item na conta com opções e adicionais.
  gruposOpcoes = [],
  opcoes = [],
  clientes = [],
  mesas = [],
  orders = [],
  impressoras = [],
  fidCaixa = null,
  blocoIfood,
  // Comandas cadastradas (tab_comandas): Nova venda e Pesagem por comanda checam a comanda lida contra esta lista.
  comandasRegistradas = [],
  // Migrations 258/267: razão social e CNPJ que saem no comprovante de convênio assinado.
  empresasConvenio = [],
  // Auditoria da loja (App.jsx, fetchAuditoria), usada só pelo Relatório de Fechamento (F12) para
  // refazer descontos, cupons, cancelamentos e reimpressões da sessão. Vêm apenas as últimas 500
  // entradas: em caixa muito movimentado as mais antigas podem faltar, e a falta nunca vira
  // número inventado.
  auditoria = [],
  // ── Fiscal (etapa 1c): emitente, regras e configuração da venda ──
  emitenteFiscal = null,
  ctxFiscal = SEM_CTX_FISCAL,
  configFiscalVenda = SEM_CONFIG_FISCAL,
  // ── Ações vindas do App ──
  baixarComandas = async () => {},
  criarPedidoCaixa = async () => null,
  editarItensPedido = async () => {},
  atualizarClientePedidos = async () => {},
  transferirMesaPedidos = async () => {},
  separarItensPedidos = async () => {},
  // Cancela a conta toda (App.jsx → app_pedido_atualizar_status); só roda depois do PIN do supervisor.
  cancelarContaCaixa = async () => ({ ok: false, erro: "Cancelar conta indisponível." }),
  supabase = null,
  conexaoOk = true,
  notify = () => {},
  auditar = () => {},
  validarCupom = async () => ({ ok: false, motivo: "Cupons indisponíveis." }),
}) {
  // ───────────────────────────────────────────────────────────────────────
  // ESTADO LOCAL DA TELA — cada bloco indica a seção da V3 que ele atende.
  // ───────────────────────────────────────────────────────────────────────
  // Taxa de serviço e limites vêm da empresa (migration 218); o servidor confere tudo de novo no fechamento.
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const pinSupervisorExigido = useExigirPinSupervisor(supabase, lojaInfo?.id ?? null);
  // Migration 360: "perguntar" (padrão) mostra a pergunta de imprimir; "direta" imprime o comprovante sem perguntar.
  const comprovanteDireto = useModoComprovante(supabase, lojaInfo?.id ?? null) === MODO_DIRETA;
  // Migration 417: "completo" (tela de sempre), "mesa" ou "comanda" (a conta só abre depois da escolha).
  const atendimento = useAtendimentoCaixa(supabase, lojaInfo?.id ?? null);
  const layoutDedicado = atendimento !== ATENDIMENTO_COMPLETO;
  // "Outras contas": volta à lista completa para atender balcão, delivery e o que não é mesa/comanda.
  const [verOutrasContas, setVerOutrasContas] = useState(false);
  // Mesa ou comanda já escolhida para a venda nova que vai ser montada.
  const [destinoFixo, setDestinoFixo] = useState(null);
  const soPorEscolha = layoutDedicado && !verOutrasContas;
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
  // Atalhos fixos (F2–F12 e Ctrl+letra) remapeados em Parâmetros → Financeiro → "Atalhos do Caixa"
  // (ver src/lib/pdvAtalhosLayout.js).
  const [atalhosPdvPersonalizados] = useState(() => lerAtalhosPersonalizadosPdv(lojaInfo?.id));
  const [atalhosCtrlPersonalizados] = useState(() => lerAtalhosCtrlPersonalizados(lojaInfo?.id));
  const [atalhosNotaPersonalizados] = useState(() => lerAtalhosNotaPersonalizados(lojaInfo?.id));
  const teclaConcluir = teclaDaAcao("pagar", atalhosPdvPersonalizados);
  const atalhosNota = mapaAtalhosNotaAtual(atalhosNotaPersonalizados, teclaConcluir);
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
  const [itemEditando, definirItemEditando] = useState(null); // { orderId, index, produto, inicial } | null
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
  const suprimentosHojeMovs = useMemo(() => movimentosCaixa.filter((m) => m.tipo === "suprimento"), [movimentosCaixa]);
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
    () => (soPorEscolha && !contasAbertas.some((c) => c.key === chaveSelecionada)
      ? null // no layout por mesa/comanda nenhuma conta abre sozinha
      : escolherConta({ escolhida: chaveSelecionada, contas: contasAbertas, mesaLivreEmFoco: !!mesaLivreEmFoco, pagandoVarios: pagarVariosAtivo })),
    [chaveSelecionada, contasAbertas, mesaLivreEmFoco, pagarVariosAtivo, soPorEscolha],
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
  // Na venda balcão a taxa não existe: some a linha e o botão, em vez de mostrar "removida".
  const taxaPctDaConta = /^balc[aã]o$/i.test(String(contaAtual?.mesa ?? "").trim()) ? 0 : taxaPct;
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

  /** Sangria ou suprimento (F11): grava o movimento, imprime o comprovante em 2 vias e atualiza o resumo do caixa. */
  async function confirmarMovimentoDoCaixa(tipo, valor, motivo, observacao, autorizadoPor, pin) {
    if (!registrarMovimentoCaixa) return;
    const dinheiroAntes = resumoCaixaSangria.esperadoEmDinheiro;
    const descricao = [motivo, observacao].filter(Boolean).join(" — ");
    // O PIN vai junto: o servidor confere de novo antes de gravar a sangria ou o suprimento (migrations 380/403).
    const ok = await registrarMovimentoCaixa(tipo, valor, descricao, pin);
    if (!ok) return;
    if (fetchMovimentosCaixa && caixaAberto?.id) {
      fetchMovimentosCaixa(caixaAberto.id).then((movimentos) => setMovimentosCaixa(movimentos || [])).catch(() => {});
    }
    imprimirComprovanteSangria({
      tipo,
      lojaInfo,
      caixaNumero: numeroDoCaixa(caixaAberto),
      operadorNome: nomeOperadorTela,
      autorizadoPorNome: autorizadoPor?.nome || "",
      valor,
      motivo,
      observacao,
      dinheiroAntes,
      dinheiroDepois: dinheiroAposSangria(dinheiroAntes, tipo === "suprimento" ? -valor : valor),
      mostraGaveta: ehAdministrador(currentUser),
    });
    setSangriaModal(false);
  }

  // Sem a janela de PIN (parâmetro desmarcado) o erro precisa aparecer como aviso.
  function erroDaAutorizacao(semJanela, texto) { if (semJanela) notify("error", texto); else setAutorizacaoErro(texto); }

  // Uma ação do caixa por vez (sangria, fechamento, cancelamento): o segundo clique com a rede lenta não grava de novo.
  const autorizandoRef = useRef(false);
  /** Verifica o PIN digitado e, se válido, segue com a ação que estava pendente (desconto/acréscimo acima do limite, ou cancelar item). */
  async function confirmarAutorizacaoSupervisor(pin, pendenciaDireta = null) {
    const pend = pendenciaDireta || autorizacaoPendente;
    if (!pend || autorizandoRef.current) return;
    autorizandoRef.current = true;
    setAutorizacaoProcessando(true);
    setAutorizacaoErro("");
    try {
      // Parâmetro "Exigir PIN de supervisor" desmarcado (357): quem está logado responde pela ação.
      const r = pendenciaDireta
        ? { ok: true, usuario: { id: null, nome: currentUser?.name || "operador" } }
        : await verificarPinSupervisor(supabase, { lojaId: lojaInfo?.id ?? null, pin });
      if (!r.ok) {
        setAutorizacaoErro(r.motivo || "PIN incorreto.");
        return;
      }
      // Cancelar conta (todos os pedidos da comanda/mesa), com o supervisor que autorizou no motivo.
      if (pend.tipo === "cancelarConta") {
        const { pedidoIds, motivo, titulo } = pend;
        // O PIN vai junto: o servidor confere de novo e cancela com a autoridade do supervisor (migration 304).
        const rc = await cancelarContaCaixa(pedidoIds, motivo, { pin, autorizadoPor: r.usuario?.nome || "supervisor", semPin: !pinSupervisorExigido });
        if (!rc?.ok) { erroDaAutorizacao(pendenciaDireta, rc?.erro || "Não foi possível cancelar a conta."); return; }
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
      if (pend.tipo === "ajuste") {
        const autorizacao = await autorizarAjuste(supabase, { pedidoIds: contaAtual?.pedidosIds || [], tipo: ajusteAberto, valor: pend.valor, motivo: pend.motivo, pin });
        if (!autorizacao.ok) { erroDaAutorizacao(pendenciaDireta, autorizacao.motivo); return; }
        // Banco sem a 395 não libera acima do limite: segue como antes, sem prometer o que será recusado.
        if (!autorizacao.ausente) patchAjuste({ autorizado: { ...ajusteDaConta.autorizado, [ajusteAberto]: pend.valor } });
        aplicarAjusteConfirmado(ajusteAberto, pend.valor, pend.motivo, r.usuario);
        definirAjusteAberto(null);
      } else if (pend.tipo === "excluirItem") {
        await confirmarExclusaoItem(r.usuario);
      } else if (pend.tipo === "estornoPagamento") {
        const re = await removerPagamentoParcial(pend.pagamentoId, r.usuario, pin);
        if (!re.ok) { erroDaAutorizacao(pendenciaDireta, re.erro); return; }
      } else if (pend.tipo === "sangria" || pend.tipo === "suprimento") {
        await confirmarMovimentoDoCaixa(pend.tipo, pend.valor, pend.motivo, pend.observacao, r.usuario, pin);
      } else if (pend.tipo === "fecharCaixa") {
        await confirmarFechamentoCego(pend.informados, pend.cedulasDinheiro, r.usuario, pend.credenciais, pin);
      }
      setAutorizacaoPendente(null);
    } finally {
      autorizandoRef.current = false;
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
  // A janela de divisão escolhe a forma por conta própria: com ela aberta e convênio cadastrado,
  // o bloqueio e o limite são consultados mesmo que a forma da tela de baixo seja outra.
  const consultarConvenio = formaEscolhida?.tipo === "convenio" || (janelaAtual === "dividir" && formasConvenioNomes.size > 0);
  const avisoConvenioPdv = avisoDoConvenio({ forma: formaEscolhida, telefone: telefoneConta, clientes });
  // Convênio exige cliente vinculado (pedido de 04/12/2026): este aviso trava o "Registrar"
  // (confirmarDesabilitado) e oferece o botão que abre o cadastro/vínculo na hora.
  // Lote vencido da empresa (371): consultado ao escolher Convênio, para avisar antes de fechar.
  const empresaDaContaId = consultarConvenio && telefoneConta
    ? clientes.find((c) => String(c.telefone || "").replace(/\D/g, "") === telefoneConta)?.empresaConvenioId ?? null : null;
  const [empresaBloqueadaId, setEmpresaBloqueadaId] = useState(null);
  useEffect(() => {
    let vivo = true;
    if (!empresaDaContaId) return undefined;
    empresaConvenioBloqueada(empresaDaContaId)
      .then((b) => { if (vivo) setEmpresaBloqueadaId(b ? empresaDaContaId : null); }).catch(() => {});
    return () => { vivo = false; };
  }, [empresaDaContaId]);
  const recusaConvenioPdv = recusaDoConvenio({
    forma: formaEscolhida, telefone: telefoneConta, clientes, empresas: empresasConvenio, hoje: hojeISO(),
    empresaBloqueada: !!empresaDaContaId && empresaBloqueadaId === empresaDaContaId,
  });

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
  // Limite do convênio: avisa já na escolha da forma, com a mesma conta que o banco faz ao fechar.
  const clienteDoConvenio = consultarConvenio && telefoneConta
    ? clientes.find((c) => String(c.telefone || "").replace(/\D/g, "") === telefoneConta) : null;
  const titulosDoConvenio = useTitulosAbertosDoConvenio(clienteDoConvenio?.empresaConvenioId ?? null, contaAtual?.key);
  const limiteConvenio = limiteDoConvenio({
    cliente: clienteDoConvenio,
    empresa: empresasConvenio.find((e) => e.id === clienteDoConvenio?.empresaConvenioId),
    titulos: titulosDoConvenio,
    jaNaConta: pagamentosDaConta.filter((p) => formasConvenioNomes.has(nomeNormalizadoDaForma(p.forma))).reduce((t, p) => t + (Number(p.valor) || 0), 0),
  });
  // Mesmas travas do recebimento, para a forma escolhida na divisão: devolve o motivo ou null.
  const recusarNaDivisao = (forma, valor) => {
    if (forma?.tipo !== "convenio") return null;
    const motivo = avisoDoConvenio({ forma, telefone: telefoneConta, clientes }) || recusaDoConvenio({
      forma, telefone: telefoneConta, clientes, empresas: empresasConvenio, hoje: hojeISO(),
      empresaBloqueada: !!empresaDaContaId && empresaBloqueadaId === empresaDaContaId,
    });
    if (motivo) return motivo;
    return passaDoLimite(limiteConvenio, valor)
      ? `Valor passa do limite no convênio. Disponível: ${formatCurrency(limiteConvenio.disponivel)}.` : null;
  };
  const mensagemClientePdv = mensagemClienteDoCaixa({
    recusaConvenio: recusaConvenioPdv, avisoConvenio: avisoConvenioPdv,
    avisoLimite: avisoDeLimiteDoConvenio({ limite: limiteConvenio, restante: restanteDaConta }),
    avisoCliente, conta: contaAtual, clienteIdentificado,
  });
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
  // NFC-e de entrega a domicílio: exige que a loja tenha ligado em Parâmetros › Emissão (migration 206).
  const entregaNaLoja = lojaEmiteNfce && normalizarEntregaNfce(configFiscalVenda?.entregaNfce).ativo;
  // Impressoras marcadas em Setor Impressoras (migration 241, aceita mais de uma por finalidade).
  // Venda Balcão não fala com a SEFAZ: imprime sozinha, uma cópia por impressora marcada, ao fechar a conta.
  const {
    vendaBalcao: impressorasVendaBalcao, comprovante: impressorasComprovante, nfce: impressorasNfce, nfe: impressorasNfe,
  } = impressorasAutomaticas(impressoras);
  // Comprovante de pagamento (mesa/comanda), pelo botão ou pelas teclas P e C da tela "Pagamento
  // concluído", passa pelo QZ Tray quando há impressora marcada; sem isso abre a janela com o
  // diálogo do sistema. NFC-e/NF-e nunca abrem janela sozinhas: o modal de emissão pergunta se o
  // operador quer visualizar. Com impressora "imprime sozinho" com Destino em Setor Impressoras, a
  // nota sai direto nela pelo QZ Tray (uma cópia por impressora) assim que a SEFAZ autoriza.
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
  const formasComPontos = useMemo(
    () => formasComFormaPontos(formasDoCaixa, { fidelidadeLigada, telefone: telefoneConta, saldoEmReais: pontosDisponiveisReais }),
    [formasDoCaixa, fidelidadeLigada, telefoneConta, pontosDisponiveisReais],
  );

  // Base consultada na identificação do cliente: cadastro da loja + saldo de pontos.
  const clientesComPontos = useMemo(() => clientesComSaldoDePontos(clientes, fidCaixa?.saldoPorTelefone), [clientes, fidCaixa]);

  const formaEhPontos = !!formaEscolhida?.pontos;
  // Pontos a ganhar: calculados sobre o total pago (sem a parte paga em pontos), a mesma conta do crédito.
  const pontosGanhar = pontosAGanhar({
    ativa: fidelidadeLigada, telefone: telefoneConta, valorPorPonto, conta: contaAtual, recebido: totalRecebido, totalCobrar: valorACobrar, taxaEntrega: taxaEntregaDaConta,
    pontosUsados: pontosJaUsados, taxaServico: SERVICE_FEE,
  });

  // Só fecha com o total coberto pelas parcelas já registradas (tolerância de 1 milésimo).
  const totalCobertoPelasParcelas = totalRecebido + 0.001 >= valorACobrar;
  const podeFechar = !!contaAtual && formasAtivas.length > 0 && valorACobrar > 0 && totalCobertoPelasParcelas;

  const edicaoBloqueada = !!daConta(bloqueioProdutos, contaAtual, false);
  // Produto por peso escolhido em "Adicionar item" ou "+ Comanda", aguardando a pesagem: { produto, comanda, destino }.
  const [pesagemPendente, setPesagemPendente] = useState(null);
  // Loja de comida por quilo (algum produto "Vendido por peso"): é o que mostra o "Pesar prato".
  const temProdutoPorPeso = useMemo(() => (products || []).some((p) => p.active !== false && produtoPorPeso(p)), [products]);
  // "Lançar em" da pesagem: mesa/balcão + código da comanda (o operador confere com o cartão).
  const comandasDaConta = (contaAtual?.comandas || []).filter((c) => c && c !== contaAtual?.mesa && !ehComandaDaMesa(c));
  const tituloContaPesagem = [contaAtual?.mesa || "Conta", comandasDaConta.length ? `comanda ${comandasDaConta.join(", ")}` : ""].filter(Boolean).join(" · ");

  // Controle por comanda: a conta sem mesa se chama pela comanda, não "Balcão".
  const nomePelaComanda = atendimento === ATENDIMENTO_COMANDA && !contaAtual?.multiPagamento && ehMesaBalcao(contaAtual?.mesa) && comandasDaConta.length
    ? `Comanda ${comandasDaConta.join(", ")}` : "";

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
  const numeroCaixaTela = caixaDoPc?.varios && caixaAberto ? caixaDoPc.curto : numeroDoCaixaParaExibir(caixaAberto);
  const nomeOperadorTela = operadorCaixaAtual?.nome || currentUser?.name || "";

  const pagosHoje = useMemo(() => pedidosPagosNoDia(orders), [orders]);
  const { faturamento: faturamentoDia, ticketMedio } = resumoDoDia(pagosHoje, taxaPct);
  // Contagens do painel de turno: mesas livres/ocupadas e situação dos pagamentos.
  const resumoDaCozinha = useMemo(() => resumoCozinha(orders), [orders]);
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
  const chaveDaContaAtual = contaAtual?.key;
  const mesasParaJuntar = useMemo(
    () => mesasQuePodemJuntar(contasAbertas, chaveDaContaAtual, pagamentosPorConta),
    [contasAbertas, chaveDaContaAtual, pagamentosPorConta],
  );

  /** Configurações do PDV (seção 10 da V3) — salva e aplica na hora. */
  function salvarConfigPdvNoAparelho(patch) {
    const novo = salvarConfigPdv(lojaInfo?.id, patch);
    setConfigPdv(novo);
    if (patch.abaInicial) refListaUnica.current?.irParaFiltro(filtroDaAbaInicial(novo.abaInicial));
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
  const { sairDeVarios, selecionarConta, selecionarMesaLivre, selecionarDelivery, toggleDeliveryMulti, executarBusca } = acoesDeSelecao({
    contasAbertas, contaSelSimples: contaDaListaSimples, orders, mesas: mesasFiltradas, busca: termoBusca, selecionadaKey: chaveSelecionada, deliveryMultiAtivo: pagarVariosAtivo, deliveryIdsEfetivos,
    setFormaSelecionada, setAvisoCliente, setCupomStatusUi, setSelecionadaKey: definirChaveSelecionada, setMesaLivreSel: definirMesaLivreEmFoco, setBufferEntrada: definirValorDigitado,
    setModal: definirJanela, setPainelMobile: definirPainelCelular, setDeliveryMultiAtivo: definirPagarVariosAtivo, setDeliveryIdsSel: definirIdsParaPagarJuntos,
  });

  // Escolher a forma, digitar e lançar cada pagamento (pdvLancamento.js).
  const { selecionarForma, tecladoDefinir, lancarValorTotal, registrarPagamentoParcial } = acoesDeLancamento({
    conta: contaAtual, formaAtual: formaEscolhida, restante: restanteDaConta, digitado: valorDigitado, pontosDisponiveis: pontosDisponiveisReais,
    aceitaTroco: trocoLiberado, pontosPorReal, telefone: telefoneConta,
    setFormaSelecionada, setPainelMobile: definirPainelCelular, setBufferEntrada: definirValorDigitado, setPagamentosPorConta, notify, auditar,
    recusarValor: (valor) => (passaDoLimite(limiteConvenio, valor)
      ? `Valor passa do limite no convênio. Disponível: ${formatCurrency(limiteConvenio.disponivel)}.` : null),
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
    const acoes = {
      "sem-conta": () => notify("error", "Selecione uma conta para fechar."),
      pagar: () => {
        notify("error", `Ainda faltam ${formatCurrency(restanteDaConta)}. Escolha a forma de pagamento e registre o valor.`);
        setPasso(1);
      },
      avancar: () => setPasso(2),
    };
    const executar = acoes[proximaAcaoDoFechar({ conta: contaAtual, podeFechar, passo })] ?? confirmarEFinalizar;
    executar();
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

  /** Sai da conta/lançamento e volta a ver todas as mesas (mapa). O que já foi salvo continua na mesa. */
  function voltarAoMapaDeMesas() {
    setVerOutrasContas(false);
    definirChaveSelecionada(SEM_CONTA_EM_FOCO);
    definirMesaLivreEmFoco(null);
    definirIdsParaPagarJuntos([]);
    definirValorDigitado("");
    definirJanela(null);
    definirPainelCelular("salao");
    refListaUnica.current?.irParaFiltro?.("mesa");
  }

  /** Venda gravada: a tela esquece tudo o que era desta conta e passa a mostrar a mesa livre. */
  function esquecerContaFechada(contaKey, mesaFechada) {
    zerarCamposDoPagamento();
    limparEstadoDaConta(contaKey);
    definirChaveSelecionada(null);
    definirIdsParaPagarJuntos([]);
    setVerOutrasContas(false);
    focarMesaLivre(numeroMesaDe(mesaFechada));
  }

  function zerarCamposDoPagamento() {
    setCupomStatusUi({ status: "vazio" });
    setAvisoCliente(null);
    setFormaSelecionada(null);
    definirValorDigitado("");
    definirDadosDaNota(NOTA_VAZIA);
  }

  /** Depois de fechar uma conta de mesa, a mesa fica livre e em foco no salão. */
  function focarMesaLivre(numero) {
    if (!numero) return;
    const cadastro = mesasDoPainel.find((mesa) => mesa.numero === numero);
    const rotulo = rotuloMesa(numero);
    definirMesaLivreEmFoco(fichaDaMesa({
      key: rotulo, label: rotulo, numero, nome: cadastro?.nome || "",
      capacidade: cadastro?.capacidade || null, localizacao: cadastro?.localizacao || "",
    }));
  }

  /** Confere o que impede o fechamento (ajustes, CPF/CNPJ, NF-e). Devolve os dados da nota, ou null quando barrou e já avisou. */
  function conferirAntesDeFechar() {
    const impedimento = impedimentoDoFechamento({
      recebido: totalRecebido, totalCobrar: valorACobrar, desconto: descontoDaConta, limiteDesconto: limiteDescontoSel,
      acrescimo: acrescimoDaConta, limiteAcrescimo: limiteAcrescimoSel, motivo: motivoAjusteSel,
      autorizado: ajusteDaConta.autorizado,
    });
    if (impedimento) {
      notify("error", impedimento.erro);
      if (impedimento.abrirAjuste) definirAjusteAberto(impedimento.abrirAjuste);
      return null;
    }
    // E8: confere CPF/CNPJ (e a NF-e) antes de fechar; corrigir ou apagar o campo libera o fechamento.
    const emiteDocumento = lojaEmiteNfce || lojaEmiteNfe;
    const notaCx = emiteDocumento
      ? dadosDaNotaNoCaixa(dadosDaNota, { nfceDisponivel: lojaEmiteNfce, nfeDisponivel: lojaEmiteNfe, entregaDisponivel: entregaNaLoja, ufEmitente: emitenteFiscal?.uf })
      : { ok: true, modelo: 65, cpf: "", destinatario: null };
    if (!notaCx.ok) {
      notify("error", notaCx.erro);
      return null;
    }
    return notaCx;
  }

  /** Uma janela de impressão por impressora, abertas JÁ NO CLIQUE: depois de um "await" o navegador bloquearia o pop-up. */
  function abrirJanelasParaImpressoras(impressoras) {
    return impressoras.map(() => abrirJanelaDeImpressao());
  }

  /**
   * Trava o fechamento e abre, ainda no clique, as janelas dos cupons que saem sozinhos:
   * Venda Balcão e comprovante direto. A nota fiscal não abre janela sozinha. Uma janela só
   * passa a ser "em uso" quando o fluxo realmente imprime nela; as demais são fechadas sem
   * nunca terem sido escritas (ver encerrarSessaoDeFechamento).
   */
  function iniciarSessaoDeFechamento(conta, notaCx) {
    fechamentoEmCursoRef.current = true;
    definirVendaEmAndamento(true);
    const balcaoImprimeSozinho = notaCx.balcao === true && impressorasVendaBalcao.length > 0;
    const janelasBalcao = balcaoImprimeSozinho ? abrirJanelasParaImpressoras(impressorasVendaBalcao) : [];
    if (balcaoImprimeSozinho && !janelasBalcao.some(Boolean)) notify("error", "Permita pop-ups para o cupom da Venda Balcão imprimir sozinho. Use o botão Imprimir comprovante ao final.");
    // Comprovante direto (migration 362): fora da Venda Balcão com impressora própria, o comprovante sai sozinho
    // — janelas abertas já no clique, uma por impressora "Comprovante (mesa/comanda)" (ou uma só, com o diálogo do sistema).
    const comprovanteSozinho = comprovanteDireto && !balcaoImprimeSozinho;
    const destinosDoComprovante = comprovanteSozinho ? impressorasComprovante.map((i) => i.destino) : [];
    const janelasComprovante = comprovanteSozinho
      ? (destinosDoComprovante.length ? destinosDoComprovante.map(() => abrirJanelaDeImpressao()) : [abrirJanelaDeImpressao()])
      : [];
    if (comprovanteSozinho && !janelasComprovante.some(Boolean)) notify("error", "Permita pop-ups para o comprovante imprimir sozinho. Use o botão Imprimir comprovante ao final.");
    const impressorasAlvoNota = notaCx.balcao === true ? [] : (notaCx.modelo === 55 ? impressorasNfe : impressorasNfce);
    return {
      contaKey: conta.key, mesaFechada: conta.mesa,
      janelasBalcao, impressorasAlvoNota,
      janelasComprovante, destinosDoComprovante, comprovanteEmUso: false,
      balcaoEmUso: false,
    };
  }

  /** Fim do fechamento (deu certo ou não): nenhuma janela de cupom (balcão ou comprovante) fica em branco. */
  function encerrarSessaoDeFechamento(sessao) {
    if (!sessao.balcaoEmUso) fecharJanelasDeImpressao(sessao.janelasBalcao);
    if (!sessao.comprovanteEmUso) fecharJanelasDeImpressao(sessao.janelasComprovante);
    fechamentoEmCursoRef.current = false;
    definirVendaEmAndamento(false);
  }

  async function confirmarEFinalizar() {
    if (fechamentoEmCursoRef.current || !contaAtual) return;
    const notaCx = conferirAntesDeFechar();
    if (!notaCx) return;
    const sessao = iniciarSessaoDeFechamento(contaAtual, notaCx);
    // baixarComandas propaga a falha terminal do checkout (o Operation Registry esgotou o contrato);
    // sem tratar aqui o pagamento falharia em silêncio e o botão só reabilitaria, sem avisar o operador.
    return gravarVendaEEmitirNota(sessao, notaCx)
      .catch((err) => notify("error", "Não foi possível finalizar o pagamento: " + (err?.message || "tente novamente.")))
      .finally(() => encerrarSessaoDeFechamento(sessao));
  }

  /**
   * Convênio: além da NFC-e/NF-e normal da venda (que segue o fluxo em qualquer outra forma),
   * sempre saem as 2 vias do comprovante de convênio: a 1ª o cliente assina e a 2ª fica assinada
   * com o estabelecimento. É a regra de CentralDoCaixa.jsx (Operação Mobile).
   */
  function imprimirViasDoConvenio(mesaFechada) {
    const soDigitos = (valor) => String(valor || "").replace(/\D/g, "");
    const telefoneConta = soDigitos(contaAtual?.telefone);
    const clienteConvenio = telefoneConta ? clientes.find((c) => soDigitos(c.telefone) === telefoneConta) : null;
    const empresa = clienteConvenio?.empresaConvenioId != null ? empresasConvenio.find((e) => e.id === clienteConvenio.empresaConvenioId) : null;
    // Migration 282: a empresa conveniada pode desligar o comprovante. O padrão é imprimir:
    // sem a coluna, ou sem a empresa encontrada, imprime como sempre.
    if (empresa?.imprimirComprovante === false) return;
    const dadosDoComprovante = {
      lojaInfo, mesa: mesaFechada, cliente: contaAtual.cliente || "", itens: pedidosDaConta.flatMap((pedido) => pedido.items || []),
      subtotal: subtotalDaConta, total: valorACobrar, taxaServico: valorTaxaServico,
      documentoCliente: clienteConvenio?.documento || "",
      empresaRazaoSocial: empresa?.razaoSocial || "",
      empresaCnpj: empresa?.documentoTipo === "cpf" ? empresa?.cpf : empresa?.cnpj,
    };
    imprimirComprovanteConvenio(dadosDoComprovante);
  }

  /**
   * Baixa a conta e conduz tudo o que vem depois: cupom de convênio, venda guardada para a nota,
   * tela de sucesso, cupom do balcão e emissão da NFC-e/NF-e em segundo plano. Lança quando a
   * baixa falha de vez; baixa recusada deixa a conta e os recebimentos como estavam.
   */
  async function gravarVendaEEmitirNota(sessao, notaCx) {
    const { contaKey, mesaFechada, janelasBalcao } = sessao;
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
    recarregarMovimentosCaixa(); // o quadro "Caixa do turno" acompanha a venda recém-gravada
    // Baixa recusada: nada foi gravado, a conta e os recebimentos continuam na tela.
    if (baixa?.recusado) return;
    auditar("finalizar_pagamento", "comanda", null, auditoriaDaVenda({
      conta: contaAtual, info, valores, motivo: motivoAjusteSel, cupom: cupomDaConta, temEndereco: !!enderecoInformado,
    }));
    const codigoPagamento = novoCodigoDePagamento();
    // E8: NFC-e da venda em segundo plano — nunca trava nem desfaz a venda.
    // Venda que não foi gravada no banco (baixa com erro) não gera nota fiscal: a nota só sai de venda registrada.
    // O cadastro fiscal em memória pode estar velho (a emissão foi ligada depois de abrir o caixa): se ele diz que a loja
    // não emite, relê do banco na hora da venda antes de decidir. É a leitura do banco que vale.
    const ehNfe = notaCx.modelo === 55;
    const balcao = notaCx.balcao === true; // o caixa escolheu Venda Balcão: nada de nota agora
    const emissaoPossivel = !balcao && EMISSAO_FISCAL_PDV_ATIVA;
    const ambienteDe = (e) => (ehNfe ? ambienteNfeDaLoja(e) : ambienteNfceDaLoja(e));
    let emitenteVenda = emitenteFiscal;
    let configVenda = configFiscalVenda;
    if (emissaoPossivel && supabase && lojaInfo?.id != null && !ambienteDe(emitenteFiscal)) {
      try {
        const [e, c] = await Promise.all([buscarEmitenteFiscal(supabase, lojaInfo.id), buscarConfigFiscalVenda(supabase, lojaInfo.id)]);
        if (e) { emitenteVenda = e; configVenda = configVendaParaSelo(c); } // pagamentos mapeados depois de abrir o caixa também valem
      } catch { /* segue com o que tem */ }
    }
    // Produtos e regras fiscais frescos do banco antes de montar a nota (ver comentários em
    // produtosFrescosParaEmissao e ctxFiscalFrescoParaEmissao): evita recusar a venda por
    // "pendência fiscal" ou "Sem configuração fiscal" quando o cadastro já está correto no banco.
    const produtosVenda = emissaoPossivel ? await produtosFrescosParaEmissao() : products;
    const ctxFiscalVenda = emissaoPossivel ? await ctxFiscalFrescoParaEmissao() : ctxFiscal;
    // Há nota sempre que o PAGAMENTO foi gravado (os pedidos já constam como pagos): uma falha só
    // no estoque, no histórico ou no caixa não pode impedir a NFC-e. Com o pagamento recusado
    // (sem retorno) ou não gravado não há nota, e nenhum número é reservado.
    const vendaGravada = pagamentoDaBaixaFoiGravado(baixa);
    if (vendaGravada && detalhes.some((detalhe) => formasConvenioNomes.has(nomeNormalizadoDaForma(detalhe.forma)))) {
      imprimirViasDoConvenio(mesaFechada);
    }
    const emiteNota = vendaGravada && emissaoPossivel && !!supabase && !!ambienteDe(emitenteVenda);
    // Emissão ligada no sistema mas esta venda não gerou nota: diz o motivo (antes ficava só o recibo antigo, em silêncio).
    const motivoSem = !emiteNota && vendaGravada && emissaoPossivel && !!supabase ? motivoSemNota(emitenteVenda, { nfe: ehNfe }) : null;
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
    const notaDaTela = emiteNota ? { estado: "emitindo", titulo: "Emitindo nota fiscal…" }
      : balcao && vendaGravada ? { estado: "balcao", titulo: "Venda Balcão: sem nota fiscal", detalhe: "Para emitir depois, abra Fiscal › Venda Balcão." }
      : motivoSem ? { estado: "desligada", titulo: "Nota fiscal não emitida", detalhe: motivoSem } : null;
    const dadosSucesso = dadosDaVendaConcluida({
      conta: contaAtual, pedidos: pedidosDaConta, info, valores, pontosGanhos: pontosGanhar, codigo: codigoPagamento, baixa,
      notaFiscal: notaDaTela,
      // No comprovante de entrega vale o endereço conferido na nota; sem ele, o do pedido.
      endereco: enderecoEmLinha(notaCx.entrega ? notaCx.destinatario?.ender : enderecoInformado),
    });
    setSucesso(dadosSucesso);
    // Guarda o cupom no aparelho para "Recuperar cupom" (Alt+R); só venda realmente gravada.
    if (vendaGravada) guardarCupomRecente(lojaInfo?.id, dadosSucesso);
    // Venda Balcão com impressora marcada (Setor Impressoras): imprime o cupom do cliente sozinho,
    // na janela já aberta no clique — abrir uma nova aqui seria bloqueada.
    if (balcao && vendaGravada && janelasBalcao.some(Boolean)) {
      sessao.balcaoEmUso = true;
      imprimirComprovante(dadosSucesso, "simplificado", janelasBalcao, impressorasVendaBalcao.map((i) => i.destino));
    } else if (vendaGravada && sessao.janelasComprovante.some(Boolean)) {
      // Comprovante direto: sem pergunta; entrega/retirada sai no modelo próprio e o resto no completo.
      sessao.comprovanteEmUso = true;
      imprimirComprovante(dadosSucesso, "completo", sessao.janelasComprovante, sessao.destinosDoComprovante);
    }
    // Venda Balcão (ou emissão desligada): não abre modal de SEFAZ — fecha um que tenha sobrado da venda anterior.
    if (emiteNota) {
      emitirNotaEmSegundoPlano({
        sessao, notaCx, codigoPagamento, ehNfe, info, dadosSucesso,
        emitente: emitenteVenda, config: configVenda, produtos: produtosVenda, ctxFiscal: ctxFiscalVenda,
      });
    } else {
      setEmissaoFiscalModal(null);
    }
    esquecerContaFechada(contaKey, mesaFechada);
  }

  /**
   * Emissão da NFC-e/NF-e depois da venda gravada: abre o modal da SEFAZ, guarda a venda na fila e,
   * quando a SEFAZ responde, atualiza a tela, tira a venda da fila (ou registra o motivo) e imprime o DANFE.
   * Nunca lança: qualquer falha vira "Nota fiscal pendente" e a venda segue na fila.
   */
  function emitirNotaEmSegundoPlano({ sessao, notaCx, codigoPagamento, ehNfe, info, dadosSucesso, emitente, config, produtos, ctxFiscal: ctxFiscalVenda }) {
    const { mesaFechada, impressorasAlvoNota } = sessao;
    const destinosDaNota = impressorasAlvoNota.map((i) => i.destino).filter(Boolean);
    const daVenda = (cur) => cur && cur.codigo === codigoPagamento;
    const atualizarNota = (n) => setSucesso((cur) => (daVenda(cur) ? { ...cur, notaFiscal: n } : cur));
    // Modal de emissão (log da SEFAZ): só NF-e/NFC-e de verdade — Venda Balcão não fala com a SEFAZ.
    setEmissaoFiscalModal({ codigo: codigoPagamento, nfe: ehNfe, numero: null, passos: [], resultado: null });
    const atualizarPasso = (p) => setEmissaoFiscalModal((cur) => (daVenda(cur) ? { ...cur, passos: upsertPasso(cur.passos, p) } : cur));
    const concluirModal = (n) => setEmissaoFiscalModal((cur) => (daVenda(cur) ? { ...cur, numero: cur.numero ?? n.numero ?? null, resultado: n } : cur));
    const lojaIdFila = lojaInfo?.id ?? null;
    const pagamentoDaVenda = () => ({ total: valorACobrar, troco: trocoDaConta, detalhes: info.detalhes });
    const destino = { cpf: notaCx.cpf, modelo: notaCx.modelo, destinatario: notaCx.destinatario, entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes };
    guardarVendaPendente(lojaIdFila, {
      codigo: codigoPagamento, total: valorACobrar, mesa: mesaFechada, pedidos: pedidosDaConta, composicao: info.composicao, pagamento: pagamentoDaVenda(), ...destino,
    });
    setVendasSemNotaVersao((v) => v + 1);
    const autorizada = (n) => n.documentoId && ["autorizada", "contingencia"].includes(n.estado);
    const imprimirDanfeAutomatico = (n) => imprimirDanfe({
      documentoId: n.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo),
      impressorasQz: destinosDaNota, semJanela: true,
      extras: extrasDoCupomFiscal(codigoPagamento), segundaViaNaoFiscal: { cliente: { nome: dadosSucesso.cliente || "", telefone: dadosSucesso.telefone || "" } },
    }).then((r) => { if (!r.ok) notify("error", r.erro); else auditar("imprimir_nota_fiscal_auto", "comanda", null, { numero: n.numero ?? null }); });
    // Tempo de cada etapa (ms desde o início), guardado na auditoria para mostrar onde uma demora aconteceu.
    const decorrido = iniciarCronometro();
    const tempos = {};
    const registrarPasso = (p) => { tempos[`${p.chave}_${p.estado}`] = decorrido(); atualizarPasso(p); };
    // A emissão nunca fica eternamente em "Emitindo…": passou do prazo, a venda segue na fila para emitir de novo (sem duplicar).
    comPrazo(emitirNotaDaVenda({
      supabase, emitente, pedidos: pedidosDaConta, produtos, composicao: info.composicao, pagamento: pagamentoDaVenda(), formas: formasPagamento,
      config, ctxFiscal: ctxFiscalVenda, ...destino, onPasso: registrarPasso,
    }), PRAZO_EMISSAO_NOTA_MS, () => ({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A emissão demorou demais. A venda ficou em \"Venda sem nota fiscal\": use Emitir agora (não duplica a nota)." })).then((n) => {
      // A nota existe (ou o documento está reservado em Notas emitidas): sai da fila. Senão, a venda fica com o motivo.
      if (n.documentoId || ["autorizada", "contingencia", "fora"].includes(n.estado)) removerVendaPendente(lojaIdFila, codigoPagamento);
      else marcarVendaPendente(lojaIdFila, codigoPagamento, n.estado === "pendente" ? "pendente" : "erro", textoDaNota(n));
      setVendasSemNotaVersao((v) => v + 1);
      atualizarNota(n);
      concluirModal(n);
      if (autorizada(n)) setUltimaNota({ documentoId: n.documentoId, numero: n.numero ?? null });
      auditar("nota_fiscal_venda", "comanda", null, { mesa: mesaFechada, estado: n.estado, numero: n.numero ?? null, duracaoMs: decorrido(), tempos });
      // Autorizada/contingência com impressora QZ marcada: sai direto no papel, sem janela na tela.
      if (destinosDaNota.length && autorizada(n)) imprimirDanfeAutomatico(n);
    }).catch(() => {
      marcarVendaPendente(lojaIdFila, codigoPagamento, "erro", "Falha ao emitir a nota.");
      setVendasSemNotaVersao((v) => v + 1);
      const n = { estado: "erro", titulo: "Nota fiscal pendente", detalhe: "A venda ficou em \"Venda sem nota fiscal\": use Emitir agora." };
      atualizarNota(n);
      concluirModal(n);
    });
  }

  /** Contexto dos cupons de 80mm da conta aberta (montado em pdvImpressoes.js). */
  function contextoCupomDaConta(extras = {}) {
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
    if (!contaAtual || pedidosDaConta.length === 0) return void notify("error", AVISO_PRE_CONTA_SEM_PRODUTOS);
    const ctx = contextoCupomDaConta();
    abrirPreviaDaPreConta({ ctx, corpoHtml: htmlPreConta(ctx), mesa: contaAtual.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta" });
  }

  /** Mostra a prévia da pré-conta (o cupom só é impresso depois do "Imprimir" da janela). */
  function abrirPreviaDaPreConta({ ctx, corpoHtml, mesa, total, acaoAuditoria, porParte = false }) {
    const nomeDoCupom = porParte ? "Pré-conta · parte" : "Pré-conta";
    setPreContaPreview({ titulo: `${nomeDoCupom} · ${ctx.mesa || ctx.comanda}`, corpoHtml, mesa, total, acaoAuditoria });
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
    const ctx = contextoCupomDaConta();
    abrirPreviaDaPreConta({
      ctx, corpoHtml: htmlPreContaPorParte({ ...ctx, parte }), mesa: contaAtual.mesa, total: parte.valor,
      acaoAuditoria: "imprimir_pre_conta_por_parte", porParte: true,
    });
  }
  // ── Pagamento parcial (a mesa continua aberta) ──────────────────────────
  function abrirPagamentoParcial() {
    const motivo = motivoSemPagamentoParcial({ conta: contaAtual, pedidos: pedidosDaConta, caixaAberto, restante: restanteDaConta, semControle: semControleDeCaixa(politicaCaixa) });
    if (motivo) { notify("error", motivo); return; }
    definirJanela("parcial");
  }
  async function confirmarPagamentoParcial({ troco, ...dados }) {
    const conta = contaAtual;
    const gravado = await receberParcial(supabase, { ...dados, pedidoIds: conta.pedidosIds, caixaId: caixaAberto?.id ?? null });
    auditar("receber_pagamento_parcial", "comanda", null, { mesa: conta.mesa, valor: dados.valor, forma: dados.forma, itens: dados.itens.length, referencia: gravado?.referencia || null });
    definirJanela(null);
    await recarregarParciais();
    recarregarMovimentosCaixa();
    const referenciaNoAviso = gravado?.referencia ? ` (${gravado.referencia})` : "";
    notify("success", troco > 0
      ? `${formatCurrency(dados.valor)} recebido${referenciaNoAviso} · troco ${formatCurrency(troco)}. A mesa continua aberta.`
      : `${formatCurrency(dados.valor)} recebido${referenciaNoAviso}. A mesa continua aberta.`);
    // Abre o demonstrativo já atualizado, pronto para entregar a quem pagou.
    const ctx = contextoCupomDaConta();
    const pagamentos = [...pagamentosDaConta, gravado];
    abrirPreviaDaPreConta({
      ctx, corpoHtml: htmlPreConta({ ...ctx, parcial: { ...demonstrativoDaConta(pedidosDaConta, pagamentos), pagamentos } }),
      mesa: conta.mesa, total: ctx.total, acaoAuditoria: "imprimir_pre_conta",
    });
  }
  function gravarParcelaEmAberto(parcela, valor) {
    return receberParcial(supabase, {
      chave: parcela.id, pedidoIds: contaAtual.pedidosIds, forma: parcela.forma, valor, itens: parcela.itens, pagador: parcela.pagador,
      caixaId: caixaAberto?.id ?? null,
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
        if (valor > 0) await gravarParcelaEmAberto(p, valor);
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
    if (!ok) return void notify("error", AVISO_POPUP_PRE_CONTA);
    const { acaoAuditoria, mesa, total } = preContaPreview;
    auditar(acaoAuditoria || "imprimir_pre_conta", "comanda", null, { mesa, total });
    setPreContaPreview(null);
  }
  async function confirmarImpressaoFitaFechamento() {
    if (!fitaFechamentoModal) return;
    const { relatorio, meta } = fitaFechamentoModal;
    const ok = await imprimirRelatorioFechamento(relatorio, meta);
    if (!ok) { notify("error", "Permita pop-ups para imprimir o fechamento na impressora de cupom."); return; }
    auditar("imprimir_fechamento_caixa", "caixa", null, { codigoConferencia: meta?.codigoConferencia });
    setFitaFechamentoModal(null);
  }

  // Conferência/retirada e cupons da cozinha (pdvImpressoes.js).
  const { emitirComprovanteMesa, imprimirCuponsCozinha } = impressoesDaConta({
    conta: contaAtual, pedidos: pedidosDaConta, montarContexto: contextoCupomDaConta, operador: currentUser?.name || "",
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
  function imprimirNotaFiscal(nota) {
    return abrirDanfeDaNota(nota, { visualizar: false });
  }

  /** Modal de emissão, "Sim, visualizar": mostra o DANFE/cupom na tela sem disparar a impressão. */
  function visualizarNotaFiscal(nota) {
    return abrirDanfeDaNota(nota, { visualizar: true });
  }

  async function abrirDanfeDaNota(nota, { visualizar }) {
    // Ao imprimir, vai também a 2ª via "cupom não fiscal", assinada pelo cliente, que o
    // estabelecimento guarda como prova do consumo caso precise comprovar algo depois.
    const opcoesDoModo = visualizar
      ? { imprimir: false }
      : { segundaViaNaoFiscal: { cliente: { nome: vendaConcluida?.cliente || "", telefone: vendaConcluida?.telefone || "" } } };
    const resultado = await imprimirDanfe({
      documentoId: nota.documentoId,
      buscar: (corpo) => postarApiFiscal(supabase, corpo),
      extras: extrasDoCupomFiscal(),
      ...opcoesDoModo,
    });
    if (!resultado.ok) { notify("error", resultado.erro); return; }
    auditar(visualizar ? "visualizar_nota_fiscal" : "imprimir_nota_fiscal", "comanda", null, { numero: nota.numero ?? null });
  }

  /** Modal de emissão, "Não, só salvar": a nota já está gravada, então só registra a escolha, sem abrir janela. */
  function gravarNotaFiscalDaConta(nota) {
    const { numero } = nota;
    auditar("salvar_nota_fiscal", "comanda", null, { numero: numero ?? null });
  }

  /**
   * Imprime o comprovante da venda concluída. `janela` traz a(s) janela(s) abertas no clique
   * (abrir depois de esperar a gravação seria bloqueado pelo navegador) e `destinos` as
   * impressoras, na mesma ordem das janelas.
   */
  async function imprimirComprovante(dados, variante = "completo", janela = null, destinos = null) {
    if (!dados) { return; }
    const { titulo, html } = comprovanteDaVenda({
      dados, variante, lojaInfo, operador: currentUser?.name || "", caixaId: caixaAberto?.id,
    });
    if (!(await enviarCupom({ titulo, html, janela, destinos }))) notify("error", "Permita pop-ups para imprimir na impressora de cupom.");
  }

  /** "Recuperar cupom": redesenha o cupom da venda guardada, com a hora em que ela foi fechada. */
  const montarCupomRecuperado = (dados, variante, quando) => comprovanteDaVenda({
    dados, variante, lojaInfo, operador: currentUser?.name || "", caixaId: caixaAberto?.id, agora: new Date(quando),
  });

  function reimprimirCupomRecuperado(dados, variante) {
    imprimirComprovanteAuto(dados, variante);
    auditar("reimprimir_cupom_recuperado", "comanda", null, { codigo: dados?.codigo ?? null, modelo: variante });
  }

  // Chamado pelo botão ou pelas teclas P e C da tela "Pagamento concluído". Havendo impressora
  // marcada em Setor Impressoras → "Comprovante (mesa/comanda)", abre as janelas JÁ no clique (o
  // QZ Tray só responde depois de um await e o navegador bloquearia o pop-up) e tenta o QZ Tray
  // primeiro. Sem nenhuma marcada, segue o caminho de sempre: janela com o diálogo do sistema.
  function imprimirComprovanteAuto(dadosDoComprovante, variante) {
    const destinos = impressorasComprovante.map((impressora) => impressora.destino);
    const janelasJaAbertas = destinos.length ? destinos.map(() => abrirJanelaDeImpressao()) : null;
    imprimirComprovante(dadosDoComprovante, variante, janelasJaAbertas, destinos);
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

  /** Troca de caixa só sem recebimento em andamento: a parcela já lançada é do caixa em que entrou. */
  function comCaixaLivre(acao) {
    if (passo >= 1 || Object.values(pagamentosPorConta).some((lista) => lista?.length)) {
      notify("error", "Conclua ou cancele o recebimento em andamento antes de trocar de caixa.");
      return;
    }
    acao?.();
  }

  /** F12: abre a conferência cega de verdade quando há caixa e a função de fechar foi passada;
   * sem isso, cai no fallback antigo (navegar pro admin genérico) — ver props no topo do arquivo. */
  function abrirFechamentoCaixa() {
    // Achado testando um fechamento completo em homologação: o botão "Abrir caixa" (quando
    // não há caixa aberto) usa o MESMO handler do "Fechar caixa" — sem este desvio, clicar
    // nele pra abrir o turno caía direto no aviso "Nenhum caixa aberto." em vez de navegar
    // pro fluxo de abertura (PdvTopoCaixa.jsx decide o rótulo, não a ação).
    if (semControleDeCaixa(politicaCaixa)) { notify("error", "Esta empresa não controla abertura e fechamento de caixa."); return; }
    if (!caixaAberto) {
      if (typeof onAbrirFecharCaixa === "function") onAbrirFecharCaixa();
      else notify("error", "Nenhum caixa aberto.");
      return;
    }
    if (typeof fecharCaixa === "function") { recarregarMovimentosCaixa(); setFechamentoModal(true); return; }
    if (typeof onAbrirFecharCaixa === "function") onAbrirFecharCaixa();
  }

  /** Últimas notas fiscais da loja para a fita de fechamento; sem notas (ou sem conexão), o relatório segue sem essa parte. */
  async function notasFiscaisParaORelatorio() {
    if (!supabase || lojaInfo?.id == null) return [];
    try {
      return await listarDocumentosFiscais(supabase, lojaInfo.id, { limite: 200 });
    } catch {
      return [];
    }
  }

  /** Encerra o caixa com o que foi informado às cegas e monta o Relatório de Fechamento
   * (mockup 05/12/2026): o esperado por finalizadora só encontra o informado AQUI, pra ir na
   * fita impressa — nunca na tela de conferência cega (PdvFechamentoCaixa.jsx). A prévia abre
   * num modal (PdvFitaFechamentoCaixa) em vez de imprimir direto, pro operador conferir antes. */
  async function confirmarFechamentoCego(informados, cedulasDinheiro, autorizadoPor, credenciais = null, pin = null) {
    if (!fecharCaixa || !caixaAberto) return;
    // Controle SIM: quem fecha se identifica com código + senha (conferidos pelo banco ao gravar).
    const operadorFechando = controlaFinanceiroCaixa(politicaCaixa) ? operadorPorCodigo(operadoresCaixa, credenciais?.codigo) : null;
    if (controlaFinanceiroCaixa(politicaCaixa) && (!operadorFechando || !credenciais?.senha)) { notify("error", "Informe o código e a senha do operador para fechar o caixa."); return; }
    // Busca os movimentos direto do banco aqui (não o estado movimentosCaixa, que só recarrega
    // na abertura do caixa ou ao abrir Sangria/F12 — ver recarregarMovimentosCaixa) pra garantir
    // que o esperado e o relatório usam a última venda feita, mesmo a poucos segundos do clique.
    // Sem essa leitura não dá para fechar: a lista da tela pode estar vazia ou velha, e o esperado sairia errado.
    let movimentosFrescos = movimentosCaixa;
    if (fetchMovimentosCaixa) {
      movimentosFrescos = await fetchMovimentosCaixa(caixaAberto.id).catch(() => null);
      if (!movimentosFrescos) { notify("error", "Não foi possível conferir as movimentações do caixa. Confira a internet e tente fechar de novo."); return; }
    }
    const resumoFresco = resumoPorFinalizadora(movimentosFrescos, caixaAberto.valorAbertura || 0, formasAtivas);
    const porFormaEsperado = Object.fromEntries(resumoFresco.map((r) => [r.forma, r.esperado]));
    const nomeDinheiro = Object.keys(informados).find((f) => /dinheiro/i.test(f)) || "Dinheiro";
    const dinheiroInformado = informados[nomeDinheiro] ?? 0;
    const dinheiroEsperado = porFormaEsperado[nomeDinheiro] ?? 0;
    const diferencaDinheiro = Math.round((dinheiroInformado - dinheiroEsperado) * 100) / 100;
    const argsFechamento = [dinheiroInformado, dinheiroEsperado, diferencaDinheiro, operadorFechando?.id ?? operadorCaixaAtual?.id ?? null, informados];
    if (operadorFechando) argsFechamento.push(credenciais.senha); // controle SIM: o banco confere a senha do operador
    // O PIN vai junto: o servidor confere de novo antes de fechar (migration 393).
    if (pin) argsFechamento.push(...(operadorFechando ? [pin] : [null, pin]));
    const caixaFechado = await fecharCaixa(...argsFechamento);
    if (!caixaFechado) return;
    // Entrou venda entre a leitura e o fechamento: o servidor contou, então a fita relê para sair igual.
    if (fetchMovimentosCaixa && caixaFechado.valorEsperado != null && Math.abs(caixaFechado.valorEsperado - dinheiroEsperado) > 0.004) {
      movimentosFrescos = await fetchMovimentosCaixa(caixaAberto.id).catch(() => movimentosFrescos);
    }
    const auditoriaSessao = registrosDaSessaoDoCaixa(auditoria, {
      lojaId: lojaInfo?.id, desde: caixaAberto.abertoEmISO || "", caixaId: caixaAberto.id,
    });
    const notasFiscais = notasDoCaixa(await notasFiscaisParaORelatorio(), { pedidos: orders, caixa: caixaAberto });
    // Fim do período sem depender do relógio do computador (ver fimDoPeriodoCaixa).
    // A hora do fechamento é a que o servidor gravou; o relógio do computador só vale quando o servidor não gravou.
    const horaDoServidor = caixaFechado.gravadoNoServidor ? caixaFechado.fechadoEmISO : null;
    const fechadoEmISO = horaDoServidor || fimDoPeriodoCaixa({
      abertoEmISO: caixaAberto.abertoEmISO,
      referenciasISO: [
        ...auditoriaSessao.map((a) => a.criadoEmISO),
        ...movimentosFrescos.map((m) => m.criadoEmISO),
        ...notasFiscais.map((n) => n.criadoEm),
      ],
    });
    const relatorio = montarRelatorioFechamento({
      movimentos: movimentosFrescos, valorAbertura: caixaAberto.valorAbertura || 0, formasPagamento: formasAtivas,
      informados, cedulasDinheiro, auditoriaSessao, orders, notasFiscais,
      abertoEmISO: caixaAberto.abertoEmISO, fechadoEmISO,
    });
    setFitaFechamentoModal({
      relatorio,
      meta: {
        lojaInfo,
        caixaNumero: [numeroDoCaixa(caixaAberto), caixaDoPc?.varios && caixaDoPc.curto].filter(Boolean).join(" · "),
        operadorNome: nomeOperadorTela,
        supervisorNome: autorizadoPor?.nome || "",
        semSupervisor: !pinSupervisorExigido,
        fechadoPorNome: currentUser?.name || "",
        abertoEmISO: caixaAberto.abertoEmISO,
        fechadoEmISO,
        impressoEmISO: horaDoServidor,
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
    if (novaQtd <= 0 && !autorizado) { pedirExclusaoItem(orderId, index); return false; }
    if (edicaoBloqueada) { notify("error", AVISO_EDICAO_BLOQUEADA); return false; }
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
    if (!itens.length) {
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

  // Lançamento em rodada (carrinho → cozinha) e edição das opções de um item (pdvRodadaNaConta.js).
  // eslint-disable-next-line react-hooks/refs -- voltarAoMapaDeMesas só mexe no ref dentro do clique, nunca na renderização
  const { lancarItensNaConta, pedirEdicaoItem, salvarEdicaoItem } = acoesDeRodada({
    conta: contaAtual, pedidos: pedidosDaConta, orders, products, produtosBloqueados: edicaoBloqueada, avisoBloqueio: AVISO_EDICAO_BLOQUEADA,
    pagos: demonstrativoAtual.pagos, fidelidadeAtiva: fidelidadeLigada, clienteIdentificado,
    editarItensPedido, criarPedidoCaixa, notify, auditar, setProcessando: definirAcaoEmAndamento, setUltimoItemLancado,
    setModal: definirJanela, setAvisoCliente, voltarAoMapa: () => voltarAoMapaDeMesas(),
    itemEditando, setItemEditando: definirItemEditando,
  });
  const lancamentoPorRodada = !edicaoBloqueada && !!contaAtual && !contaAtual.multiPagamento;

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 3.2 — "+ Venda balcão" e "+ Comanda" do cabeçalho.
  // ───────────────────────────────────────────────────────────────────────
  function abrirNovaVendaBalcao() {
    // Layout por mesa/comanda: venda nova começa sempre pela escolha.
    if (layoutDedicado) { voltarAoMapaDeMesas(); return; }
    setDestinoFixo(null);
    definirJanela("novaVendaBalcao");
  }

  /** Conta já aberta escolhida no mapa ou pela comanda: abre a conta e segue para os produtos. */
  function atenderContaAberta(conta) {
    selecionarConta(conta, { manterCanal: true });
    // Quem já pediu a conta vai receber, não lançar.
    if (!conta.solicitada) definirJanela("incluir");
  }

  function abrirVendaNoDestino(destino) {
    setDestinoFixo(destino);
    definirJanela("novaVendaBalcao");
  }

  function atenderMesa(mesa) {
    if (mesa.conta) atenderContaAberta(mesa.conta);
    else abrirVendaNoDestino({ canal: "mesa", mesa: mesa.numero, comanda: comandaDaMesa(mesa.numero), comandaAutomatica: true });
  }

  function atenderComanda(codigo) {
    const conta = contasAbertas.find((c) => c.key === codigo || (c.comandas || []).includes(codigo));
    if (conta) atenderContaAberta(conta);
    else abrirVendaNoDestino({ canal: "balcao", comanda: codigo });
  }

  function abrirPesagemComanda() {
    if (atendimento === ATENDIMENTO_MESA) return; // controle por mesa: o prato é pesado dentro da mesa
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
    // Defesa em profundidade (a tela já bloqueia): mesa e comanda precisam estar cadastradas.
    if (/^Mesa\s/i.test(String(table || ""))) {
      const vm = validarMesaCadastrada(mesas, String(table).replace(/\D/g, ""));
      if (!vm.ok) { notify("error", vm.motivo); return; }
    }
    const sc = situacaoComanda(String(command || "").trim().toUpperCase(), { comandas: comandasRegistradas, lojaId: lojaInfo?.id, prefixoLoja: lojaInfo?.prefixo || "" });
    if (!sc.ok && !(destinoFixo?.comandaAutomatica && command === destinoFixo.comanda)) { notify("error", sc.texto || "Informe a comanda da venda."); return; }
    await comAcaoEmAndamento(async () => {
      const criado = await criarPedidoCaixa({ table, command: command || undefined, customer, clienteTelefone, items: itensComObservacao(items, observacao) });
      if (!criado) return;
      definirJanela(null);
      // `criado` é o PEDIDO, não a conta: a conta é achada pela chave (comanda/mesa). Antes ia o pedido
      // direto (sem `.key`) e o caixa caía na conta aberta mais antiga — "Receber" abria o pagamento de
      // OUTRO cliente (achado em HML, 07/12/2026). O passo fica preso à chave da venda nova: se ela ainda
      // não chegou na lista, nada abre para outra conta; quando chega, o Receber abre nela.
      const chave = chaveConta(criado);
      if (finalizarComo === "receber") {
        selecionarConta({ key: chave, externo: ehPedidoExterno(criado) });
        setPassoState({ key: chave, passo: 1 });
        notify("success", "Venda criada — recebendo pagamento.");
      } else {
        // Já está salvo e na cozinha: devolve o operador ao mapa de mesas, pronto para o próximo atendimento.
        voltarAoMapaDeMesas();
        notify("success", `Enviado à cozinha${table ? ` — ${table}` : ""}.`);
      }
    });
  }

  function abrirNovaComanda() {
    if (layoutDedicado) { voltarAoMapaDeMesas(); return; }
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
    jaPago: {
      pagos: demonstrativoAtual.pagos, pagamentos: pagamentosDaConta,
      totalCom: (subtotal) => valoresDaConta({ conta: { ...contaAtual, subtotal }, ajuste: ajusteDaConta, cupom: cupomDaConta, pedidos: pedidosDaConta, taxaPct }).totalCobrar,
    },
    atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos, notify, auditar, setAvisoCliente,
    setProcessando: definirAcaoEmAndamento, setModal: definirJanela, setSelecionadaKey: definirChaveSelecionada,
    setAjustePorConta, setCupomPorConta, setItensCanceladosPorConta, setBloqueioProdutos,
  });

  const pedidosDoHistorico = useMemo(() => historicoDaMesa(contaAtual, orders), [orders, contaAtual]);
  const itensDaConta = useMemo(() => itensDosPedidos(pedidosDaConta), [pedidosDaConta]);
  const obsItens = useMemo(() => observacoesDosItens(pedidosDaConta), [pedidosDaConta]);

  // ───────────────────────────────────────────────────────────────────────
  // SEÇÃO 6 — Mapa de atalhos: o teclado é tratado em pdvTecladoDoCaixa.js
  // (ligado mais abaixo, depois que as ações da tela existem).
  // ───────────────────────────────────────────────────────────────────────

  const haContaAberta = !!contaAtual;
  // Celular com conta aberta: ações e caixa do turno ficam recolhidos para sobrar tela para os itens.
  const [acoesAbertasDe, setAcoesAbertasDe] = useState(null);
  const acoesAbertas = haContaAberta && acoesAbertasDe === contaAtual.key;
  const emiteNotaTela = lojaEmiteNfce || lojaEmiteNfe;
  // Várias ações da venda não valem no "Pagar vários" (conta com vários pedidos).
  const emPagarVarios = !!contaAtual?.multiPagamento;
  const fecharModal = () => definirJanela(null);
  const prefixoDaLoja = lojaInfo?.prefixo || "";
  // Valores da venda que o resumo e o passo "Fechar" exibem do mesmo jeito.
  const valoresDaVendaProps = {
    taxaPct: taxaPctDaConta, taxaRemovida, acrescimo: acrescimoDaConta, descontoManual: descontoDaConta, descontoCupom,
    cupomCodigo: cupomDaConta?.codigo || "",
  };
  const resumoDoTurnoProps = { agora, faturamentoDia, ticketMedio, mesasDisponiveis, pagamentoPendente };
  // Abre a rota numa aba nova, sem dar acesso à janela de origem.
  const abrirTelaDoAdmin = (rota) => window.open(rota, "_blank", "noopener");
  // Pede ao supervisor o PIN de uma ação que o exige (a janela de PIN mostra o texto conforme o tipo).
  const pedirAutorizacaoSupervisor = (pendencia) => {
    setAutorizacaoErro("");
    if (!pinSupervisorExigido) { confirmarAutorizacaoSupervisor("", pendencia); return; }
    setAutorizacaoPendente(pendencia);
  };
  const abrirTelaExterna = (id) => abrirTelaDoAdmin(TELAS_EXTERNAS_FISCAIS.find((t) => t.id === id)?.rota);
  const souAdmin = ehAdministrador(currentUser);
  // CPF/NF-e só são informados no passo Fechar, que exige o total já recebido.
  function irParaFecharSePago(avisoSePendente) {
    if (podeFechar) setPasso(2);
    else notify("error", avisoSePendente);
  }
  const irParaFiltroDaLista = (filtro) => refListaUnica.current?.irParaFiltro(filtro);
  const focarBuscaDaLista = () => refListaUnica.current?.focarBusca();
  const focarBuscaGlobal = () => document.getElementById("pdv-busca-global")?.focus();
  // Tudo o que as ações e o teclado precisam enxergar da tela neste render.
  const contextoDoCaixa = {
    abrirFechamentoCaixa, abrirGaveta, abrirNovaComanda, abrirNovaVendaBalcao, abrirPesagemComanda, abrirTelaExterna,
    acionarFechar, ajudaVisivel, ajusteAberto, alterarQtdItem, atalhosCtrlPersonalizados, atalhosPdvPersonalizados,
    autorizacaoPendente, caixaAberto, configPdvAberta, contaAtual, cupomDaConta, definirAjudaVisivel, definirAjusteAberto,
    definirItemParaExcluir, definirJanela, definirPainelCelular, definirPaletaVisivel, definirTurnoVisivel, edicaoBloqueada,
    emitirComprovanteMesa, fecharCaixa, fechamentoModal, fitaFechamentoModal, formasComPontos, imprimirComprovanteAuto,
    imprimirCuponsCozinha, imprimirNotaFiscal, imprimirPreConta, irParaFecharSePago, itemFocoKey, itemParaExcluir,
    itensDaConta, janelaAtual, janelaExternaAberta, mesasParaJuntar, notify, onAbrirFecharCaixa, paletaVisivel, passo, patchAjuste,
    pagamentosDaConta, pagamentosPorConta, pedidosDaConta, pedirEstornoPagamento, pedirExclusaoItem, preContaPreview,
    prevalidarCupomDigitado, recarregarMovimentosCaixa, registrarPagamentoParcial, sangriaModal,
    selecionarForma, setItemFocoKey, setPasso, setSangriaModal, setSucesso, souAdmin, taxaPct: taxaPctDaConta, taxaRemovida,
    teclaDaPaleta, temProdutoPorPeso, ultimaNota, vendaConcluida, restanteDaConta, valorACobrar,
    atalhosNota, vendaEmAndamento,
    voltarAoMapaDeMesas,
  };
  // As ações só leem os refs quando o operador aciona uma função, nunca durante o render.
  // eslint-disable-next-line react-hooks/refs
  const acoesPdv = montarAcoesDoCaixa({ ...contextoDoCaixa, irParaFiltroDaLista, focarBuscaDaLista });
  const contextoDoTeclado = {
    ...contextoDoCaixa, acoes: acoesPdv, irParaFiltroDaLista, focarBuscaDaLista, focarBusca: focarBuscaGlobal,
  };
  // Sem lista de dependências de propósito: o atalho (fechar a conta etc.) precisa enxergar SEMPRE o estado
  // atual. Com a lista antiga ele usava o CPF/CNPJ de antes (vazio) e a nota saía sem o documento do
  // consumidor digitado no passo Fechar.
  useEffect(() => {
    const ouvir = (evento) => tratarTeclaDoCaixa(evento, contextoDoTeclado);
    window.addEventListener("keydown", ouvir);
    return () => window.removeEventListener("keydown", ouvir);
  });
  const onCliqueAtalhoFixo = (tecla) => cliqueNoAtalhoDoRodape(tecla, contextoDoTeclado);
  // O catálogo só guarda as ações; os refs que elas usam são lidos quando o operador escolhe uma função.
  const funcoesDaPaleta = catalogoFuncoes({
    e: {
      temConta: haContaAberta, externo: !!contaAtual?.externo, contaMulti: !!contaAtual?.multiPagamento, temItensParaSeparar: itensDaConta.length > 0,
      semRestante: restanteDaConta <= 0.001, taxaRemovida, semTaxa: !(taxaPctDaConta > 0), semPontos: !fidelidadeLigada || !formasComPontos.some((f) => f.pontos),
      emiteNota: emiteNotaTela, nfeDisponivel: lojaEmiteNfe, temUltimaNota: !!ultimaNota, souAdmin, temProdutoPorPeso,
      pinExigido: pinSupervisorExigido,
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
  // Mapa de mesas ou entrada da comanda em tela cheia, no lugar da lista e da conta.
  const telaDeEscolha = soPorEscolha && !contaAtual;
  const semLista = configPdv.modoBalcao || soPorEscolha;
  const outrasContas = atendimento === ATENDIMENTO_MESA
    ? contasAbertas.filter((c) => !mesasDoPainel.some((m) => m.conta?.key === c.key)).length
    : contasAbertas.length;
  const arvoreDoCaixa = (
    <div className={CLASSE_RAIZ_PDV} style={ESTILO_RAIZ_PDV} data-theme="light">
      {versaoApp.desatualizada && (
        <AvisoVersaoNovaCaixa rodando={versaoApp.rodando} publicada={versaoApp.publicada} auto={autoAtualizacao} emAndamento={emAndamentoAtualizacao} />
      )}
      <PdvTopoCaixa
        onVoltarPainelAdmin={onVoltarPainelAdmin}
        onSair={onSair}
        onAbrirConfiguracoes={() => setConfigPdvAberta(true)}
        onAbrirAjuda={() => definirAjudaVisivel(true)}
        onRecuperarCupom={() => definirJanela("recuperarCupom")}
        operadorCaixaAtual={operadorCaixaAtual}
        lojaInfo={lojaInfo}
        currentUser={currentUser}
        caixaAberto={caixaAberto}
        semControleCaixa={semControleDeCaixa(politicaCaixa)}
        pdvNome={pdvAtual ? `${pdvAtual.codigo} · ${pdvAtual.nome}` : ""}
        caixaDoPc={caixaDoPc && { ...caixaDoPc, trocar: () => comCaixaLivre(caixaDoPc.trocar), abrirOutro: () => comCaixaLivre(caixaDoPc.abrirOutro) }}
        agora={agora}
      />
      {haContaAberta && (
        <button type="button" onClick={() => setAcoesAbertasDe(acoesAbertas ? null : contaAtual.key)} aria-expanded={acoesAbertas} data-testid="acoes-celular"
          className="flex min-h-11 shrink-0 items-center justify-center border-b border-[var(--pp-border)] bg-[var(--pp-surface)] px-3 text-[12px] font-semibold text-[#012E46] md:hidden">
          {acoesAbertas ? "Recolher ações e caixa do turno" : "Ações e caixa do turno"}
        </button>
      )}
      <div className={haContaAberta && !acoesAbertas ? "hidden shrink-0 md:block" : "shrink-0"} data-testid="acoes-e-turno">
      <PdvBarraAcoes
        // Por mesa/comanda a venda começa na escolha: o botão não teria o que fazer.
        onNovaVenda={soPorEscolha ? undefined : abrirNovaVendaBalcao}
        // "Pesar prato" (na conta aberta) lança nela; aqui é a tela de um cliente atrás do outro.
        onPesagemComanda={temProdutoPorPeso && !layoutDedicado ? abrirPesagemComanda : undefined}
        onConsultarPreco={acoesPdv.consultarPreco}
        onSangria={semControleDeCaixa(politicaCaixa) ? undefined : acoesPdv.sangria}
        onFecharCaixa={semControleDeCaixa(politicaCaixa) ? undefined : abrirFechamentoCaixa}
        caixaAberto={!!caixaAberto}
        nomeDoCaixa={caixaDoPc?.varios ? caixaDoPc.curto : ""}
        onMais={() => definirPaletaVisivel(true)}
      />
      {caixaAberto && !semControleDeCaixa(politicaCaixa) && !telaDeEscolha && (
        <PdvTurnoFinanceiro
          resumo={resumoCaixaSangria}
          valorAbertura={caixaAberto.valorAbertura || 0}
          administrador={souAdmin}
          onAtualizar={recarregarMovimentosCaixa}
        />
      )}
      </div>
      {configPdvAberta && (
        <PdvConfiguracoes
          config={configPdv}
          onFechar={() => setConfigPdvAberta(false)}
          onSalvar={salvarConfigPdvNoAparelho}
        />
      )}

      <PdvAvisoVendaSemNota vendas={vendasSemNota} reemitindo={reemitindoSemNota} onEmitir={emitirVendaSemNota} onDispensar={dispensarVendaSemNota} />
      {/* Resumo do turno (seção 3.1 do mockup de 04/12/2026): em vez de uma faixa fixa que
          ocupa espaço o tempo todo, é um painel sob demanda, aberto pela paleta de funções
          (código 51 "Resumo do turno", Ctrl+K) ou por resumoTurno(). A informação é a mesma. */}
      {turnoVisivel && (
        <div className="absolute inset-x-0 top-14 z-40 max-h-[80dvh] overflow-y-auto">
          <PdvFaixaTurno
            {...resumoDoTurnoProps}
            versao={versaoApp.rodando}
            onAlternar={() => definirTurnoVisivel(false)}
            aberta
            alertasFiscais={alertasFiscaisDoCaixa.length}
            nfceAtiva={emiteNotaTela}
          >
            <AvisoFiscalPdv alertas={alertasFiscaisDoCaixa} onAbrirNotasFiscais={onAbrirNotasFiscais} />
            <PdvStatsBar
              {...resumoDoTurnoProps}
              pagamentoFinalizado={pagamentoFinalizado}
              totalMesas={mesasDoPainel.length}
              mesasOcupadas={mesasOcupadas}
              pagosHoje={pagosHoje}
              contasAbertas={contasAbertas}
              cozinha={resumoDaCozinha}
              taxaPct={taxaPct}
            />
          </PdvFaixaTurno>
        </div>
      )}

      {!semLista && (
        <PdvMobileNav onChange={definirPainelCelular}
          totalLabel={haContaAberta ? formatCurrency(totalRecebido > 0 ? restanteDaConta : totalDaConta) : ""}
          temConta={haContaAberta}
          ativo={painelCelular}
        />
      )}

      {telaDeEscolha && atendimento === ATENDIMENTO_MESA && (
        <PdvMapaDeMesas mesas={mesasDoPainel} agora={agora} outrasContas={outrasContas} onAbrir={atenderMesa} onVerOutras={() => setVerOutrasContas(true)} />
      )}
      {telaDeEscolha && atendimento === ATENDIMENTO_COMANDA && (
        <PdvEntradaComanda comandasRegistradas={comandasRegistradas} lojaId={lojaInfo?.id} prefixoLoja={prefixoDaLoja}
          outrasContas={outrasContas} onIdentificar={atenderComanda} onVerOutras={() => setVerOutrasContas(true)} />
      )}
      {!telaDeEscolha && (
      <div className={CLASSE_AREA_PRINCIPAL_PDV}>
        {/* Coluna esquerda: lista única de pedidos em aberto (mockup de 04/12/2026), no lugar da
            central de atendimento em abas (Mesas/Delivery/Comandas/Em aberto/Clientes) das
            etapas anteriores. No modo balcão (seção 10 da V3) fica escondida e a grade de itens
            ocupa a tela toda, como no layout da V2. */}
        <main className={semLista ? "hidden" : `${painelCelular === "salao" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--pp-surface)] p-2 sm:p-2.5 md:flex md:w-[220px] md:flex-none md:p-2.5 lg:w-[320px]`}>
          <PdvListaUnica
            onToggleDeliveryMulti={toggleDeliveryMulti}
            onSelecionarDelivery={selecionarDelivery}
            onSelecionar={(c) => selecionarConta(c, { manterCanal: true })}
            mesas={mesasFiltradas}
            mesaLivreKey={mesaLivreEmFoco?.key}
            onSelecionarMesaLivre={selecionarMesaLivre}
            onPreConta={preContaDaLista}
            filtroInicial={filtroDaAbaInicial(configPdv.abaInicial)}
            onBuscar={executarBusca}
            onBuscaChange={definirTermoBusca}
            selecionadaKey={contaAtual?.key}
            parciais={parciais}
            deliveryMultiAtivo={pagarVariosAtivo}
            deliveryIdsSel={deliveryIdsEfetivos}
            contas={contasAbertas}
            busca={termoBusca}
            blocoIfood={blocoIfood}
            agora={agora}
            ref={refListaUnica}
          />
        </main>

        {/* Centro e direita: "Venda selecionada" (seção 3.4 do mockup), com o título grande, a grade
            de itens em tabela (PdvVendaCentro) e o resumo/pagamento (PdvVendaResumo), sempre juntos
            quando há conta. Sem conta, ou com mesa livre, o PdvMesaDetail ocupa o espaço todo. O
            "Fechamento" (CPF completo e NFC-e, seção 4.2) é a tela auxiliar aberta pelo Finalizar/F9,
            e não mais uma aba que troca de lugar. */}
        <div
          data-testid="painel-conta"
          aria-label="Conta"
          className={semLista
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-[var(--pp-surface)] md:overflow-hidden md:flex-row"
            : `${painelCelular === "salao" ? "hidden" : "flex min-h-0 flex-1"} min-w-0 flex-col overflow-y-auto border-t border-[var(--pp-border)] bg-[var(--pp-surface)] md:flex md:overflow-hidden md:border-l md:border-t-0 md:flex-row`}
        >
          {haContaAberta ? (
            <>
              <PdvVendaCentro
                exigePin={pinSupervisorExigido}
                agora={agora}
                conta={contaAtual}
                nomeDaConta={nomePelaComanda}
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
                onEditarItem={emPagarVarios || edicaoBloqueada ? undefined : pedirEdicaoItem}
                onTransferir={emPagarVarios ? undefined : () => definirJanela("transferir")}
                onVoltarMesas={voltarAoMapaDeMesas}
                className="md:min-h-0 md:min-w-0 md:flex-1"
              />
              <PdvVendaResumo
                teclaConcluir={teclaConcluir}
                itensCount={pedidosDaConta.reduce((soma, pedido) => soma + (pedido.items || []).length, 0)}
                subtotal={subtotalDaConta}
                taxaServico={valorTaxaServico}
                taxaEntrega={taxaEntregaDaConta}
                {...valoresDaVendaProps}
                onAlternarTaxa={acoesPdv.alternarTaxa}
                total={valorACobrar > 0 ? valorACobrar : totalDaConta}
                restante={restanteDaConta}
                onFinalizar={acionarFechar}
                nomeDoCaixa={caixaDoPc?.varios ? caixaDoPc.curto : ""}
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
                className="md:w-[220px] md:flex-none lg:w-[320px] xl:w-[360px]"
              />
            </>
          ) : (
            <PdvMesaDetail conta={contaAtual} mesaLivre={mesaLivreEmFoco} className="min-h-0 min-w-0 flex-1" />
          )}
        </div>
      </div>
      )}

      {passo > 0 && haContaAberta && (
        <PdvTelaRecebimento
          passo={passo}
          onPasso={setPasso}
          podeFechar={podeFechar}
          concluindo={vendaEmAndamento}
          onConcluir={acionarFechar}
          teclaConcluir={teclaConcluir}
          receber={{
            onVoltar: () => setPasso(0),
            onValorTotal: lancarValorTotal,
            onSelecionarForma: selecionarForma,
            onResolverConvenio: haContaAberta ? () => definirJanela("convenio") : undefined,
            onRemoverPagamento: pedirEstornoPagamento,
            onImprimirPreConta: imprimirPreConta,
            onIdentificarCliente: haContaAberta ? () => definirJanela("identificar") : undefined,
            onFinalizar: acionarFechar,
            onDividir: () => definirJanela("dividir"),
            onDeixarEmAberto: pagamentoParcialDisponivel && parcelasLocaisSel.length > 0 && restanteDaConta > 0.001 ? guardarParcelasEmAberto : undefined,
            onDefinirValor: tecladoDefinir,
            onCpfChange: (v) => definirDadosDaNota({ ...dadosDaNota, documento: v }),
            onConfirmar: registrarPagamentoParcial,
            troco: trocoDaConta,
            totalCobrar: valorACobrar,
            seloFiscal: seloNotaFiscal,
            saldoPontos,
            restante: restanteDaConta,
            recebido: totalRecebido,
            pontosGanhar,
            permiteTroco: trocoLiberado && !formaEhPontos,
            pagamentos: pagamentosDaConta,
            operadorNome: nomeOperadorTela,
            mesa: contaAtual?.mesa,
            mensagemCliente: mensagemClientePdv,
            formasPagamento: formasComPontos,
            formaSelecionada: formaEscolhida,
            finalizarDesabilitado: !podeFechar || vendaEmAndamento,
            fidelidadeAtiva: fidelidadeLigada,
            emiteNota: emiteNotaTela,
            dividirDesabilitado: !contaAtual || restanteDaConta <= 0.001,
            cpfNota: dadosDaNota.documento || "",
            confirmarDesabilitado: !contaAtual || valorACobrar <= 0 || restanteDaConta <= 0.001 || !!avisoConvenioPdv || !!recusaConvenioPdv,
            cliente: contaAtual ? { nome: contaAtual.cliente, telefone: contaAtual.telefone } : null,
            caixaNumero: numeroCaixaTela,
            bufferEntrada: valorDigitado,
            coberta: !!(janelaAtual || preContaPreview),
          }}
          fechar={{
            pedidoComEndereco: enderecoInformado ? { endereco: enderecoInformado, cliente: contaAtual?.cliente } : null,
            entregaConfig: configFiscalVenda?.entregaNfce,
            atalhosNota,
            conta: contaAtual,
            subtotal: subtotalDaConta,
            ...valoresDaVendaProps,
            emiteNota: lojaEmiteNfce,
            entregaDisponivel: entregaNaLoja,
            nfeDisponivel: lojaEmiteNfe,
            onNotaChange: definirDadosDaNota,
            notaCaixa: dadosDaNota,
            mostraNota: lojaEmiteNfce || lojaEmiteNfe,
            pontosGanhar,
            troco: trocoDaConta,
            recebido: totalRecebido,
            pagamentos: pagamentosDaConta,
            total: valorACobrar,
            taxaEntrega: taxaEntregaDaConta,
            taxaValor: valorTaxaServico,
          }}
        />
      )}

      {!telaDeEscolha && (
      <PdvRodapeAtalhos
        ocultas={["F3", "F4", "F11", "F12"]}
        onAtalho={onCliqueAtalhoFixo}
        desabilitadas={{ F5: !haContaAberta, F6: !haContaAberta, F7: !haContaAberta, F8: !haContaAberta || restanteDaConta <= 0.001, F9: !haContaAberta, F10: !haContaAberta, F12: semControleDeCaixa(politicaCaixa) || (!fecharCaixa && !onAbrirFecharCaixa) }}
      />
      )}
      {/* Não há rodapé de conexão: o aviso só aparece quando a conexão cai. */}
      {!conexaoOk && (
        <p role="status" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full border border-[#F38525] bg-white px-4 py-2 text-xs font-semibold text-[var(--pp-laranja)]">
          Reconectando…
        </p>
      )}

      {janelaAtual === "consultaPreco" && (
        <PdvConsultaPreco products={products} onFechar={fecharModal} />
      )}
      {janelaAtual === "cancelarConta" && contaAtual && (
        <PdvCancelarConta
          exigePin={pinSupervisorExigido}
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
      {janelaAtual === "recuperarCupom" && (
        <PdvRecuperarCupom
          vendas={listarCuponsRecentes(lojaInfo?.id)}
          montar={montarCupomRecuperado}
          onImprimir={reimprimirCupomRecuperado}
          onFechar={fecharModal}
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
      <PdvJanelasDaConta
        nomeDaConta={nomePelaComanda}
        recusarNaDivisao={recusarNaDivisao}
        vincularClienteAoConvenio={vincularClienteAoConvenio}
        valorPorPonto={valorPorPonto}
        valorACobrar={valorACobrar}
        totalRecebido={totalRecebido}
        temProdutoPorPeso={temProdutoPorPeso}
        taxaRemovida={taxaRemovida}
        taxaPct={taxaPct}
        setPagamentosPorConta={setPagamentosPorConta}
        salvarCliente={salvarCliente}
        products={products}
        prefixoDaLoja={prefixoDaLoja}
        pontosPorReal={pontosPorReal}
        pedirPesagemDoProduto={pedirPesagemDoProduto}
        pedirEstornoPagamento={pedirEstornoPagamento}
        pedirAutorizacaoSupervisor={pedirAutorizacaoSupervisor}
        pedidosDoHistorico={pedidosDoHistorico}
        pagamentosDaConta={pagamentosDaConta}
        pagamentoParcialDisponivel={pagamentoParcialDisponivel}
        obsItens={obsItens}
        numeroCaixaTela={numeroCaixaTela}
        notify={notify}
        nomeOperadorTela={nomeOperadorTela}
        mesasParaJuntar={mesasParaJuntar}
        mesasOcupadasNums={mesasOcupadasNums}
        mesasDoPainel={mesasDoPainel}
        mesas={mesas}
        lojaInfo={lojaInfo}
        lancarPesagemNaComanda={lancarPesagemNaComanda}
        janelaAtual={janelaAtual}
        itensDaConta={itensDaConta}
        itemParaExcluir={itemParaExcluir}
        incluirProduto={incluirProduto}
        imprimirPreContaPorParte={imprimirPreContaPorParte}
        identificarCliente={identificarCliente}
        guardarParcelasEmAberto={guardarParcelasEmAberto}
        formasDoCaixa={formasDoCaixa}
        formasAtivas={formasAtivas}
        fidelidadeLigada={fidelidadeLigada}
        fecharModal={fecharModal}
        empresasConvenio={empresasConvenio}
        edicaoBloqueada={edicaoBloqueada}
        despachoConta={despachoConta}
        demonstrativoAtual={demonstrativoAtual}
        definirJanela={definirJanela}
        destinoFixo={destinoFixo}
        definirItemParaExcluir={definirItemParaExcluir}
        definirAjudaVisivel={definirAjudaVisivel}
        criarVendaAvulsa={criarVendaAvulsa}
        criarNovaVendaCompleta={criarNovaVendaCompleta}
        contaDaComanda={contaDaComanda}
        contaAtual={contaAtual}
        confirmarTransferencia={confirmarTransferencia}
        confirmarSeparacao={confirmarSeparacao}
        confirmarJuntada={confirmarJuntada}
        comandasRegistradas={comandasRegistradas}
        comandaNovaVenda={comandaNovaVenda}
        clientesComPontos={clientesComPontos}
        clientes={clientes}
        clienteIdentificado={clienteIdentificado}
        categories={categories}
        caixaAberto={caixaAberto}
        ajudaVisivel={ajudaVisivel}
        acaoEmAndamento={acaoEmAndamento}
        gruposOpcoes={gruposOpcoes}
        opcoes={opcoes}
        lancamentoPorRodada={lancamentoPorRodada}
        aceitaCozinha={contaAceitaCozinha(contaAtual, pedidosDaConta)}
        lancarItensNaConta={lancarItensNaConta}
        itemEditando={itemEditando}
        definirItemEditando={definirItemEditando}
        salvarEdicaoItem={salvarEdicaoItem}
      />

      <PdvPaletaFuncoes onFechar={() => definirPaletaVisivel(false)}
        onExecutar={(f) => { definirPaletaVisivel(false); f.executar(); }}
        onBloqueada={(txt) => notify("error", txt)}
        onAtalhoChange={(tecla) => { if (salvarAtalhoFuncoes(tecla)) { definirTeclaDaPaleta(tecla); notify("success", `Atalho da paleta: tecla "${tecla.toUpperCase()}".`); } }}
        funcoes={funcoesDaPaleta}
        atalho={teclaDaPaleta}
        aberta={paletaVisivel}
      />
      <PdvJanelasDeAjuste
        aberto={ajusteAberto}
        desconto={{
          exigePin: pinSupervisorExigido, acrescimo: acrescimoDaConta, cupom: cupomDaConta, descontoAtual: descontoDaConta,
          itens: itensDaConta, limite: parametrosCaixa.desconto, mesa: contaAtual?.mesa || "Balcão", motivoAtual: motivoAjusteSel,
          pedidoRef: rotuloPedidosDaConta(pedidosDaConta), subtotal: subtotalDaConta, taxaValor: valorTaxaServico, totalAntes: valorACobrar,
          onAplicar: (v, motivo) => { aplicarAjusteConfirmado("desconto", v, motivo); definirAjusteAberto(null); },
          onFechar: () => definirAjusteAberto(null),
          onPedirAutorizacaoSupervisor: (valor, motivo) => pedirAutorizacaoSupervisor({ tipo: "ajuste", valor, motivo }),
          onRemover: () => { patchAjuste({ desconto: 0 }); definirAjusteAberto(null); },
        }}
        acrescimo={{
          exigePin: pinSupervisorExigido, acrescimoAtual: acrescimoDaConta, cupom: cupomDaConta, descontoManual: descontoDaConta,
          itens: itensDaConta, limite: parametrosCaixa.acrescimo, mesa: contaAtual?.mesa || "Balcão", motivoAtual: motivoAjusteSel,
          pedidoRef: rotuloPedidosDaConta(pedidosDaConta), pessoas: contaAtual?.pessoas || 0, subtotal: subtotalDaConta,
          taxaValor: valorTaxaServico, totalAntes: valorACobrar,
          onAplicar: (v, motivo) => { aplicarAjusteConfirmado("acrescimo", v, motivo); definirAjusteAberto(null); },
          onFechar: () => definirAjusteAberto(null),
          onPedirAutorizacaoSupervisor: (valor, motivo) => pedirAutorizacaoSupervisor({ tipo: "ajuste", valor, motivo }),
          onRemover: () => { patchAjuste({ acrescimo: 0 }); definirAjusteAberto(null); },
        }}
        cupom={{
          onValidar: prevalidarCupomDigitado, onRemover: () => { removerCupom(); definirAjusteAberto(null); },
          onFechar: () => definirAjusteAberto(null), onAplicar: (v) => aplicarCupom(v, () => definirAjusteAberto(null)),
          totalSemCupom: totalDaConta, statusUi: cupomStatusUi, processando: cupomProcessando,
          pedidoRef: rotuloPedidosDaConta(pedidosDaConta), mesa: contaAtual?.mesa || "Balcão", cupomAtual: cupomDaConta,
        }}
      />
      {sangriaModal && (
        <PdvSangria
          administrador={souAdmin}
          exigePin={pinSupervisorExigido}
          processando={autorizacaoProcessando}
          caixaNumero={numeroCaixaTela}
          dinheiroNaGaveta={resumoCaixaSangria.esperadoEmDinheiro}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          operadorNome={nomeOperadorTela}
          sangriasHojeQtd={sangriasHojeMovs.length}
          sangriasHojeTotal={resumoCaixaSangria.sangrias}
          sangriasHojeUltimaHora={sangriasHojeUltimaHora}
          suprimentosHojeQtd={suprimentosHojeMovs.length}
          suprimentosHojeTotal={resumoCaixaSangria.suprimentos}
          suprimentosHojeUltimaHora={horaDaUltimaSangria(suprimentosHojeMovs)}
          processando={autorizacaoProcessando}
          onConfirmar={(valor, motivo, observacao, tipo) => pedirAutorizacaoSupervisor({ tipo, valor, motivo, observacao })}
          onFechar={() => setSangriaModal(false)}
        />
      )}
      {fechamentoModal && (
        <PdvFechamentoCaixa
          exigePin={pinSupervisorExigido}
          abertoEmISO={caixaAberto?.abertoEmISO}
          caixaNumero={numeroCaixaTela}
          formasPagamento={formasAtivas}
          fundoCaixa={caixaAberto?.valorAbertura || 0}
          operadorNome={nomeOperadorTela}
          pendencias={pendenciasFechamento}
          processando={autorizacaoProcessando}
          operadoresCaixa={controlaFinanceiroCaixa(politicaCaixa) ? operadoresCaixa : null}
          onEncerrar={(informados, cedulasDinheiro, credenciais) => pedirAutorizacaoSupervisor({ tipo: "fecharCaixa", informados, cedulasDinheiro, credenciais })}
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
          impressaoDireta={comprovanteDireto}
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
          onVisualizar={visualizarNotaFiscal}
          onSalvar={gravarNotaFiscalDaConta}
          onFechar={() => setEmissaoFiscalModal(null)}
          resultado={emissaoFiscalModal.resultado}
          passos={emissaoFiscalModal.passos}
          numero={emissaoFiscalModal.numero}
          nfe={emissaoFiscalModal.nfe}
        />
      )}
    </div>
  );
  return arvoreDoCaixa;
}

export default CashierPdv;
