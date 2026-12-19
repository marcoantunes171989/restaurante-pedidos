import { confirmar } from "./lib/confirmar.js";
import React, { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { itemPersistidoDoCarrinho, copiarItemPedido, mensagemDeItemRecusado } from "./lib/pedidoItem.js";
import { formatCurrency } from "./lib/formatCurrency.js";
import { chaveComanda } from "./lib/comandaCadastro.js";
import { chaveNcmDosProdutos, intervaloPedidos, repetirLeitura } from "./lib/releituras.js";
import { buscarEmitenteFiscal, buscarConfigFiscalVenda, configVendaParaSelo } from "./lib/fiscal/fiscalApi.js";
import { descricaoProdutoFiscal } from "./lib/fiscal/nfeXml.js";
import { patchVinculosFiscais, percentualCreditoSimples, fiscalComCredito } from "./lib/fiscal/produtoFiscalPatch.js";
import AbasConfiguracoes from "./components/admin/AbasConfiguracoes.jsx";
import ListaProdutos from "./components/admin/produtos/ListaProdutos.jsx";
import InputAoSair from "./components/admin/produtos/InputAoSair.jsx";
import { useJanelaNoCelular } from "./lib/useJanelaNoCelular.js";
import { ABA_ATALHOS, abasDisponiveis, comAbaAtalhos, ehTelaDeConfiguracao } from "./lib/centralConfiguracoes.js";
import { ehAdministrador } from "./lib/telasExternasFiscais.js";
import {
  fetchProdutos,  inserirProduto,  atualizarProduto,  atualizarDisponibilidadeDiasProduto,  escutarProdutos,  atualizarProdutosFiscalLote,
  excluirFiscalNcmLote, atualizarFiscalNcmLoteAtivo,
  inserirFiscalLoteLog, fetchFiscalLoteLog, marcarFiscalLoteLogRevertido, escutarFiscalLoteLog,
  // usuários
  fetchUsuarios, inserirUsuario, atualizarUsuario, atualizarUsuariosPorLoja, excluirUsuario, escutarUsuarios,
  // acessos
  fetchAcessos, inserirAcesso, atualizarAcesso, escutarAcessos,
  // pedidos
  fetchPedidos, inserirPedido, escutarPedidos,
  atualizarStatusPedido, cancelarContaCaixaComPin, marcarSetorProntoPedido, atualizarItensPedido,
  atualizarClientePedido, transferirMesaPedido, solicitarContaMesa, marcarPagoPedido,
  // formas de pagamento
  fetchFormasPagamento, inserirFormaPagamento, atualizarFormaPagamento, escutarFormasPagamento,
  // categorias
  fetchCategorias, inserirCategoria, atualizarCategoria, excluirCategoria, escutarCategorias,
  fetchLojas, atualizarLoja, salvarFuncionamentoLoja, escutarLojas, cadastrarEmpresa, registrarLicencaHistorico,
  fetchComandas, inserirComandas, escutarComandas, excluirComanda, renomearComanda, toggleComandaAtivo,
  // cargos e mesas
  fetchCargos, inserirCargo, atualizarCargo, excluirCargo, escutarCargos,
  fetchMesas, inserirMesa, atualizarMesa, excluirMesa,
  fetchClientes, escutarClientes, upsertCliente, buscarClientePorTelefone,
  baixarEstoque, registrarPagamento,
  excluirProduto, excluirFormaPagamento,
  STATUS_APP_PARA_DB,
  uploadImagemProduto, validarImagemProduto,
  registrarDispositivo, fetchDispositivos, escutarDispositivos, renomearDispositivo,
  fetchPlanos, fetchAssinaturas, fetchPlanoModulos, escutarAssinaturas, salvarAssinatura,
  fetchLiberacoes, escutarLiberacoes, salvarLiberacao, fetchHistoricoLiberacoes,
  fetchPromocoes, inserirPromocao, atualizarPromocao, excluirPromocao, escutarPromocoes,
  fetchCupons, inserirCupom, atualizarCupom, excluirCupom, consumirCupom, validarCupom,
  fetchGruposOpcoes, fetchOpcoes, inserirGrupoOpcoes, atualizarGrupoOpcoes, excluirGrupoOpcoes, inserirOpcao, atualizarOpcao, excluirOpcao, escutarGruposOpcoes, escutarOpcoes,
  fetchFiscalIcms, inserirFiscalIcms, atualizarFiscalIcms, excluirFiscalIcms, escutarFiscalIcms,
  fetchFiscalNcm, inserirFiscalNcm, atualizarFiscalNcm, excluirFiscalNcm, escutarFiscalNcm, inserirFiscalNcmLote,
  fetchFiscalCfop, inserirFiscalCfop, atualizarFiscalCfop, excluirFiscalCfop, escutarFiscalCfop,
  fetchFiscalPis, inserirFiscalPis, atualizarFiscalPis, excluirFiscalPis, escutarFiscalPis,
  fetchFiscalCofins, inserirFiscalCofins, atualizarFiscalCofins, excluirFiscalCofins, escutarFiscalCofins,
  fetchFiscalIpi, inserirFiscalIpi, atualizarFiscalIpi, excluirFiscalIpi, escutarFiscalIpi,
  fetchFiscalCest, inserirFiscalCest, atualizarFiscalCest, excluirFiscalCest, escutarFiscalCest,
  fetchCatNcm, inserirCatNcm, atualizarCatNcm, excluirCatNcm, escutarCatNcm,
  fetchCatCest, inserirCatCest, atualizarCatCest, excluirCatCest, escutarCatCest,
  fetchCatCfop, inserirCatCfop, atualizarCatCfop, excluirCatCfop, escutarCatCfop,
  fetchCatCstIcms, inserirCatCstIcms, atualizarCatCstIcms, excluirCatCstIcms, escutarCatCstIcms,
  fetchCatCsosn, inserirCatCsosn, atualizarCatCsosn, excluirCatCsosn, escutarCatCsosn,
  fetchCatCstPis, inserirCatCstPis, atualizarCatCstPis, excluirCatCstPis, escutarCatCstPis,
  fetchCatCstCofins, inserirCatCstCofins, atualizarCatCstCofins, excluirCatCstCofins, escutarCatCstCofins,
  fetchFiscalRegras, fetchFiscalRegraVersoes, inserirFiscalRegra, atualizarFiscalRegra, atualizarFiscalRegraVersao,
  publicarFiscalRegraVersao, novaVersaoFiscalRegra, inativarFiscalRegra, excluirFiscalRegra, escutarFiscalRegras, escutarFiscalRegraVersoes,
  fetchLojaFiscalRegras, importarLojaFiscalRegra, atualizarLojaFiscalRegra, aplicarVersaoLojaFiscalRegra, marcarChecadaLojaFiscalRegra, excluirLojaFiscalRegra, escutarLojaFiscalRegras,
  fetchFiscalTemplates, fetchFiscalTemplateRegras, inserirFiscalTemplate, atualizarFiscalTemplate, excluirFiscalTemplate, adicionarRegraTemplate, removerRegraTemplate, escutarFiscalTemplates, escutarFiscalTemplateRegras,
  fetchLojaFiscalEmitente, salvarLojaFiscalEmitente,
  fetchSetoresCozinha, inserirSetorCozinha, atualizarSetorCozinha, excluirSetorCozinha, escutarSetoresCozinha,
  fetchImpressoras, inserirImpressora, atualizarImpressora,
  excluirImpressora, escutarImpressoras,
  fetchImpressoesCozinha, inserirImpressoesCozinha,
  atualizarImpressaoCozinha, escutarImpressoesCozinha,
  fetchCaixas, fetchMovimentosCaixa, abrirCaixa, registrarMovimentoCaixa, fecharCaixa, conferirTesouraria, escutarCaixas,
  fetchOperadoresCaixa, escutarOperadoresCaixa, inserirOperadorCaixa, atualizarOperadorCaixa, excluirOperadorCaixa,
  fetchFidelidadeRegras, salvarFidelidadeRegra, fetchFidelidadeRecompensas, inserirRecompensa, excluirRecompensa, atualizarRecompensa, fetchFidelidadeTransacoes, lancarFidelidadeTransacao, lancarPontosManual, escutarFidelidadeTransacoes, escutarFidelidadeRegras,
  fetchPesquisas, escutarPesquisas,
  fetchChamados, criarChamado, atualizarChamado, escutarChamados,
  fetchAuditoria, registrarAuditoria, escutarAuditoria, marcarAuditoriaAnalisada,
  loginSupabaseAuth, resolverEmailDoUsuario, logoutSupabaseAuth, aguardarSessao, getSessionEmail, verificarSessaoAuth,
  validarLoginNoBanco,
  fetchUsuarioPorEmail,
  gerenciarUsuarioAuth, mapUsuarioDb, SENHA_MIN_AUTH,
  persistirUsuarioCampos,
  criarUsuarioNoBanco,
  fetchLancamentos, inserirLancamento, atualizarLancamento, excluirLancamento,
  fetchEmpresasConvenio, inserirEmpresaConvenio, atualizarEmpresaConvenio, escutarEmpresasConvenio,
  vincularClienteConvenio, criarClienteConvenio, salvarVinculoConvenio, bloquearClienteConvenio, definirPinClienteConvenio, fetchFechamentosConvenio, gerarFechamentoConvenio, darBaixaFechamentoConvenio, mesclarFechamentosConvenio,
  fetchPedidosDePagamentos, vincularDocumentoFiscalFechamento, empresaConvenioBloqueada, emitirBoletoFechamento, boletoConvenioConfigurado,
  fetchVinculosDoCliente, removerVinculoCliente, criarVinculoCliente,
  supabase,
} from "./lib/supabase";
import { usandoSupabaseAuth } from "./lib/authMode";
import { fecharContaNoServidor, mensagemDeRecusaDoCaixa, taxaDaMesa, taxaEntregaDoPedido, taxaEntregaDosPedidos, totalDoPedido, valorDaTaxa } from "./lib/parametrosCaixa";
import { parcelasNoCaixa } from "./lib/caixaResumo";
import { registrarVencimentos, rotuloDoLancamento } from "./lib/relatorios/pontos";
import { useParametrosCaixa } from "./hooks/useParametrosCaixa";
import { useCobranca } from "./hooks/useCobranca";
import { juntarTransacoes, mensagemDeRecusaDePontos, pontosDaVenda, transacaoDoBanco } from "./lib/fidelidade";
import { abrirOperacaoMobile } from "./lib/operacaoMobileNav";
import { numeroFidelidade, fidelidadeHabilitada } from "./lib/fidelidade";
import { filtrarPorLojaEstrita, resolverLojaAtual } from "./lib/lojaScope";
import {
  podeMontarPainelCozinha,
  persistirLojaContextoSePronto,
} from "./lib/lojaContextoStorage";
import { nomeDaTela } from "./lib/modulos.js";
import { getCurrentCompanyPlan, MODULOS_LABEL, canAccessModule, getBlockedModuleMessage, bloqueadaPorAjuste, bloqueioAcessoEmpresa, avisoPagamentoPendente } from "./lib/plans";
import { usePreferenciasMenu } from "./lib/menuLateralPreferencias";
import { pedidoCombinaBuscaCompleta, itemCombinaBusca } from "./lib/buscaPedido";
import PedidoRapido from "./components/admin/PedidoRapido";
import { rotuloStatusPedido } from "./pages/pdv/pdvHelpers";
import { pedidosRealtimeGuard } from "./lib/pedidosRealtimeGuard";
import {
  identificacaoPedido,
  rotuloComanda,
  rotuloMesa,
  rotuloNumeroPedidoDia,
} from "./lib/numeroPedido";
import BlocoDoIfood from "./components/ifood/BlocoDoIfood.jsx";
import ConfirmModal from "./components/ConfirmModal.jsx";
import { ehDominioProducao } from "./lib/ehDominioProducao.js";
import { formatarDuracaoMin } from "./lib/duracaoMin.js";
import { OP_MODULOS } from "./lib/modulosOperacionais.js";
import CategoriaAdmin from "./pages/admin/CategoriaAdmin.jsx";
import CuponsAdmin from "./pages/admin/CuponsAdmin.jsx";
import SetoresCozinhaAdmin from "./pages/admin/SetoresCozinhaAdmin.jsx";
import ControleAcessosSecao from "./pages/admin/ControleAcessosSecao.jsx";
import OperacaoMobileView from "./pages/OperacaoMobileView.jsx";
import { SidebarTrilho } from "./components/admin/MenuLateral";
import {
  ADMIN_COZINHA_NAV, ACESSO_COZINHA, decidirAcessoCozinhaAdmin, aoAcionarCozinhaAdmin,
  filtrarBuscaTelas, montarSecoesBuscaAdmin,
} from "./lib/adminCozinhaNav";
import { aplicarRotaDoApp, irParaFallbackSeguroDoApp } from "./lib/appRota";
import { useRotasDoApp } from "./hooks/useRotasDoApp";
import { carregarCuponsDaLoja, criarAcoesCupom, filtrarCuponsDaLoja } from "./lib/appCupons";
import { criarAcoesCadastroCozinha } from "./lib/appCadastroCozinha";
import { criarAcoesPedidosPdv } from "./lib/appPedidosPdv";
import { criarAcoesFilaImpressao } from "./lib/appFilaImpressao";
import { criarAcoesCategorias } from "./lib/appCategorias";
import { criarAcoesUsuarios } from "./lib/appUsuarios";
import { criarAcoesLogin, restaurarSessaoDaAba } from "./lib/appLogin";
import {
  CHAVE_RESTORE_ONCE, CHAVE_SESSAO_ATIVA, MSG_SEM_MODULO_LIBERADO, abaInicialDoUsuario, acessosOperacionais, forcarUrlLogin,
  limparRedirectPosLogin, marcarSessaoAtiva, motivoBloqueioDaEmpresa, temAcessoOperacional, usuarioSemModuloLiberado,
} from "./lib/appSessaoLogin";
import { ehIdRelatorioValido, RELATORIOS_IDS, relatorioVisivelNaLoja } from "./lib/relatoriosNav";
import { TELAS_EXTERNAS_ADMIN, atalhoTelaExterna, ehAtalhoTelaExterna, podeAbrirTela } from "./lib/telasExternasAdmin.js";
import { lojaVendePorPeso } from "./lib/relatorios/vendasPorQuilo.js";
import { useUpgradeModais } from "./components/upgrade/UpgradeModais";
import { QRScannerModal } from "./components/QRScanner";
import { LogoPP } from "./components/BrandLogo";
import CampoDocumentoFiscal from "./components/CampoDocumentoFiscal";
import { mensagemErroAcesso, mensagemPorCodigoAuth } from "./login/authMessages";
import { acessosIniciaisDoPerfil, rotuloAcesso, textoBuscaUsuario } from "./lib/usuarioForm";

// Login por usuário (migration 298): nas listas o acesso aparece como
// "@usuario"; o e-mail só aparece quando é real (o interno nunca).
import { numeroWhatsAppValido } from "./lib/whatsappPedido";
import WhatsAppConfigAdmin from "./pages/admin/WhatsAppConfigAdmin";
import { useNaoLidasWhatsapp } from "./hooks/useNaoLidasWhatsapp";
import { useForaDaMetaWhatsapp } from "./hooks/useForaDaMetaWhatsapp";
import LoginPage from "./login/LoginPage";
import { entrarTelaCheia, sairTelaCheia } from "./app/telaCheia";
import PainelPedidos from "./app/PainelPedidos";
import CozinhaKds from "./app/CozinhaKds";
import { executarAutoTestes } from "./app/autoTestes";
import { RelatorioEstoque } from "./app/relatorios/RelatorioEstoque.jsx";
import { MesaAdmin } from "./app/MesaAdmin.jsx";
import { montarMenuDoAdmin } from "./app/menuDoAdmin.jsx";
import { AdminUserActions, MobileAdminDrawer, SidebarHeader, SidebarNavItems, juntarClasses } from "./app/MenuLateralAdmin.jsx";
import { RelatorioSatisfacao } from "./app/relatorios/RelatorioSatisfacao.jsx";
import { RelatorioPermanencia } from "./app/relatorios/RelatorioPermanencia.jsx";
import { CAMPO_FILTRO, ROTULO_FILTRO } from "./app/relatorios/estilosDosRelatorios.js";
import { RelatorioCupom } from "./app/relatorios/RelatorioCupom.jsx";
import { CupomNaoFiscalModal } from "./app/relatorios/CupomNaoFiscalModal.jsx";
import { CuponsProdutoModal } from "./app/relatorios/CuponsProdutoModal.jsx";
import { BadgeCliente, IconAcaoCliente } from "./app/relatorios/emblemas.jsx";
import { CLIENTE_STATUS, CLIENTE_TIER } from "./app/relatorios/coresDosEmblemas.js";
import { minutosEntreISO } from "./app/relatorios/tempoEContato.js";
import { ClientePerfilPainel } from "./app/relatorios/perfilCliente.jsx";
import { ModalVisualizarCupom } from "./app/relatorios/cupomVisual.jsx";
import { DropdownSelect } from "./app/relatorios/menusFlutuantes.jsx";
import { canAccess, createCartItem, itemDetails, orderTotal, pedidoAguardandoPagamento, semIfoodAberto, totalComTaxa } from "./app/pedidoUtil";
import { catalogoCrudAdd, catalogoCrudEditar, catalogoCrudRemover, fiscalCrudAdd, fiscalCrudEditar, fiscalCrudRemover } from "./app/crudCadastros";
import {
  ACESSOS_PADRAO,
  CARGOS_INICIAIS,
  CATEGORIAS_PADRAO,
  PEDIDOS_EXEMPLO,
  PRESETS_OPCOES,
  PRODUTOS_EXEMPLO,
  STATUS_TABLET_LABEL,
  TEMPOS_PREPARO,
  TIPOS_PRODUTO,
  USUARIOS_INICIAIS,
  detectarTipoProduto,
} from "./app/dadosIniciais";
import { gerarIdLocal, gerarTid } from "./app/idsLocais";
import { statusMap } from "./app/statusPedido";
import TabletCliente from "./app/TabletCliente";
export { ProdutoModal } from "./app/ProdutoModal";
import { isValidCommand } from "./app/comanda";
import TelaManutencao from "./components/TelaManutencao";
import { useStatusSistema } from "./hooks/useStatusSistema";
import { deveBloquearPorManutencao } from "./lib/sistemaStatus";
import { IconRelatorios, IconProdutos, IconMesas, IconPagamento, IconQr, IconCardapio, IconUsuarios, IconPermissoes, IconEmpresa, IconBusca, IconPromocao, IconComanda, IconCheck, IconAlerta, IconCarteira, IconRecibo, IconImpressora, IconRelogio } from "./components/PrimeIcons";
import { PageHeader, PrimeButton, EmptyState, FilterChip, CAMPO_LABEL_CLS, CAMPO_INPUT_CLS, CAMPO_SELECT_CLS, CampoMoeda, CampoPeriodo, PrimeModal } from "./components/Prime";
import CaixaSessaoAdmin from "./pages/admin/CaixaSessaoAdmin";
import PagamentoAdmin from "./pages/admin/PagamentoAdmin";
import ConfiguracoesAdmin from "./pages/admin/ConfiguracoesAdmin";
import MeuPlanoAdmin from "./pages/admin/MeuPlanoAdmin";
import MinhaEmpresaAdmin from "./pages/admin/MinhaEmpresaAdmin";
import VersoesAdmin from "./pages/admin/VersoesAdmin";
import UsuariosAdmin from "./pages/admin/UsuariosAdmin";
import CargosAdmin from "./pages/admin/CargosAdmin";
import PermissoesAdmin from "./pages/admin/PermissoesAdmin";
import UsuarioAcessoAdmin from "./pages/admin/UsuarioAcessoAdmin";
import AuditoriaAdmin from "./pages/admin/AuditoriaAdmin";
import EmpresasAdmin from "./pages/admin/EmpresasAdmin";
import LicencasAdmin from "./pages/admin/LicencasAdmin";
import CentralFiscalAdmin from "./pages/admin/CentralFiscalAdmin";
import LojaFiscalConfig from "./pages/admin/TributacaoAdmin";
import LojaNfcePreValidacao from "./pages/admin/TestesNfceAdmin";
import FiscalAdmin from "./pages/admin/CadastrosFiscaisAdmin";
import { PP_INP, PP_LBL } from "./lib/classesCampoAdmin.js";
import { fallbackImage } from "./lib/fallbackImage.js";
import { soDigitos } from "./lib/soDigitosTexto.js";
import { formatarDataBR } from "./lib/formatarDataBR.js";
import { PLANO_WHATS } from "./lib/contatoComercial.js";
import { formatarDoc } from "./lib/formatarDoc.js";
import { emitirNotaDaVenda } from "./lib/fiscal/emissaoPdv";
import { paraCentavos, deCentavos } from "./lib/fiscal/vendaFiscal";
import { consultarCnpj } from "./lib/cnpjLookup";
import { AvisoErro, BarraDeAcoes, BotaoAcao, Carregando, Cartao, Composicao, Dado, GradeIndicadores, GraficoColunas, Indicador, Paginador, Ranking, SituacaoDados, Vazio } from "./components/graficos/Graficos.jsx";
import { ContextoDadosVendas, useDadosVendas } from "./components/graficos/contextoDados.js";
import { totalPedido, intervaloPeriodo, canalDoPedido, concentracao, ehPago, intervaloAnterior, mapaDeProdutos, margemDosPedidos, media as mediaDe, mediana, pedidosNoIntervalo, resumoVendas, variacaoPct } from "./lib/relatorios/analiseVendas.js";
import { baixarCsv, escHtml } from "./lib/relatorios/exportacao.js";
import FiltroPeriodo from "./components/FiltroPeriodo.jsx";
import { dataLocal, hojeISO as hojeLocal, horaCurta } from "./lib/periodos.js";
import LojaCadastroModal from "./components/admin/loja/LojaCadastroModal";
import { normalizarFuncionamento, gradeDoCanal, avaliarFuncionamentoLoja } from "./lib/horarioFuncionamentoService";
import { useUserSessionHeartbeat } from "./hooks/useUserSessionHeartbeat.js";
import { useSessaoAuthPerdida } from "./hooks/useSessaoAuthPerdida";
import { MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO } from "./lib/sessaoAuth";
import { useAccessPageTracking } from "./hooks/useAccessPageTracking.js";
import { encerrarSessaoAcesso, limparSessionToken, registrarLoginNegado, verificarDispositivoBloqueado } from "./lib/accessControl/api";
import { ACCESS_EVENT, MSG_DISPOSITIVO_BLOQUEADO } from "./lib/accessControl/constants";
import { resolverTelaAcesso } from "./lib/accessControl/screens.js";
import { obterDeviceIdEstavel } from "./lib/accessControl/deviceInfo.js";
import { liberarMesaDispositivoNoLogout, infoAparelhoAtual } from "./lib/deviceLifecycle";
import EstacaoImpressaoAuto from "./components/EstacaoImpressaoAuto.jsx";
import { montarFilasImpressaoPedido } from "./lib/impressaoCozinha.js";
import { normalizarRespostaCupom, validarCupomLocal } from "./pages/pdv/pdvCupomValidacao";
import { imprimirComprovanteConvenio } from "./pages/pdv/pdvCuponsTermicos";
import { // estilos e cores compartilhados do painel
  AVATAR_USUARIO,
  AVISO_EMPRESA_CAIXA,
  AVISO_LARANJA_SUAVE,
  AVISO_SEM_CADASTRO,
  BARRA_PETROLEO,
  BOTAO_ADICIONAR_BRANCO,
  BOTAO_CRIAR_GRUPO,
  BOTAO_EDITAR_RECOMPENSA,
  BOTAO_LIMPAR_FILTROS,
  BOTAO_PADRAO_LEGADO,
  BRANCO_CSS,
  CAIXA_ESTOQUE_BAIXO,
  CAIXA_ESTOQUE_BASE,
  CAIXA_ESTOQUE_OK,
  CAIXA_INFO_LARANJA,
  CAIXA_INFO_PETROLEO,
  CAIXA_PETROLEO_SUAVE,
  CAMPO_BUSCA_ARREDONDADO_XL,
  CARTAO_ABA_ATIVO,
  CARTAO_ABA_BASE,
  CARTAO_ABA_INATIVO,
  CARTAO_ABA_MOBILE_INATIVO,
  CARTAO_ADMIN,
  CARTAO_ADMIN_FOLGADO,
  CARTAO_INDICADOR,
  CARTAO_PRODUTO_TOPO,
  CARTAO_USUARIO,
  CATEGORIA_LINHA,
  CHIP_NEUTRO,
  FUNDO_BRANCO,
  FUNDO_LARANJA,
  ICONE_LARANJA_10,
  ICONE_LARANJA_6,
  ICONE_LARANJA_7,
  ICONE_LARANJA_9,
  ICONE_PETROLEO_7,
  ICONE_VAZIO_EMPRESA,
  ITEM_ATALHO_ATIVO,
  ITEM_ATALHO_BASE,
  LARANJA,
  LINHA_ETAPA_PETROLEO,
  LINHA_ITEM_BRANCA,
  MENU_ACAO_ABERTO,
  MENU_ACAO_BASE,
  MENU_ACAO_FECHADO,
  MOLDURA_FOTO_64,
  MOLDURA_FOTO_80,
  NOME_USUARIO,
  OPCAO_CATEGORIA_LIVRE,
  OPCAO_CATEGORIA_MARCADA,
  OPCAO_PETROLEO_LIVRE,
  OPCAO_PETROLEO_MARCADA,
  PETROLEO,
  PONTO_BASE_6,
  PONTO_LARANJA_6,
  PONTO_LARANJA_8,
  SELETOR_EMPRESA_ABERTO,
  SELETOR_EMPRESA_BASE,
  SELETOR_EMPRESA_FECHADO,
  SELETOR_EMPRESA_ICONE,
  SELETOR_EMPRESA_LISTA,
  SELETOR_EMPRESA_OPCAO_BASE,
  SELO_ACESSO_TOTAL,
  SELO_CHAMADO_LARANJA,
  SELO_CHAMADO_LARANJA_TEXTO_PETROLEO,
  SELO_FISCAL_BASE,
  SELO_FISCAL_PRONTO,
  SELO_INATIVO,
  SELO_LARANJA,
  SELO_LARANJA_TEXTO_PETROLEO,
  SELO_OBRIGATORIO,
  SELO_PETROLEO,
  SETA_SELETOR_BASE,
  TAG_PETROLEO,
  TEXTO_AVISO_CINZA,
  TEXTO_ITEM_ATALHO_BASE,
  TEXTO_MUTED_11,
  TEXTO_PADRAO,
  TEXTO_PETROLEO,
  TITULO_LARANJA,
  TITULO_PETROLEO,
} from "./lib/estilosAdmin.js";
import { marcarCargaInicial } from "./lib/tempoReal.js";
import { sessaoEntreAbas } from "./lib/sessaoEntreAbas.js";
import preguicoso from "./components/preguicoso.jsx";
import { sefazAvisoApi } from "./lib/sefazAvisoWhatsapp";
import FallbackPainel from "./components/FallbackPainel.jsx";
import SeletorDiasSemana from "./components/common/SeletorDiasSemana.jsx";
import { Activity, CircleHelp, ClipboardList, Clock, TrendingUp, CheckCircle2, Hourglass, Receipt, Wallet, SearchX, Star, Scale, ChevronRight, Store, ShoppingBag, Download, LockKeyhole, Copy, Crown, Eye, MessageCircle, Package, Phone, Repeat, SlidersHorizontal, UserPlus, Users } from "lucide-react";

// Metadados VISUAIS do submenu lateral de Relatórios (Microgate 04): os rótulos
// aparecem no menu e no título contextual da tela. Ids, paths e slugs vêm
// exclusivamente de src/lib/relatoriosNav.js (RELATORIOS_IDS) e nunca são
// duplicados aqui.
// Telas do painel baixadas só quando abertas (o login e a operação carregam mais rápido).
const ImpressoesCozinhaAdmin = React.lazy(() => import("./pages/admin/ImpressoesCozinhaAdmin"));
const SetorImpressorasAdmin = React.lazy(() => import("./pages/admin/SetorImpressorasAdmin"));
const FiscalCaixaAdmin = React.lazy(() => import("./pages/admin/FiscalCaixaAdmin"));
const EntregadoresAdmin = React.lazy(() => import("./pages/admin/EntregadoresAdmin"));
const LandingAnalyticsAdmin = React.lazy(() => import("./pages/admin/LandingAnalyticsAdmin"));
const AtendimentoWhatsAppAdmin = React.lazy(() => import("./pages/admin/AtendimentoWhatsAppAdmin"));
const CrmClientesAdmin = React.lazy(() => import("./pages/admin/CrmClientesAdmin"));
const CrmWhatsAppAdmin = React.lazy(() => import("./pages/admin/CrmWhatsAppAdmin"));
const CaptacaoFriaAdmin = React.lazy(() => import("./pages/admin/CaptacaoFriaAdmin"));
const AgenteVendasAdmin = React.lazy(() => import("./pages/admin/AgenteVendasAdmin"));
const DashboardGerencial = React.lazy(() => import("./pages/admin/DashboardGerencial"));
const RelatorioVisaoGeral = React.lazy(() => import("./pages/admin/relatorios/RelatorioVisaoGeral.jsx"));
const RelatorioControleCanais = React.lazy(() => import("./pages/admin/relatorios/RelatorioControleCanais.jsx"));
const RelatorioVendas = React.lazy(() => import("./pages/admin/relatorios/RelatorioVendas.jsx"));
const RelatorioVendasPorQuilo = React.lazy(() => import("./pages/admin/relatorios/RelatorioVendasPorQuilo.jsx"));
const HistoricoVendas = React.lazy(() => import("./pages/admin/relatorios/HistoricoVendas.jsx"));
const PontosUsadosVencidos = React.lazy(() => import("./pages/admin/fidelidade/PontosUsadosVencidos.jsx"));
const HistoricoDoCliente = React.lazy(() => import("./pages/admin/fidelidade/HistoricoDoCliente.jsx"));
const MovimentacoesEstoque = React.lazy(() => import("./pages/admin/relatorios/MovimentacoesEstoque.jsx"));
const CopilotoIA = React.lazy(() => import("./pages/admin/CopilotoIA.jsx"));
const AtualizarProducaoAdmin = React.lazy(() => import("./pages/admin/AtualizarProducaoAdmin"));
const MonitoramentoBancoAdmin = React.lazy(() => import("./pages/admin/MonitoramentoBancoAdmin"));
const IntegracoesAdmin = React.lazy(() => import("./pages/admin/IntegracoesAdmin"));

// Operação (caixa, cozinha, bar), telas fiscais e comandas: baixadas no primeiro uso.
const CashierPdv = preguicoso(
  () => import("./pages/pdv/CashierPdv"),
  "Abrindo o caixa…",
  { tela: true },
);
const EmissaoFiscalConfig = preguicoso(() => import("./components/admin/fiscal/EmissaoFiscalConfig.jsx"));
const TabelaIbptConfig = preguicoso(() => import("./components/admin/fiscal/TabelaIbptConfig.jsx"));
const PainelFiscal = preguicoso(() => import("./components/admin/fiscal/PainelFiscal.jsx"));
const MonitorSefaz = preguicoso(() => import("./components/admin/fiscal/MonitorSefaz.jsx"));
const IfoodAdmin = preguicoso(() => import("./pages/admin/IfoodAdmin.jsx"));
const IfoodAlerta = preguicoso(() => import("./components/admin/IfoodAlerta.jsx"));
const ComoFuncionaFiscal = preguicoso(() => import("./components/admin/fiscal/ComoFuncionaFiscal.jsx"));
const DadosEmpresaFiscal = preguicoso(() => import("./components/admin/fiscal/DadosEmpresaFiscal.jsx"));
const NotasFiscaisEmitidas = preguicoso(() => import("./components/admin/fiscal/NotasFiscaisEmitidas.jsx"));
const CancelamentoNfce = preguicoso(() => import("./components/admin/fiscal/CancelamentoNfce.jsx"));
const CancelamentoNfe = preguicoso(() => import("./components/admin/fiscal/CancelamentoNfe.jsx"));
const XmlsFiscais = preguicoso(() => import("./components/admin/fiscal/XmlsFiscais.jsx"));
const VendasSemNotaFiscal = preguicoso(() => import("./components/admin/fiscal/VendasSemNotaFiscal.jsx"));
const GeradorComandas = preguicoso(() => import("./components/QRComandas").then((m) => ({ default: m.GeradorComandas })));

// Rótulos do submenu na ordem alfabética das chaves; a ordem de exibição vem
// de RELATORIOS_IDS.
const RELATORIOS_SUBMENU_LABELS = {
  canais: "Canais",
  clientes: "Clientes",
  cupom: "Cupom / Mesa / Comanda",
  estoque: "Estoque",
  geral: "Visão geral",
  permanencia: "Permanência",
  quilo: "Vendas por quilo",
  satisfacao: "Satisfação",
  vendas: "Vendas",
};
const RELATORIOS_SUBMENU_ITENS = Object.freeze(
  RELATORIOS_IDS.map((id) => Object.freeze({ id, label: RELATORIOS_SUBMENU_LABELS[id] })),
);

// Aparência dos status do pedido e rótulos do tablet: continuam exportados daqui.
export { statusMap, STATUS_TABLET_LABEL, itemDetails };

export { formatCurrency };

// Duração humana em minutos (42 → "42min", 2788 → "46h 28min"): ver lib/duracaoMin.js.
export { formatarDuracaoMin };

// A regra de formato da comanda vive em app/comanda.js; continua exportada daqui.
export { isValidCommand };

// Regras do "Modo de uso da empresa" (migration 026: interno | externo | ambos).
// São as únicas fontes da verdade para habilitar o QR por mesa (recurso local)
// ou o link/pedido externo. Ficam aqui para que o admin (CardapioExternoAdmin) e
// o cardápio público (CardapioPublico.jsx) nunca dupliquem a condicional; o
// backend repete a mesma regra em public.pub_validar_pedido_mesa (migration 065).
const MODOS_COM_QR_DE_MESA = ["interno", "ambos"];
const MODOS_COM_PEDIDO_EXTERNO = ["externo", "ambos"];
export function qrMesaEnabled(modoUso) {
  return MODOS_COM_QR_DE_MESA.includes(modoUso);
}
export function externalOrderingEnabled(modoUso) {
  return MODOS_COM_PEDIDO_EXTERNO.includes(modoUso);
}
// Documento (CNPJ/CPF) — utilitários
function docValido(s) { const d = soDigitos(s); return d.length === 11 || d.length === 14; }
// Identificador estável do aparelho (guardado no localStorage); usado nas versões e no bloqueio de acesso.
const obterDeviceId = () => obterDeviceIdEstavel();

// Erros de INTEGRIDADE do heartbeat de dispositivo (migration 125): mesa tomada
// por outro aparelho, ou sessão local que não bate mais com a registrada no
// servidor. Ao contrário das falhas transitórias (rede, RPC ainda sem sessão
// pronta), estes NÃO podem ser tolerados em silêncio quando o tablet ainda acha
// que está vinculado a uma mesa: é preciso forçar nova seleção, em vez de seguir
// como se ele fosse dono da mesa.
const ERROS_DE_INTEGRIDADE_DA_MESA = /mesa_em_uso_outro_dispositivo|device_session_mismatch/;
export function erroExigeNovaSelecaoMesa(mensagemErro) {
  return ERROS_DE_INTEGRIDADE_DA_MESA.test(String(mensagemErro || ""));
}

const ERRO_CARGA_VENDAS = "Não foi possível atualizar os dados de vendas. Verifique a conexão e tente novamente.";

// Seções do admin exclusivas do administrador geral (superAdmin) — acesso
// direto por URL também cai no dashboard para quem não é superAdmin.
// Abas operacionais que releem pedidos (e, com o tablet, produtos) enquanto estão abertas.
const ABAS_RELEITURA_PEDIDOS = ["kitchen", "panel", "cashier", "opmobile"];
const ABAS_RELEITURA_PRODUTOS = [...ABAS_RELEITURA_PEDIDOS, "tablet"];
// Origem registrada na fila de impressão dos pedidos feitos no tablet.
const ORIGEM_FILA_TABLET = "tablet";
// Encerra a sessão engolindo qualquer falha do logout (usado nos encerramentos automáticos).
async function sairIgnorandoFalha(logoutRef) {
  try {
    await logoutRef.current();
  } catch { /* ignore */ }
}
const MSG_IMPRESSORA_CATEGORIA_OBRIGATORIA = "Selecione a impressora da categoria (obrigatória).";
const SECOES_SUPERADMIN = ["integracoes", "controle-acessos", "audiencia-landing", "atualizar-producao", "monitoramento-banco", "licencas", "central-fiscal", "lojas", "auditoria", "ambientes", "manutencao"];

if (typeof window !== "undefined") executarAutoTestes();

// Mensagem (toast) sem texto: estado inicial e o que clearMessage() restaura.
const MENSAGEM_VAZIA = { type: "", text: "" };

// Aviso padrão das ações que exigem o acesso administrativo.
const MSG_SEM_PERMISSAO_ADMIN = "Usuário sem permissão administrativa.";
// Aviso genérico de ação sem permissão (cozinha, caixa).
const MSG_SEM_PERMISSAO = "Usuário sem permissão.";

function Metric({ label, value }) {
  return (
    <div
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <p
        className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400"
      >
        {label}
      </p>
      <p className="mt-1 text-base font-semibold text-slate-900">{value}</p>
    </div>
  );
}

export default function RestaurantePedidoApp() {
  // Todos os estados começam VAZIOS: os dados sempre vêm do Supabase.
  const [accesses, setAccesses] = useState([]);
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ usuario: "", password: "" });
  const [activeTab, setActiveTab] = useState("tablet");
  const [cozinhaSetorInicial, setCozinhaSetorInicial] = useState(null); // "Filtrar cozinha" (tela de Setores → painel)
  const [cozinhaBloqueadaPlano, setCozinhaBloqueadaPlano] = useState(false);
  const [opmobileTab, setOpmobileTab] = useState("central"); // sub-aba da Operação Mobile (rotas /operacional/*)
  // `productsAll` e `ordersAll` trazem todas as lojas; `products` e `orders`
  // (mais abaixo) já são filtrados pela loja atual.
  const [productsAll, setProducts] = useState([]);
  const [ordersAll, setOrders] = useState([]);
  const [formasPagamento, setFormasPagamento] = useState([]);
  const [categoriasDb, setCategoriasDb] = useState([]);
  const [lojas, setLojas] = useState([]);
  const [cargos, setCargos] = useState([]);
  const [mesas, setMesas] = useState([]);
  // falha ao carregar (RPC), distinta de "zero mesas" (migration 122)
  const [mesasErro, setMesasErro] = useState("");
  const [clientes, setClientes] = useState([]);
  const [empresasConvenioGlobal, setEmpresasConvenioGlobal] = useState([]); // razão social/CNPJ p/ o comprovante assinado do PDV (258/267)
  const [dispositivos, setDispositivos] = useState([]);
  const [comandas, setComandas] = useState([]); // comandas geradas (registro para validação)
  const [comandasCarregadas, setComandasCarregadas] = useState(false); // a tabela da migration 019 existe?
  const [planos, setPlanos] = useState([]);                // catálogo de planos (migration 037)
  const [assinaturas, setAssinaturas] = useState([]);      // assinatura por empresa
  const [planoModulos, setPlanoModulos] = useState([]);    // vínculo plano × módulo
  const [liberacoes, setLiberacoes] = useState([]);        // ajustes por empresa (migration 326)
  const [promocoes, setPromocoes] = useState([]);          // promoções por empresa (migration 039)
  const [cupons, setCupons] = useState([]); // cupons de desconto por loja (migrations 075/121)
  const [cuponsErro, setCuponsErro] = useState(""); // falha ao carregar (RPC), distinta de "zero cupons"
  const [gruposOpcoes, setGruposOpcoes] = useState([]);    // grupos de adicionais/variações (migration 040)
  const [opcoes, setOpcoes] = useState([]);                // opções dos grupos
  const [fiscalIcms, setFiscalIcms] = useState([]);        // regras de ICMS (migration 081)
  const [fiscalNcm, setFiscalNcm] = useState([]);          // NCMs, cada um vincula uma regra de ICMS (migration 081)
  const [fiscalCfop, setFiscalCfop] = useState([]);        // CFOP (migration 082)
  const [fiscalPis, setFiscalPis] = useState([]);          // PIS (migration 082)
  const [fiscalCofins, setFiscalCofins] = useState([]);    // COFINS (migration 082)
  const [fiscalIpi, setFiscalIpi] = useState([]);          // IPI (migration 082)
  const [fiscalCest, setFiscalCest] = useState([]);        // CEST (migration 082)
  const [fiscalLoteLog, setFiscalLoteLog] = useState([]);  // histórico de atualização em lote (migration 084)
  // Central Fiscal Prime — catálogos GLOBAIS (migration 085, só super admin)
  const [catNcm, setCatNcm] = useState([]);
  const [catCest, setCatCest] = useState([]);
  const [catCfop, setCatCfop] = useState([]);
  const [catCstIcms, setCatCstIcms] = useState([]);
  const [catCsosn, setCatCsosn] = useState([]);
  const [catCstPis, setCatCstPis] = useState([]);
  const [catCstCofins, setCatCstCofins] = useState([]);
  const [fiscalRegras, setFiscalRegras] = useState([]);        // regras fiscais (migration 086)
  const [fiscalRegraVersoes, setFiscalRegraVersoes] = useState([]); // versões das regras
  const [lojaFiscalRegras, setLojaFiscalRegras] = useState([]); // config fiscal importada por loja (migration 087)
  const [fiscalTemplates, setFiscalTemplates] = useState([]);   // templates por segmento (migration 104)
  const [fiscalTemplateRegras, setFiscalTemplateRegras] = useState([]); // vínculos template×regra
  const [setoresCozinha, setSetoresCozinha] = useState([]); // setores de cozinha (migration 041)
  const [impressoesCozinha, setImpressoesCozinha] = useState([]); // fila de impressão por setor (migration 077)
  const [impressoras, setImpressoras] = useState([]); // impressoras cadastradas nos setores (migration 078)
  const [caixas, setCaixas] = useState([]);                // sessões de caixa (migration 042)
  const [operadoresCaixa, setOperadoresCaixa] = useState([]); // operadores do caixa (migration 266)
  const [fidRegras, setFidRegras] = useState([]);          // fidelidade: regras (migration 043)
  const [fidRecompensas, setFidRecompensas] = useState([]); // fidelidade: recompensas
  const [fidTransacoes, setFidTransacoes] = useState([]);  // fidelidade: transações de pontos
  const [pesquisas, setPesquisas] = useState([]);          // pesquisas de satisfação (migration 059)
  const [chamados, setChamados] = useState([]);            // chamados de mesa (migration 044)
  const [auditoria, setAuditoria] = useState([]);          // trilha de auditoria (migration 045)
  // Começa neutro até o bootstrap trazer o usuário autenticado e as lojas
  // autorizadas. O localStorage não autoriza nada: o valor só entra em
  // lojaContexto depois de hidratarLojaContextoPersistido.
  const [lojaContexto, setLojaContexto] = useState(null);
  const [lojaContextoHydrated, setLojaContextoHydrated] = useState(false);
  // Aviso "Sistema em atualização" (migration 172): consultado a cada 30 s.
  const { status: statusSistema } = useStatusSistema();
  useEffect(() => {
    persistirLojaContextoSePronto({
      hydrated: lojaContextoHydrated,
      user: currentUser,
      lojaId: lojaContexto,
    });
  }, [lojaContextoHydrated, currentUser, lojaContexto]);
  const [dbReady, setDbReady] = useState(false);
  // Falha REAL de backend (timeout ou rede durante a carga autenticada). É
  // diferente de "ainda sem sessão", que não deve acender o aviso de offline na
  // tela de login (ver o bootstrap abaixo e o guard C1 da LoginPage).
  const [erroBackend, setErroBackend] = useState(false);
  // Estado do canal realtime de pedidos (indicador do Caixa).
  const [conexaoOk, setConexaoOk] = useState(true);
  const [loading, setLoading] = useState(true);
  // Situação da carga de pedidos/produtos mostrada no Dashboard e nos Relatórios.
  const [cargaVendas, setCargaVendas] = useState({ carregando: false, erro: "" });
  // Pedido que está sendo marcado como entregue agora (desabilita o botão dele).
  const [entregandoId, setEntregandoId] = useState(null);
  // Trava síncrona contra clique duplo e corrida (mesmo padrão do checkout público).
  const entregandoRef = useRef(false);
  // Status de cozinha em andamento: um Set por pedido permite atualizar
  // pedidos diferentes ao mesmo tempo, mas barra clique duplo/RPC concorrente
  // no MESMO pedido.
  const [statusAtualizandoIds, setStatusAtualizandoIds] = useState(() => new Set());
  const statusAtualizandoRef = useRef(new Set());
  // Trava síncrona por ID: impede RPC concorrente no mesmo acesso
  // (duplo clique / resposta fora de ordem) — mesmo padrão de statusAtualizandoRef.
  const accessTogglingRef = useRef(new Set());
  // Rastreia a origem da última confirmação Realtime por acesso: cada mudança
  // de valor vinda do servidor incrementa a geração do ID. Um rollback local
  // só é aplicado se a geração não mudou desde o início da operação otimista
  // — evita sobrescrever um estado remoto mais recente (igual ou diferente).
  const accessRemoteRef = useRef(new Map());
  const accessRemoteGenRef = useRef(0);
  function handleAcessosRemoto(lista) {
    const prev = accessRemoteRef.current;
    const next = new Map();
    for (const a of lista) {
      const anterior = prev.get(a.id);
      if (anterior && anterior.value !== a.active) {
        accessRemoteGenRef.current += 1;
        next.set(a.id, { value: a.active, gen: accessRemoteGenRef.current });
      } else {
        next.set(a.id, anterior || { value: a.active, gen: 0 });
      }
    }
    accessRemoteRef.current = next;
    setAccesses(lista);
  }
  const [scannerAberto, setScannerAberto] = useState(false); // leitor de QR da comanda (tablet)

  // ── Carga inicial + Realtime de todas as tabelas ────
  useEffect(() => {
    setLoading(true);
    let unsubs = [];
    // R21: guard específico do ciclo de acessos — se o unmount ocorrer
    // enquanto o bootstrap assíncrono ainda está em voo, impede a criação
    // tardia da assinatura de tab_acessos (que, criada após o cleanup já
    // ter rodado com `unsubs` vazio, nunca seria removida).
    let acessosCancelado = false;

    async function iniciar() {
      try {
        // Sob Supabase Auth, garante que a sessão (JWT) esteja anexada ANTES de
        // carregar os dados — assim, com RLS estrita, vêm os dados da empresa.
        // Sem sessão (usuário ainda não logou), as tabelas administrativas estão
        // protegidas por RLS: ler como anon devolve 42501 (permission denied),
        // que NÃO significa "backend indisponível" — é o esperado. Nesse caso o
        // carregamento protegido é pulado (nenhuma consulta nem Realtime nessas
        // tabelas como anon) e a tela de login aparece normal, sem aviso de
        // offline. Os dados reais chegam com o JWT do usuário logo após o login
        // (reload em /login com `pp_restore_once`, que refaz este bootstrap já
        // com sessão ativa).
        //
        // O supabase-js guarda o JWT no localStorage por conta própria, então
        // pode sobrar uma sessão lá (aba fechada sem logout, restauração de
        // ambiente...) sem que o marcador PRÓPRIO do app (`pp_sessao_ativa`, no
        // sessionStorage da aba) diga que há sessão. Tratar esse JWT órfão como
        // sessão real faria o lote protegido rodar com um token que pode falhar
        // (RLS/claims), cair no catch geral e acender `erroBackend`: um falso
        // "backend offline" na tela de login, mesmo com o backend saudável (o
        // JWT novo do login funciona logo em seguida). Por isso só confiamos em
        // `aguardarSessao()` quando o marcador da aba também existe — o mesmo
        // padrão do efeito de restauração de sessão mais abaixo.
        let sessaoAuth = null;
        if (usandoSupabaseAuth()) {
          let marcadorSessaoAtiva = false;
          try {
            marcadorSessaoAtiva =
              sessionStorage.getItem(CHAVE_SESSAO_ATIVA) === "1" ||
              sessionStorage.getItem(CHAVE_RESTORE_ONCE) === "1";
          } catch { /* sem acesso ao sessionStorage */ }
          if (marcadorSessaoAtiva) {
            try { sessaoAuth = await aguardarSessao(); } catch { sessaoAuth = null; }
          }
          if (!sessaoAuth) {
            // Sem marcador da aba (ou sem sessão real) isso não é falha de
            // backend: um `erroBackend` deixado por um ciclo anterior
            // (ex.: StrictMode) não pode acender o aviso aqui.
            setLoading(false);
            setErroBackend(false);
            return;
          }
        }
        // Carrega tudo em paralelo — com timeout de segurança: se o Supabase
        // travar (sem responder nem falhar), a corrida rejeita em ~10s e o app
        // cai no fallback local (catch abaixo), garantindo que a tela de login
        // SEMPRE apareça (com o aviso de offline) em vez de spinner infinito.
        const comTimeout = (p, ms) => Promise.race([
          p,
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
        ]);
        const [prods, usrs, accs, ords] = await comTimeout(Promise.all([
          fetchProdutos(), fetchUsuarios(), fetchAcessos(), fetchPedidos(),
        ]), 10000);
        setProducts(prods);
        setUsers(usrs);
        setAccesses(accs);
        setOrders(ords);
        // Dados complementares em paralelo (antes eram mais de trinta buscas em fila).
        // Cada um é tolerante: tabela de uma migration pendente não impede os demais.
        // Mesas e cupons ficam nos efeitos próprios (dependem da loja em foco).
        const opcional = (buscar, aplicar) => Promise.resolve().then(buscar).then(aplicar).catch(() => {});
        const complementares = Promise.all([
          opcional(fetchFormasPagamento, setFormasPagamento),
          opcional(fetchCategorias, setCategoriasDb),
          opcional(fetchLojas, setLojas),
          opcional(fetchCargos, setCargos),
          opcional(fetchClientes, setClientes),
          opcional(fetchEmpresasConvenio, setEmpresasConvenioGlobal),
          opcional(fetchDispositivos, setDispositivos),
          opcional(fetchComandas, (lista) => { setComandas(lista); setComandasCarregadas(true); }),
          opcional(fetchPlanos, setPlanos),
          opcional(fetchAssinaturas, setAssinaturas),
          opcional(fetchPlanoModulos, setPlanoModulos),
          opcional(fetchLiberacoes, setLiberacoes),
          opcional(fetchPromocoes, setPromocoes),
          opcional(fetchGruposOpcoes, setGruposOpcoes),
          opcional(fetchOpcoes, setOpcoes),
          opcional(fetchSetoresCozinha, setSetoresCozinha),
          // Carga inicial de Setor Impressoras (ausente até aqui): sem ela, a lista fica vazia
          // em todo login novo até o admin criar/editar uma impressora NESSA sessão — o
          // escutarImpressoras (Realtime) assume que essa carga já aconteceu (aoAssinar/tempoReal.js)
          // e por isso pula a releitura na primeira conexão do canal.
          opcional(() => fetchImpressoras(lojaAtual), setImpressoras),
          opcional(() => fetchImpressoesCozinha(lojaAtual), setImpressoesCozinha),
          opcional(() => fetchCaixas(null), setCaixas),
          opcional(() => fetchOperadoresCaixa(null), setOperadoresCaixa),
          opcional(fetchFidelidadeRegras, setFidRegras),
          opcional(fetchFidelidadeRecompensas, setFidRecompensas),
          opcional(() => fetchFidelidadeTransacoes(null), setFidTransacoes),
        ]);
        // Catálogo fiscal completo (19 tabelas) + chamados/auditoria/pesquisas: só usados
        // por telas administrativas de baixo tráfego (Fiscal, Central Fiscal, Chamados,
        // Auditoria — super-admin only, Satisfação). Buscados à parte, SEM entrar na
        // corrida que seguraria a 1ª tela (abaixo) — a tela principal não precisa esperar
        // por eles; chegam em segundo plano e populam o estado quando a tela certa for aberta.
        const adiaveis = Promise.all([
          opcional(fetchFiscalIcms, setFiscalIcms),
          opcional(fetchFiscalCfop, setFiscalCfop),
          opcional(fetchFiscalPis, setFiscalPis),
          opcional(fetchFiscalCofins, setFiscalCofins),
          opcional(fetchFiscalIpi, setFiscalIpi),
          opcional(fetchFiscalCest, setFiscalCest),
          opcional(fetchFiscalLoteLog, setFiscalLoteLog),
          opcional(fetchCatNcm, setCatNcm),
          opcional(fetchCatCest, setCatCest),
          opcional(fetchCatCfop, setCatCfop),
          opcional(fetchCatCstIcms, setCatCstIcms),
          opcional(fetchCatCsosn, setCatCsosn),
          opcional(fetchCatCstPis, setCatCstPis),
          opcional(fetchCatCstCofins, setCatCstCofins),
          opcional(fetchFiscalRegras, setFiscalRegras),
          opcional(fetchFiscalRegraVersoes, setFiscalRegraVersoes),
          opcional(fetchLojaFiscalRegras, setLojaFiscalRegras),
          opcional(fetchFiscalTemplates, setFiscalTemplates),
          opcional(fetchFiscalTemplateRegras, setFiscalTemplateRegras),
          opcional(() => fetchChamados(null), setChamados),
          opcional(() => fetchAuditoria(null), setAuditoria),
          opcional(fetchPesquisas, setPesquisas),
        ]);
        // Uma busca travada não segura a abertura: segue após 8 s e aplica quando chegar.
        await Promise.race([complementares, new Promise((seguir) => setTimeout(seguir, 8000))]);
        setLoading(false);
        setDbReady(true);
        void adiaveis; // cada item já é tolerante (opcional()); só não entra na corrida acima

        // A partir daqui os dados chegam em tempo real (Realtime), sem recarregar
        // (o que acabou de ser carregado não é lido de novo só porque o canal conectou).
        marcarCargaInicial();
        unsubs = [
          escutarProdutos(setProducts),
          escutarUsuarios(setUsers),
          // R21 (PR #44): não cria a assinatura de acessos se o unmount já ocorreu
          // durante o bootstrap; a geração remota protege o rollback do toggle.
          acessosCancelado ? null : escutarAcessos(handleAcessosRemoto),
          escutarPedidos(setOrders, (status) => setConexaoOk(status !== "TIMED_OUT" && status !== "CHANNEL_ERROR" && status !== "CLOSED")),
        ];
        try { unsubs.push(escutarFormasPagamento(setFormasPagamento)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarCategorias(setCategoriasDb)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarLojas(setLojas)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarCargos(setCargos)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        // Mesas: tab_mesas foi fechada a clientes na migration 122, então não há
        // Realtime direto — veja o useEffect dedicado junto de addMesa/editarMesa.
        try { unsubs.push(escutarClientes(setClientes)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarEmpresasConvenio(setEmpresasConvenioGlobal)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        // Aparelhos: releitura periódica no useEffect abaixo (só com usuário logado).
        try { unsubs.push(escutarComandas(setComandas)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarAssinaturas(setAssinaturas)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarLiberacoes(setLiberacoes)); } catch { /* sem realtime: fica a carga inicial */ }
        try { unsubs.push(escutarPromocoes(setPromocoes)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        // Cupons: tab_cupons foi fechada a clientes na migration 121, então não há
        // Realtime direto — veja o useEffect dedicado junto de cuponsLoja.
        try { unsubs.push(escutarGruposOpcoes(setGruposOpcoes)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarOpcoes(setOpcoes)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarFiscalIcms(setFiscalIcms)); } catch { /* migration 081 pendente */ }
        try { unsubs.push(escutarFiscalCfop(setFiscalCfop)); } catch { /* migration 082 pendente */ }
        try { unsubs.push(escutarFiscalPis(setFiscalPis)); } catch { /* migration 082 pendente */ }
        try { unsubs.push(escutarFiscalCofins(setFiscalCofins)); } catch { /* migration 082 pendente */ }
        try { unsubs.push(escutarFiscalIpi(setFiscalIpi)); } catch { /* migration 082 pendente */ }
        try { unsubs.push(escutarFiscalCest(setFiscalCest)); } catch { /* migration 082 pendente */ }
        try { unsubs.push(escutarFiscalLoteLog(setFiscalLoteLog)); } catch { /* migration 084 pendente */ }
        try { unsubs.push(escutarCatNcm(setCatNcm)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCest(setCatCest)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCfop(setCatCfop)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCstIcms(setCatCstIcms)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCsosn(setCatCsosn)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCstPis(setCatCstPis)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarCatCstCofins(setCatCstCofins)); } catch { /* migration 085 pendente */ }
        try { unsubs.push(escutarFiscalRegras(setFiscalRegras)); } catch { /* migration 086 pendente */ }
        try { unsubs.push(escutarFiscalRegraVersoes(setFiscalRegraVersoes)); } catch { /* migration 086 pendente */ }
        try { unsubs.push(escutarLojaFiscalRegras(setLojaFiscalRegras)); } catch { /* migration 087 pendente */ }
        try { unsubs.push(escutarFiscalTemplates(setFiscalTemplates)); } catch { /* migration 104 pendente */ }
        try { unsubs.push(escutarFiscalTemplateRegras(setFiscalTemplateRegras)); } catch { /* migration 104 pendente */ }
        try { unsubs.push(escutarSetoresCozinha(setSetoresCozinha)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarImpressoras(setImpressoras, lojaAtual)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarImpressoesCozinha(setImpressoesCozinha, lojaAtual)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarCaixas(setCaixas)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarOperadoresCaixa(setOperadoresCaixa)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarFidelidadeTransacoes(setFidTransacoes)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarFidelidadeRegras(setFidRegras)); } catch { /* migration 043 pendente */ }
        try { unsubs.push(escutarPesquisas(setPesquisas)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarChamados(setChamados)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
        try { unsubs.push(escutarAuditoria(setAuditoria)); } catch { /* sem Realtime: a carga inicial já trouxe os dados */ }
      } catch (erro) {
        console.warn("Supabase indisponível — usando fallback local:", erro.message);
        setProducts(PRODUTOS_EXEMPLO);
        setUsers(USUARIOS_INICIAIS);
        setAccesses(ACESSOS_PADRAO);
        setOrders(PEDIDOS_EXEMPLO);
        setCargos(CARGOS_INICIAIS);
        setErroBackend(true);
        setLoading(false);
        setDbReady(false);
      }
    }

    void iniciar();
    return () => {
      acessosCancelado = true;
      unsubs.forEach((fn) => fn && fn());
    };
  }, []);

  // ── Retoma a sessão ao atualizar a página (F5) ──────────────────
  // Só retoma se a aba tiver o marcador explícito (`pp_sessao_ativa` ou `pp_restore_once`,
  // este gravado logo após as credenciais). Ter só o JWT NÃO reabre a tela anterior:
  // era isso que fazia o segundo login carregar os dados da sessão antiga.
  // F5 com sessão ativa mantém a URL; após as credenciais (`restore_once`) vai para a home.
  // `authResolved` impede a tela de login de piscar enquanto a sessão é conferida.
  const restaurouSessaoRef = useRef(false);
  const [authResolved, setAuthResolved] = useState(false);
  useEffect(() => {
    const jaTentouRestaurar = restaurouSessaoRef.current;
    if (loading || currentUser || jaTentouRestaurar) return;
    restaurouSessaoRef.current = true;
    (async () => {
      await restaurarSessaoDaAba({
        // setMessage e aplicarLogin são declarados abaixo; o efeito só os usa depois da renderização.
        // eslint-disable-next-line react-hooks/immutability
        dbReady, users, setUsers, setMessage, setAuthResolved, aplicarLogin,
        servicos: { usandoSupabaseAuth, getSessionEmail, logoutSupabaseAuth, verificarSessaoAuth, limparSessionToken, fetchUsuarioPorEmail, MSG_SESSAO_ENCERRADA, MSG_SESSAO_SEM_CONEXAO },
      });
    })();
  }, [loading, dbReady, users, currentUser]);

  // ── Mantém a URL em /login enquanto não há usuário autenticado ──────
  // Sem usuário autenticado a URL é sempre `/login`. Também vale para o popstate (botão Voltar
  // com o login já aberto): sem isso a barra ficava em /admin/... e o reload depois das
  // credenciais reabria a tela anterior pela URL.
  useEffect(() => {
    if (currentUser || !authResolved) return;
    const voltarParaLogin = () => { limparRedirectPosLogin(); forcarUrlLogin(); };
    voltarParaLogin();
    window.addEventListener("popstate", voltarParaLogin);
    return () => window.removeEventListener("popstate", voltarParaLogin);
  }, [currentUser, authResolved]);

  // Releituras periódicas param no login: sem sessão elas só gerariam 401.
  useEffect(() => {
    if (!dbReady || !currentUser?.id) return undefined;
    return escutarDispositivos(setDispositivos);
  }, [currentUser?.id, dbReady]);

  // ── Releitura de pedidos: cozinha, painel e PDV ──────────────
  // O Realtime (WebSocket) entrega na hora; a releitura é só a reserva e fica mais rápida
  // apenas quando o Realtime cai, para não gastar tráfego relendo pedidos parados.
  useEffect(() => {
    if (!dbReady || !currentUser?.id) return;
    if (!ABAS_RELEITURA_PEDIDOS.includes(activeTab)) return;
    let ativo = true;
    async function atualizar() {
      // Leitura iniciada antes de uma mudança de status não pode devolver o card ao anterior.
      if (pedidosRealtimeGuard.emMutacao()) return;
      const leitura = pedidosRealtimeGuard.snapshotLeitura();
      const ords = await fetchPedidos();
      if (!pedidosRealtimeGuard.podeAplicarLeitura(leitura)) return;
      // Leitura vazia (RLS transitório) não pode esvaziar a tela operacional.
      const trouxePedidos = Array.isArray(ords) && ords.length > 0;
      if (ativo && trouxePedidos) setOrders(ords);
    }
    const parar = repetirLeitura(atualizar, (oculto) => intervaloPedidos({ oculto, conectado: conexaoOk }), { imediato: true });
    return () => { ativo = false; parar(); };
  }, [dbReady, activeTab, currentUser?.id, conexaoOk]);

  // Produtos (estoque/disponibilidade) só chegavam por Realtime. Se a publicação Realtime de tab_produtos não
  // estiver ativa no ambiente, o PDV e o cardápio ficavam com o estoque antigo depois da venda. Releitura de
  // reserva a cada 60 s nas telas operacionais e ao voltar para a aba do navegador.
  useEffect(() => {
    if (!dbReady || !currentUser?.id) return;
    if (!ABAS_RELEITURA_PRODUTOS.includes(activeTab)) return;
    let ativo = true;
    async function atualizarProdutos() {
      const prods = await fetchProdutos();
      if (ativo && Array.isArray(prods) && prods.length > 0) setProducts(prods);
    }
    const parar = repetirLeitura(atualizarProdutos, () => 60000, { pausaOculto: true });
    return () => { ativo = false; parar(); };
  }, [dbReady, activeTab, currentUser?.id]);

  const [cart, setCart] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [tableNumber, setTableNumber] = useState("");
  const [commandCode, setCommandCode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [message, setMessage] = useState(MENSAGEM_VAZIA);
  // Toast "Operação concluída"/"Atenção necessária": some sozinho depois de um tempo, em
  // qualquer tela — o operador não precisa clicar no X. Reinicia o timer a cada notify()
  // novo, pra não fechar um aviso mais recente cedo demais.
  const mensagemTimerRef = useRef(null);
  useEffect(() => {
    if (mensagemTimerRef.current) clearTimeout(mensagemTimerRef.current);
    // Só auto-fecha toast de tela LOGADA (ex.: "Operação concluída"). Na tela
    // de login, `message` também carrega os avisos de sessão perdida/sem
    // conexão (MSG_SESSAO_SEM_CONEXAO, MSG_SESSAO_ENCERRADA, "Usuário
    // inativo..."), que precisam ficar visíveis até o usuário recarregar —
    // sem essa guarda, eles somem sozinhos em 2s e a tela de login fica em
    // branco sem explicação nenhuma.
    if (!message.text || !currentUser) return;
    mensagemTimerRef.current = setTimeout(() => setMessage(MENSAGEM_VAZIA), 2000);
    return () => clearTimeout(mensagemTimerRef.current);
  }, [message, currentUser]);

  // Reautenticação pontual para RPCs administrativas sensíveis (app_admin_*):
  // a senha do admin só vive em memória; o pedido de volta está em lib/appUsuarios.js.
  // { resolve } da janela de reautenticação do administrador
  const [reautenticarAdmin, setReautenticarAdmin] = useState(null);
  const [adminSection, setAdminSection] = useState("dashboard");
  // Subseção do relatório atual (Microgate 03). Só faz sentido com
  // adminSection === "relatorios"; é sempre um id permitido (nunca slug ou
  // pathname livre) e a fonte de verdade do RelatoriosAdmin (controlado pelo App).
  const [relatorioSub, setRelatorioSub] = useState("geral");
  // Migration 068: a categoria é obrigatória e vinculada por ID, por isso não
  // há valor fixo no código (nenhuma categoria é presumida).
  const [adminForm, setAdminForm] = useState({
    name: "",
    category: "",
    categoriaId: null,
    price: "",
    cost: "",
    time: "15-25 min",
    imageUrl: "",
    ingredientsText: "",
    description: "",
  });
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "",
    cargoId: "",
    lojaId: "",
  });
  const [accessForm, setAccessForm] = useState({ id: "", label: "", desc: "", type: "Operacional" });

  // ── Navegação SPA com histórico real (URL ↔ tela interna) ───────────
  // O projeto não usa React Router: a navegação é por estado. Aqui espelhamos
  // a tela atual na URL (History API) para que VOLTAR/AVANÇAR do navegador
  // funcionem entre telas internas e NÃO joguem o usuário autenticado na landing.
  // Trava de idempotência da baixa/pagamento: se baixarComandas for chamada
  // duas vezes para o mesmo alvo (clique duplo, re-render, callback repetido)
  // antes de a primeira terminar, financeiro e estoque não são lançados em dobro.
  const processandoBaixaRef = useRef(new Set());
  // Decisão de rota (URL → tela) e efeitos de histórico: ver lib/appRota.js e
  // hooks/useRotasDoApp.js. O ctx é remontado a cada render (estado atual).
  const ctxRota = {
    setActiveTab, setAdminSection, setOpmobileTab, setRelatorioSub, setCozinhaBloqueadaPlano, setCozinhaSetorInicial,
    lojaContexto, assinaturas, planos, planoModulos, liberacoes, opmobileTab,
    canAccess, temAcessoOperacional, abaInicialDoUsuario, ehDominioProducao, secoesSuperAdmin: SECOES_SUPERADMIN,
  };
  const aplicarRota = (pathname, search, user) => aplicarRotaDoApp(pathname, search, user, ctxRota);
  const irParaFallbackSeguro = (user) => irParaFallbackSeguroDoApp(user, ctxRota);
  const { currentUserRef, primeiraSyncRef, rotaInicialRef } = useRotasDoApp({
    currentUser, lojaContextoHydrated, activeTab, adminSection, cozinhaSetorInicial, opmobileTab, relatorioSub,
    aplicarRota, irParaFallbackSeguro, abaInicialDoUsuario, limparRedirectPosLogin, forcarUrlLogin,
  });
  const logoutRef = useRef(() => undefined);
  // Barra o heartbeat de dispositivo (2min/focus/visibilitychange) durante o
  // logout: sem isso ele poderia reenviar mesa:"<atual>" enquanto logout()
  // libera a mesa de propósito (tableNumber só zera no fim da sequência).
  // Veja logout() abaixo.
  // Gate 8.36.1: virou SOMENTE um guard de reentrância — fica true durante a
  // execução de logout() e false o resto do tempo (inclusive na tela /login).
  // Quem impede heartbeat e revogação fora de um logout é
  // sessaoDispositivoPronta (abaixo), não este ref.
  const logoutEmAndamentoRef = useRef(false);
  // Loja em que o aparelho bateu em device_loja_conflito (heartbeat para de tentar nela).
  const dispositivoConflitoRef = useRef(null);
  // Gate 8.36.1: indica que "a sessão necessária para registrar este
  // dispositivo está pronta". É false na tela de login, durante o logout e
  // enquanto o login ainda não concluiu app_sessao_iniciar; vira true SÓ depois
  // que app_sessao_iniciar termina com sucesso (onSessionStarted, abaixo).
  // Precisa ser state (e não ref) para remontar o efeito de heartbeat de
  // tab_dispositivos sempre que o valor muda. Não confundir com dbReady.
  const [sessaoDispositivoPronta, setSessaoDispositivoPronta] = useState(false);
  const sessaoDispositivoProntaRef = useRef(false);
  useEffect(() => {
    sessaoDispositivoProntaRef.current = sessaoDispositivoPronta;
  });
  // Avisa o Root (main.jsx) que há sessão ativa, para o F5 conseguir retomar o login
  useEffect(() => { if (currentUser) marcarSessaoAtiva(currentUser.email); }, [currentUser]);

  const vendasMudaramEm = useMemo(() => (ordersAll ? new Date() : null), [ordersAll]);
  async function atualizarDadosVendas() {
    setCargaVendas({ carregando: true, erro: "" });
    try {
      const [ords, prods] = await Promise.all([fetchPedidos(), fetchProdutos()]);
      // Leitura vazia pode ser bloqueio transitório de acesso: não zera a tela.
      if (Array.isArray(ords) && ords.length > 0) setOrders(ords);
      if (Array.isArray(prods) && prods.length > 0) setProducts(prods);
      setCargaVendas({ carregando: false, erro: "" });
    } catch {
      setCargaVendas({ carregando: false, erro: ERRO_CARGA_VENDAS });
    }
  }

  // ── Multi-loja: todos os dados são filtrados pela loja do usuário logado ──
  const isSuperAdmin = !!currentUser?.superAdmin;
  // O super admin não tem empresa fixa: escolhe uma "empresa em foco" para gerir os cadastros
  const lojaAtual = resolverLojaAtual({ isSuperAdmin, lojaContexto, lojaIdUsuario: currentUser?.lojaId });
  const lojaInfo = lojas.find((l) => Number(l.id) === Number(lojaAtual)) ?? null;
  // NCMs só da empresa em foco. A tabela TIPI tem milhares de linhas (vários MB): inteira, só nas telas que a
  // listam (Produtos e Cadastros Fiscais); no resto, só os NCMs dos produtos, que é o que a venda usa na nota.
  // A marca diz de qual empresa é a lista completa já carregada; depois de aberta uma vez, continua completa.
  const [ncmDaLoja, setNcmDaLoja] = useState(null);
  const telaListaNcm = activeTab === "admin" && (adminSection === "products" || adminSection === "fiscal");
  const [lojaComNcmCompleto, setLojaComNcmCompleto] = useState(null);
  if (telaListaNcm && lojaAtual != null && lojaComNcmCompleto !== lojaAtual) setLojaComNcmCompleto(lojaAtual);
  const ncmCompleto = lojaAtual != null && lojaComNcmCompleto === lojaAtual;
  const chaveNcm = useMemo(() => (ncmCompleto ? "" : chaveNcmDosProdutos(productsAll, lojaAtual)), [ncmCompleto, productsAll, lojaAtual]);
  useEffect(() => {
    if (!dbReady || !currentUser?.id || lojaAtual == null) return undefined;
    let vivo = true;
    const ids = ncmCompleto ? null : chaveNcm.split(",").filter(Boolean).map(Number);
    const aplicar = (lista) => { if (vivo) { setFiscalNcm(lista); setNcmDaLoja(ncmCompleto ? lojaAtual : null); } };
    fetchFiscalNcm(lojaAtual, { ids }).then(aplicar).catch(() => {});
    let parar = null;
    try { parar = escutarFiscalNcm(aplicar, lojaAtual, { ids }); } catch { /* migration 081 pendente */ }
    return () => { vivo = false; parar?.(); };
  }, [dbReady, currentUser?.id, lojaAtual, ncmCompleto, chaveNcm]);
  const carregandoNcm = dbReady && lojaAtual != null && ncmDaLoja !== lojaAtual;
  // Pontos vencidos viram lançamento ao entrar (o saldo do banco já os desconta mesmo antes disso).
  useEffect(() => { if (currentUser?.id && lojaAtual != null) registrarVencimentos(supabase, lojaAtual); }, [currentUser?.id, lojaAtual]);
  // Pré-carrega o pacote do PDV assim que o login resolve. Sem isso, o PRIMEIRO
  // clique em "Pagamento"/caixa baixava o chunk na hora e o Suspense
  // (preguicoso.jsx) mostrava um spinner pequeno sobre o fundo claro do hub
  // antes de a tela escura do caixa cobrir tudo, piscando ao abrir o pedido.
  // O import() do mesmo módulo é cacheado pelo navegador: carregar aqui faz o
  // clique real já encontrar o chunk pronto, sem passar pelo fallback.
  useEffect(() => {
    if (!canAccess(currentUser, "cashier")) return;
    import("./pages/pdv/CashierPdv");
  }, [currentUser]);
  // Controle de Acessos: batimento de presença (diferente do tab_dispositivos).
  // Se o admin encerrar a sessão à distância, o logout local acontece no próximo batimento.
  const revogarSessaoRemota = () => {
    // Defesa em profundidade: mesmo que o hook dispare a revogação, impede que
    // um segundo logout seja criado por cima do que já está rodando.
    if (logoutEmAndamentoRef.current) return;
    Promise.resolve(logoutRef.current()).catch(() => { /* ignore */ });
  };
  useUserSessionHeartbeat(currentUser, {
    trackCompanyContext: isSuperAdmin,
    lojaId: isSuperAdmin ? lojaAtual : currentUser?.lojaId,
    // O hook consulta isto em tempo real antes de revogar e suprime a
    // revogação remota quando (a) já há um logout local em andamento (evita
    // limpar o token e duplicar o logout) ou (b) ainda não existe sessão de
    // dispositivo pronta neste ciclo (tela de login, login sem
    // app_sessao_iniciar concluído, ou logout que já zerou a flag). Em sessão
    // ativa normal a revogação remota continua funcionando.
    shouldSuppressRevocation: () => logoutEmAndamentoRef.current || !sessaoDispositivoPronta,
    // Liga a sessão do dispositivo só quando app_sessao_iniciar concluiu com
    // sucesso; NÃO mexe em logoutEmAndamentoRef (guard de reentrância do logout()).
    onSessionStarted: () => { setSessaoDispositivoPronta(true); },
    onSessionRevoked: revogarSessaoRemota,
  });
  // A tela logada só continua enquanto a sessão do Supabase Auth existir (saída
  // em outra aba, renovação recusada, armazenamento apagado). Falha de rede não
  // encerra nada. Passa pelo mesmo logout() e explica o motivo no login.
  useSessaoAuthPerdida(currentUser, {
    ativo: usandoSupabaseAuth(),
    suprimir: () => logoutEmAndamentoRef.current || !currentUserRef.current,
    aoPerder: async () => {
      await logoutRef.current();
      setMessage({ type: "error", text: MSG_SESSAO_ENCERRADA });
    },
  });
  // Tempo de permanência por tela (usuário + dispositivo + rota atual)
  const telaAcessoAtual = currentUser
    ? {
        ...resolverTelaAcesso({ activeTab, adminSection, opmobileTab }),
        contextKey: lojaAtual ?? "geral",
      }
    : null;
  useAccessPageTracking(currentUser, telaAcessoAtual);
  // SaaS: assinatura e plano da empresa em foco (Fase 1 — somente exibição)
  const assinaturaAtual = lojaAtual != null ? (assinaturas.find((a) => a.lojaId === lojaAtual) || null) : null;
  const planoAtual = getCurrentCompanyPlan(assinaturaAtual, planos);
  const liberacoesAtuais = useMemo(() => (lojaAtual != null ? liberacoes.filter((l) => l.lojaId === lojaAtual) : []), [liberacoes, lojaAtual]);
  const planoCtxCozinha = { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes: liberacoesAtuais };
  const acessoCozinha = decidirAcessoCozinhaAdmin(currentUser, planoCtxCozinha);

  // Atalho do aviso de nota fiscal com problema no PDV: abre direto Fiscal › Notas Emitidas (consulta e manutenção).
  function irParaNotasFiscais() {
    if (!canAccess(currentUser, "admin")) { notify("error", "Sem permissão para abrir Notas Emitidas."); return; }
    setAdminSection("notas-fiscais");
    setActiveTab("admin");
  }

  // Abrir/fechar caixa (F12 do PDV, barra superior): abre o fluxo real já existente
  // (CaixaSessaoAdmin) numa aba própria ("caixa-sessao"), fora do portão só-admin da
  // aba "admin" — o operador de caixa (perfil "cashier", sem acesso admin) precisa
  // conseguir abrir/fechar o PRÓPRIO caixa sem depender de um administrador; antes
  // disso o botão levava esse perfil a um loop (hub genérico → "Pagamento" → PDV
  // fechado de novo), igual à aba "opmobile" já faz para a Operação Mobile.
  function irParaFecharCaixa() {
    if (!canAccess(currentUser, "admin") && !canAccess(currentUser, "cashier")) { notify("error", "Sem permissão para fechar o caixa."); return; }
    setActiveTab("caixa-sessao");
  }

  function irParaCozinha(setorId) {
    const abrirPainel = () => {
      setCozinhaBloqueadaPlano(false);
      setActiveTab("kitchen");
    };
    return aoAcionarCozinhaAdmin(currentUser, planoCtxCozinha, {
      setorId: setorId ?? null,
      setSetor: setCozinhaSetorInicial,
      abrirPainel,
      onSemPermissao: () => notify("error", "Sem permissão para acessar o painel da cozinha."),
      onBloqueadoPlano: () => {
        setCozinhaBloqueadaPlano(true);
        if (!canAccess(currentUser, "admin")) setActiveTab("kitchen");
      },
    });
  }

  useEffect(() => {
    if (!currentUser || activeTab !== "kitchen") return;
    const decisao = decidirAcessoCozinhaAdmin(currentUser, planoCtxCozinha);
    if (decisao.estado === ACESSO_COZINHA.NEGADO_PERMISSAO) {
      irParaFallbackSeguro(currentUser);
      return;
    }
    if (decisao.estado === ACESSO_COZINHA.BLOQUEADO_PLANO) {
      setCozinhaBloqueadaPlano(true);
      if (canAccess(currentUser, "admin")) setActiveTab("admin");
    }
  }, [currentUser, activeTab, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoesAtuais]);
  // Caixa: sessão aberta da empresa em foco (migration 042)
  const caixaAberto = caixas.find((c) => c.status === "aberto" && (lojaAtual == null || c.lojaId === lojaAtual)) || null;
  // Operador de caixa (migration 266) que abriu a sessão atual: sai no cupom da
  // NFC-e (campo "Operador") no lugar do usuário do painel, quando o caixa foi
  // aberto com operador.
  const operadorAberturaId = caixaAberto?.operadorAberturaId;
  const operadorCaixaAtual = operadorAberturaId
    ? operadoresCaixa.find((o) => o.id === operadorAberturaId) || null
    : null;

  // ── Controle de versão por aparelho (heartbeat) ─────────────
  // Cada aparelho reporta sua versão atual ao Supabase, para o painel
  // "Controle de versões" comparar com a versão liberada.
  useEffect(() => {
    // Sem sessão de dispositivo pronta (deslogado, em logout ou login ainda sem
    // app_sessao_iniciar) não há dispositivo autenticado para reportar. Isso
    // evita 401 repetido em /login (app_dispositivo_registrar só aceita
    // authenticated). setCurrentUser(null) ou setSessaoDispositivoPronta(false)
    // desmontam este efeito (deps abaixo).
    if (!dbReady || !currentUser?.id || !sessaoDispositivoPronta) return;
    // Super admin sem empresa selecionada: o banco recusa o registro
    // (app_dispositivo_registrar → 'loja_obrigatoria') e cada tentativa vira
    // um ERROR nos logs do Postgres. Só reporta depois que uma loja for
    // escolhida (lojaAtual nas deps reativa o efeito).
    if (isSuperAdmin && lojaAtual == null) return;
    const id = obterDeviceId();
    if (!id) return;
    // Aparelho registrado em OUTRA empresa (device_loja_conflito, migration
    // 125): o banco nunca troca a dona sozinho, então repetir só gera erro a
    // cada 2 min. Para de tentar nesta loja até a loja mudar ou a página recarregar.
    if (dispositivoConflitoRef.current === lojaAtual) return;
    const reportar = () => {
      // Se há logout em andamento, ele já cuida de liberar a mesa: o heartbeat
      // não pode concorrer nem reescrever mesa:"<atual>" por cima. Usamos
      // currentUserRef/sessaoDispositivoProntaRef (e não os states) para evitar
      // closure obsoleta dentro do listener de focus/visibilitychange
      // registrado por este efeito.
      if (logoutEmAndamentoRef.current || !currentUserRef.current || !sessaoDispositivoProntaRef.current) return;
      if (dispositivoConflitoRef.current === lojaAtual) return;
      const { versao, standalone, plataforma } = infoAparelhoAtual();
      const mesaDoAparelho = tableNumber && Number(tableNumber) > 0 ? tableNumber : null;
      registrarDispositivo({ deviceId: id, versao, lojaId: lojaAtual ?? null, plataforma, standalone, mesa: mesaDoAparelho }).catch((e) => {
        // Falhas transitórias (rede, RPC ainda sem sessão pronta) passam em
        // silêncio: o próximo heartbeat tenta de novo.
        if (e?.message === "device_loja_conflito") { dispositivoConflitoRef.current = lojaAtual; return; }
        if (erroExigeNovaSelecaoMesa(e?.message) && tableNumber && Number(tableNumber) > 0) {
          setTableNumber("");
        }
      });
    };
    reportar();
    const iv = setInterval(reportar, 2 * 60 * 1000);
    const onVis = () => { if (document.visibilityState === "visible") reportar(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", reportar);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", reportar); };
  }, [dbReady, currentUser?.id, isSuperAdmin, lojaAtual, tableNumber, sessaoDispositivoPronta]);

  // Identificação do aparelho (CNPJ + referência) NÃO é mais obrigatória ao
  // entrar — não deve bloquear o login/uso (em nenhum dispositivo). A
  // identificação/renome do aparelho é feita no painel Controle de versões.
  const [precisaNomear, setPrecisaNomear] = useState(false);
  // Compara o id da loja como número: o JSON/RPC pode trazer string e a lista ficaria vazia.
  const filtraLoja = (lista) => {
    if (lojaAtual == null) return lista;
    const idAlvo = Number(lojaAtual);
    return lista.filter((item) => item.lojaId == null || Number(item.lojaId) === idAlvo);
  };
  const products = filtraLoja(productsAll);
  const orders = filtraLoja(ordersAll);
  const formasPagamentoLoja = filtraLoja(formasPagamento);
  const categoriasDbLoja = filtraLoja(categoriasDb);

  // Etapa 1c (fiscal): emitente da loja para o selo "Nota fiscal" do PDV.
  // Só leitura; sem cadastro ou sem NFC-e/NF-e habilitada, o selo não aparece.
  // E2: leitura pelas RPCs da 175 (funciona com a ACL fechada do HML); sem a
  // 175 instalada, o emitente cai no caminho antigo e a config vem vazia.
  const [emitenteFiscalCache, setEmitenteFiscalCache] = useState({ lojaId: null, emitente: null, configVenda: null });
  // O cadastro fiscal era lido UMA vez ao entrar. Se alguém ligava a emissão em homologação depois (Configurações › Emissão),
  // o caixa continuava achando que a loja estava em simulação e não emitia a nota, só o recibo antigo. Agora relê ao
  // entrar numa tela operacional, ao voltar para a aba do navegador e a cada 60 s.
  useEffect(() => {
    if (!dbReady || lojaAtual == null) return undefined;
    let vivo = true;
    const ler = () => Promise.all([
      buscarEmitenteFiscal(supabase, lojaAtual, { legado: fetchLojaFiscalEmitente }),
      buscarConfigFiscalVenda(supabase, lojaAtual),
    ]).then(([emitente, config]) => {
      if (vivo) setEmitenteFiscalCache({ lojaId: lojaAtual, emitente, configVenda: configVendaParaSelo(config) });
    }).catch(() => { /* mantém o que já estava carregado */ });
    ler();
    const aoVoltar = () => { if (document.visibilityState !== "hidden") ler(); };
    const iv = setInterval(aoVoltar, 60000);
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    return () => { vivo = false; clearInterval(iv); document.removeEventListener("visibilitychange", aoVoltar); window.removeEventListener("focus", aoVoltar); };
  }, [dbReady, lojaAtual, activeTab]);
  // Só vale o emitente da loja atual (troca de loja nunca mostra o da anterior).
  const emitenteDaLojaAtual = emitenteFiscalCache.lojaId === lojaAtual;
  const emitenteFiscalLoja = emitenteDaLojaAtual ? emitenteFiscalCache.emitente : null;
  const configFiscalVendaLoja = (emitenteDaLojaAtual && emitenteFiscalCache.configVenda) || undefined;
  const ctxFiscalPdv = useMemo(() => ({
    lojaFiscalRegras: filtraLoja(lojaFiscalRegras),
    fiscalNcm: filtraLoja(fiscalNcm), fiscalIcms: filtraLoja(fiscalIcms), fiscalCfop: filtraLoja(fiscalCfop),
    fiscalPis: filtraLoja(fiscalPis), fiscalCofins: filtraLoja(fiscalCofins), fiscalIpi: filtraLoja(fiscalIpi), fiscalCest: filtraLoja(fiscalCest),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lojaAtual, lojaFiscalRegras, fiscalNcm, fiscalIcms, fiscalCfop, fiscalPis, fiscalCofins, fiscalIpi, fiscalCest]);
  // E8: mesmo pacote fiscal do PDV para o caixa Operacional (CentralDoCaixa).
  const fiscalVendaPdv = useMemo(() => ({ emitente: emitenteFiscalLoja, config: configFiscalVendaLoja, ctx: ctxFiscalPdv }), [emitenteFiscalLoja, configFiscalVendaLoja, ctxFiscalPdv]);

  // As categorias vêm do banco (ativas, da loja); se não houver nenhuma, usa as padrão
  const nomesCategorias = categoriasDbLoja.filter((c) => c.active).map((c) => c.nome);
  const categories = ["Todos", ...(nomesCategorias.length ? nomesCategorias : CATEGORIAS_PADRAO)];

  const currentTable = `Mesa ${tableNumber.padStart(2, "0")}`;
  // O menu segue uma ordem fixa, independente da ordem alfabética do banco
  const ordemMenu = ["tablet", "kitchen", "panel", "cashier", "admin"];
  const allowedTabs = useMemo(() =>
    accesses
      .filter((a) => a.active && podeAbrirTela(currentUser, a.id))
      .sort((a, b) => {
        const posA = ordemMenu.indexOf(a.id);
        const posB = ordemMenu.indexOf(b.id);
        return (posA === -1 ? 99 : posA) - (posB === -1 ? 99 : posB);
      }),
    [accesses, currentUser]
  );
  // Tablet do salão respeita a visibilidade "Tablet" do produto (migration 034)
  const activeProducts = products.filter((p) => p.active && p.visivelTablet !== false);
  const filteredItems = useMemo(
    () => activeProducts.filter((item) => selectedCategory === "Todos" || item.category === selectedCategory),
    [activeProducts, selectedCategory],
  );

  const subtotal = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  // Tablet do salão: taxa de serviço da empresa, a mesma que o caixa cobra.
  const { parametros: parametrosTablet } = useParametrosCaixa(supabase, currentUser ? lojaAtual : null);
  const taxaPercentualMesa = taxaDaMesa(parametrosTablet.taxaServico, currentTable);
  const serviceFee = valorDaTaxa(subtotal, taxaPercentualMesa);
  const total = serviceFee + subtotal;
  const totalItems = cart.reduce((acc, item) => acc + item.quantity, 0);
  const economiaCart = cart.reduce((s, i) => s + (Number(i.economiaUnit) || 0) * i.quantity, 0);
  // Conta da mesa: só pedidos NÃO pagos e NÃO cancelados (após a baixa no
  // caixa eles somem na hora)
  const currentTableOrders = orders.filter(
    (o) => o.table === currentTable && o.paymentStatus !== "paid" && o.status !== "cancelled",
  );
  // Cancelados da mesa (mostrados no acompanhamento, sem entrar no total)
  const currentTableCancelled = orders.filter((o) => o.table === currentTable && o.status === "cancelled");
  const currentTableSubtotal = currentTableOrders.reduce((acc, o) => acc + orderTotal(o), 0);
  const currentTableTotal = currentTableSubtotal + valorDaTaxa(currentTableSubtotal, taxaPercentualMesa);

  // Pedidos ativos/ordenados/agrupados (só usados por Cozinha/Painel) recalculavam
  // clone+sort+3 filters em TODO render do App (qualquer um dos ~80 useState do
  // componente raiz), mesmo em telas que nem usam esse dado (admin/tablet) — agora
  // só refaz quando `orders` muda de verdade.
  const groupedOrders = useMemo(() => {
    // Só pedidos ativos (sem entregues nem cancelados) aparecem na cozinha e no painel
    const activeOrders = orders.filter((o) => o.status !== "delivered" && o.status !== "cancelled");

    // Ordem estável: grupo de status, depois o timestamp completo (não só
    // "HH:MM") e, por fim, o id como desempate. Assim os pedidos não trocam de
    // lugar a cada recarga do realtime quando caem no mesmo minuto (flicker).
    const sortedOrders = [...activeOrders].sort((a, b) => {
      const ordemStatus = (statusMap[a.status]?.order ?? 9) - (statusMap[b.status]?.order ?? 9);
      if (ordemStatus !== 0) return ordemStatus;
      const porHorario = (a.createdAtISO || "").localeCompare(b.createdAtISO || "");
      return porHorario !== 0 ? porHorario : String(a.id).localeCompare(String(b.id));
    });

    return {
      received: sortedOrders.filter((o) => o.status === "received"),
      preparing: sortedOrders.filter((o) => o.status === "preparing"),
      ready: sortedOrders.filter((o) => o.status === "ready"),
    };
  }, [orders]);

  function notify(type, text) {
    setMessage({ type, text });
  }
  function clearMessage() { setMessage(MENSAGEM_VAZIA); }

  // Login, restauração de sessão e logout: ver lib/appLogin.js (a senha digitada
  // só circula em memória; nada dela vai para storage nem para log).
  // As funções de ref abaixo só rodam em logout(), nunca na renderização.
  // eslint-disable-next-line react-hooks/refs
  const { aplicarLogin, login, logout } = criarAcoesLogin({
    canAccess, notify, auditar, lojas, assinaturas, planos, planoModulos, liberacoes, loginForm, tableNumber, lojaAtual,
    setUsers, setCurrentUser, setMessage, setActiveTab, setAdminSection, setOpmobileTab, setCozinhaSetorInicial, setCozinhaBloqueadaPlano,
    setLojaContexto, setLojaContextoHydrated, setSessaoDispositivoPronta, setTableNumber, setLoginForm,
    logoutEmAndamento: () => logoutEmAndamentoRef.current,
    setLogoutEmAndamento: (v) => { logoutEmAndamentoRef.current = v; },
    prepararProximaSessao: () => { primeiraSyncRef.current = true; rotaInicialRef.current = false; },
    zerarUsuarioAtualRef: () => { currentUserRef.current = null; },
    precarregarCaixa: () => import("./pages/pdv/CashierPdv"),
    servicos: {
      usandoSupabaseAuth, loginSupabaseAuth, logoutSupabaseAuth, resolverEmailDoUsuario, validarLoginNoBanco, fetchUsuarioPorEmail,
      registrarLoginNegado, verificarDispositivoBloqueado, obterDeviceId, liberarMesaDispositivoNoLogout, encerrarSessaoAcesso, sessaoEntreAbas,
      ACCESS_EVENT, MSG_DISPOSITIVO_BLOQUEADO, MSG_SESSAO_ENCERRADA, mensagemErroAcesso, mensagemPorCodigoAuth,
    },
  });
  logoutRef.current = logout; // os encerramentos automáticos abaixo chamam sempre o logout mais recente
  const sairSemErro = () => sairIgnorandoFalha(logoutRef);

  // ── Validação contínua da licença (em TODOS os dispositivos) ──────────
  // O realtime (escutarLojas) mantém `lojas` atualizado. Sempre que a licença
  // da empresa do usuário logado for suspensa (ou a empresa inativada) em
  // qualquer dispositivo, a sessão é encerrada IMEDIATAMENTE aqui.
  useEffect(() => {
    const motivo = motivoBloqueioDaEmpresa(currentUser, lojas);
    if (motivo) sairSemErro().then(() => setMessage({ type: "error", text: motivo }));
  }, [lojas, currentUser]);

  // Usuário logado que fica SEM nenhuma tela liberada (ex.: o administrador
  // tirou todos os acessos do cargo com a pessoa já dentro) nunca vê a antiga
  // tela "Acesso aguardando configuração": a sessão é encerrada e o aviso
  // aparece na tela de login.
  useEffect(() => {
    if (!usuarioSemModuloLiberado(currentUser)) return;
    (async () => {
      await sairSemErro();
      setMessage({ type: "error", text: MSG_SEM_MODULO_LIBERADO });
    })();
  }, [currentUser]);

  // Revalida a licença ao voltar para a página/app (foreground) — rede pode
  // ter ficado offline; força um refresh do estado das empresas.
  useEffect(() => {
    if (!dbReady) return;
    const revalidar = async () => {
      if (document.visibilityState !== "visible") return;
      try { const ls = await fetchLojas(); setLojas(ls); } catch { /* falha aqui não impede o restante */ }
    };
    document.addEventListener("visibilitychange", revalidar);
    window.addEventListener("focus", revalidar);
    return () => {
      document.removeEventListener("visibilitychange", revalidar);
      window.removeEventListener("focus", revalidar);
    };
  }, [dbReady]);

  // SaaS: somente o administrador geral cadastra empresas (sem trocar o usuário logado)
  async function criarEmpresa(dados) {
    if (!dbReady) { notify("error", "Sistema offline — tente novamente em instantes."); throw new Error("offline"); }
    try {
      const cargo = cargos.find((c) => c.id === Number(dados.cargoId));
      const { loja, email } = await cadastrarEmpresa({ ...dados, logoUrl: dados.logoUrl || "", cargoId: cargo?.id || null, cargoNome: cargo?.nome || "Gestor" });
      setLojas((cur) => [...cur, { ...loja, logoUrl: dados.logoUrl || null }]);
      auditar("criar", "empresa", loja.id, { nome: loja.nome, prefixo: loja.prefixo });
      // O usuário gestor é cadastrado depois, na tela "Usuários" (este modal trata só dos dados da empresa)
      if (email) {
        // Fase 7.2: a lista de usuários não guarda senha (nem a recém-criada).
        const novoUser = { id: Date.now(), name: dados.nomeResponsavel, email, role: cargo?.nome || "Gestor", cargoId: cargo?.id || null, active: true, accessIds: ["tablet","kitchen","panel","cashier","admin"], lojaId: loja.id };
        setUsers((cur) => [...cur, novoUser]);
        notify("success", `Empresa "${loja.nome}" criada. Acesso do gestor: usuário "${String(email || "").split("@")[0].toLowerCase()}". Comandas: ${loja.prefixo}-000001.`);
      } else {
        notify("success", `Empresa "${loja.nome}" criada. Comandas: ${loja.prefixo}-000001. Cadastre os usuários em "Usuários".`);
      }
      return { ...loja, logoUrl: dados.logoUrl || null };
    } catch (err) {
      notify("error", err.message || "Erro ao cadastrar a empresa.");
      throw err;
    }
  }

  function openTab(tabId) {
    if (!podeAbrirTela(currentUser, tabId)) return notify("error", "Usuário sem permissão para acessar esta tela.");
    setActiveTab(tabId);
    clearMessage();
  }

  function abrirTelaExterna(id) {
    const atalho = atalhoTelaExterna(id);
    if (!atalho || !ehAdministrador(currentUser)) return;
    if (atalho.aba) { openTab(atalho.aba); return; }
    if (atalho.rota) { abrirOperacaoMobile(); return; }
    if (atalho.publico) {
      const prefixo = lojaInfo?.prefixo;
      if (!prefixo) { notify("error", "Escolha a empresa em foco para abrir o cardápio do cliente."); return; }
      window.open(`${window.location.origin}/cardapio?e=${encodeURIComponent(prefixo)}`, "_blank", "noopener");
    }
  }

  function addToCart(product) {
    clearMessage();
    setCart((atual) => {
      const existente = atual.find((i) => i.id === product.id && !i.comboId);
      if (existente) return atual.map((i) => (i.id === product.id && !i.comboId) ? { ...i, quantity: i.quantity + 1 } : i);
      return [...atual, createCartItem(product)];
    });
  }

  // Adiciona ao carrinho o item já personalizado no modal de detalhes
  function addConfiguredToCart(configurado) {
    clearMessage();
    setCart((atual) => {
      const existente = atual.find((i) => i.id === configurado.id && !i.comboId);
      if (existente) {
        // Já está no carrinho (fora de combo): soma a quantidade e fica com a
        // personalização mais recente
        return atual.map((i) => (i.id === configurado.id && !i.comboId)
          ? { ...configurado, quantity: i.quantity + configurado.quantity }
          : i);
      }
      return [...atual, configurado];
    });
  }

  function removeFromCart(pid) {
    setCart((atual) => atual
      .map((i) => (i.id === pid && !i.comboId) ? { ...i, quantity: i.quantity - 1 } : i)
      .filter((i) => i.quantity > 0));
  }

  // ── Combos no tablet — adiciona todos os produtos do combo de uma vez, com
  //    preço fechado distribuído proporcionalmente (mesma regra do cardápio do cliente).
  const [comboRemoverTablet, setComboRemoverTablet] = useState(null);
  function adicionarComboTablet(combo) {
    clearMessage();
    const inst = `${combo.promo.id}-${Date.now()}`;
    const fator = combo.somaOriginal > 0 ? combo.precoCombo / combo.somaOriginal : 1;
    let acumulado = 0; const n = combo.itens.length;
    const novos = combo.itens.map((it, idx) => {
      const original = Number(it.price) || 0;
      const preco = idx === n - 1 ? Math.round((combo.precoCombo - acumulado) * 100) / 100 : Math.round(original * fator * 100) / 100;
      acumulado += preco;
      return { ...createCartItem(it), price: preco, precoOriginal: original, economiaUnit: Math.max(0, original - preco), comboId: inst, comboNome: combo.promo.nome, _uid: Date.now() + Math.random() + idx };
    });
    setCart((cur) => [...cur, ...novos]);
    notify("success", `Combo "${combo.promo.nome}" adicionado!`);
  }
  function desfazerComboTablet(item) {
    setCart((cur) => cur
      .filter((i) => i._uid !== item._uid)
      .map((i) => i.comboId === item.comboId ? { ...i, price: Number(i.precoOriginal) || i.price, economiaUnit: 0, comboId: undefined, comboNome: undefined } : i));
    setComboRemoverTablet(null);
    notify("success", "Combo desfeito — os itens restantes voltaram ao preço normal.");
  }

  // codigoOverride: o scanner passa o código direto para evitar o atraso do estado
  async function handleSendOrder(codigoOverride) {
    if (!canAccess(currentUser, "tablet")) return notify("error", "Usuário sem permissão para realizar pedido no tablet.");
    if (cart.length === 0) return notify("error", "Adicione pelo menos um produto antes de enviar.");
    // A mesa é obrigatória; o nome do cliente é opcional
    if (!tableNumber || Number(tableNumber) <= 0) return notify("error", "Informe o número da mesa antes de enviar.");
    // A comanda é obrigatória e vem da leitura do QR Code
    const codigo = (codigoOverride || commandCode || "").trim().toUpperCase();
    if (!isValidCommand(codigo)) return notify("error", "Escaneie o QR Code da comanda para gerar o pedido.");
    // Multi-loja: o prefixo da comanda precisa ser o da loja atual
    if (lojaInfo && lojaInfo.prefixo) {
      const prefixoComanda = codigo.split("-")[0];
      if (prefixoComanda !== lojaInfo.prefixo) {
        return notify("error", `Comanda inválida! Verifique a comanda da loja atual. Esta comanda (${prefixoComanda}) não pertence à ${lojaInfo.nome} (${lojaInfo.prefixo}).`);
      }
    }
    // A comanda precisa ter sido GERADA no sistema para esta empresa (só vale
    // quando o registro de comandas está disponível — migration 019).
    if (comandasCarregadas) {
      const encontrada = comandas.find((c) => c.codigo === codigo && c.lojaId === lojaAtual);
      if (!encontrada) {
        return notify(
          "error",
          "Comanda inválida ou não corresponde a esta empresa. Gere a comanda no sistema (Comandas QR).",
        );
      }
      if (encontrada.ativo === false) {
        return notify("error", `Comanda ${codigo} está inativa e não aceita novos pedidos. Reative-a no painel Administrativo > Comandas QR.`);
      }
    }
    clearMessage();
    // ID único: timestamp + sufixo aleatório (evita colisão de chave primária)
    const sufixoAleatorio = Math.floor(Math.random() * 90 + 10);
    const newOrder = {
      id: `PED-${Date.now().toString().slice(-7)}${sufixoAleatorio}`,
      table: currentTable,
      command: codigo,
      customer: customerName.trim() || "Cliente",
      status: "received",
      paymentStatus: "open",
      createdAt: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      // productId (aditivo) liga o item ao cadastro — base da nota fiscal (src/lib/pedidoItem.js).
      items: cart.map(itemPersistidoDoCarrinho),
      lojaId: lojaAtual,
    };

    if (dbReady) {
      // Grava no Supabase; se falhar, MOSTRA o erro (não esconde)
      try {
        const salvo = await inserirPedido(newOrder);
        setOrders((cur) => [salvo, ...cur.filter((o) => o.id !== salvo.id)]);
        await enfileirarImpressaoPedido(salvo, ORIGEM_FILA_TABLET);
        // O Realtime propaga o pedido para a cozinha e o painel sozinho
      } catch (erro) {
        console.error("Falha ao salvar pedido no Supabase:", erro);
        return notify("error", mensagemDeItemRecusado(erro) || `Erro ao salvar o pedido no banco: ${erro.message || erro}. Tente novamente.`);
      }
    } else {
      // Modo offline: o pedido fica só neste aparelho
      setOrders((cur) => [newOrder, ...cur]);
      await enfileirarImpressaoPedido(newOrder, ORIGEM_FILA_TABLET);
    }

    // Mantém a MESA fixa do tablet, mas SEMPRE limpa a comanda e o carrinho —
    // cada novo pedido exige ler/informar uma nova comanda (sem carregar a
    // comanda anterior).
    setCustomerName("");
    setCart([]);
    setCommandCode("");
    notify("success", `✅ Pedido enviado! Comanda ${codigo} vinculada à ${currentTable}.`);
    return true;
  }

  async function updateOrderStatus(oid, status) {
    if (!canAccess(currentUser, "kitchen")) {
      notify("error", "Usuário sem permissão para alterar status da cozinha.");
      return { blocked: true, motivo: "permissao" };
    }

    // Trava síncrona por ID: pedidos diferentes podem ser processados ao mesmo
    // tempo, mas o mesmo pedido nunca dispara duas RPCs concorrentes.
    if (statusAtualizandoRef.current.has(oid)) {
      return { blocked: true, motivo: "concorrencia" };
    }

    statusAtualizandoRef.current.add(oid);
    setStatusAtualizandoIds((atual) => new Set(atual).add(oid));

    const statusDb = STATUS_APP_PARA_DB[status] ?? status;

    try {
      if (dbReady) {
        // Com o banco conectado, a UI só muda de coluna DEPOIS que a RPC
        // confirma. Isso elimina o vai-e-vem recebido -> preparando -> recebido.
        const pedidoAtualizado = await atualizarStatusPedido(oid, statusDb);
        if (!pedidoAtualizado) throw new Error("pedido_atualizado_nao_retornado");

        setOrders((cur) => cur.map((o) => (o.id === oid ? { ...o, ...pedidoAtualizado } : o)));
        return { blocked: false, pedido: pedidoAtualizado };
      }

      // O fallback local só vale quando o banco não está ativo.
      const agora = new Date().toISOString();
      const marcas = {};
      if (status === "preparing") marcas.preparoEmISO = agora;
      if (status === "ready") marcas.prontoEmISO = agora;

      setOrders((cur) => cur.map((o) => (o.id === oid ? { ...o, status, ...marcas } : o)));
      return { blocked: false };
    } catch (erro) {
      console.error("Erro ao atualizar status:", erro);
      notify("error", "Não foi possível alterar o status do pedido. Tente novamente.");
      return { blocked: true, motivo: "persistencia" };
    } finally {
      statusAtualizandoRef.current.delete(oid);
      setStatusAtualizandoIds((atual) => {
        const restantes = new Set(atual);
        restantes.delete(oid);
        return restantes;
      });
    }
  }

  // Devolve { blocked, motivo } além de disparar o aviso de sempre: quem chama
  // (ex.: o cartão da cozinha) pode usar o retorno para mostrar uma orientação
  // mais completa (modal), sem duplicar a regra aqui.
  async function marcarEntregue(oid) {
    if (!canAccess(currentUser, "kitchen")) { notify("error", MSG_SEM_PERMISSAO); return { blocked: true, motivo: "permissao" }; }
    // Trava síncrona contra clique/toque duplo: sem ela, dois cliques rápidos
    // (ou um clique com o cartão ainda visível por um instante) podiam gravar
    // duas vezes o mesmo pedido ao mesmo tempo.
    if (entregandoRef.current) return { blocked: true, motivo: "concorrencia" };
    // Pedido externo de RETIRADA ou ENTREGA só sai depois do pagamento total:
    // o cliente leva o produto embora, então precisa estar quitado. "Consumo no
    // local" (mesmo vindo do canal externo, ver enviar() em CardapioPublico.jsx)
    // NÃO entra na trava: por regra de negócio o pagamento desse tipo é sempre
    // depois, no fechamento da conta.
    const ped = orders.find((o) => o.id === oid);
    if (pedidoAguardandoPagamento(ped)) {
      notify("error", "Pagamento pendente — finalize o pagamento antes de liberar a entrega.");
      return { blocked: true, motivo: "pagamento", pedido: ped };
    }
    entregandoRef.current = true;
    setEntregandoId(oid);
    // Tira o pedido da visão ativa na hora (interface responsiva)
    setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, status: "delivered" } : o));
    // Grava no banco pelo mesmo caminho confiável do updateOrderStatus (helper
    // atualizarStatusPedido() + mapeamento oficial STATUS_APP_PARA_DB, em que
    // delivered vira 'entregue'). Não chamamos updateOrderStatus() direto porque
    // ela engole os erros sem repassar a falha a quem chamou, e aqui precisamos
    // saber se deu certo para desfazer a atualização otimista e avisar o usuário,
    // sem mudar o comportamento de Preparar/Finalizar.
    const statusDb = STATUS_APP_PARA_DB.delivered; // 'entregue'
    if (dbReady) {
      try {
        await atualizarStatusPedido(oid, statusDb);
      } catch (erro) {
        console.error("Erro ao marcar como entregue:", erro);
        // Desfaz a atualização otimista; sem isso o cartão continuaria como
        // "entregue" na tela mesmo com a gravação tendo falhado no banco.
        setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, status: "ready" } : o));
        notify("error", "Não foi possível marcar o pedido como entregue. Tente novamente.");
      }
    }
    setEntregandoId(null);
    entregandoRef.current = false;
    return { blocked: false };
  }

  // Confirma a retirada do produto no balcão a partir do financeiro (Caixa).
  // Conclui o pedido já pago; o caixa OU a cozinha podem confirmar.
  async function confirmarRetirada(oid) {
    if (!(canAccess(currentUser, "cashier") || canAccess(currentUser, "kitchen"))) return notify("error", MSG_SEM_PERMISSAO);
    const statusAnterior = ordersAll.find((o) => o.id === oid)?.status;
    setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, status: "delivered" } : o));
    if (dbReady) {
      try {
        await atualizarStatusPedido(oid, "entregue");
      }
      catch (err) {
        console.error("Erro ao confirmar retirada:", err);
        setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, status: statusAnterior ?? o.status } : o));
        notify("error", "Não foi possível confirmar a retirada. Tente novamente.");
      }
    }
  }

  // Marca o setor (cozinha/bar) de um pedido como pronto. O status GERAL só
  // avança para "pronto" quando TODOS os setores com itens estão prontos —
  // até lá fica "preparing" (a Operação Mobile mostra "parcialmente pronto").
  async function marcarSetorPronto(oid, setor, presentes = []) {
    if (!canAccess(currentUser, "kitchen")) return notify("error", MSG_SEM_PERMISSAO);
    const agora = new Date().toISOString();
    const alvo = orders.find((o) => o.id === oid);
    if (!alvo) return;
    const novoSetor = { ...(alvo.setorStatus || {}), [setor]: "ready" };
    const lista = presentes.length ? presentes : [setor];
    const todosProntos = lista.every((s) => novoSetor[s] === "ready");
    const novoStatus = todosProntos ? "ready" : (alvo.status === "received" ? "preparing" : alvo.status);
    setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, setorStatus: novoSetor, status: novoStatus, ...(todosProntos ? { prontoEmISO: agora } : {}) } : o));
    if (dbReady) {
      // O servidor recalcula o merge/todosProntos/status a partir do setor e
      // dos presentes (nunca recebe o setor_status inteiro do navegador).
      try { await marcarSetorProntoPedido(oid, setor, presentes); }
      catch (err) {
        console.error("Erro ao marcar setor pronto:", err);
        setOrders((cur) => cur.map((o) => o.id === oid ? { ...o, setorStatus: alvo.setorStatus, status: alvo.status, prontoEmISO: alvo.prontoEmISO } : o));
        notify("error", "Não foi possível marcar o setor como pronto. Tente novamente.");
      }
    }
  }

  const motivoDaRecusaDoCancelamento = (err) => String(err?.message || "").includes("pedido_pago_nao_pode_ser_cancelado")
    ? "Este pedido já está pago e não pode ser cancelado."
    : "Não foi possível cancelar o pedido.";

  // Cancela um pedido registrando a justificativa (ex.: DESISTÊNCIA)
  async function cancelarPedido(oid, motivo) {
    if (!canAccess(currentUser, "kitchen")) return notify("error", MSG_SEM_PERMISSAO);
    const anterior = ordersAll.find((o) => o.id === oid);
    setOrders((cur) => cur.map((o) => (o.id === oid ? { ...o, status: "cancelled", cancelReason: motivo } : o)));
    if (dbReady) {
      try {
        await atualizarStatusPedido(oid, "cancelado", motivo);
      }
      catch (err) {
        console.error("Erro ao cancelar pedido:", err);
        if (anterior) setOrders((cur) => cur.map((o) => o.id === oid ? anterior : o));
        return notify("error", motivoDaRecusaDoCancelamento(err));
      }
    }
    auditar("cancelar", "pedido", null, { pedido: oid, motivo });
    notify("success", `Pedido cancelado (${motivo}).`);
  }

  // Cancelar a CONTA inteira pelo caixa (achado testando a balança em HML, 07/12/2026: o caixa
  // mandava "usar o cancelamento da conta", que não existia). O PIN do supervisor é pedido antes,
  // no caixa (mesmo jeito do cancelar item). Usa a mesma função do servidor da cozinha
  // (app_pedido_atualizar_status), que decide quem pode: acesso cozinha/tablet ou administrador.
  // Migration 304 (07/12/2026): com o PIN, vai por app_caixa_cancelar_conta — o SERVIDOR confere o PIN do
  // supervisor/fiscal de caixa e cancela tudo ou nada; assim o usuário só "caixa" também cancela. Banco sem
  // a 304 (PROD antes do Atualizar Produção): volta ao caminho antigo, pedido a pedido.
  // Devolve { ok } ou { ok:false, erro } — quem chama mostra a mensagem.
  async function cancelarContaCaixa(pedidoIds, motivo, { pin = "", autorizadoPor = "" } = {}) {
    const ids = [...new Set((pedidoIds || []).filter(Boolean))];
    if (!ids.length) return { ok: false, erro: "Nenhum pedido em aberto nesta conta." };
    const gravado = (nome) => (nome ? `${motivo} — autorizado por ${nome}` : motivo);
    if (pin && dbReady) {
      try {
        const r = await cancelarContaCaixaComPin(ids, motivo, pin);
        const motivoFinal = gravado(r?.autorizador?.nome || autorizadoPor || "supervisor");
        setOrders((cur) => cur.map((o) => ids.includes(o.id) ? { ...o, status: "cancelled", cancelReason: motivoFinal } : o));
        return { ok: true, cancelados: Number(r?.cancelados) || ids.length, autorizador: r?.autorizador || null };
      } catch (err) {
        if (err?.code !== "RPC_AUSENTE") {
          console.error("Erro ao cancelar conta no caixa:", err);
          const texto = String(err?.message || "");
          const erro = texto.includes("pin_supervisor_invalido") ? "PIN incorreto."
            : texto.includes("forbidden") ? "Seu usuário não pode cancelar contas desta loja."
              : texto.includes("transicao_status_invalida") ? "Esta conta tem pedido já entregue/fechado e não pode ser cancelada."
                : texto.includes("pedido_pago_nao_pode_ser_cancelado") ? "Esta conta já tem pagamento registrado e não pode ser cancelada."
                  : texto.includes("write_fence") || texto.includes("maintenance") ? "Sistema em manutenção. Tente de novo em alguns minutos."
                    : "Não foi possível cancelar a conta.";
          return { ok: false, erro };
        }
      }
    }
    motivo = gravado(autorizadoPor);
    const cancelados = [];
    for (const oid of ids) {
      try {
        if (dbReady) await atualizarStatusPedido(oid, "cancelado", motivo);
        cancelados.push(oid);
      } catch (err) {
        console.error("Erro ao cancelar conta no caixa:", err);
        const texto = String(err?.message || "");
        const erro = texto.includes("forbidden")
          ? "Seu usuário não tem permissão para cancelar pedidos. Peça a um gerente (acesso à cozinha ou administrador) para cancelar a conta."
          : texto.includes("transicao_status_invalida")
            ? "Pedido já entregue não pode ser cancelado."
            : motivoDaRecusaDoCancelamento(err);
        if (cancelados.length) setOrders((cur) => cur.map((o) => cancelados.includes(o.id) ? { ...o, status: "cancelled", cancelReason: motivo } : o));
        return { ok: false, erro: cancelados.length ? `${erro} (${cancelados.length} de ${ids.length} pedidos já foram cancelados.)` : erro };
      }
    }
    setOrders((cur) => cur.map((o) => ids.includes(o.id) ? { ...o, status: "cancelled", cancelReason: motivo } : o));
    return { ok: true, cancelados: ids.length };
  }

  // Cancelamento pelo CLIENTE no tablet — permitido só enquanto o pedido está
  // "na fila" (received) ou "preparando" (preparing). Depois disso, não.
  async function cancelarPedidoTablet(oid, motivo = "Cancelado pelo cliente") {
    if (!canAccess(currentUser, "tablet")) return notify("error", "Sem permissão para cancelar.");
    const alvo = orders.find((o) => o.id === oid);
    if (!alvo) return;
    if (alvo.status !== "received" && alvo.status !== "preparing") {
      return notify("error", "Este pedido já avançou na cozinha e não pode mais ser cancelado pelo tablet.");
    }
    setOrders((cur) => cur.map((o) => (o.id === oid ? { ...o, status: "cancelled", cancelReason: motivo } : o)));
    if (dbReady) {
      try {
        await atualizarStatusPedido(oid, "cancelado", motivo);
      }
      catch (err) {
        console.error("Erro ao cancelar pedido (tablet):", err);
        setOrders((cur) => cur.map((o) => o.id === oid ? alvo : o));
        return notify("error", motivoDaRecusaDoCancelamento(err));
      }
    }
    notify("success", "Pedido cancelado.");
  }

  async function requestBill() {
    if (!canAccess(currentUser, "tablet") && !canAccess(currentUser, "cashier")) return notify("error", "Usuário sem permissão para solicitar conta.");
    if (currentTableOrders.length === 0) return notify("error", "Não existe pedido vinculado à mesa/comanda para solicitar a conta.");
    // Só permite solicitar a conta quando TODOS os pedidos foram ENTREGUES pela cozinha
    if (!currentTableOrders.every((o) => o.status === "delivered")) {
      return notify("error", "Aguarde a cozinha entregar todos os pedidos antes de solicitar o fechamento.");
    }
    // Atômico por mesa: o servidor trava e revalida TODOS os pedidos da mesa antes de marcar
    // qualquer um como 'solicitado' (mesma invariável do every(...) acima, agora no banco).
    if (dbReady) try {
      await solicitarContaMesa(currentTable, lojaAtual);
    } catch (err) {
      console.error("Erro ao solicitar a conta:", err);
      return notify("error", "Não foi possível solicitar a conta. Tente novamente.");
    }
    const idsDaConta = new Set(currentTableOrders.map((o) => o.id));
    setOrders((cur) => cur.map((o) => idsDaConta.has(o.id) ? { ...o, paymentStatus: "requested" } : o));
    registrarChamadoFn("conta");
    if (canAccess(currentUser, "cashier")) setActiveTab("cashier");
    notify("success", "Conta solicitada ao caixa. Aguarde a conferência dos itens da mesa.");
  }

  // ── Auditoria (migration 045) — registra ação relevante (tolerante) ──
  function auditar(acao, entidade, entidadeId = null, dados = null, usuario = null) {
    if (!dbReady) return;
    const u = usuario || currentUser;
    // Quando um `usuario` explícito é passado (ex.: aplicarLogin logo após setCurrentUser,
    // cujo state ainda não comitou), `lojaAtual` (derivado do STATE currentUser, não desse
    // parâmetro) fica desatualizado/null nessa mesma chamada síncrona — achado investigando
    // "new row violates row-level security policy" intermitente na auditoria de login em
    // homologação (loja_id ia null, RLS exige loja_id = app_loja_id()). Prioriza o lojaId do
    // usuário explícito, com o mesmo fallback de isSuperAdmin/lojaContexto de sempre.
    const lojaIdEfetivo = usuario ? (resolverLojaAtual({ isSuperAdmin, lojaContexto, lojaIdUsuario: usuario?.lojaId }) ?? lojaAtual) : lojaAtual;
    registrarAuditoria({ lojaId: lojaIdEfetivo, usuarioId: u?.id ?? null, usuarioNome: u?.name || u?.email || "—", acao, entidade, entidadeId, dados, userAgent: (navigator.userAgent || "").slice(0, 200) })
      .then((row) => { if (row) setAuditoria((cur) => [row, ...cur].slice(0, 500)); })
      // Erro engolido em silêncio sumia sem rastro (achado testando desconto/cupom em
      // homologação: INSERT em tab_auditoria falhou 1x com 403 intermitente e ninguém saberia
      // — a ação em si não depende da auditoria, então não propaga o erro pra UI, só registra.
      .catch((err) => console.error(`Falha ao gravar auditoria (${acao}/${entidade}):`, err));
  }

  // ── Chamados de mesa (migration 044) ────────────────────────
  async function registrarChamadoFn(tipo) {
    if (!dbReady) return;
    try { const c = await criarChamado({ lojaId: lojaAtual, mesa: currentTable, comanda: commandCode || "", tipo }); setChamados((cur) => [c, ...cur]); }
    catch { /* falha aqui não impede o restante */ }
  }
  async function atenderChamadoFn(id) {
    const anterior = chamados.find((c) => c.id === id);
    setChamados((cur) => cur.map((c) => c.id === id ? { ...c, status: "atendido", atendidoPor: c.atendidoPor ?? currentUser?.id ?? null } : c));
    if (dbReady) try { await atualizarChamado(id, { status: "atendido", atendidoPor: currentUser?.id ?? null }); }
    catch (e) {
      if (anterior) setChamados((cur) => cur.map((c) => c.id === id ? anterior : c));
      notify("error", "Não foi possível atender o chamado: " + (e.message || e));
    }
  }
  // "Assumir" — atribui o chamado ao usuário atual SEM fechá-lo (fica "em
  // atendimento"): mantém status pendente e grava atendido_por. Reaproveita
  // atualizarChamado (que só grava atendido_em quando status = "atendido").
  async function assumirChamadoFn(id) {
    const anterior = chamados.find((c) => c.id === id);
    setChamados((cur) => cur.map((c) => c.id === id ? { ...c, atendidoPor: currentUser?.id ?? null } : c));
    if (dbReady) try { await atualizarChamado(id, { status: "pendente", atendidoPor: currentUser?.id ?? null }); }
    catch (e) {
      if (anterior) setChamados((cur) => cur.map((c) => c.id === id ? anterior : c));
      notify("error", "Não foi possível assumir o chamado: " + (e.message || e));
    }
  }

  // PDV — ações sobre pedidos (criar venda, editar itens, cliente, transferir e separar mesa).
  // Lógica em lib/appPedidosPdv.js (ctx remontado a cada render). A fila de impressão é declarada
  // mais abaixo: a chamada vai por função para ser resolvida só quando a ação rodar.
  const { criarPedidoCaixa, editarItensPedido, atualizarClientePedidos, transferirMesaPedidos, separarItensPedidos } = criarAcoesPedidosPdv({
    currentUser, canAccess, notify, auditar, dbReady, lojaAtual, lojaInfo, orders, ordersAll, setOrders, setClientes,
    enfileirarImpressaoPedido: (...args) => enfileirarImpressaoPedido(...args),
    mensagemDeItemRecusado, copiarItemPedido,
    servicos: { inserirPedido, atualizarItensPedido, atualizarClientePedido, upsertCliente, transferirMesaPedido },
  });

  // Baixa das comandas após o pagamento: marca os pedidos NÃO PAGOS como pagos e
  // entregues (libera a comanda). Baixa completa = pagamento + estoque + registro.
  // info = { mesa, total, troco, detalhes }
  async function baixarComandas(comandas, info = null, opts = {}) {
    // manterStatus: registra o pagamento SEM concluir a entrega (cliente pagou antes
    // de retirar — pedido continua aguardando o produto). Usado pela Operação Mobile.
    const { manterStatus = false, somenteId = null } = opts;
    if (!canAccess(currentUser, "cashier")) return notify("error", "Usuário sem permissão para finalizar pagamento.");
    // somenteId: paga exatamente UM pedido (preciso, mesmo sem comanda — caso de delivery externo);
    // senão, fecha todos os pedidos das comandas informadas.
    // Fechamento no servidor (migration 218): valem exatamente os pedidos que a tela somou.
    const fechamento = dbReady && info?.fechamento?.pedidoIds?.length ? info.fechamento : null;
    const idsDaConta = fechamento ? new Set(fechamento.pedidoIds) : null;
    const ehAlvo = (o) => {
      if (idsDaConta) return idsDaConta.has(o.id);
      if (somenteId) return o.id === somenteId;
      return comandas.includes(o.command);
    };
    // Trava de idempotência pela chave do alvo: uma 2ª chamada concorrente para
    // o MESMO pedido/comanda (clique duplo, re-render, callback repetido) é
    // ignorada enquanto a 1ª não termina, evitando baixa/estoque/financeiro em dobro.
    const chave = somenteId != null ? `id:${somenteId}` : `cmd:${[...comandas].sort().join(",")}`;
    if (processandoBaixaRef.current.has(chave)) return notify("error", "Pagamento já está sendo processado.");
    const alvo = orders.filter((o) => ehAlvo(o) && o.paymentStatus !== "paid" && o.status !== "cancelled");
    if (alvo.length === 0) {
      return notify("error", "Nenhum pedido em aberto para essas comandas.");
    }
    processandoBaixaRef.current.add(chave);
    try {
      // Itens vendidos (base da baixa de estoque)
      const itensVendidos = alvo.flatMap((o) => o.items.map(({ name, quantity }) => ({ name, quantity })));
      // Forma(s) de pagamento REAL do caixa (info.detalhes) — grava no pedido para
      // o Financeiro/relatórios agruparem por forma (PIX, Dinheiro, Pontos…). Sem
      // isso, pagamentos internos apareciam como "Não informado". Formas distintas
      // ordenadas por valor; múltiplas viram "Dinheiro + Pontos".
      const formaLabel = (() => {
        const det = Array.isArray(info?.detalhes) ? info.detalhes : [];
        if (!det.length) return null;
        const porF = {};
        det.forEach((d) => { const f = String(d.forma || "").trim() || "Pagamento"; porF[f] = (porF[f] || 0) + (Number(d.valor) || 0); });
        return Object.entries(porF).sort((a, b) => b[1] - a[1]).map(([f]) => f).join(" + ") || null;
      })();
      let noServidor = false; // o servidor conferiu a conta e gravou pedidos, pagamento, caixa e cupom de uma vez
      let totalDoServidor = null; // total que o servidor cobrou (base dos pontos de fidelidade)
      let pontosNoServidor = false; // o banco já gravou resgate e ganho de pontos (migration 222)
      let tituloConvenioId = null; // título de Convênio criado (260) — p/ vincular a nota individual, se a venda emitir uma
      if (fechamento) {
        try {
          const r = await fecharContaNoServidor(supabase, { ...fechamento, parcelas: fechamento.parcelasNovas ?? info.detalhes, manterStatus, caixaId: caixaAberto?.id ?? null });
          noServidor = !r.ausente;
          totalDoServidor = r.data?.total ?? null;
          pontosNoServidor = r.data?.pontos?.noServidor === true;
          tituloConvenioId = r.data?.tituloConvenioId ?? null;
          const lancados = pontosNoServidor ? (r.data.pontos.lancamentos || []).map(transacaoDoBanco) : [];
          if (lancados.length) setFidTransacoes((cur) => juntarTransacoes(lancados, cur));
        } catch (err) {
          console.error("Pagamento recusado:", err);
          notify("error", mensagemDeRecusaDoCaixa(err) || `Não foi possível registrar o pagamento: ${err?.message || "erro"}. Confira a conta antes de repetir.`);
          try { const ords = await fetchPedidos(); if (Array.isArray(ords) && ords.length > 0) setOrders(ords); } catch { /* a atualização periódica cobre */ }
          return { alertas: [], erro: true, recusado: true, pagamentoGravado: false };
        }
      }
      // Banco sem a migration 218: o cupom é consumido pelo caminho anterior, antes de marcar o pagamento.
      if (!noServidor && info?.cupomPendente) {
        const uso = await consumirCupomCaixa(info.cupomPendente);
        if (!uso?.ok) {
          const motivoRecusa = uso?.motivo || "Cupom indisponível. Remova o cupom para concluir o pagamento.";
          notify("error", motivoRecusa);
          return { alertas: [], erro: true, recusado: true, pagamentoGravado: false };
        }
      }
      setOrders((cur) => cur.map((o) => (ehAlvo(o) && o.paymentStatus !== "paid" && o.status !== "cancelled") ? { ...o, paymentStatus: "paid", ...(formaLabel ? { pagamentoForma: formaLabel } : {}), ...(manterStatus ? {} : { status: "delivered" }) } : o));
      let alertasEstoque = [];
      let pagamentoGravado = noServidor; // os pedidos já constam como PAGOS no banco (o que a nota fiscal exige), mesmo que estoque/histórico falhem depois
      // erro real ao gravar a venda no banco (antes só ia para o console e a tela dizia "sucesso")
      let falhaGravacao = null;
      if (dbReady) {
        try {
          if (!noServidor) {
            await Promise.all(alvo.map((o) => marcarPagoPedido(o.id, formaLabel || null, manterStatus ? null : "entregue")));
            pagamentoGravado = true;
          }
          const r = await baixarEstoque(itensVendidos, lojaAtual, comandas); // baixa correta por loja + registro
          alertasEstoque = r?.alertas || [];
          if (info && !noServidor) await registrarPagamento({ ...info, comandas }); // histórico de pagamento
          // Caixa aberto: registra a venda como movimento (por forma de pagamento), sem o troco. Tolerante.
          if (info && caixaAberto && !noServidor) {
            try {
              const formas = Array.isArray(info.detalhes) && info.detalhes.length ? parcelasNoCaixa(info.detalhes, info.total, formasPagamentoLoja) : [{ forma: "Pagamento", valor: info.total }];
              await Promise.all(formas.map((d) => registrarMovimentoCaixa({ caixaId: caixaAberto.id, lojaId: lojaAtual, tipo: "venda", valor: d.valor, descricao: `Venda ${d.forma || ""} · ${info.mesa || ""}`.trim(), usuarioId: currentUser?.id ?? null })));
            } catch { /* falha aqui não impede o restante */ }
          }
          // Fidelidade em banco sem a migration 222: RESGATE e ganho lançados daqui (com ela, o banco grava junto
          // com a venda). Tolerante — nunca derruba a baixa.
          if (fidRegraAtual && !pontosNoServidor) {
            try {
              const detalhes = Array.isArray(info?.detalhes) ? info.detalhes : [];
              // Valor pago com a forma "Pontos" nesta baixa (0 se não usou pontos).
              const valorPontos = detalhes.filter((d) => /pontos/i.test(d.forma || "")).reduce((s, d) => s + (Number(d.valor) || 0), 0);
              const pontosPorReal = Number(fidRegraAtual.pontosPorReal) || 100;
              // Cliente da conta (os pedidos do alvo compartilham o mesmo telefone).
              const telConta = alvo.map((o) => o.clienteTelefone).find(Boolean) || null;
              const cliConta = telConta ? clientes.find((c) => c.telefone === telConta && (c.lojaId == null || c.lojaId === lojaAtual)) : null;
              // 1) Resgate: debita os pontos correspondentes ao valor pago em pontos
              //    (clamp ao saldo real — o front já limita, isto é defensivo).
              if (cliConta && valorPontos > 0) {
                const saldoAtual = fidTransacoes.reduce((s, t) => s + (t.clienteId === cliConta.id ? (Number(t.pontos) || 0) : 0), 0);
                const ptsResgate = Math.min(saldoAtual, Math.round(valorPontos * pontosPorReal));
                if (ptsResgate > 0) { const t = await lancarFidelidadeTransacao({ lojaId: lojaAtual, clienteId: cliConta.id, pontos: -ptsResgate, tipo: "redeem", descricao: `Pagamento com pontos ${formatCurrency(valorPontos)}` }); setFidTransacoes((cur) => [t, ...cur]); }
              }
              // 2) Ganho: pontos sobre o TOTAL PAGO — exceto a parcela paga em pontos.
              if (fidRegraAtual.valorPorPonto > 0) {
                // A taxa de entrega (migration 291) não gera pontos — mesma regra do servidor.
                const valorDoPedido = (o) => totalDoPedido(o, parametrosTablet.taxaServico) - taxaEntregaDoPedido(o);
                const cobrado = { total: totalDoServidor ?? info?.total ?? alvo.reduce((s, o) => s + totalDoPedido(o, parametrosTablet.taxaServico), 0) };
                const porCliente = pontosDaVenda({
                  pedidos: alvo, total: Math.max(0, cobrado.total - taxaEntregaDosPedidos(alvo)),
                  pagoComPontos: valorPontos, valorPorPonto: fidRegraAtual.valorPorPonto, valorDoPedido,
                });
                for (const [tel, { valor, pontos: pts }] of Object.entries(porCliente)) {
                  const cli = clientes.find((c) => c.telefone === tel && (c.lojaId == null || c.lojaId === lojaAtual));
                  if (cli && pts > 0) { const t = await lancarFidelidadeTransacao({ lojaId: lojaAtual, clienteId: cli.id, pontos: pts, tipo: "earn", descricao: `Compra ${formatCurrency(valor)}` }); setFidTransacoes((cur) => [t, ...cur]); }
                }
              }
            } catch { /* falha aqui não impede o restante */ }
          }
        } catch (err) { console.error("Erro ao finalizar pagamento:", err); falhaGravacao = err; }
        // Relê do banco o que a venda mudou (pedidos pagos e estoque dos produtos) em vez de depender só do
        // Realtime: se o Realtime estiver desligado ou atrasado no ambiente, o PDV e o cardápio ainda atualizam.
        try {
          const [ords, prods] = await Promise.all([fetchPedidos(), fetchProdutos()]);
          if (Array.isArray(ords) && ords.length > 0) setOrders(ords);
          if (Array.isArray(prods) && prods.length > 0) setProducts(prods);
        } catch { /* a atualização periódica e o Realtime cobrem */ }
      }
      if (falhaGravacao) {
        notify("error", `⚠️ A venda não foi totalmente gravada: ${falhaGravacao?.message || "erro ao registrar o pagamento ou baixar o estoque"}. Confira o pedido e o estoque antes de repetir.`);
        return { alertas: alertasEstoque, erro: true, pagamentoGravado, tituloConvenioId };
      }
      notify("success", manterStatus ? "✅ Pagamento registrado · aguardando retirada do produto." : `✅ Pagamento finalizado! ${comandas.length} comanda(s) baixada(s), estoque atualizado.`);
      return { alertas: alertasEstoque, tituloConvenioId };
    } finally {
      processandoBaixaRef.current.delete(chave);
    }
  }

  // ── Comandas geradas (registro para validação) ──────────────
  async function registrarComandas(codigos) {
    if (!lojaAtual || !Array.isArray(codigos) || codigos.length === 0) return;
    const novos = codigos.map((c) => ({ codigo: c, lojaId: lojaAtual }));
    setComandas((cur) => {
      // Mesma comanda = mesmo prefixo + número ("HAM-0002" e "HAM-000002" não entram as duas).
      const existentes = new Set(cur.map((x) => chaveComanda(x.codigo) || x.codigo));
      return [...cur, ...novos.filter((n) => !existentes.has(chaveComanda(n.codigo) || n.codigo))];
    });
    setComandasCarregadas(true);
    if (dbReady) try { await inserirComandas(codigos, lojaAtual); } catch (e) { console.warn("Falha ao registrar comandas:", e.message); }
  }

  // ── Gestão de comandas (excluir / renomear) ──────────────────
  async function excluirComandaFn(codigo) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setComandas((cur) => cur.filter((c) => c.codigo !== codigo));
    if (dbReady) try { await excluirComanda(codigo); } catch (e) { notify("error", "Erro ao excluir comanda: " + e.message); return; }
    notify("success", "Comanda excluída.");
  }
  async function toggleComandaFn(codigo, ativo) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setComandas((cur) => cur.map((c) => c.codigo === codigo ? { ...c, ativo } : c));
    if (dbReady) try { await toggleComandaAtivo(codigo, ativo); } catch (e) { notify("error", "Erro ao atualizar comanda: " + e.message); }
    notify("success", ativo ? "Comanda reativada." : "Comanda inativada. Referências preservadas.");
  }
  async function renomearComandaFn(codigoAntigo, codigoNovo) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (!codigoNovo?.trim()) return notify("error", "Informe o novo código.");
    if (chaveComanda(codigoNovo) === "") return notify("error", "Comanda inválida: use PREFIXO-NÚMERO, com o número de 1 a 9999.");
    if (comandas.some((c) => c.codigo !== codigoAntigo && (c.codigo === codigoNovo || chaveComanda(c.codigo) === chaveComanda(codigoNovo))))
      return notify("error", "Já existe uma comanda com este número.");
    setComandas((cur) => cur.map((c) => c.codigo === codigoAntigo ? { ...c, codigo: codigoNovo } : c));
    if (dbReady) try { await renomearComanda(codigoAntigo, codigoNovo, lojaAtual); } catch (e) { notify("error", "Erro ao renomear: " + e.message); return; }
    notify("success", "Comanda atualizada com sucesso.");
  }

  // ── Formas de pagamento (admin) ──────────────────────────────
  // ── Categorias (admin) ──────────────────────────────────────
  async function addCategoria(nomeInformado, extras = {}) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const n = nomeInformado.trim();
    if (!n) return notify("error", "Informe o nome da categoria.");
    if (categoriasDb.some((c) => c.nome.toLowerCase() === n.toLowerCase())) return notify("error", "Categoria já existe.");
    try {
      const numeroOuNulo = (valor) => (valor != null && valor !== "" ? Number(valor) : null);
      const setorId = numeroOuNulo(extras.setorId);
      const impressoraId = numeroOuNulo(extras.impressoraId);
      if (!impressoraId) return notify("error", MSG_IMPRESSORA_CATEGORIA_OBRIGATORIA);
      let nova;
      if (dbReady) nova = await inserirCategoria(n, lojaAtual, { setorId, impressoraId });
      else nova = { id: Date.now(), nome: n, active: true, lojaId: lojaAtual, setorId, impressoraId };
      setCategoriasDb((cur) => [...cur, nova]);
      notify("success", "Categoria cadastrada.");
      return true;
    } catch (err) { notify("error", "Erro ao cadastrar: " + err.message); }
  }
  async function toggleCategoria(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const c = categoriasDb.find((x) => x.id === id);
    const active = !c?.active;
    setCategoriasDb((cur) => cur.map((x) => x.id === id ? { ...x, active } : x));
    if (dbReady) try { await atualizarCategoria(id, { ativo: active }); }
    catch (e) {
      setCategoriasDb((cur) => cur.map((x) => x.id === id ? { ...x, active: !active } : x));
      notify("error", "Não foi possível salvar a categoria: " + (e.message || e));
    }
  }
  async function removerCategoria(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const excluida = categoriasDb.find((x) => x.id === id);
    setCategoriasDb((cur) => cur.filter((x) => x.id !== id));
    if (dbReady) try { await excluirCategoria(id); } catch (e) { if (excluida) setCategoriasDb((cur) => [...cur, excluida]); notify("error", "Erro ao excluir: " + e.message); return; }
    notify("success", "Categoria excluída.");
  }
  // Renomear/editar categoria — lib/appCategorias.js (ctx remontado a cada render).
  const { renomearCategoria, editarCategoriaCampos } = criarAcoesCategorias({
    currentUser, canAccess, notify, dbReady, categoriasDb, setCategoriasDb, setProducts,
    servicos: { atualizarCategoria },
  });

  // ── Lojas (multi-empresa) ───────────────────────────────────
  async function toggleLoja(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const l = lojas.find((x) => x.id === id);
    const active = !l?.active;
    // Atualiza a empresa e, em cascata, todos os usuários dela (estado imediato, sem refresh)
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, active } : x));
    setUsers((cur) => cur.map((u) => (u.lojaId === id && !u.superAdmin) ? { ...u, active } : u));
    if (dbReady) {
      try {
        await atualizarLoja(id, { ativo: active });
        // Persiste o vínculo: ativa/inativa todos os usuários da empresa no banco
        await atualizarUsuariosPorLoja(id, { ativo: active });
      } catch (err) { notify("error", "Erro ao salvar no banco: " + err.message); return; }
    }
    const qtd = users.filter((u) => u.lojaId === id && !u.superAdmin).length;
    notify("success", active
      ? `Empresa "${l?.nome || ""}" reativada — ${qtd} usuário(s) reativado(s).`
      : `Empresa "${l?.nome || ""}" inativada — ${qtd} usuário(s) inativado(s).`);
  }
  // ── Logo da empresa (usada nas comandas QR) ──────────────────
  async function salvarLogoEmpresa(id, logoUrl) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (!id) return notify("error", "Selecione uma empresa em foco para salvar a logo.");
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, logoUrl } : x));
    if (dbReady) try { await atualizarLoja(id, { logo_url: logoUrl }); }
    catch (e) { notify("error", "Erro ao salvar a logo: " + e.message); return; }
    notify("success", logoUrl ? "Logo da empresa salva." : "Logo removida.");
    return true;
  }

  // ── Modo de uso da empresa (interno | externo | ambos) ──────
  // Modo de uso é editado exclusivamente pelo Cadastro da Empresa (editarLoja →
  // tab_lojas.modo_uso). Não há segunda via de escrita — fonte única de verdade.

  // Salva as configurações do cardápio externo (migration 033) — config_externo jsonb
  async function salvarConfigExterno(id, config) {
    if (!canAccess(currentUser, "admin")) { notify("error", MSG_SEM_PERMISSAO_ADMIN); return false; }
    if (!id) { notify("error", "Selecione uma empresa em foco."); return false; }
    if (dbReady) try { await atualizarLoja(id, { config_externo: config }); }
    catch (e) { notify("error", "Erro ao salvar configurações: " + (e.message || e)); return false; }
    // Só confirma no estado local depois que o banco aceitou a atualização.
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, configExterno: config } : x));
    notify("success", "Configurações do cardápio externo salvas.");
    return true;
  }

  // Salva as regras do CRM (migration 060) — config_crm jsonb { vipPedidos, vipValor, inatividadeDias }
  async function salvarConfigCrm(config) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const id = lojaAtual;
    if (!id) return notify("error", "Selecione uma empresa em foco para salvar as regras do CRM.");
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, configCrm: config } : x));
    if (dbReady) try { await atualizarLoja(id, { config_crm: config }); }
    catch (e) { notify("error", "Erro ao salvar regras do CRM: " + (e.message || e)); return; }
    notify("success", "Regras do CRM salvas.");
    return true;
  }

  // ── Assinatura/plano por empresa (somente administrador geral) ──
  async function definirLiberacao(ajuste) {
    if (!isSuperAdmin) return notify("error", "Somente o administrador geral altera os módulos da empresa.");
    if (!ajuste.lojaId) return notify("error", "Selecione a empresa em foco.");
    try {
      await salvarLiberacao(ajuste);
      setLiberacoes(await fetchLiberacoes());
      auditar("alterar_modulo", "plano", ajuste.lojaId, { alvo: `${ajuste.alvoTipo}:${ajuste.alvo}`, acao: ajuste.acao });
      notify("success", "Módulos da empresa atualizados.");
      return true;
    } catch (err) { notify("error", "Erro ao salvar o módulo: " + (err.message || err)); }
  }
  async function definirAssinatura(lojaId, campos) {
    if (!isSuperAdmin) return notify("error", "Somente o administrador geral altera o plano da empresa.");
    if (!lojaId) return notify("error", "Selecione a empresa em foco.");
    try {
      const nova = await salvarAssinatura(lojaId, campos);
      setAssinaturas((cur) => { const resto = cur.filter((a) => a.lojaId !== lojaId); return [...resto, nova]; });
      auditar("alterar_plano", "plano", lojaId, { status: campos.status, planoId: campos.planoId });
      notify("success", "Plano/assinatura atualizado.");
      return true;
    } catch (err) { notify("error", "Erro ao salvar assinatura: " + (err.message || err)); }
  }

  // ── Promoções (migration 039) ──────────────────────────────
  async function addPromocao(dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (!dados.nome?.trim()) return notify("error", "Informe o nome da promoção.");
    const nova = { ...dados, lojaId: lojaAtual };
    if (dbReady) { try { const r = await inserirPromocao(nova); setPromocoes((cur) => [r, ...cur]); } catch (e) { return notify("error", "Erro ao criar promoção: " + (e.message || e)); } }
    else setPromocoes((cur) => [{ ...nova, id: Date.now() }, ...cur]);
    notify("success", "Promoção criada.");
    return true;
  }
  async function editarPromocao(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setPromocoes((cur) => cur.map((p) => p.id === id ? { ...p, ...dados } : p));
    if (dbReady) try { await atualizarPromocao(id, { ...dados, lojaId: lojaAtual }); } catch (e) { return notify("error", "Erro ao salvar: " + (e.message || e)); }
    notify("success", "Promoção atualizada.");
    return true;
  }
  async function togglePromocao(id) {
    const p = promocoes.find((x) => x.id === id);
    const ativo = !p?.ativo;
    setPromocoes((cur) => cur.map((x) => x.id === id ? { ...x, ativo } : x));
    if (dbReady) try { await atualizarPromocao(id, { ...p, ativo, lojaId: p?.lojaId ?? lojaAtual }); } catch { /* falha aqui não impede o restante */ }
  }
  async function removerPromocao(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setPromocoes((cur) => cur.filter((p) => p.id !== id));
    if (dbReady) try { await excluirPromocao(id); } catch (e) { notify("error", "Erro ao excluir: " + (e.message || e)); return; }
    notify("success", "Promoção excluída.");
  }

  // ── Cupons de desconto (migration 075/121) ──────────────────
  // Regras, mensagens e ações em lib/appCupons.js (ctx remontado a cada render).
  // Cupons são carregados via RPC escopada por loja: refaz a busca quando a loja
  // em foco muda ou o bootstrap termina (super sem loja em foco: zero linhas).
  const cuponsLoja = filtrarCuponsDaLoja(cupons, lojaAtual);
  useEffect(
    () => carregarCuponsDaLoja({ dbReady, lojaAtual, fetchCupons, setCupons, setCuponsErro }),
    [dbReady, lojaAtual],
  );
  const { addCupom, editarCupomLoja, toggleCupom, removerCupom, validarCupomCaixa, consumirCupomCaixa } = criarAcoesCupom({
    currentUser, canAccess, notify, dbReady, lojaAtual, isSuperAdmin, cupons, cuponsLoja, setCupons,
    servicos: { inserirCupom, atualizarCupom, excluirCupom, validarCupom, consumirCupom, normalizarRespostaCupom, validarCupomLocal },
  });

  // ── Fidelidade (migration 043) ─────────────────────────────
  const fidRegraAtual = fidRegras.find((r) => (lojaAtual == null || r.lojaId === lojaAtual) && fidelidadeHabilitada(r)) || null;
  // Fidelidade no CAIXA: saldo de pontos por telefone do cliente + valor de
  // resgate (pontos por R$1). Alimenta a forma de pagamento "Pontos".
  const fidCaixa = (() => {
    const saldoPorId = {};
    fidTransacoes.forEach((t) => { if (t.clienteId != null) saldoPorId[t.clienteId] = (saldoPorId[t.clienteId] || 0) + (Number(t.pontos) || 0); });
    const saldoPorTelefone = {};
    clientes.forEach((c) => { if (c.telefone) saldoPorTelefone[c.telefone] = saldoPorId[c.id] || 0; });
    return { pontosPorReal: Number(fidRegraAtual?.pontosPorReal) || 100, valorPorPonto: Number(fidRegraAtual?.valorPorPonto) || 0, ativo: !!fidRegraAtual, saldoPorTelefone };
  })();
  async function salvarRegraFid(campos) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão.");
    try { await salvarFidelidadeRegra(lojaAtual, campos); setFidRegras(await fetchFidelidadeRegras()); notify("success", "Regra de fidelidade salva."); }
    catch (e) { notify("error", "Erro ao salvar regra: " + (e.message || e)); }
  }
  async function addRecompensaFid(dados) {
    if (!dados.nome?.trim()) return notify("error", "Informe o nome da recompensa.");
    try { const r = await inserirRecompensa({ ...dados, lojaId: lojaAtual }); setFidRecompensas((cur) => [...cur, r].sort((a, b) => a.pontosNecessarios - b.pontosNecessarios)); notify("success", "Recompensa criada."); }
    catch (e) { notify("error", "Erro ao criar recompensa: " + (e.message || e)); }
  }
  async function removerRecompensaFid(id) {
    setFidRecompensas((cur) => cur.filter((r) => r.id !== id));
    try { await excluirRecompensa(id); } catch (e) { notify("error", "Erro ao excluir: " + (e.message || e)); }
  }
  async function editarRecompensaFid(id, campos) {
    if (campos.nome != null && !campos.nome.trim()) return notify("error", "Informe o nome da recompensa.");
    setFidRecompensas((cur) => cur.map((r) => r.id === id ? { ...r, ...campos, pontosNecessarios: campos.pontosNecessarios != null ? Number(campos.pontosNecessarios) || 0 : r.pontosNecessarios } : r).sort((a, b) => a.pontosNecessarios - b.pontosNecessarios));
    try { await atualizarRecompensa(id, campos); notify("success", "Recompensa atualizada."); }
    catch (e) { notify("error", "Erro ao atualizar: " + (e.message || e)); }
  }
  async function lancarPontos(clienteId, pontos, tipo, descricao, recompensaId = null) {
    if (!clienteId || !pontos) return;
    try { const t = await lancarPontosManual({ lojaId: lojaAtual, clienteId, pontos, tipo, descricao, recompensaId }); setFidTransacoes((cur) => juntarTransacoes([t], cur)); notify("success", tipo === "redeem" ? "Resgate registrado." : "Pontos lançados."); }
    catch (e) { notify("error", "Erro ao lançar pontos: " + mensagemDeRecusaDePontos(e)); }
  }

  // ── Fechamento de Caixa (migration 042) ────────────────────
  async function abrirCaixaFn(valorAbertura, operadorAberturaId = null) {
    if (!canAccess(currentUser, "cashier") && !canAccess(currentUser, "admin")) return notify("error", "Sem permissão para abrir o caixa.");
    if (caixaAberto) return notify("error", "Já existe um caixa aberto.");
    if (!dbReady) return notify("error", "Sistema offline.");
    try { const c = await abrirCaixa({ lojaId: lojaAtual, valorAbertura, abertoPor: currentUser?.id ?? null, operadorAberturaId }); setCaixas((cur) => [c, ...cur]); auditar("abrir_caixa", "caixa", c.id, { abertura: valorAbertura, operadorAberturaId }); notify("success", "Caixa aberto."); return c; }
    catch (e) { notify("error", "Erro ao abrir caixa: " + (e.message || e)); }
  }
  async function movimentarCaixaFn(tipo, valor, descricao) {
    if (!caixaAberto) return notify("error", "Nenhum caixa aberto.");
    if (!(Number(valor) > 0)) return notify("error", "Informe um valor válido.");
    try { await registrarMovimentoCaixa({ caixaId: caixaAberto.id, lojaId: lojaAtual, tipo, valor, descricao, usuarioId: currentUser?.id ?? null }); notify("success", tipo === "suprimento" ? "Suprimento registrado." : "Sangria registrada."); return true; }
    catch (e) { notify("error", "Erro ao registrar: " + (e.message || e)); }
  }
  async function fecharCaixaFn(valorContado, esperado, diferenca, operadorFechamentoId = null, valoresInformados = null) {
    if (!caixaAberto) return notify("error", "Nenhum caixa aberto.");
    try { const c = await fecharCaixa(caixaAberto.id, { valorFechamento: valorContado, valorEsperado: esperado, diferenca, fechadoPor: currentUser?.id ?? null, operadorFechamentoId, valoresInformados }); setCaixas((cur) => cur.map((x) => x.id === c.id ? c : x)); auditar("fechar_caixa", "caixa", c.id, { contado: valorContado, esperado, diferenca, operadorFechamentoId, valoresInformados }); notify("success", "Caixa fechado."); return c; }
    catch (e) { notify("error", "Erro ao fechar caixa: " + (e.message || e)); }
  }
  // Conferência da tesouraria (migration 278, Relatório de Fechamento F12): o caixa fecha
  // "pendente de conferência" sempre — alguém do financeiro confere o dinheiro físico contra a
  // fita e marca aqui, já deixando definido o fundo de troco do próximo turno.
  async function conferirTesourariaFn(caixaId, proximoFundoTroco) {
    try { const c = await conferirTesouraria(caixaId, { conferidoPor: currentUser?.id ?? null, proximoFundoTroco }); setCaixas((cur) => cur.map((x) => x.id === c.id ? c : x)); auditar("conferir_tesouraria", "caixa", caixaId, { proximoFundoTroco }); notify("success", "Conferência da tesouraria registrada."); return true; }
    catch (e) { notify("error", "Erro ao registrar conferência: " + (e.message || e)); }
  }

  // ── Operador de caixa (migration 266) — cadastro simples (nome + código), distinto do usuário do painel ──
  async function criarOperadorCaixaFn(dados) {
    try { const o = await inserirOperadorCaixa({ ...dados, lojaId: lojaAtual }); setOperadoresCaixa((cur) => [...cur, o]); notify("success", "Operador cadastrado."); return o; }
    catch (e) { notify("error", "Erro ao cadastrar operador: " + (e.message || e)); }
  }
  async function editarOperadorCaixaFn(id, dados) {
    try { const o = await atualizarOperadorCaixa(id, dados); setOperadoresCaixa((cur) => cur.map((x) => (x.id === id ? o : x))); notify("success", "Operador atualizado."); return o; }
    catch (e) { notify("error", "Erro ao atualizar operador: " + (e.message || e)); }
  }
  async function removerOperadorCaixaFn(id) {
    if ((await confirmar({ titulo: "Remover operador de caixa", mensagem: "Remover este operador de caixa?", confirmar: "Remover" })) === null) return;
    try { await excluirOperadorCaixa(id); setOperadoresCaixa((cur) => cur.filter((x) => x.id !== id)); notify("success", "Operador removido."); }
    catch (e) { notify("error", "Erro ao remover operador: " + (e.message || e)); }
  }

  // ── Setores de cozinha (migration 041) ─────────────────────
  // Ações em lib/appCadastroCozinha.js (ctx remontado a cada render).
  const { addSetorCozinha, editarSetorCozinha, removerSetorCozinha, addImpressoraCadastro, editarImpressoraCadastro, removerImpressoraCadastro } = criarAcoesCadastroCozinha({
    currentUser, canAccess, notify, dbReady, lojaAtual, impressoras, setSetoresCozinha, setImpressoras,
    servicos: { inserirSetorCozinha, atualizarSetorCozinha, excluirSetorCozinha, inserirImpressora, atualizarImpressora, excluirImpressora },
  });

  // Fila de impressão das comandas — lógica em lib/appFilaImpressao.js (ctx remontado a cada render).
  // Pedidos já enfileirados (ou em envio) neste aparelho — evita comanda em dobro.
  const pedidosEnfileiradosRef = useRef(new Set());
  const { enfileirarImpressaoPedido, atualizarStatusImpressao, sincronizarFila } = criarAcoesFilaImpressao({
    dbReady, lojaAtual, orders, products, categoriasDb, setoresCozinha, impressoras, impressoesCozinha,
    filtraLoja, syncImpressaoRef: pedidosEnfileiradosRef, setImpressoesCozinha, montarFilasImpressaoPedido,
    servicos: { inserirImpressoesCozinha, atualizarImpressaoCozinha },
  });

  // Rede de segurança: pedidos recentes ainda sem fila (ex.: chegaram do cardápio antes de a estação abrir).
  useEffect(() => { void sincronizarFila(); }, [dbReady, impressoesCozinha, orders]);

  // Estação de impressão automática: a mesma em todas as telas que a exibem.
  const estacaoImpressaoAuto = (
    <EstacaoImpressaoAuto ativo impressoes={filtraLoja(impressoesCozinha)} lojaInfo={lojaInfo} onAtualizarStatus={atualizarStatusImpressao} />
  );

  // ── Adicionais e Variações estruturados (migration 040) ─────
  async function addGrupoOpcoes(produtoId, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão.");
    if (dbReady) { try { const g = await inserirGrupoOpcoes({ ...dados, produtoId, lojaId: lojaAtual }); setGruposOpcoes((cur) => [...cur, g]); return g; } catch (e) { notify("error", "Erro ao criar grupo: " + (e.message || e)); return; } }
    const g = { ...dados, produtoId, lojaId: lojaAtual, id: Date.now() }; setGruposOpcoes((cur) => [...cur, g]); return g;
  }
  async function editarGrupoOpcoes(id, dados) {
    setGruposOpcoes((cur) => cur.map((g) => g.id === id ? { ...g, ...dados } : g));
    if (dbReady) try { await atualizarGrupoOpcoes(id, dados); } catch (e) { notify("error", "Erro ao salvar grupo: " + (e.message || e)); }
  }
  async function removerGrupoOpcoes(id) {
    setGruposOpcoes((cur) => cur.filter((g) => g.id !== id));
    setOpcoes((cur) => cur.filter((o) => o.grupoId !== id));
    if (dbReady) try { await excluirGrupoOpcoes(id); } catch (e) { notify("error", "Erro ao excluir grupo: " + (e.message || e)); }
  }
  async function addOpcao(grupoId, dados) {
    if (dbReady) { try { const o = await inserirOpcao({ ...dados, grupoId, lojaId: lojaAtual }); setOpcoes((cur) => [...cur, o]); return o; } catch (e) { notify("error", "Erro ao criar opção: " + (e.message || e)); return; } }
    const o = { ...dados, grupoId, lojaId: lojaAtual, id: Date.now() }; setOpcoes((cur) => [...cur, o]); return o;
  }
  async function editarOpcao(id, dados) {
    setOpcoes((cur) => cur.map((o) => o.id === id ? { ...o, ...dados } : o));
    if (dbReady) try { await atualizarOpcao(id, dados); } catch (e) { notify("error", "Erro ao salvar opção: " + (e.message || e)); }
  }
  async function removerOpcao(id) {
    setOpcoes((cur) => cur.filter((o) => o.id !== id));
    if (dbReady) try { await excluirOpcao(id); } catch (e) { notify("error", "Erro ao excluir opção: " + (e.message || e)); }
  }
  // ── Cadastros fiscais normalizados (módulo Fiscal, migration 081) ──
  //  Regras de ICMS e NCM, vinculados por FK (Produto → NCM → ICMS).
  async function addFiscalIcms(dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!dados?.nome?.trim()) return notify("error", "Informe um nome para a regra de ICMS.");
    const p = { ...dados, nome: dados.nome.trim(), lojaId: lojaAtual };
    try {
      const saved = dbReady ? await inserirFiscalIcms(p) : { ...p, id: Date.now(), ativo: true };
      setFiscalIcms((cur) => [...cur, saved].sort((a, b) => a.nome.localeCompare(b.nome)));
    } catch (e) { notify("error", "Erro ao salvar regra de ICMS: " + (e.message || e)); return; }
    auditar("criar", "fiscal_icms", null, { nome: p.nome });
    notify("success", "Regra de ICMS criada.");
    return true;
  }
  async function editarFiscalIcms(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    setFiscalIcms((cur) => cur.map((p) => p.id === id ? { ...p, ...dados } : p));
    if (dbReady) try { await atualizarFiscalIcms(id, dados); } catch (e) { notify("error", "Erro ao salvar regra de ICMS: " + (e.message || e)); }
    auditar("editar", "fiscal_icms", id, { nome: dados?.nome });
    return true;
  }
  async function removerFiscalIcms(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    setFiscalIcms((cur) => cur.filter((p) => p.id !== id));
    // NCMs que apontavam para esta regra ficam sem ICMS (FK on delete set null).
    setFiscalNcm((cur) => cur.map((n) => n.icmsId === id ? { ...n, icmsId: null } : n));
    if (dbReady) try { await excluirFiscalIcms(id); } catch (e) { notify("error", "Erro ao excluir regra de ICMS: " + (e.message || e)); }
    auditar("excluir", "fiscal_icms", id);
  }
  async function addFiscalNcm(dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!dados?.codigo?.trim()) return notify("error", "Informe o código do NCM.");
    // Evita duplicidade: mesmo código (comparando só os dígitos) já cadastrado.
    if (fiscalNcm.some((n) => soDigitos(n.codigo) === soDigitos(dados.codigo))) return notify("error", `NCM ${dados.codigo} já está cadastrado.`);
    const p = { ...dados, codigo: dados.codigo.trim(), lojaId: lojaAtual };
    try {
      const saved = dbReady ? await inserirFiscalNcm(p) : { ...p, id: Date.now(), ativo: true };
      setFiscalNcm((cur) => [...cur, saved].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))));
    } catch (e) { notify("error", "Erro ao salvar NCM: " + (e.message || e)); return; }
    auditar("criar", "fiscal_ncm", null, { codigo: p.codigo });
    notify("success", "NCM cadastrado.");
    return true;
  }
  async function editarFiscalNcm(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    setFiscalNcm((cur) => cur.map((p) => p.id === id ? { ...p, ...dados } : p));
    if (dbReady) try { await atualizarFiscalNcm(id, dados); } catch (e) { notify("error", "Erro ao salvar NCM: " + (e.message || e)); }
    auditar("editar", "fiscal_ncm", id, { codigo: dados?.codigo });
    return true;
  }
  async function removerFiscalNcm(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    setFiscalNcm((cur) => cur.filter((p) => p.id !== id));
    if (dbReady) try { await excluirFiscalNcm(id); } catch (e) { notify("error", "Erro ao excluir NCM: " + (e.message || e)); }
    auditar("excluir", "fiscal_ncm", id);
  }
  // NCM em lote (perf): exclusão / ativar-inativar de vários ids de uma vez.
  async function excluirFiscalNcmEmLote(ids) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!ids?.length) return;
    const set = new Set(ids.map(String));
    setFiscalNcm((cur) => cur.filter((n) => !set.has(String(n.id))));
    if (dbReady) try { await excluirFiscalNcmLote(ids); } catch (e) { notify("error", "Erro ao excluir NCMs: " + (e.message || e)); }
    auditar("excluir_lote", "fiscal_ncm", null, { qtd: ids.length });
    notify("success", `${ids.length} NCM(s) excluído(s).`);
  }
  async function inativarFiscalNcmEmLote(ids, ativo) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!ids?.length) return;
    const set = new Set(ids.map(String));
    setFiscalNcm((cur) => cur.map((n) => set.has(String(n.id)) ? { ...n, ativo: !!ativo } : n));
    if (dbReady) try { await atualizarFiscalNcmLoteAtivo(ids, ativo); } catch (e) { notify("error", "Erro ao atualizar NCMs: " + (e.message || e)); }
    auditar(ativo ? "ativar_lote" : "inativar_lote", "fiscal_ncm", null, { qtd: ids.length });
  }
  // Importação da TIPI (XLSX): insere NCMs válidos em blocos, reportando o
  // progresso via callback. `linhas` já vem validada e sem duplicatas.
  async function importarFiscalNcmLote(linhas, onProgress) {
    if (!canAccess(currentUser, "admin")) { notify("error", "Sem permissão administrativa."); return 0; }
    const CHUNK = 200;
    let inseridos = [];
    for (let i = 0; i < linhas.length; i += CHUNK) {
      const parte = linhas.slice(i, i + CHUNK).map((l) => ({ ...l, lojaId: lojaAtual, ativo: true }));
      try {
        const saved = dbReady ? await inserirFiscalNcmLote(parte) : parte.map((l) => ({ ...l, id: gerarIdLocal() }));
        inseridos = inseridos.concat(saved);
      } catch (e) { notify("error", "Erro na importação: " + (e.message || e)); break; }
      onProgress?.(Math.min(i + CHUNK, linhas.length), linhas.length);
    }
    if (inseridos.length) {
      setFiscalNcm((cur) => [...cur, ...inseridos].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))));
      auditar("importar", "fiscal_ncm", null, { qtd: inseridos.length });
      notify("success", `${inseridos.length} NCM(s) importado(s) da TIPI.`);
    }
    return inseridos.length;
  }
  // Atualização fiscal em lote (Fase 3): aplica os vínculos escolhidos aos
  // produtos informados (objetos), registra cada alteração (valor anterior →
  // posterior, data, usuário) no histórico e na auditoria, permitindo reverter.
  const MAPA_FISCAL_COL = { ncmId: "ncm_id", cfopId: "cfop_id", pisId: "pis_id", cofinsId: "cofins_id", ipiId: "ipi_id", cestId: "cest_id" };
  async function aplicarFiscalLote(afetados, alteracoes) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!afetados?.length || !Object.keys(alteracoes || {}).length) return notify("error", "Selecione produtos e ao menos uma alteração.");
    const chaves = Object.keys(alteracoes);
    const patch = {};
    for (const k of chaves) patch[MAPA_FISCAL_COL[k]] = alteracoes[k] != null ? alteracoes[k] : null;
    const ids = afetados.map((p) => p.id);
    const loteId = `L${Date.now().toString(36)}-${gerarTid()}`;
    // Registros de histórico: só os campos que realmente mudam em cada produto.
    const registros = [];
    for (const p of afetados) for (const k of chaves) {
      if (String(p[k] ?? "") !== String(alteracoes[k] ?? "")) {
        registros.push({ lojaId: lojaAtual, loteId, produtoId: p.id, produtoNome: p.name, campo: k, valorAnterior: p[k] ?? null, valorPosterior: alteracoes[k] ?? null, usuarioId: currentUser?.id ?? null, usuarioNome: currentUser?.name || currentUser?.email || "—" });
      }
    }
    const idSet = new Set(ids.map(String));
    setProducts((cur) => cur.map((p) => idSet.has(String(p.id)) ? { ...p, ...alteracoes } : p));
    if (dbReady) {
      try { await atualizarProdutosFiscalLote(ids, patch, lojaAtual); } catch (e) { notify("error", "Erro na atualização em lote: " + (e.message || e)); return; }
      try { const salvos = await inserirFiscalLoteLog(registros); setFiscalLoteLog((cur) => [...salvos, ...cur]); } catch { /* migration 084 pendente — segue sem histórico */ }
    }
    auditar("editar_lote", "produto", null, { loteId, qtd: ids.length, campos: chaves, alteracoes: registros.length });
    notify("success", `Atualização aplicada a ${ids.length} produto(s).`);
    return true;
  }
  // Fase 5 — vincula produtos à configuração fiscal da loja (individual ou lote).
  // configId null = desvincula. Mantém os campos fiscais atuais intactos.
  async function vincularProdutosConfigFiscal(ids, configId) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    if (!ids?.length) return notify("error", "Selecione ao menos um produto.");
    const idSet = new Set(ids.map(String));
    setProducts((cur) => cur.map((p) => idSet.has(String(p.id)) ? { ...p, lojaFiscalRegraId: configId ?? null } : p));
    if (dbReady) try { await atualizarProdutosFiscalLote(ids, { loja_fiscal_regra_id: configId ?? null }, lojaAtual); } catch (e) { notify("error", "Erro ao vincular: " + (e.message || e)); return; }
    auditar("vincular_fiscal", "produto", null, { qtd: ids.length, configId: configId ?? null });
    notify("success", configId ? `${ids.length} produto(s) vinculado(s) à configuração fiscal.` : `${ids.length} produto(s) desvinculado(s).`);
    return true;
  }
  // Reverter: devolve os campos ao valor anterior registrado. `logs` = linhas do
  // histórico (de um lote inteiro ou uma só). Marca como revertido.
  async function reverterFiscalLote(logs) {
    if (!canAccess(currentUser, "admin")) return notify("error", "Sem permissão administrativa.");
    const alvo = (logs || []).filter((l) => !l.revertido);
    if (!alvo.length) return;
    // Agrupa por produto para montar 1 patch por produto (com os valores anteriores).
    const porProduto = new Map();
    for (const l of alvo) { const m = porProduto.get(l.produtoId) || {}; m[l.campo] = l.valorAnterior ?? null; porProduto.set(l.produtoId, m); }
    for (const [pid, campos] of porProduto) {
      const patch = {}; for (const k of Object.keys(campos)) patch[MAPA_FISCAL_COL[k]] = campos[k];
      setProducts((cur) => cur.map((p) => String(p.id) === String(pid) ? { ...p, ...campos } : p));
      if (dbReady) try { await atualizarProdutosFiscalLote([pid], patch, lojaAtual); } catch (e) { notify("error", "Erro ao reverter: " + (e.message || e)); return; }
    }
    const ids = alvo.map((l) => l.id);
    setFiscalLoteLog((cur) => cur.map((l) => ids.includes(l.id) ? { ...l, revertido: true, revertidoEm: new Date().toISOString() } : l));
    if (dbReady) try { await marcarFiscalLoteLogRevertido(ids); } catch { /* segue */ }
    auditar("reverter_lote", "produto", null, { qtd: porProduto.size, alteracoes: alvo.length });
    notify("success", `${alvo.length} alteração(ões) revertida(s).`);
    return true;
  }

  // Handlers CRUD dos cadastros fiscais simples (CFOP, PIS, COFINS, IPI, CEST).
  // Declarações hoisted (referência estável) que delegam aos genéricos de
  // módulo — `ctx`/`cfg` são montados só na invocação (evento), não no render.
  const ctxFiscal = () => ({ podeAdmin: canAccess(currentUser, "admin"), notify, auditar, dbReady, lojaAtual });
  const CFG_CFOP = { entidade: "fiscal_cfop", rotulo: "CFOP", campoObrig: "codigo", ordenarPor: "codigo", setState: setFiscalCfop, inserirFn: inserirFiscalCfop, atualizarFn: atualizarFiscalCfop, excluirFn: excluirFiscalCfop };
  const CFG_PIS = { entidade: "fiscal_pis", rotulo: "PIS", campoObrig: "descricao", ordenarPor: "descricao", setState: setFiscalPis, inserirFn: inserirFiscalPis, atualizarFn: atualizarFiscalPis, excluirFn: excluirFiscalPis };
  const CFG_COFINS = { entidade: "fiscal_cofins", rotulo: "COFINS", campoObrig: "descricao", ordenarPor: "descricao", setState: setFiscalCofins, inserirFn: inserirFiscalCofins, atualizarFn: atualizarFiscalCofins, excluirFn: excluirFiscalCofins };
  const CFG_IPI = { entidade: "fiscal_ipi", rotulo: "IPI", campoObrig: "descricao", ordenarPor: "descricao", setState: setFiscalIpi, inserirFn: inserirFiscalIpi, atualizarFn: atualizarFiscalIpi, excluirFn: excluirFiscalIpi };
  const CFG_CEST = { entidade: "fiscal_cest", rotulo: "CEST", campoObrig: "codigo", ordenarPor: "codigo", setState: setFiscalCest, inserirFn: inserirFiscalCest, atualizarFn: atualizarFiscalCest, excluirFn: excluirFiscalCest };
  const hCfop = { add: (d) => fiscalCrudAdd(ctxFiscal(), CFG_CFOP, d), editar: (id, d) => fiscalCrudEditar(ctxFiscal(), CFG_CFOP, id, d), remover: (id) => fiscalCrudRemover(ctxFiscal(), CFG_CFOP, id) };
  const hPis = { add: (d) => fiscalCrudAdd(ctxFiscal(), CFG_PIS, d), editar: (id, d) => fiscalCrudEditar(ctxFiscal(), CFG_PIS, id, d), remover: (id) => fiscalCrudRemover(ctxFiscal(), CFG_PIS, id) };
  const hCofins = { add: (d) => fiscalCrudAdd(ctxFiscal(), CFG_COFINS, d), editar: (id, d) => fiscalCrudEditar(ctxFiscal(), CFG_COFINS, id, d), remover: (id) => fiscalCrudRemover(ctxFiscal(), CFG_COFINS, id) };
  const hIpi = { add: (d) => fiscalCrudAdd(ctxFiscal(), CFG_IPI, d), editar: (id, d) => fiscalCrudEditar(ctxFiscal(), CFG_IPI, id, d), remover: (id) => fiscalCrudRemover(ctxFiscal(), CFG_IPI, id) };
  const hCest = { add: (d) => fiscalCrudAdd(ctxFiscal(), CFG_CEST, d), editar: (id, d) => fiscalCrudEditar(ctxFiscal(), CFG_CEST, id, d), remover: (id) => fiscalCrudRemover(ctxFiscal(), CFG_CEST, id) };

  // ── Central Fiscal Prime — catálogos globais (migration 085, super admin) ──
  // Segue o padrão dos handlers fiscais: CFG em constante + objeto literal com
  // arrows que chamam os genéricos de escopo de módulo (sem função no render).
  const ctxCatalogo = () => ({ ehSuper: !!currentUser?.superAdmin, usuarioId: currentUser?.id ?? null, notify, auditar, dbReady });
  const CAT_NCM = { entidade: "cat_ncm", rotulo: "NCM", setState: setCatNcm, inserirFn: inserirCatNcm, atualizarFn: atualizarCatNcm, excluirFn: excluirCatNcm };
  const CAT_CEST = { entidade: "cat_cest", rotulo: "CEST", setState: setCatCest, inserirFn: inserirCatCest, atualizarFn: atualizarCatCest, excluirFn: excluirCatCest };
  const CAT_CFOP = { entidade: "cat_cfop", rotulo: "CFOP", setState: setCatCfop, inserirFn: inserirCatCfop, atualizarFn: atualizarCatCfop, excluirFn: excluirCatCfop };
  const CAT_CST_ICMS = { entidade: "cat_cst_icms", rotulo: "CST ICMS", setState: setCatCstIcms, inserirFn: inserirCatCstIcms, atualizarFn: atualizarCatCstIcms, excluirFn: excluirCatCstIcms };
  const CAT_CSOSN = { entidade: "cat_csosn", rotulo: "CSOSN", setState: setCatCsosn, inserirFn: inserirCatCsosn, atualizarFn: atualizarCatCsosn, excluirFn: excluirCatCsosn };
  const CAT_CST_PIS = { entidade: "cat_cst_pis", rotulo: "CST PIS", setState: setCatCstPis, inserirFn: inserirCatCstPis, atualizarFn: atualizarCatCstPis, excluirFn: excluirCatCstPis };
  const CAT_CST_COFINS = { entidade: "cat_cst_cofins", rotulo: "CST COFINS", setState: setCatCstCofins, inserirFn: inserirCatCstCofins, atualizarFn: atualizarCatCstCofins, excluirFn: excluirCatCstCofins };
  const centralFiscalApi = {
    ncm: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_NCM, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_NCM, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_NCM, id) },
    cest: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CEST, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CEST, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CEST, id) },
    cfop: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CFOP, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CFOP, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CFOP, id) },
    cstIcms: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CST_ICMS, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CST_ICMS, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CST_ICMS, id) },
    csosn: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CSOSN, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CSOSN, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CSOSN, id) },
    cstPis: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CST_PIS, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CST_PIS, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CST_PIS, id) },
    cstCofins: { add: (d) => catalogoCrudAdd(ctxCatalogo(), CAT_CST_COFINS, d), editar: (id, d) => catalogoCrudEditar(ctxCatalogo(), CAT_CST_COFINS, id, d), remover: (id) => catalogoCrudRemover(ctxCatalogo(), CAT_CST_COFINS, id) },
  };

  // ── Regras Fiscais + versionamento (migration 086, super admin) ──
  // Após cada operação recarrega regras+versões (conjuntos pequenos, globais).
  const recarregarRegras = async () => {
    try { setFiscalRegras(await fetchFiscalRegras()); } catch { /* migration 086 pendente */ }
    try { setFiscalRegraVersoes(await fetchFiscalRegraVersoes()); } catch { /* migration 086 pendente */ }
  };
  async function addRegraFiscal(regra, versao) {
    if (!isSuperAdmin) return notify("error", "Apenas o super administrador pode criar regras fiscais.");
    if (!String(regra?.nome || "").trim()) return notify("error", "Informe o nome da regra fiscal.");
    if (!dbReady) return notify("error", "Banco indisponível. Aplique a migration 086.");
    try { await inserirFiscalRegra({ ...regra, criadoPor: currentUser?.id ?? null }, versao || {}); }
    catch (e) { return notify("error", "Erro ao criar regra: " + (e.message || e)); }
    await recarregarRegras(); auditar("criar", "fiscal_regra", null, { nome: regra.nome });
    notify("success", "Regra fiscal criada (rascunho da versão 1)."); return true;
  }
  async function editarRegraHeader(id, campos) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await atualizarFiscalRegra(id, { ...campos, atualizadoPor: currentUser?.id ?? null }); } catch (e) { return notify("error", "Erro ao salvar regra: " + (e.message || e)); }
    await recarregarRegras(); auditar("editar", "fiscal_regra", id); return true;
  }
  async function salvarVersaoRascunho(id, campos) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await atualizarFiscalRegraVersao(id, campos); } catch (e) { return notify("error", "Erro ao salvar versão: " + (e.message || e)); }
    await recarregarRegras(); auditar("editar", "fiscal_regra_versao", id); return true;
  }
  async function publicarVersaoRegra({ regraId, versaoId, versao }) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await publicarFiscalRegraVersao({ regraId, versaoId, versao, usuarioId: currentUser?.id ?? null }); } catch (e) { return notify("error", "Erro ao publicar: " + (e.message || e)); }
    await recarregarRegras(); auditar("publicar", "fiscal_regra_versao", versaoId, { versao });
    notify("success", `Versão ${versao} publicada.`); return true;
  }
  async function criarNovaVersaoRegra(regraId, base) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await novaVersaoFiscalRegra({ regraId, base, usuarioId: currentUser?.id ?? null }); } catch (e) { return notify("error", "Erro ao criar versão: " + (e.message || e)); }
    await recarregarRegras(); auditar("criar", "fiscal_regra_versao", regraId);
    notify("success", "Nova versão criada em rascunho."); return true;
  }
  async function inativarRegraFiscal(regraId, inativa) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await inativarFiscalRegra(regraId, inativa); } catch (e) { return notify("error", "Erro: " + (e.message || e)); }
    await recarregarRegras(); auditar(inativa ? "inativar" : "reativar", "fiscal_regra", regraId); return true;
  }
  async function removerRegraFiscal(regraId) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await excluirFiscalRegra(regraId); } catch (e) { return notify("error", "Erro ao excluir: " + (e.message || e)); }
    await recarregarRegras(); auditar("excluir", "fiscal_regra", regraId); return true;
  }
  const regrasFiscalApi = {
    add: addRegraFiscal, editarHeader: editarRegraHeader, salvarVersao: salvarVersaoRascunho,
    publicar: publicarVersaoRegra, novaVersao: criarNovaVersaoRegra, inativar: inativarRegraFiscal, remover: removerRegraFiscal,
  };

  // ── Configuração Fiscal da Loja — importação da Central (migration 087) ──
  const recarregarLojaRegras = async () => { try { setLojaFiscalRegras(await fetchLojaFiscalRegras()); } catch { /* migration 087 pendente */ } };
  async function importarRegraParaLoja({ regraGlobalId, regraNome, versao, snapshot }) {
    if (lojaAtual == null) return notify("error", "Selecione a empresa em foco para importar.");
    if (!dbReady) return notify("error", "Banco indisponível. Aplique a migration 087.");
    try { await importarLojaFiscalRegra({ lojaId: lojaAtual, regraGlobalId, regraNome, versao, snapshot }); }
    catch (e) { return notify("error", "Erro ao importar: " + (e.message || e)); }
    await recarregarLojaRegras(); auditar("importar", "loja_fiscal_regra", regraGlobalId, { regra: regraNome, versao });
    notify("success", `Regra "${regraNome}" importada para a sua loja (v${versao}).`); return true;
  }
  async function salvarLojaRegra(id, campos) {
    if (dbReady) try { await atualizarLojaFiscalRegra(id, campos); } catch (e) { return notify("error", "Erro ao salvar: " + (e.message || e)); }
    await recarregarLojaRegras(); auditar("editar", "loja_fiscal_regra", id); notify("success", "Configuração da loja atualizada."); return true;
  }
  async function aplicarVersaoLojaRegra(id, { versao, snapshot }) {
    if (dbReady) try { await aplicarVersaoLojaFiscalRegra(id, { versao, snapshot }); } catch (e) { return notify("error", "Erro ao atualizar: " + (e.message || e)); }
    await recarregarLojaRegras(); auditar("atualizar", "loja_fiscal_regra", id, { versao }); notify("success", `Configuração atualizada para a versão ${versao}.`); return true;
  }
  async function manterVersaoLojaRegra(id, versao, ignorar = false) {
    if (dbReady) try { await marcarChecadaLojaFiscalRegra(id, versao); } catch (e) { return notify("error", "Erro: " + (e.message || e)); }
    await recarregarLojaRegras(); auditar(ignorar ? "ignorar_atualizacao" : "manter_versao", "loja_fiscal_regra", id, { versao }); return true;
  }
  async function excluirLojaRegra(id) {
    if (dbReady) try { await excluirLojaFiscalRegra(id); } catch (e) { return notify("error", "Erro ao excluir: " + (e.message || e)); }
    await recarregarLojaRegras(); auditar("excluir", "loja_fiscal_regra", id); return true;
  }
  const lojaFiscalApi = { importar: importarRegraParaLoja, salvar: salvarLojaRegra, aplicarVersao: aplicarVersaoLojaRegra, manter: manterVersaoLojaRegra, excluir: excluirLojaRegra, vincularProdutos: vincularProdutosConfigFiscal, aplicarCredito: aplicarCreditoSimples };

  // ── Templates fiscais por segmento (migration 104, super admin) ──
  const recarregarTemplates = async () => {
    try { setFiscalTemplates(await fetchFiscalTemplates()); } catch { /* migration 104 pendente */ }
    try { setFiscalTemplateRegras(await fetchFiscalTemplateRegras()); } catch { /* migration 104 pendente */ }
  };
  async function addTemplateFiscal(dados) {
    if (!isSuperAdmin) return notify("error", "Apenas o super administrador gerencia templates.");
    if (!String(dados?.nome || "").trim()) return notify("error", "Informe o nome do template.");
    if (!dbReady) return notify("error", "Banco indisponível. Aplique a migration 104.");
    try { await inserirFiscalTemplate({ ...dados, criadoPor: currentUser?.id ?? null }); }
    catch (e) { return notify("error", "Erro ao criar template: " + (e.message || e)); }
    await recarregarTemplates(); auditar("criar", "fiscal_template", null, { nome: dados.nome });
    notify("success", "Template criado."); return true;
  }
  async function editarTemplateFiscal(id, dados) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await atualizarFiscalTemplate(id, { ...dados, atualizadoPor: currentUser?.id ?? null }); } catch (e) { return notify("error", "Erro ao salvar: " + (e.message || e)); }
    await recarregarTemplates(); auditar("editar", "fiscal_template", id); return true;
  }
  async function removerTemplateFiscal(id) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await excluirFiscalTemplate(id); } catch (e) { return notify("error", "Erro ao excluir: " + (e.message || e)); }
    await recarregarTemplates(); auditar("excluir", "fiscal_template", id); return true;
  }
  async function anexarRegraTemplate(templateId, regraId) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await adicionarRegraTemplate(templateId, regraId); } catch (e) { return notify("error", "Erro ao vincular: " + (e.message || e)); }
    await recarregarTemplates(); return true;
  }
  async function desanexarRegraTemplate(vinculoId) {
    if (!isSuperAdmin) return notify("error", "Sem permissão.");
    if (dbReady) try { await removerRegraTemplate(vinculoId); } catch (e) { return notify("error", "Erro ao remover: " + (e.message || e)); }
    await recarregarTemplates(); return true;
  }
  const templatesFiscalApi = { add: addTemplateFiscal, editar: editarTemplateFiscal, remover: removerTemplateFiscal, anexarRegra: anexarRegraTemplate, desanexarRegra: desanexarRegraTemplate };

  // ── Licença de uso por empresa (somente administrador geral) ──
  // Define/remove a validade da licença (migration 031) e registra no histórico
  async function setValidadeLicenca(id, dataISO) {
    if (!isSuperAdmin) return notify("error", "Somente o administrador geral controla licenças.");
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, licencaValidade: dataISO || null } : x));
    if (dbReady) try {
      await atualizarLoja(id, { licenca_validade: dataISO || null });
      await registrarLicencaHistorico({ lojaId: id, acao: "renovada", motivo: dataISO ? `Validade definida para ${dataISO}` : "Validade removida", usuarioEmail: currentUser?.email || null });
    } catch (err) { notify("error", "Erro ao salvar validade: " + err.message); }
  }

  async function setLicencaEmpresa(id, bloquear, motivo = "") {
    if (!isSuperAdmin) return notify("error", "Somente o administrador geral controla licenças.");
    const l = lojas.find((x) => x.id === id);
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, licencaBloqueada: bloquear } : x));
    // Se a empresa bloqueada tiver um usuário logado agora, encerra a sessão dele
    if (bloquear && currentUser && !currentUser.superAdmin && currentUser.lojaId === id) {
      logout();
      notify("error", "Licença suspensa, entre em contato com o administrador do sistema.");
    }
    if (dbReady) try { await atualizarLoja(id, { licenca_bloqueada: bloquear, licenca_motivo: bloquear ? (motivo || null) : null }); }
    catch (err) { notify("error", "Erro ao salvar licença: " + err.message); return; }
    // Trilha de auditoria da licença (migration 031) — falha silenciosa se indisponível
    if (dbReady) try { await registrarLicencaHistorico({ lojaId: id, acao: bloquear ? "suspensa" : "liberada", motivo: motivo || null, usuarioEmail: currentUser?.email || null }); } catch { /* falha aqui não impede o restante */ }
    auditar("alterar_licenca", "licenca", id, { empresa: l?.nome, bloqueada: bloquear, motivo: motivo || null });
    notify("success", bloquear
      ? `Licença da empresa "${l?.nome || ""}" SUSPENSA. Acessos bloqueados.`
      : `Licença da empresa "${l?.nome || ""}" LIBERADA. Acessos reativados.`);
  }
  // Devolve true quando gravou e FALSE quando não gravou (o cadastro da empresa usa isso para não fechar como se tivesse salvo).
  async function editarLoja(id, dados) {
    const falhou = (msg) => { notify("error", msg); return false; };
    if (!canAccess(currentUser, "admin")) return falhou("Usuário sem permissão administrativa.");
    const nome = (dados.nome || "").trim();
    const prefixo = (dados.prefixo || "").trim().toUpperCase();
    if (!nome || !prefixo) return falhou("Informe o nome e o prefixo da empresa.");
    if (!/^[A-Z]{2,5}$/.test(prefixo)) return falhou("O prefixo deve ter de 2 a 5 letras (ex.: PZB).");
    if (lojas.some((l) => l.id !== id && l.prefixo === prefixo)) return falhou("Já existe outra empresa com este prefixo.");
    // Campos opcionais (documento/CNPJ e modo de uso) — persistir quando enviados
    const extra = {};
    const extraLocal = {};
    if (dados.documento !== undefined) { extra.documento = dados.documento || null; extraLocal.documento = dados.documento || null; }
    if (dados.modo_uso !== undefined) { extra.modo_uso = dados.modo_uso; extraLocal.modoUso = dados.modo_uso; }
    if (dados.logo_url !== undefined) { extra.logo_url = dados.logo_url || null; extraLocal.logoUrl = dados.logo_url || null; }
    // Horário de funcionamento (migration 110) — persistido à parte, de forma
    // tolerante: se a coluna ainda não existir, o restante do cadastro não quebra.
    const temFuncionamento = dados.funcionamento !== undefined;
    if (temFuncionamento) extraLocal.funcionamento = dados.funcionamento;
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, nome, prefixo, ...extraLocal } : x));
    if (dbReady) {
      try { await atualizarLoja(id, { nome, prefixo, ...extra }); }
      catch (err) { return falhou("Erro ao salvar: " + (err.message || err)); }
      if (temFuncionamento) { try { await salvarFuncionamentoLoja(id, dados.funcionamento); } catch (err) { return falhou("Erro ao salvar horários: " + (err.message || err)); } }
    }
    notify("success", `Empresa "${nome}" atualizada.`);
    return true;
  }
  // ── Emitente fiscal (NFC-e) — migration 107 ──────────────────
  // Atualiza SÓ identidade operacional da loja (nome/documento) — sem exigir
  // prefixo, para o editor fiscal não acoplar às regras de comanda.
  async function salvarIdentidadeLoja(id, { nome, documento }) {
    if (!canAccess(currentUser, "admin")) { notify("error", MSG_SEM_PERMISSAO_ADMIN); return false; }
    const patch = {}; const local = {};
    if (nome !== undefined) { const n = String(nome || "").trim(); if (n) { patch.nome = n; local.nome = n; } }
    if (documento !== undefined) { patch.documento = documento || null; local.documento = documento || null; }
    if (Object.keys(patch).length === 0) return true;
    setLojas((cur) => cur.map((x) => x.id === id ? { ...x, ...local } : x));
    if (dbReady) try { await atualizarLoja(id, patch); } catch (err) { notify("error", "Erro ao salvar dados da empresa: " + (err.message || err)); return false; }
    return true;
  }
  // Upsert do cadastro fiscal do emitente (loja_fiscal_emitente).
  async function salvarEmitenteFiscal(lojaId, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (lojaId == null) return notify("error", "Selecione a empresa.");
    if (!dbReady) return notify("error", "Banco indisponível. Aplique a migration 107.");
    let saved;
    try { saved = await salvarLojaFiscalEmitente(lojaId, dados); }
    catch (e) { notify("error", "Erro ao salvar cadastro fiscal: " + (e.message || e)); return; }
    // Auditoria: registra APENAS metadado operacional (ambiente). Nunca grava o
    // documento completo, e futuramente jamais certificado/CSC/senha (fora desta tabela).
    auditar("editar", "loja_fiscal_emitente", lojaId, { ambiente: dados?.nfceAmbiente });
    notify("success", "Cadastro fiscal do emitente salvo.");
    return saved || true;
  }
  const emitenteFiscalApi = { fetch: fetchLojaFiscalEmitente, salvar: salvarEmitenteFiscal, salvarIdentidade: salvarIdentidadeLoja };
  async function addFormaPagamento(forma) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (!forma.nome.trim()) return notify("error", "Informe o nome da forma de pagamento.");
    try {
      const comLoja = { ...forma, lojaId: lojaAtual };
      const criada = dbReady ? await inserirFormaPagamento(comLoja) : { ...comLoja, id: Date.now() };
      setFormasPagamento((atual) => [...atual, criada]);
      notify("success", "Forma de pagamento cadastrada.");
      return true;
    } catch (erro) { notify("error", "Erro ao cadastrar: " + erro.message); }
  }
  async function toggleFormaPagamento(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const forma = formasPagamento.find((x) => x.id === id);
    const active = !forma?.active;
    setFormasPagamento((atual) => atual.map((x) => (x.id === id ? { ...x, active } : x)));
    if (dbReady) try { await atualizarFormaPagamento(id, { ativo: active }); }
    catch (e) {
      setFormasPagamento((cur) => cur.map((x) => x.id === id ? { ...x, active: !active } : x));
      notify("error", "Não foi possível salvar a forma de pagamento: " + (e.message || e));
    }
  }
  async function editarFormaPagamento(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const n = dados.nome?.trim();
    if (!n) return notify("error", "Informe o nome da forma de pagamento.");
    setFormasPagamento((cur) => cur.map((x) => x.id === id ? { ...x, ...dados, nome: n } : x));
    if (dbReady) try {
      await atualizarFormaPagamento(id, { nome: n, tipo: dados.tipo, permite_troco: dados.permiteTroco });
    } catch (e) { notify("error", "Erro ao atualizar: " + e.message); return; }
    notify("success", "Forma de pagamento atualizada.");
    return true;
  }

  // Cadastro de produto — recebe o objeto COMPLETO do modal de 5 abas (base +
  // comercial/estoque + operação + fiscal). Números já vêm normalizados.
  async function addProduct(obj) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const o = obj || {};
    if (!o.name || !o.name.trim()) return notify("error", "Informe o nome do produto.");
    // Migration 068: categoria obrigatória, vinculada por ID (nunca por nome)
    if (o.categoriaId == null) return notify("error", "Selecione uma categoria para o produto.");
    const precoAdd = Number(o.price) || 0;
    const custoAdd = Number(o.cost) || 0;
    if (precoAdd <= 0) return notify("error", "Informe um preço de venda válido.");
    // Só nome, categoria e preço são obrigatórios; o resto o lojista completa quando quiser.
    const np = {
      ...o,
      name: o.name.trim(), price: precoAdd, cost: custoAdd, active: true, badge: "Admin",
      description: o.description || "", // sem texto automático: ele aparecia para o cliente no cardápio
      imageUrl: o.imageUrl || fallbackImage,
      ingredients: Array.isArray(o.ingredients) ? o.ingredients : [],
      adicionais: Array.isArray(o.adicionais) ? o.adicionais : [],
      estoque: Number(o.estoque) || 0,
      setorId: o.setorId || null, impressoraId: o.impressoraId || null,
      lojaId: lojaAtual,
    };
    let saved;
    try {
      saved = dbReady ? await inserirProduto(np) : { ...np, id: Date.now() };
      // Migration 255 — dias_disponibilidade via RPC dedicada, fora de
      // inserirProduto/app_criar_produto (write fence do PDB congelado —
      // ver comentário na Migration 255).
      if (dbReady && saved?.id && Array.isArray(np.diasDisponibilidade) && np.diasDisponibilidade.length) {
        await atualizarDisponibilidadeDiasProduto(saved.id, np.diasDisponibilidade);
        saved = { ...saved, diasDisponibilidade: np.diasDisponibilidade };
      }
      setProducts((atual) => [saved, ...atual]);
    } catch (e) { notify("error", "Erro ao cadastrar: " + (e.message || e)); return; }
    // Grupos de opções montados na aba "Opções" (modo criar): agora que o produto
    // tem id, persiste cada grupo + suas opções (best-effort — o produto já existe).
    if (saved?.id && Array.isArray(o.gruposNovos) && o.gruposNovos.length) {
      for (const g of o.gruposNovos) {
        try {
          const grupo = await addGrupoOpcoes(saved.id, { nome: g.nome, minSelect: g.minSelect ?? 0, maxSelect: g.maxSelect ?? 1, obrigatorio: !!g.obrigatorio, ordem: g.ordem ?? 0 });
          if (grupo?.id) for (const op of (g.opcoes || [])) await addOpcao(grupo.id, { nome: op.nome, precoDelta: Number(op.precoDelta) || 0 });
        } catch { /* segue — grupo isolado pode falhar sem abortar o cadastro */ }
      }
    }
    auditar("criar", "produto", null, { nome: np.name });
    notify("success", "Produto cadastrado com sucesso no administrativo.");
    return saved;
  }

  async function toggleProduct(pid) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const produto = products.find((p) => p.id === pid);
    const active = !produto?.active;
    setProducts((atual) => atual.map((p) => (p.id === pid ? { ...p, active } : p)));
    if (dbReady) try { await atualizarProduto(pid, { ativo: active }); }
    catch (e) {
      setProducts((cur) => cur.map((p) => p.id === pid ? { ...p, active: !active } : p));
      notify("error", "Não foi possível salvar o produto: " + (e.message || e));
    }
  }

  // Edição completa do produto
  async function editarProduto(pid, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    // Migration 068: categoria obrigatória, vinculada por ID (nunca por nome)
    if (dados.categoriaId == null) return notify("error", "Selecione uma categoria para o produto.");
    setProducts((cur) => cur.map((p) => p.id === pid ? { ...p, ...dados } : p));
    if (dbReady) try {
      await atualizarProduto(pid, {
        nome: dados.name,
        categoria: dados.category,
        categoria_id: dados.categoriaId,
        preco: Number(dados.price),
        custo: Number(dados.cost || 0),
        tempo_preparo: dados.time, descricao: dados.description, url_imagem: dados.imageUrl,
        ingredientes: dados.ingredients,
        estoque: Number(dados.estoque ?? 0),
        adicionais: Array.isArray(dados.adicionais) ? dados.adicionais : [],
        // Migration 034 — promoção, estoque avançado e visibilidade por canal
        ...(dados.precoPromocional != null ? { preco_promocional: dados.precoPromocional > 0 ? dados.precoPromocional : null } : {}),
        ...(dados.controlaEstoque != null ? { controla_estoque: !!dados.controlaEstoque } : {}),
        ...(dados.estoqueMinimo != null ? { estoque_minimo: Number(dados.estoqueMinimo) || 0 } : {}),
        ...(dados.visivelTablet != null ? { visivel_tablet: !!dados.visivelTablet } : {}),
        ...(dados.visivelQr != null ? { visivel_qr: !!dados.visivelQr } : {}),
        ...(dados.visivelExterno != null ? { visivel_externo: !!dados.visivelExterno } : {}),
        // Migration 038 — destaque e disponibilidade
        ...(dados.isFeatured != null ? { is_featured: !!dados.isFeatured } : {}),
        ...(dados.featuredLabel !== undefined ? { featured_label: dados.featuredLabel || null } : {}),
        ...(dados.featuredOrder != null ? { featured_order: Number(dados.featuredOrder) || 0 } : {}),
        ...(dados.showOnHome != null ? { show_on_home: !!dados.showOnHome } : {}),
        ...(dados.disponivel != null ? { disponivel: !!dados.disponivel } : {}),
        // Migration 255 — dias_disponibilidade NÃO entra neste patch: vai por
        // uma RPC dedicada (atualizarDisponibilidadeDiasProduto) logo abaixo,
        // de propósito fora de app_atualizar_produto (write fence do PDB
        // congelado — ver comentário na Migration 255).
        // Migration 041 — setor de cozinha
        ...(dados.setorId !== undefined ? { setor_id: dados.setorId || null } : {}),
        // Migration 078: impressora própria do produto (opcional)
        ...(dados.impressoraId === undefined ? {} : { impressora_id: dados.impressoraId || null }),
        // Migration 079 — fiscal (NF-e/NFC-e) e config operacional (JSONB)
        ...(dados.fiscal && typeof dados.fiscal === "object" ? { fiscal: dados.fiscal } : {}),
        ...(dados.operacao && typeof dados.operacao === "object" ? { operacao: dados.operacao } : {}),
        // Vínculos fiscais do formulário (NCM, CFOP, PIS, COFINS, IPI, CEST e configuração fiscal da loja). Antes só o
        // JSONB era gravado: esses vínculos apareciam salvos na tela e voltavam ao antigo depois de recarregar.
        ...patchVinculosFiscais(dados),
        // Ativo/inativo pelo seletor do cabeçalho do modal
        ...(dados.active != null ? { ativo: !!dados.active } : {}),
      });
      if (dados.diasDisponibilidade !== undefined) await atualizarDisponibilidadeDiasProduto(pid, dados.diasDisponibilidade);
    } catch (e) {
      notify("error", "Erro ao salvar: " + e.message);
      try { setProducts(await fetchProdutos()); } catch { /* o Realtime repõe */ } // desfaz a alteração só em memória
      return;
    }
    auditar("editar", "produto", pid, { nome: dados.name });
    notify("success", "Produto atualizado.");
  }

  // Configurações › Tributação › Produtos: informa o "Crédito do Simples (%)" (CSOSN 101) em vários produtos de uma vez.
  // Mescla no JSONB fiscal de cada produto (não apaga origem, unidade etc.) e relê do banco para conferir o que ficou.
  async function aplicarCreditoSimples(ids = [], percentual) {
    if (!canAccess(currentUser, "admin")) { notify("error", MSG_SEM_PERMISSAO_ADMIN); return false; }
    const v = percentualCreditoSimples(percentual);
    if (v == null) { notify("error", "Informe o crédito do Simples entre 0,01 e 5 (%), conforme o contador."); return false; }
    const alvos = productsAll.filter((p) => ids.includes(p.id));
    if (!alvos.length) return false;
    try {
      for (const p of alvos) {
        await atualizarProduto(p.id, { fiscal: fiscalComCredito(p.fiscal, v) });
      }
      setProducts(await fetchProdutos());
      auditar("credito_simples_lote", "produto", null, { produtos: alvos.length, percentual: v });
      notify("success", `Crédito do Simples de ${String(v).replace(".", ",")}% aplicado em ${alvos.length} produto(s).`);
      return true;
    } catch (e) {
      notify("error", "Não foi possível gravar o crédito do Simples: " + (e?.message || e));
      return false;
    }
  }
  // Vincula/desvincula um produto a um setor de cozinha (atualiza só setor_id,
  // sem exigir os demais campos — usado pela tela de Setores de Cozinha)
  async function vincularProdutoSetor(pid, setorId) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setProducts((cur) => cur.map((p) => p.id === pid ? { ...p, setorId: setorId ?? null } : p));
    if (dbReady) try { await atualizarProduto(pid, { setor_id: setorId || null }); } catch (e) { notify("error", "Erro ao vincular produto: " + (e.message || e)); }
  }
  // Salva campos QR do produto (visibilidade no QR, setor, ordem) sem exigir os
  // demais campos — usado pela tela "Cardápio QR". Reaproveita colunas existentes.
  async function salvarProdutoQr(pid, campos) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    setProducts((cur) => cur.map((p) => p.id === pid ? { ...p, ...campos } : p));
    const db = {};
    if (campos.visivelQr !== undefined) db.visivel_qr = !!campos.visivelQr;
    if (campos.setorId !== undefined) db.setor_id = campos.setorId || null;
    if (campos.featuredOrder !== undefined) db.featured_order = Number(campos.featuredOrder) || 0;
    if (dbReady && Object.keys(db).length) try { await atualizarProduto(pid, db); } catch (e) { notify("error", "Erro ao salvar: " + (e.message || e)); }
  }
  async function removerProduto(pid) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const alvo = products.find((p) => p.id === pid);
    setProducts((atual) => atual.filter((p) => p.id !== pid));
    if (dbReady) try { await excluirProduto(pid); } catch (e) { if (alvo) setProducts((cur) => [...cur, alvo]); notify("error", "Erro ao excluir: " + e.message); return; }
    auditar("excluir", "produto", pid, { nome: alvo?.name });
    notify("success", "Produto excluído.");
  }

  // Usuários e acessos: ver lib/appUsuarios.js (fluxo canônico e fail-closed).
  const ctxUsuarios = {
    currentUser, canAccess, notify, auditar, dbReady, lojaAtual, isSuperAdmin, users, cargos, userForm, setUsers, setCurrentUser, setReautenticarAdmin,
    servicos: { usandoSupabaseAuth, gerenciarUsuarioAuth, mapUsuarioDb, persistirUsuarioCampos, criarUsuarioNoBanco, excluirUsuario, acessosIniciaisDoPerfil, SENHA_MIN_AUTH },
  };
  const { editarUsuario, removerUsuario, addUser, toggleUserAccess, definirAcessos, definirAcoesUsuario, toggleUserStatus } = criarAcoesUsuarios(ctxUsuarios);

  // Formas de pagamento: exclusão
  async function removerFormaPagamento(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const excluida = formasPagamento.find((f) => f.id === id);
    setFormasPagamento((atual) => atual.filter((x) => x.id !== id));
    if (dbReady) try { await excluirFormaPagamento(id); } catch (e) { if (excluida) setFormasPagamento((cur) => [...cur, excluida]); notify("error", "Erro ao excluir: " + e.message); return; }
    notify("success", "Forma de pagamento excluída.");
  }

  // ── Cargos e perfis ─────────────────────────────────────────
  async function addCargo({ nome, descricao }) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const nomeLimpo = (nome || "").trim();
    if (!nomeLimpo) return notify("error", "Informe o nome do cargo.");
    if (cargos.some((c) => c.nome.toLowerCase() === nomeLimpo.toLowerCase())) return notify("error", "Já existe um cargo com este nome.");
    const novo = { nome: nomeLimpo, descricao: (descricao || "").trim(), active: true };
    try {
      const salvo = dbReady ? await inserirCargo(novo) : { ...novo, id: Date.now() };
      setCargos((atual) => [...atual, salvo]);
      notify("success", `Cargo "${nomeLimpo}" cadastrado.`);
      return true;
    } catch (erro) { notify("error", "Erro ao cadastrar cargo: " + erro.message); }
  }
  async function editarCargo(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const nomeLimpo = (dados.nome || "").trim();
    const descricaoLimpa = (dados.descricao || "").trim();
    if (!nomeLimpo) return notify("error", "Informe o nome do cargo.");
    if (cargos.some((c) => c.id !== id && c.nome.toLowerCase() === nomeLimpo.toLowerCase())) return notify("error", "Já existe outro cargo com este nome.");
    setCargos((atual) => atual.map((c) => (c.id === id ? { ...c, nome: nomeLimpo, descricao: descricaoLimpa } : c)));
    // Mantém o nome do perfil sincronizado nos usuários vinculados a este cargo
    setUsers((atual) => atual.map((u) => (u.cargoId === id ? { ...u, role: nomeLimpo } : u)));
    if (dbReady) {
      try {
        await atualizarCargo(id, { nome: nomeLimpo, descricao: descricaoLimpa });
      } catch (erro) {
        notify("error", "Erro: " + erro.message);
        return;
      }
    }
    notify("success", `Cargo "${nomeLimpo}" atualizado.`);
  }
  async function toggleCargo(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const cargo = cargos.find((x) => x.id === id);
    const active = !cargo?.active;
    setCargos((atual) => atual.map((x) => (x.id === id ? { ...x, active } : x)));
    if (dbReady) try { await atualizarCargo(id, { ativo: active }); }
    catch (e) {
      setCargos((cur) => cur.map((x) => x.id === id ? { ...x, active: !active } : x));
      notify("error", "Não foi possível salvar o cargo: " + (e.message || e));
    }
  }
  async function removerCargo(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (users.some((u) => u.cargoId === id)) return notify("error", "Não é possível excluir: há usuários vinculados a este cargo. Inative-o.");
    const cargo = cargos.find((x) => x.id === id);
    setCargos((atual) => atual.filter((x) => x.id !== id));
    if (dbReady) try { await excluirCargo(id); } catch (e) { if (cargo) setCargos((atual) => [...atual, cargo]); notify("error", "Erro ao excluir: " + e.message); return; }
    notify("success", `Cargo "${cargo?.nome || ""}" excluído.`);
  }

  // ── Mesas (migration 122) ───────────────────────────────
  // Traduz as mensagens de erro das RPCs de mesas (migration 122) para texto
  // amigável: o erro bruto do Postgres/PostgREST nunca chega à tela.
  // mesa_exclusao_nao_permitida (hardening final da migration 122): a exclusão
  // física de mesas é proibida por política (nenhuma tabela histórica guarda um
  // mesa_id persistente, então checar por texto daria falso positivo/negativo).
  // O botão "Excluir" saiu de MesaAdmin; este mapeamento fica de defesa para
  // qualquer chamada antiga ou manual à RPC.
  function mensagemErroMesa(e, acaoGenerica) {
    const msg = String(e?.message || e || "");
    const traducoes = [
      [/duplicate|unique|idx_tab_mesas_numero_loja|mesa_numero_duplicado/i, "Já existe uma mesa com esse número nesta loja."],
      [/does not exist|schema cache|PGRST20[24]/i, "RPC de mesas ainda não existe no Supabase. Rode a migration 122 no SQL Editor."],
      [/not_authenticated/i, "Sessão expirada — faça login novamente."],
      [/forbidden/i, "Você não tem permissão para administrar mesas desta loja."],
      [/loja_obrigatoria|loja_invalida/i, "Selecione uma empresa válida antes de continuar."],
      [/mesa_numero_invalido/i, "Informe um número de mesa válido (1–999)."],
      [/mesa_possui_historico/i, "Esta mesa possui movimentações registradas e não pode ser excluída. Desative a mesa para preservar o histórico."],
      [/mesa_exclusao_nao_permitida/i, "Para preservar o histórico da operação, mesas não podem ser excluídas. Desative a mesa quando ela não estiver mais em uso."],
      [/mesa_nao_encontrada/i, "Mesa não encontrada (pode já ter sido removida)."],
    ];
    const traducao = traducoes.find(([padrao]) => padrao.test(msg));
    return traducao ? traducao[1] : acaoGenerica + msg;
  }
  // As mesas vêm por uma RPC escopada por loja (app_listar_mesas exige a loja em
  // foco: obrigatória para o super, derivada do JWT para os demais), então não dá
  // para "buscar tudo uma vez" como nos outros módulos. A busca é refeita sempre
  // que a loja em foco muda (super trocando a "empresa em foco") ou quando o
  // bootstrap termina. mesasErro separa a falha REAL de carregamento (RPC/rede)
  // de "zero mesas cadastradas" e nunca some num catch silencioso (causa raiz
  // original da migration: permission denied virava "Nenhuma mesa cadastrada" no
  // TabletTableAccess).
  useEffect(() => {
    let cancelado = false;
    if (!dbReady) return undefined;
    (async () => {
      if (lojaAtual == null) {
        if (!cancelado) { setMesas([]); setMesasErro(""); }
        return;
      }
      try {
        const lista = await fetchMesas(lojaAtual);
        if (!cancelado) { setMesas(lista); setMesasErro(""); }
      } catch (falha) {
        if (!cancelado) {
          const textoErro = mensagemErroMesa(falha, "Erro ao carregar mesas: ");
          setMesas([]);
          setMesasErro(textoErro);
          notify("error", textoErro);
        }
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [dbReady, lojaAtual]);
  async function addMesa({ numero, nome, capacidade, localizacao }) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const numeroMesa = parseInt(numero, 10);
    if (!numeroMesa || numeroMesa < 1 || numeroMesa > 999) return notify("error", "Informe um número de mesa válido (1–999).");
    const lojaId = lojaAtual ?? null;
    const mesasLoja = mesas.filter((m) => m.lojaId === lojaId || (m.lojaId == null && lojaId == null));
    if (mesasLoja.some((m) => m.numero === numeroMesa)) return notify("error", `Mesa ${numeroMesa} já cadastrada.`);
    const nova = { numero: numeroMesa, nome: (nome || "").trim(), capacidade: capacidade ? parseInt(capacidade, 10) : null, lojaId, localizacao: (localizacao || "").trim() || null };
    try {
      const salva = dbReady ? await inserirMesa(nova) : { ...nova, id: Date.now(), active: true };
      setMesas((atual) => [...atual, salva]);
      notify("success", `Mesa Nº ${String(numeroMesa).padStart(2, "0")} cadastrada.`);
      return true;
    } catch (e) { notify("error", mensagemErroMesa(e, "Erro ao cadastrar mesa: ")); }
  }
  // Envia o registro COMPLETO para app_atualizar_mesa (é um UPDATE total, não um
  // patch): mescla o formulário (numero/nome/capacidade/localizacao) com o estado
  // atual da mesa para não zerar observacao/permiteTablet/permiteQr nem reativar
  // (ou desativar) `active` sem querer.
  async function editarMesa(id, dados) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const atual = mesas.find((m) => m.id === id);
    if (!atual) return notify("error", "Mesa não encontrada (pode já ter sido removida).");
    const numeroMesa = parseInt(dados.numero, 10);
    if (!numeroMesa || numeroMesa < 1 || numeroMesa > 999) return notify("error", "Número de mesa inválido.");
    const lojaId = lojaAtual ?? null;
    if (mesas.some((m) => m.id !== id && m.numero === numeroMesa && (m.lojaId === lojaId || (m.lojaId == null && lojaId == null)))) return notify("error", `Mesa ${numeroMesa} já cadastrada.`);
    const nome = (dados.nome || "").trim();
    const capacidade = dados.capacidade ? parseInt(dados.capacidade, 10) : null;
    const localizacao = (dados.localizacao || "").trim() || null;
    setMesas((cur) => cur.map((m) => m.id === id ? { ...m, numero: numeroMesa, nome, capacidade, localizacao } : m));
    if (dbReady) {
      try {
        await atualizarMesa(id, { ...atual, numero: numeroMesa, nome, capacidade, localizacao });
      } catch (e) {
        setMesas((atuais) => atuais.map((m) => (m.id === id ? atual : m)));
        notify("error", mensagemErroMesa(e, "Erro ao salvar mesa: "));
        return;
      }
    }
    notify("success", `Mesa Nº ${String(numeroMesa).padStart(2, "0")} atualizada.`);
  }
  // Também envia o registro completo (mesma razão de editarMesa). Sem isso,
  // atualizarMesa(id, { ativo: active }) não batia com o contrato de
  // app_atualizar_mesa (que lê `m.active`, não `m.ativo`) e sempre reenviava
  // ativo=true, nunca desativando a mesa de fato.
  async function toggleMesa(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const mesa = mesas.find((x) => x.id === id);
    if (!mesa) return;
    const active = !mesa.active;
    setMesas((atual) => atual.map((x) => (x.id === id ? { ...x, active } : x)));
    if (dbReady) {
      try {
        await atualizarMesa(id, { ...mesa, active });
      } catch (e) {
        setMesas((atual) => atual.map((x) => (x.id === id ? mesa : x)));
        notify("error", mensagemErroMesa(e, "Erro ao alterar status: "));
      }
    }
  }
  async function removerMesa(id) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const mesa = mesas.find((x) => x.id === id);
    if (!mesa) return;
    setMesas((atual) => atual.filter((x) => x.id !== id));
    if (dbReady) {
      try {
        await excluirMesa(id);
      } catch (e) {
        setMesas((atual) => [...atual, mesa]);
        notify("error", mensagemErroMesa(e, "Erro ao excluir mesa: "));
        return;
      }
    }
    notify("success", `Mesa Nº ${String(mesa?.numero || "").padStart(2, "0")} excluída.`);
  }

  async function addAccess() {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    const id = accessForm.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!id || !accessForm.label.trim()) return notify("error", "Informe código e descrição do acesso.");
    if (accesses.some((a) => a.id === id)) return notify("error", "Já existe um acesso com este código.");
    const novoAcesso = { id, label: accessForm.label.trim(), desc: accessForm.desc || "Acesso personalizado", type: accessForm.type || "Operacional", active: true };
    try {
      const salvo = dbReady ? await inserirAcesso(novoAcesso) : novoAcesso;
      setAccesses((atual) => [...atual, salvo]);
    } catch (e) { return notify("error", "Não foi possível cadastrar a permissão: " + (e.message || e)); }
    setAccessForm({ id: "", label: "", desc: "", type: "Operacional" });
    notify("success", "Permissão de acesso cadastrada com sucesso.");
    return true;
  }

  async function toggleAccessStatus(aid) {
    if (!canAccess(currentUser, "admin")) return notify("error", MSG_SEM_PERMISSAO_ADMIN);
    if (accessTogglingRef.current.has(aid)) return;
    const access = accesses.find((a) => a.id === aid);
    if (!access) return notify("error", "Acesso não encontrado.");
    const activeAnterior = access.active;
    const active = !activeAnterior;
    const genInicio = accessRemoteRef.current.get(aid)?.gen ?? 0;
    accessTogglingRef.current.add(aid);
    setAccesses((atual) => atual.map((a) => (a.id === aid ? { ...a, active } : a)));
    if (!dbReady) { accessTogglingRef.current.delete(aid); return; }
    try {
      await atualizarAcesso(aid, { ativo: active });
    } catch (e) {
      const genAgora = accessRemoteRef.current.get(aid)?.gen ?? 0;
      if (genAgora === genInicio) {
        setAccesses((cur) => cur.map((a) => a.id === aid ? { ...a, active: activeAnterior } : a));
      }
      notify("error", "Erro ao atualizar status do acesso no banco: " + (e.message || e));
    } finally {
      accessTogglingRef.current.delete(aid);
    }
  }

  // ── Carregamento inicial ──────────────────────────────────────
  // Cobre também a checagem de sessão (authResolved): sem isso, uma rota
  // protegida sem sessão mostraria por um instante a tela de login antes de a
  // restauração (reload pós-login) terminar de verificar.
  // Sem página de marca/splash: só um indicador leve, igual ao usado no
  // carregamento dos chunks (main.jsx/Abrindo) — mesma linguagem visual em
  // todo o sistema, sem o peso de uma segunda tela dedicada no meio do fluxo.
  if (!authResolved || loading) {
    return (
      <div data-theme="light">
        <div role="status" aria-label="Carregando" className="flex items-center justify-center" style={{ minHeight: "100dvh", backgroundColor: "#FFFFFF" }}>
          <span className="pp-load-ring" style={{ width: 44, height: 44, borderRadius: "50%", border: "3px solid rgba(1,46,70,0.12)", borderTopColor: "#012E46" }} />
        </div>
      </div>
    );
  }

  if (!currentUser) {
    // Aqui `dbReady` significaria "dados administrativos já carregados", o que é
    // falso sempre que ainda não há sessão (C1) — não é o mesmo que backend
    // offline. O aviso de indisponibilidade na tela de login deve refletir só uma
    // falha REAL de conectividade/backend (`erroBackend`), nunca a simples
    // ausência de sessão antes do login.
    return <LoginPage loginForm={loginForm} setLoginForm={setLoginForm} login={login} message={message} dbReady={!erroBackend} statusSistema={statusSistema} />;
  }

  // Sistema em atualização: bloqueia todos, menos o super admin (confere a
  // publicação). Estado do app fica preservado; libera sozinho ao terminar.
  if (deveBloquearPorManutencao(statusSistema, currentUser)) {
    return <TelaManutencao status={statusSistema} onSair={logout} />;
  }

  // Sem nenhuma tela liberada: nada do sistema aparece — só um fundo neutro
  // pelo instante em que o efeito acima encerra a sessão e volta ao login.
  if (usuarioSemModuloLiberado(currentUser)) {
    return <div data-theme="light" className="min-h-screen bg-[#F7F8FA]" style={{ minHeight: "100dvh" }} aria-busy="true" />;
  }

  // Bloqueio total da empresa: trial vencido (ou status "blocked"). Super admin nunca bloqueia.
  const bloqueioEmpresa = bloqueioAcessoEmpresa(assinaturaAtual, isSuperAdmin);
  if (bloqueioEmpresa) {
    return (
      <div
        data-theme="light"
        className="tema-claro-area flex min-h-screen items-center justify-center bg-[#F7F8FA] px-6 text-[#182230]"
        style={{ minHeight: "100dvh" }}
      >
        <div
          className="w-full max-w-md rounded-[2rem] border border-[#FECDD3] bg-[#FFF1F2] p-7 text-center shadow-[0_8px_24px_rgba(16,24,40,0.06)]"
        >
          <div
            className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFE4E6] text-3xl"
          >
            🔒
          </div>
          <h1 className="page-title text-xl font-semibold text-[#182230]">{bloqueioEmpresa.titulo}</h1>
          <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#475467]">
            {bloqueioEmpresa.descricao}
          </p>
          <a href={`https://wa.me/${PLANO_WHATS}?text=${encodeURIComponent(`Olá! Sou da empresa ${lojaInfo?.nome || ""} e preciso liberar o acesso ao Pedido Prime (${bloqueioEmpresa.titulo}).`)}`} target="_blank" rel="noopener noreferrer"
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#22A06B] py-3.5 text-sm font-semibold text-white transition active:scale-95 hover:bg-[#2DBE7E]">💬 Falar com o consultor / suporte</a>
          <button onClick={logout} className="mt-2 w-full rounded-2xl border border-[#E5E7EB] bg-white py-3 text-sm font-semibold text-[#475467] transition hover:bg-[#F9FAFB]">Sair</button>
        </div>
      </div>
    );
  }

  // Administrador numa tela externa (PDV, Painel, Tablet, Cozinha): volta ao painel sem sair do sistema.
  const voltarAoPainelAdmin = () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); setActiveTab("admin"); clearMessage(); };
  // Aviso (não bloqueia): pagamento pendente dentro da carência de 7 dias.
  const avisoOverdue = avisoPagamentoPendente(assinaturaAtual, isSuperAdmin);
  // /operacional (Operação Mobile / Central Operacional): tela dedicada, sem
  // o cabeçalho "PEDIDO PRIME" nem a grade de módulos (só fazem sentido no
  // hub geral) — container mais compacto (pt-4 em vez de py-6).
  const emOperacional = activeTab === "opmobile";

  return (
    <div
      data-theme="light"
      className="tema-claro-area min-h-screen bg-[#F7F8FA] text-[#182230]"
    >
      {avisoOverdue && (
        <div className="sticky top-0 z-[80] border-b border-amber-400/30 bg-amber-500/15 px-4 py-2.5 text-center backdrop-blur-xl">
          <p className="text-sm font-semibold text-amber-100">⚠ Pagamento pendente — seu acesso será bloqueado em <b className="text-white">{Math.max(0, avisoOverdue.dias)} dia(s)</b> se o pagamento não for regularizado.{avisoOverdue.obs ? ` Motivo: ${avisoOverdue.obs}.` : ""} Entre em contato com o suporte.</p>
        </div>
      )}
      {/* Administrador numa tela externa (PDV, Painel, Tablet, Cozinha): volta ao painel sem sair do sistema. */}
      {/* No PDV (cashier) o botão fica na barra superior do próprio PDV (onVoltarPainelAdmin): flutuando aqui ele cobria F1/F2 do rodapé. */}
      {TELAS_EXTERNAS_ADMIN.includes(activeTab) && activeTab !== "cashier" && ehAdministrador(currentUser) && (
        <button type="button" data-testid="voltar-painel-admin"
          onClick={voltarAoPainelAdmin}
          className="fixed bottom-3 left-3 z-[9998] inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#012E46] px-3.5 text-xs font-semibold text-white shadow-lg shadow-black/25 transition hover:bg-[#0B4561] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525]"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
          <ChevronRight className="h-4 w-4 rotate-180" aria-hidden="true" /> Painel admin
        </button>
      )}
      {precisaNomear && (
        <NomearDispositivoModal
          lojas={lojas}
          onSalvar={async (nomeFinal, lojaId) => {
            try { await renomearDispositivo(obterDeviceId(), nomeFinal, lojaId); } catch { /* falha aqui não impede o restante */ }
            try { localStorage.setItem("pp_device_nomeado", "1"); } catch { /* best-effort: flag local não crítica */ }
            setPrecisaNomear(false);
          }}
        />
      )}
      {emOperacional ? (
        <div className="relative mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          {/* onFechar aqui precisa ser o logout de verdade (não trocar de aba):
              esta é a rota standalone /operacional/*, sem hub/admin ao redor —
              "Sair" tem que encerrar a sessão e voltar para /login, não apenas
              fechar a ferramenta atual. Reaproveita a MESMA `logout()` usada
              pelos outros botões "Sair" do app (Supabase signOut + limpeza das
              chaves de sessão + navegação para /login já revisadas ali; não
              duplicar essa lógica aqui). O onFechar do embutido dentro do
              admin (abaixo, "operacaomobile") continua voltando ao dashboard —
              ali o usuário não está "saindo do app", só fechando a ferramenta. */}
          {estacaoImpressaoAuto}
          <OperacaoMobileView fiscalVendaPdv={fiscalVendaPdv} orders={orders} updateOrderStatus={updateOrderStatus} marcarEntregue={marcarEntregue} confirmarRetirada={confirmarRetirada} marcarSetorPronto={marcarSetorPronto} baixarComandas={baixarComandas} products={products} setores={filtraLoja(setoresCozinha)} formasPagamento={formasPagamentoLoja} lojaInfo={lojaInfo} perms={acessosOperacionais(currentUser)} usuarioNome={currentUser?.name || ""} tabInicial={opmobileTab} onTabChange={setOpmobileTab} onFechar={logout} cancelarPedido={cancelarPedido} podeCancelarPedido={canAccess(currentUser, "kitchen")} fidCaixa={fidCaixa} clientes={filtraLoja(clientes)} currentUser={currentUser} operadorCaixaAtual={operadorCaixaAtual} empresasConvenio={filtraLoja(empresasConvenioGlobal)} impressoras={filtraLoja(impressoras)} />
        </div>
      ) : (
      <div
        className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
      >
        <header
          className="mb-6 rounded-[2rem] border border-[#174A63] p-5 shadow-2xl sm:p-7"
          style={{ background: "#012E46", color: "#FFFFFF" }}
        >
          <div
            className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between"
          >
            <div>
              <div className="mb-4 flex items-center gap-3">
                <LogoPP size={48} />
                <span className="text-xl font-semibold leading-none tracking-tight"><span className="text-white">PEDIDO</span> <span className="text-[var(--pp-primary)]">PRIME</span></span>
              </div>
              <div
                className="mb-3 flex flex-wrap items-center gap-2"
              >
                <span className="inline-flex rounded-full border border-gold-400/30 bg-gold-400/10 px-4 py-2 text-sm font-semibold text-gold-200">Sistema para restaurantes • Acesso controlado</span>
              </div>
              <h1 className="max-w-4xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">Pedido digital completo para restaurante</h1>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                Usuário logado: <strong className="text-white">{currentUser.name}</strong> • Perfil: {currentUser.role}
              </p>
              <p className="text-sm leading-6 text-slate-300">Empresa: <strong className="text-white">{isSuperAdmin ? "Administrador geral (todas)" : (lojaInfo?.nome || "—")}</strong>{!isSuperAdmin && lojaInfo && <span className="text-slate-400"> ({lojaInfo.prefixo})</span>}</p>
            </div>
            <div
              className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:w-[560px]"
            >
              <Metric
                label="Mesa"
                value={currentTable}
              />
              <Metric
                label="Itens"
                value={totalItems}
              />
              <Metric
                label="Pedidos"
                value={currentTableOrders.length}
              />
              <Metric
                label="Total atual"
                value={formatCurrency(currentTableTotal || total)}
              />
            </div>
          </div>
        </header>

        <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {allowedTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                // A tela cheia vem ANTES de qualquer setState: precisa ser gesto direto
                if (tab.id === "panel" || tab.id === "tablet") entrarTelaCheia();
                else if (document.fullscreenElement) sairTelaCheia();
                openTab(tab.id);
              }}
              className={`${CARTAO_ABA_BASE} ${activeTab === tab.id ? CARTAO_ABA_ATIVO : CARTAO_ABA_INATIVO}`}
            >
              <p className="text-sm font-semibold">{tab.label}</p>
              <p className="mt-1 text-xs opacity-75">{tab.desc}</p>
            </button>
          ))}
          {["pedidos", "cozinha", "bar", "caixa", "entregas"].some((k) => acessosOperacionais(currentUser)[k]) && (
            <button onClick={() => { setActiveTab("opmobile"); clearMessage(); }} className={`${CARTAO_ABA_BASE} ${activeTab === "opmobile" ? CARTAO_ABA_ATIVO : CARTAO_ABA_MOBILE_INATIVO}`}>
              <p className="text-sm font-semibold">📱 Operação Mobile</p>
              <p className="mt-1 text-xs opacity-75">Central de pedidos, cozinha, bar e caixa no celular</p>
            </button>
          )}
          <button onClick={logout} className="rounded-3xl border p-4 text-left transition hover:shadow-md" style={{ background: "#FFFFFF", borderColor: "#FCA5A5", color: "#B91C1C" }}><p className="text-sm font-semibold">Sair</p><p className="mt-1 text-xs opacity-75">Encerrar sessão</p></button>
        </section>


        {message.text && (
          // position fixed + z-[9999]: este aviso precisa aparecer por cima de QUALQUER tela cheia (PDV
          // z-50, modais do PDV até z-130, cozinha/painel etc.) — antes ficava preso ao fluxo normal da
          // página, então um erro do caixa (ex.: pagamento recusado) nunca aparecia para o operador dentro
          // do PDV: a tela cheia do caixa cobria o aviso por baixo, sem nenhum sinal na tela ("não acontece nada").
          // Padrão do sistema: SEMPRE no topo, ocupando toda a largura (nunca preso a um canto ou ao
          // rodapé sobre a barra lateral), com o mesmo aviso para cadastro/edição/exclusão em qualquer tela.
          <div
            role="alert"
            aria-live="assertive"
            className={`pp-anim-fade fixed inset-x-0 top-0 z-[9999] w-full border-b p-4 shadow-2xl ${message.type === "error" ? "border-red-400/30 bg-[#2a1210] text-red-100" : "border-emerald-400/30 bg-[#0f2a1c] text-emerald-100"}`}
          >
            <div
              className="mx-auto flex max-w-5xl items-start justify-between gap-3"
            >
              <div>
                <p className="font-semibold">{message.type === "error" ? "Atenção necessária" : "Operação concluída"}</p>
                <p className="text-sm opacity-90">{message.text}</p>
              </div>
              <button type="button" onClick={clearMessage} aria-label="Fechar aviso" className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold opacity-70 hover:opacity-100">✕</button>
            </div>
          </div>
        )}

        {reautenticarAdmin && (
          <ReautenticarAdminModal
            onConfirmar={(senha) => {
              reautenticarAdmin.resolve(senha);
              setReautenticarAdmin(null);
            }}
            onCancelar={() => {
              reautenticarAdmin.resolve("");
              setReautenticarAdmin(null);
            }}
          />
        )}

        {["tablet", "panel", "cashier"].includes(activeTab) && bloqueadaPorAjuste(activeTab, planoCtxCozinha) && (
          <div
            data-theme="light"
            className="pp-admin-module fixed inset-0 z-50 overflow-y-auto bg-white p-4 sm:p-6"
          >
            <div className="flex justify-end"><button type="button" onClick={logout} className="rounded-xl border border-[#E5E7EB] px-4 py-2.5 text-[13px] font-semibold text-[#012E46]">Sair</button></div>
            <ModuloBloqueado slug={activeTab} liberacoes={liberacoesAtuais} />
          </div>
        )}
        {activeTab === "tablet" && !bloqueadaPorAjuste("tablet", planoCtxCozinha) && podeAbrirTela(currentUser, "tablet") && (
          <>
            <TabletCliente
              resumoDesconto={promoResumoDesconto}
              promocoes={filtraLoja(promocoes).filter((p) => p.ativo && p.mostrarTablet && promocaoVigente(p))}
              categoriasDb={categoriasDbLoja}
              economiaCart={economiaCart}
              onAdicionarCombo={adicionarComboTablet}
              onRemoverComboItem={setComboRemoverTablet}
              gruposOpcoes={filtraLoja(gruposOpcoes)}
              opcoes={filtraLoja(opcoes)}
              products={products}
              categories={categories}
              filteredItems={filteredItems}
              setSelectedCategory={setSelectedCategory}
              cart={cart}
              tableNumber={tableNumber}
              setTableNumber={setTableNumber}
              customerName={customerName}
              setCustomerName={setCustomerName}
              commandCode={commandCode}
              setCommandCode={setCommandCode}
              addToCart={addToCart}
              removeFromCart={removeFromCart}
              addConfiguredToCart={addConfiguredToCart}
              subtotal={subtotal}
              serviceFee={serviceFee}
              total={total}
              taxaPercentual={taxaPercentualMesa}
              handleSendOrder={handleSendOrder}
              requestBill={requestBill}
              currentTableOrders={currentTableOrders}
              currentTableCancelled={currentTableCancelled}
              cancelarPedidoTablet={cancelarPedidoTablet}
              currentTableSubtotal={currentTableSubtotal}
              currentTableTotal={currentTableTotal}
              message={message}
              onAbrirScanner={() => setScannerAberto(true)}
              lojaInfo={lojaInfo}
              mesas={filtraLoja(mesas).filter((m) => m.active)}
              dispositivos={filtraLoja(dispositivos)}
              orders={semIfoodAberto(filtraLoja(orders))}
              fidCaixa={fidCaixa}
            />
            {scannerAberto && (
              <QRScannerModal
                onSucesso={(codigo) => {
                  setCommandCode(codigo); // atualiza o campo
                  setScannerAberto(false);
                  handleSendOrder(codigo); // passa o código direto: o state é assíncrono
                }}
                onCancelar={() => setScannerAberto(false)}
                prefixoLoja={lojaInfo?.prefixo || "CMD"}
                lojaNome={lojaInfo?.nome || ""}
              />
            )}
            {comboRemoverTablet && (
              <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm" onClick={() => setComboRemoverTablet(null)}>
                <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-slate-900 p-5 text-center" onClick={(e) => e.stopPropagation()}>
                  <span className="text-4xl">🍔</span>
                  <p className="mt-2 text-base font-semibold text-white">Sair do combo?</p>
                  <p className="mt-1 text-sm text-slate-400">Ao remover <b className="text-white">{comboRemoverTablet.name}</b>, o combo <b className="text-emerald-300">{comboRemoverTablet.comboNome}</b> será desfeito. Os demais itens deixam a regra do combo e <b className="text-amber-300">voltam ao preço normal</b>.</p>
                  <div className="mt-4 flex gap-2">
                    <button onClick={() => setComboRemoverTablet(null)} className="flex-1 rounded-2xl border border-white/10 bg-white/[0.06] py-3 text-sm font-semibold text-slate-300 hover:bg-white/10">Manter combo</button>
                    <button onClick={() => desfazerComboTablet(comboRemoverTablet)} className="flex-1 rounded-2xl bg-red-500 py-3 text-sm font-semibold text-white hover:bg-red-400">Remover assim mesmo</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === "kitchen" && podeMontarPainelCozinha({
          lojas,
          hydrated: lojaContextoHydrated,
          superAdmin: isSuperAdmin,
          permitido: acessoCozinha.podeRenderizarPainel,
          lojaId: isSuperAdmin ? lojaContexto : currentUser?.lojaId,
        }) && (
          <React.Fragment>
            {estacaoImpressaoAuto}
            <CozinhaKds
              groupedOrders={groupedOrders}
              updateOrderStatus={updateOrderStatus}
              marcarEntregue={marcarEntregue}
              entregandoId={entregandoId}
              statusAtualizandoIds={statusAtualizandoIds}
              cancelarPedido={cancelarPedido}
              currentUser={currentUser}
              lojaInfo={lojaInfo}
              setores={filtraLoja(setoresCozinha)}
              produtos={products}
              setorInicial={cozinhaSetorInicial}
            />
          </React.Fragment>
        )}
        {activeTab === "kitchen"
          && acessoCozinha.estado === ACESSO_COZINHA.BLOQUEADO_PLANO
          && !canAccess(currentUser, "admin") && (
          <div
            data-theme="light"
            className="pp-admin-module fixed inset-0 z-50 overflow-y-auto bg-white p-4 sm:p-6"
          >
            <ModuloBloqueado slug={ADMIN_COZINHA_NAV.id} liberacoes={liberacoesAtuais} />
          </div>
        )}
        {activeTab === "panel" && !bloqueadaPorAjuste("panel", planoCtxCozinha) && podeAbrirTela(currentUser, "panel") && <PainelPedidos groupedOrders={groupedOrders} products={products} lojaInfo={lojaInfo} />}
        {activeTab === "cashier" && !bloqueadaPorAjuste("cashier", planoCtxCozinha) && podeAbrirTela(currentUser, "cashier") && <CashierPdv orders={semIfoodAberto(orders)} blocoIfood={<BlocoDoIfood modo="caixa" lojaId={lojaInfo?.id} orders={orders} produtos={products} formasPagamento={formasPagamentoLoja} ctxFiscal={ctxFiscalPdv} impressoras={filtraLoja(impressoras)} onMarcarPronto={canAccess(currentUser, "kitchen") ? (id) => updateOrderStatus(id, "ready") : undefined} />} mesas={filtraLoja(mesas).filter((m) => m.active !== false)} clientes={filtraLoja(clientes)} baixarComandas={baixarComandas} formasPagamento={formasPagamentoLoja} lojaInfo={lojaInfo} currentUser={currentUser} caixaAberto={caixaAberto} operadorCaixaAtual={operadorCaixaAtual} fetchMovimentosCaixa={fetchMovimentosCaixa} registrarMovimentoCaixa={movimentarCaixaFn} empresasConvenio={filtraLoja(empresasConvenioGlobal)} auditar={auditar} conexaoOk={conexaoOk} editarItensPedido={editarItensPedido} criarPedidoCaixa={criarPedidoCaixa} cancelarContaCaixa={cancelarContaCaixa} comandasRegistradas={filtraLoja(comandas)} products={products} categories={categoriasDb} setores={filtraLoja(setoresCozinha)} fidCaixa={fidCaixa} atualizarClientePedidos={atualizarClientePedidos} transferirMesaPedidos={transferirMesaPedidos} separarItensPedidos={separarItensPedidos} notify={notify} validarCupom={validarCupomCaixa} onSair={logout} onVoltarPainelAdmin={ehAdministrador(currentUser) ? voltarAoPainelAdmin : undefined} emitenteFiscal={emitenteFiscalLoja} ctxFiscal={ctxFiscalPdv} configFiscalVenda={configFiscalVendaLoja} supabase={supabase} impressoras={filtraLoja(impressoras)} onAbrirNotasFiscais={irParaNotasFiscais} onAbrirFecharCaixa={irParaFecharCaixa} fecharCaixa={fecharCaixaFn} auditoria={auditoria} />}
        {activeTab === "caixa-sessao" && (canAccess(currentUser, "admin") || canAccess(currentUser, "cashier")) && (
          <div
            data-theme="light"
            className="pp-admin-module fixed inset-0 z-50 overflow-y-auto bg-white p-4 sm:p-6"
          >
            <div className="mx-auto max-w-3xl">
              <button type="button" onClick={() => setActiveTab("cashier")} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#012E46] hover:underline">
                ← Voltar para o caixa
              </button>
              <CaixaSessaoAdmin
                caixaAberto={caixaAberto}
                caixas={filtraLoja(caixas)}
                api={{ abrir: abrirCaixaFn, movimentar: movimentarCaixaFn, fechar: fecharCaixaFn, fetchMovimentos: fetchMovimentosCaixa }}
                operadores={filtraLoja(operadoresCaixa)}
                operadoresApi={{ criar: criarOperadorCaixaFn, editar: editarOperadorCaixaFn, remover: removerOperadorCaixaFn }}
                supabase={supabase}
              />
            </div>
          </div>
        )}
        {/* activeTab === "opmobile" agora é tratado pelo branch dedicado no início desta função (sem cabeçalho/grade de módulos) */}
        {activeTab === "admin" && canAccess(currentUser, "admin") && <ContextoDadosVendas.Provider value={{
          carregando: cargaVendas.carregando,
          erro: erroBackend ? "Sem conexão com o servidor: os números exibidos podem não ser os da loja." : cargaVendas.erro,
          atualizadoEm: vendasMudaramEm,
          // Sem servidor, o app está em dados locais: só recarregar a página resolve.
          atualizar: erroBackend ? () => window.location.reload() : atualizarDadosVendas,
        }}><AdminView setAuditoria={setAuditoria} confirmarRetirada={confirmarRetirada} onAbrirTelaExterna={abrirTelaExterna} fiscalVendaPdv={fiscalVendaPdv} currentUser={currentUser} products={products} categories={categories} adminForm={adminForm} setAdminForm={setAdminForm} addProduct={addProduct} toggleProduct={toggleProduct} users={users} accesses={accesses} userForm={userForm} setUserForm={setUserForm} addUser={addUser} accessForm={accessForm} setAccessForm={setAccessForm} addAccess={addAccess} toggleUserAccess={toggleUserAccess} definirAcessos={definirAcessos} definirAcoesUsuario={definirAcoesUsuario} toggleUserStatus={toggleUserStatus} toggleAccessStatus={toggleAccessStatus} usersLoja={filtraLoja(users)} adminSection={adminSection} setAdminSection={(id) => { setCozinhaBloqueadaPlano(false); if (id === "relatorios") setRelatorioSub("geral"); setAdminSection(id); }} relatorioSub={relatorioSub} onRelatorioSubChange={(id) => setRelatorioSub(ehIdRelatorioValido(id) ? id : "geral")} formasPagamento={formasPagamentoLoja} addFormaPagamento={addFormaPagamento} toggleFormaPagamento={toggleFormaPagamento} removerFormaPagamento={removerFormaPagamento} editarFormaPagamento={editarFormaPagamento} editarProduto={editarProduto} removerProduto={removerProduto} editarUsuario={editarUsuario} removerUsuario={removerUsuario} categoriasDb={categoriasDbLoja} addCategoria={addCategoria} toggleCategoria={toggleCategoria} removerCategoria={removerCategoria} renomearCategoria={renomearCategoria} lojas={lojas} toggleLoja={toggleLoja} editarLoja={editarLoja} emitenteFiscalApi={emitenteFiscalApi} setLicencaEmpresa={setLicencaEmpresa} setValidadeLicenca={setValidadeLicenca} lojaInfo={lojaInfo} orders={orders} onSair={logout} isSuperAdmin={isSuperAdmin} filtraLoja={filtraLoja} pesquisas={pesquisas} updateOrderStatus={updateOrderStatus} marcarEntregue={marcarEntregue} marcarSetorPronto={marcarSetorPronto} baixarComandas={baixarComandas} cancelarPedido={cancelarPedido} criarEmpresa={criarEmpresa} cargos={cargos} addCargo={addCargo} editarCargo={editarCargo} toggleCargo={toggleCargo} removerCargo={removerCargo} lojaContexto={lojaContexto} setLojaContexto={setLojaContexto} registrarComandas={registrarComandas} comandasRegistradas={filtraLoja(comandas)} excluirComandaFn={excluirComandaFn} renomearComandaFn={renomearComandaFn} toggleComandaFn={toggleComandaFn} salvarLogoEmpresa={salvarLogoEmpresa} salvarConfigExterno={salvarConfigExterno} salvarConfigCrm={salvarConfigCrm} clientes={filtraLoja(clientes)} mesas={filtraLoja(mesas)} mesasErro={mesasErro} addMesa={addMesa} editarMesa={editarMesa} toggleMesa={toggleMesa} removerMesa={removerMesa} planoAtual={planoAtual} assinaturaAtual={assinaturaAtual} planos={planos} planoModulos={planoModulos} definirAssinatura={definirAssinatura} assinaturas={assinaturas} liberacoes={liberacoesAtuais} definirLiberacao={definirLiberacao} promocoes={filtraLoja(promocoes)} addPromocao={addPromocao} editarPromocao={editarPromocao} togglePromocao={togglePromocao} removerPromocao={removerPromocao} cupons={cuponsLoja} cuponsErro={cuponsErro} addCupom={addCupom} editarCupom={editarCupomLoja} toggleCupom={toggleCupom} removerCupom={removerCupom} opcoesApi={{ grupos: filtraLoja(gruposOpcoes), opcoes: filtraLoja(opcoes), addGrupo: addGrupoOpcoes, editarGrupo: editarGrupoOpcoes, removerGrupo: removerGrupoOpcoes, addOpcao, editarOpcao, removerOpcao }} fiscalIcms={filtraLoja(fiscalIcms)} fiscalNcm={filtraLoja(fiscalNcm)} carregandoNcm={carregandoNcm} fiscalCfop={filtraLoja(fiscalCfop)} fiscalPis={filtraLoja(fiscalPis)} fiscalCofins={filtraLoja(fiscalCofins)} fiscalIpi={filtraLoja(fiscalIpi)} fiscalCest={filtraLoja(fiscalCest)} fiscalApi={{ addIcms: addFiscalIcms, editarIcms: editarFiscalIcms, removerIcms: removerFiscalIcms, addNcm: addFiscalNcm, editarNcm: editarFiscalNcm, removerNcm: removerFiscalNcm, importarNcm: importarFiscalNcmLote, addCfop: hCfop.add, editarCfop: hCfop.editar, removerCfop: hCfop.remover, addPis: hPis.add, editarPis: hPis.editar, removerPis: hPis.remover, addCofins: hCofins.add, editarCofins: hCofins.editar, removerCofins: hCofins.remover, addIpi: hIpi.add, editarIpi: hIpi.editar, removerIpi: hIpi.remover, addCest: hCest.add, editarCest: hCest.editar, removerCest: hCest.remover, aplicarLote: aplicarFiscalLote, reverterLote: reverterFiscalLote, excluirNcmLote: excluirFiscalNcmEmLote, inativarNcmLote: inativarFiscalNcmEmLote }} fiscalLoteLog={filtraLoja(fiscalLoteLog)} centralFiscal={{ ncm: catNcm, cest: catCest, cfop: catCfop, cstIcms: catCstIcms, csosn: catCsosn, cstPis: catCstPis, cstCofins: catCstCofins }} centralFiscalApi={centralFiscalApi} fiscalRegras={fiscalRegras} fiscalRegraVersoes={fiscalRegraVersoes} regrasFiscalApi={regrasFiscalApi} lojaFiscalRegras={filtraLoja(lojaFiscalRegras)} lojaFiscalApi={lojaFiscalApi} fiscalTemplates={fiscalTemplates} fiscalTemplateRegras={fiscalTemplateRegras} templatesFiscalApi={templatesFiscalApi} impressoras={filtraLoja(impressoras)} impressorasApi={{ add: addImpressoraCadastro, editar: editarImpressoraCadastro, remover: removerImpressoraCadastro }} setores={filtraLoja(setoresCozinha)} setoresApi={{ add: addSetorCozinha, editar: editarSetorCozinha, remover: removerSetorCozinha }} vincularProdutoSetor={vincularProdutoSetor} salvarProdutoQr={salvarProdutoQr} irParaCozinha={irParaCozinha} forcarBloqueioCozinha={cozinhaBloqueadaPlano} caixaAberto={caixaAberto} caixasLoja={filtraLoja(caixas)} caixaApi={{ abrir: abrirCaixaFn, movimentar: movimentarCaixaFn, fechar: fecharCaixaFn, fetchMovimentos: fetchMovimentosCaixa, conferir: conferirTesourariaFn }} operadoresCaixa={filtraLoja(operadoresCaixa)} operadoresCaixaApi={{ criar: criarOperadorCaixaFn, editar: editarOperadorCaixaFn, remover: removerOperadorCaixaFn }} operadorCaixaAtual={operadorCaixaAtual} fidRegra={fidRegraAtual} fidRecompensas={filtraLoja(fidRecompensas)} fidTransacoes={filtraLoja(fidTransacoes)} fidApi={{ salvarRegra: salvarRegraFid, addRecompensa: addRecompensaFid, removerRecompensa: removerRecompensaFid, editarRecompensa: editarRecompensaFid, lancarPontos }} fidCaixa={fidCaixa} chamados={filtraLoja(chamados)} atenderChamado={atenderChamadoFn} assumirChamado={assumirChamadoFn} auditoria={filtraLoja(auditoria)} impressoesCozinha={filtraLoja(impressoesCozinha)} onAtualizarImpressao={atualizarStatusImpressao} onRecarregarImpressoes={async () => { try { setImpressoesCozinha(await fetchImpressoesCozinha(lojaAtual)); } catch { /* falha aqui não impede o restante */ } }} editarCategoriaCampos={editarCategoriaCampos} empresasConvenio={filtraLoja(empresasConvenioGlobal)} notify={notify} /></ContextoDadosVendas.Provider>}

      </div>
      )}
    </div>
  );
}

// Tela do PDV desktop (rota /app/caixa): src/pages/pdv/CashierPdv.jsx

// ── Máscara de moeda BRL para campos de valor ──────────────────
function moedaParaNumero(str) {
  const digitos = String(str).replace(/\D/g, "");
  return Number(digitos) / 100;
}
const FORMATO_MOEDA_BRL = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
function numeroParaMoeda(num) {
  return Number(num || 0).toLocaleString("pt-BR", FORMATO_MOEDA_BRL);
}

// Medida única dos dois campos do menu (empresa em foco e busca de telas):
// mesma altura, raio, ícone e texto — 44px, confortável também no toque.
const CAMPO_MENU = "flex h-11 w-full items-center gap-2.5 rounded-xl border px-2 text-left transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const CAMPO_MENU_ICONE = "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/80 transition-colors group-hover:text-white";

// CompanySelector — seletor de "Empresa em foco" (super admin). Fica sobre o
// menu AZUL PETRÓLEO profundo (--pp-nav) e segue o mesmo esquema monocromático:
// seleção, hover e foco em branco translúcido, como nos itens do menu lateral;
// o laranja fica reservado às ações principais do sistema.
const Globo = ({ className = "h-4 w-4" }) => (<svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.5 3.8 5.7 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.7-3.8-9S9.5 5.5 12 3Z" /></svg>);

function CompanySelector({ lojas = [], valor, onChange }) {
  const [aberto, setAberto] = useState(false);
  const [textoBusca, setTextoBusca]   = useState("");
  const atual = lojas.find((l) => l.id === valor) || null;
  const termoNormalizado = textoBusca.trim().toLowerCase();
  const empresasFiltradas = termoNormalizado ? lojas.filter((l) => `${l.nome} ${l.prefixo}`.toLowerCase().includes(termoNormalizado)) : lojas;
  const escolherEmpresa = (id) => { onChange(id); setAberto(false); setTextoBusca(""); };
  const classeItem = (selecionada) => `group flex w-full items-center gap-2 rounded-lg border-l-2 px-2 py-1.5 text-left text-[12.5px] font-normal tracking-[0.01em] transition duration-150 ${selecionada ? "border-l-white/80 bg-white/[0.11] text-white" : "border-l-transparent text-white/75 hover:bg-white/[0.06] hover:text-white"}`;
  const classeAvatar = (selecionada) => `flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 ${selecionada ? "border-white/20 bg-white/[0.08] text-white" : "border-white/10 bg-white/[0.04] text-white/65 group-hover:text-white"}`;

  return (
    <div
      className="relative"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}
    >
      <button
        onClick={() => setAberto((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        className={`group ${CAMPO_MENU} ${aberto ? "border-white/20 bg-white/[0.11]" : "border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]"}`}
      >
        <span className={CAMPO_MENU_ICONE}>
          {atual ? <IconEmpresa /> : <Globo />}
        </span>
        <div
          className="min-w-0 flex-1"
        >
          <p className="truncate text-[14px] font-medium leading-tight text-white">{atual ? atual.nome : "Visão geral"}</p>
          <p className="truncate text-[12px] font-normal leading-tight text-white/55">{atual ? `Comandas: ${atual.prefixo}` : "Todas as empresas"}</p>
        </div>
        <svg className={`h-3 w-3 shrink-0 text-white/75 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </button>

      {aberto && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setAberto(false)}
          />
          <div
            role="listbox"
            className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-white/[0.10] bg-[#012E46] shadow-xl"
          >
            {lojas.length > 6 && (
              <div className="border-b border-white/[0.08] p-1.5">
                <div
                  className="flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2 py-1 transition focus-within:border-white/30"
                >
                  <span className="shrink-0 text-white/60"><IconBusca /></span>
                  <input
                    autoFocus
                    value={textoBusca}
                    onChange={(e) => setTextoBusca(e.target.value)}
                    placeholder="Buscar empresa..."
                    className="w-full bg-transparent text-[10px] text-white outline-none placeholder:text-white/40"
                  />
                </div>
              </div>
            )}
            <div
              className="scrollbar-none max-h-56 space-y-0.5 overflow-y-auto p-1"
            >
              <button
                onClick={() => escolherEmpresa(null)}
                className={classeItem(valor == null)}
                role="option"
                aria-selected={valor == null}
              >
                <span className={classeAvatar(valor == null)}><Globo /></span>
                <span className="flex-1 truncate">Visão geral (todas)</span>
                {valor == null && <span className="shrink-0 text-white">✓</span>}
              </button>
              {empresasFiltradas.map((l) => {
                const selecionada = valor === l.id;
                return (
                  <button
                    key={l.id}
                    onClick={() => escolherEmpresa(l.id)}
                    className={classeItem(selecionada)}
                    role="option"
                    aria-selected={selecionada}
                  >
                    <span className={classeAvatar(selecionada)}><IconEmpresa /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{l.nome}</span>
                      <span className="block truncate text-[8.5px] text-white/55">
                        {l.prefixo}
                        {l.active === false ? " • inativa" : ""}
                      </span>
                    </span>
                    {selecionada && <span className="shrink-0 text-white">✓</span>}
                  </button>
                );
              })}
              {empresasFiltradas.length === 0 && <p className="px-2 py-3 text-center text-xs text-white/60">Nenhuma empresa.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Seletor de "Empresa em foco" (super admin) na tela clara de aviso — dropdown
// customizado na PALETA (petróleo), no lugar do <select> nativo (destaque cinza
// do SO). Campo e realce de seleção em azul petróleo.
function SelectEmpresaFoco({ lojas = [], valor, onChange }) {
  const [listaAberta, setListaAberta] = useState(false);
  const atual = lojas.find((l) => String(l.id) === String(valor)) || null;
  return (
    <div className="relative mt-4">
      <button type="button" onClick={() => setListaAberta((o) => !o)} aria-haspopup="listbox" aria-expanded={listaAberta}
        className={`${SELETOR_EMPRESA_BASE} ${listaAberta ? SELETOR_EMPRESA_ABERTO : SELETOR_EMPRESA_FECHADO}`}>
        <span className={SELETOR_EMPRESA_ICONE}><IconEmpresa /></span>
        <span className={`min-w-0 flex-1 truncate text-sm ${atual ? "font-semibold text-[var(--pp-text)]" : "text-[var(--pp-text-muted)]"}`}>{atual ? `${atual.nome} (${atual.prefixo})` : "Selecione a empresa…"}</span>
        <svg className={`${SETA_SELETOR_BASE} ${listaAberta ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </button>
      {listaAberta && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setListaAberta(false)}
          />
          <div role="listbox" className={SELETOR_EMPRESA_LISTA}>
            {lojas.map((l) => {
              const sel = String(l.id) === String(valor);
              return (
                <button key={l.id} type="button" role="option" aria-selected={sel}
                  onClick={() => { onChange(l.id); setListaAberta(false); }}
                  className={`${SELETOR_EMPRESA_OPCAO_BASE} ${sel ? OPCAO_PETROLEO_MARCADA : OPCAO_PETROLEO_LIVRE}`}>
                  <span className="min-w-0 flex-1 truncate">{l.nome} <span className={sel ? "text-white/70" : "text-[var(--pp-text-muted)]"}>({l.prefixo})</span></span>
                  {sel && <span className="shrink-0" aria-hidden="true">✓</span>}
                </button>
              );
            })}
            {lojas.length === 0 && <p className="px-3 py-3 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma empresa.</p>}
          </div>
        </>
      )}
    </div>
  );
}

// ── Visão Financeira (SOMENTE LEITURA) — consolida dados existentes ──
// Não cria lançamentos/contas: só agrega receitas, em aberto e formas de
// pagamento a partir dos pedidos (orders). Aditivo, sem novas tabelas.
function FinanceiroVisaoAdmin({ orders = [], fidRegra = null, fidTransacoes = [] }) {
  const [preset, setPreset] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const noPeriodo = (iso) => {
    if (preset === "tudo") return true;
    if (!iso) return false;
    const [a, b] = intervaloPeriodo(preset, ini, fim);
    const data = new Date(iso);
    return data >= a && data <= b;
  };
  const filtrados = orders.filter((o) => noPeriodo(o.createdAtISO));
  const pagos = filtrados.filter((o) => o.paymentStatus === "paid");
  const abertos = filtrados.filter((o) => o.paymentStatus !== "paid" && o.status !== "cancelled");
  const receita = pagos.reduce((s, o) => s + orderTotal(o), 0);
  const emAberto = abertos.reduce((s, o) => s + orderTotal(o), 0);
  const ticket = pagos.length ? receita / pagos.length : 0;
  const porForma = {};
  pagos.forEach((o) => { const f = (o.pagamentoForma || "Não informado"); porForma[f] = (porForma[f] || 0) + orderTotal(o); });
  const formas = Object.entries(porForma).map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  const maxForma = Math.max(1, ...formas.map((f) => f.valor));
  const PALETA_FORMAS = ["#012E46", "#0B5B75", "#23879D", "#2E7D62", "#5A7180", "#F38525"];

  // ── Programa de Pontos (Fidelidade) — reflete a REGRA ATUAL em tempo real.
  // Ao salvar uma nova regra no painel Fidelidade, `fidRegra` muda e estes
  // valores (sobretudo o passivo em R$) são recalculados na hora.
  const fidAtivo = !!fidRegra && fidRegra.ativo !== false;
  const vppFin = Number(String(fidRegra?.valorPorPonto ?? 1).replace(",", ".")) || 1;   // R$ por 1 ponto
  const pprFin = Number(String(fidRegra?.pontosPorReal ?? 100).replace(",", ".")) || 100; // pts por R$ 1,00
  const fidEmitidosTot = fidTransacoes.reduce((s, t) => s + (t.tipo === "earn" ? (Number(t.pontos) || 0) : 0), 0);
  const fidResgatadosTot = Math.abs(fidTransacoes.reduce((s, t) => s + (t.tipo === "redeem" ? (Number(t.pontos) || 0) : 0), 0));
  const fidVencidosTot = -fidTransacoes.reduce((s, t) => s + (t.tipo === "expire" ? (Number(t.pontos) || 0) : 0), 0);
  const fidCirculante = Math.max(0, fidEmitidosTot - fidResgatadosTot - fidVencidosTot); // saldo de pontos em circulação
  const fidPassivoReais = fidCirculante / pprFin;                                  // R$ que ainda podem ser resgatados
  const fidResgatadosPeriodo = Math.abs(fidTransacoes.reduce((s, t) => s + ((t.tipo === "redeem" && noPeriodo(t.criadoEmISO)) ? (Number(t.pontos) || 0) : 0), 0));
  // Valor pago com pontos pela TAXA HISTÓRICA de cada resgate: a descrição do
  // lançamento já grava o R$ exato do momento ("Pagamento com pontos R$ X"). Isso
  // dá precisão total mesmo se a taxa de resgate mudou depois. Fallback: converte
  // pela taxa atual quando a descrição não traz o valor (ex.: resgates via CRM).
  const reaisDeResgate = (desc) => {
    const m = /R\$\s*([\d.]*\d,\d{2})/.exec(String(desc || ""));
    return m ? (Number(m[1].replace(/\./g, "").replace(",", ".")) || null) : null;
  };
  const fidPagoComPontosReais = fidTransacoes.reduce((s, t) => {
    if (t.tipo !== "redeem" || !noPeriodo(t.criadoEmISO)) return s;
    const r = reaisDeResgate(t.descricao);
    // Pontos positivos num resgate são o estorno dele: o valor sai da conta.
    return s + (r != null ? r : Math.abs(Number(t.pontos) || 0) / pprFin) * (Number(t.pontos) > 0 ? -1 : 1);
  }, 0);
  return (
    <main className="space-y-5">
      <PageHeader icone={<IconPagamento />} titulo="Visão Financeira"
        descricao="Receitas, valores em aberto e formas de pagamento — consolidados dos pedidos do período." />
      <FiltroPeriodo valor={preset} onMudar={setPreset} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />
      <div
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <CardMetrica compact titulo="Receitas (pago)" valor={formatCurrency(receita)} sub={`${pagos.length} pedidos pagos`} icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></svg>} />
        <CardMetrica compact titulo="Valores em aberto" valor={formatCurrency(emAberto)} sub={`${abertos.length} comandas pendentes`} icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>} />
        <CardMetrica compact titulo="Saldo previsto" valor={formatCurrency(receita + emAberto)} sub="pago + em aberto" icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8" /><path d="M17 7h4v4" /></svg>} />
        <CardMetrica compact titulo="Ticket médio" valor={formatCurrency(ticket)} sub="por pedido pago" icon={<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></svg>} />
      </div>
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <h3 className="page-title text-base font-semibold text-[var(--pp-text)]">Receita por forma de pagamento</h3>
        {formas.length === 0 ? (
          <EmptyState titulo="Sem receitas no período" dica="Não há pedidos pagos no período selecionado." />
        ) : (
          <div className="mt-4 space-y-3">
            {formas.map((forma, indice) => (
              <div key={forma.nome}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[#012E46]">{forma.nome}</span>
                  <span className="font-semibold text-[#012E46]">{formatCurrency(forma.valor)}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[rgba(1,46,70,0.08)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${(forma.valor / maxForma) * 100}%`,
                      backgroundColor: PALETA_FORMAS[indice % PALETA_FORMAS.length],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-[11px] text-[var(--pp-text-muted)]">Visão consolidada dos pedidos. Lançamentos e contas a pagar/receber não fazem parte do módulo atual.</p>
      </div>

      {/* Programa de Pontos — espelha a regra atual da Fidelidade em tempo real */}
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="page-title text-base font-semibold text-[var(--pp-text)]">Programa de Pontos (Fidelidade)</h3>
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${fidAtivo ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{fidAtivo ? "Ativo" : "Inativo"}</span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Regra atual: <b className="text-[var(--pp-text-body)]">1 ponto a cada R$ {String(vppFin).replace(".", ",")}</b> · Resgate: <b className="text-[var(--pp-text-body)]">{fmtInt(pprFin)} pts = R$ 1,00</b>. Atualiza automaticamente ao alterar a regra em Fidelidade.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Pontos em circulação</p>
            <p className="page-title mt-0.5 text-xl font-semibold text-[var(--pp-text)]">{fmtInt(fidCirculante)}</p>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">emitidos − resgatados</p>
          </div>
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Passivo de pontos</p>
            <p className="page-title mt-0.5 text-xl font-semibold text-[var(--pp-text)]">{formatCurrency(fidPassivoReais)}</p>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">valor ainda resgatável em R$</p>
          </div>
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Pago com pontos {preset === "tudo" ? "(total)" : "(período)"}</p>
            <p className="page-title mt-0.5 text-xl font-semibold text-[#5E8C31]">{formatCurrency(fidPagoComPontosReais)}</p>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{fmtInt(fidResgatadosPeriodo)} pts resgatados</p>
          </div>
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Pontos emitidos (total)</p>
            <p className="page-title mt-0.5 text-xl font-semibold text-[var(--pp-text)]">{fmtInt(fidEmitidosTot)}</p>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">acumulados no programa</p>
          </div>
        </div>
      </div>
    </main>
  );
}

// ── Financeiro → Lançamentos (CRUD) — migration 063, front tolerante ──
function LancamentoModal({
  inicial,
  contexto = "todos",
  onFechar,
  onSalvar,
  salvando,
}) {
  const [f, setF] = useState(() => ({ ...inicial, valor: (inicial.valor !== "" && inicial.valor != null) ? rawParaMoeda(String(Math.round(Number(inicial.valor) * 100))) : "" }));
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const catsSugeridas = f.tipo === "receita" ? ["Vendas", "Serviços", "Gorjetas", "Outros"] : ["Insumos", "Aluguel", "Salários", "Energia", "Água", "Marketing", "Manutenção", "Impostos", "Outros"];
  const valido = f.descricao.trim() && moedaParaNum(String(f.valor)) > 0 && f.data;
  const ehEntrada = f.tipo === "receita";
  const contextoReceber = contexto === "receber";
  const contextoPagar = contexto === "pagar";
  const chaveContexto = contextoReceber ? "receber" : contextoPagar ? "pagar" : "todos";
  const titulosPorContexto = {
    receber: { editar: "Editar conta a receber", novo: "Nova conta a receber" },
    pagar: { editar: "Editar conta a pagar", novo: "Nova conta a pagar" },
    todos: { editar: "Editar lançamento financeiro", novo: "Novo lançamento financeiro" },
  };
  const descricoesPorContexto = {
    receber: "Registre e acompanhe um valor que a empresa tem a receber.",
    pagar: "Registre e acompanhe uma obrigação financeira da empresa.",
    todos: "Registre uma receita, despesa ou movimentação financeira da empresa.",
  };
  const tituloModal = titulosPorContexto[chaveContexto][f.id ? "editar" : "novo"];
  const descricaoContexto = descricoesPorContexto[chaveContexto];
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="tema-claro-area flex w-full max-w-lg flex-col overflow-hidden rounded-[1.75rem] border border-[var(--pp-border)] bg-white shadow-2xl max-h-[92dvh]">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-6 py-4">
          <div>
            <h3 className="page-title text-lg font-semibold text-[var(--pp-text)]">{tituloModal}</h3>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">{descricaoContexto}</p>
          </div>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.06)]">✕</button>
        </div>
        <div className="grid gap-3 overflow-y-auto p-6 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={lbl}>Descrição do lançamento *</label>
            <input
              autoFocus
              value={f.descricao}
              onChange={(e) => set("descricao", e.target.value)}
              placeholder={contextoReceber ? "Ex.: Serviço prestado ou venda faturada" : contextoPagar ? "Ex.: Fornecedor de insumos ou aluguel" : "Ex.: Compra de insumos ou serviço prestado"}
              className={inp}
            />
          </div>
          <div><label className={lbl}>Natureza *</label><select value={f.tipo} onChange={(e) => set("tipo", e.target.value)} disabled={contexto !== "todos"} className={`${CAMPO_SELECT_CLS} disabled:cursor-not-allowed disabled:bg-[rgba(1,46,70,0.04)] disabled:text-[var(--pp-text-muted)]`}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></div>
          <div><label className={lbl}>Valor (R$) *</label><input inputMode="numeric" value={f.valor} onChange={(e) => { const { display } = handleMoeda(e); set("valor", display); }} placeholder="R$ 0,00" className={inp} /></div>
          <div>
            <label className={lbl}>Data do lançamento *</label>
            <input type="date" value={f.data} onChange={(e) => set("data", e.target.value)} className={inp} />
          </div>
          <div>
            <label className={lbl}>Data de vencimento</label>
            <input type="date" value={f.vencimento || ""} onChange={(e) => set("vencimento", e.target.value)} className={inp} />
          </div>
          <div><label className={lbl}>Situação</label><select value={f.status} onChange={(e) => set("status", e.target.value)} className={CAMPO_SELECT_CLS}><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="cancelado">Cancelado</option></select></div>
          <div className="sm:col-span-2">
            <label className={lbl}>Categoria</label>
            <input
              value={f.categoria}
              onChange={(e) => set("categoria", e.target.value)}
              placeholder={ehEntrada ? "Ex.: Vendas ou Serviços" : "Ex.: Insumos ou Aluguel"}
              className={inp}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {catsSugeridas.map((cat) => (
                <FilterChip
                  key={cat}
                  size="sm"
                  selected={f.categoria === cat}
                  label={cat}
                  onClick={() => set("categoria", cat)}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={lbl}>{ehEntrada ? "Forma de recebimento" : "Forma de pagamento"}</label>
            <input
              value={f.formaPagamento}
              onChange={(e) => set("formaPagamento", e.target.value)}
              placeholder={ehEntrada ? "Ex.: PIX, cartão ou transferência" : "Ex.: PIX, cartão, boleto ou dinheiro"}
              className={inp}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--pp-border)] px-6 py-4">
          <button onClick={onFechar} className="rounded-xl border border-[#DDE4E8] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46] transition hover:border-[#AFC2CC] hover:bg-[#F7F9FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525]">Cancelar</button>
          <button onClick={() => valido && onSalvar({ ...f, valor: moedaParaNum(String(f.valor)) })} disabled={!valido || salvando} className="rounded-xl border border-[#012E46] bg-[#012E46] px-5 py-2.5 text-sm font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525] disabled:cursor-not-allowed disabled:border-[#CBD5DA] disabled:bg-[#E8EDF0] disabled:text-[#8798A1]">{salvando ? "Salvando…" : (contextoReceber || contextoPagar ? "Salvar conta" : "Salvar lançamento")}</button>
        </div>
      </div>
    </div>
  );
}
function LancamentosAdmin({ lojaId = null, orders = [], modo = "todos" }) {
  const meta = modo === "receber" ? { t: "Contas a Receber", d: "Receitas pendentes de recebimento da empresa." }
    : modo === "pagar" ? { t: "Contas a Pagar", d: "Despesas pendentes de pagamento da empresa." }
    : { t: "Lançamentos", d: "Receitas, despesas e contas a pagar/receber da empresa." };
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState(null);
  const [filtroTipo, setFiltroTipo] = useState(modo === "receber" ? "receita" : modo === "pagar" ? "despesa" : "todos");
  const [filtroStatus, setFiltroStatus] = useState(modo === "todos" ? "todos" : "pendente");
  const [termoBusca, setTermoBusca] = useState("");
  const [modalAberto, setModalAberto] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [mostrarVendas, setMostrarVendas] = useState(false);

  useEffect(() => {
    let vivo = true; setCarregando(true);
    fetchLancamentos(lojaId).then((l) => { if (vivo) { setLista(l); setCarregando(false); } }).catch(() => { if (vivo) { setLista([]); setCarregando(false); } });
    return () => { vivo = false; };
  }, [lojaId]);

  const flash = (t, m) => { setMsg({ t, m }); setTimeout(() => setMsg(null), 2000); };
  async function salvar(form) {
    setSalvando(true);
    try {
      if (form.id) { const up = await atualizarLancamento(form.id, form); setLista((c) => c.map((x) => x.id === up.id ? up : x)); flash("success", "Lançamento atualizado."); }
      else { const novo = await inserirLancamento({ ...form, lojaId }); setLista((c) => [novo, ...c]); flash("success", "Lançamento adicionado."); }
      setModalAberto(null);
    } catch { flash("error", "Não foi possível salvar. Verifique se a migration 063 foi aplicada no Supabase."); }
    setSalvando(false);
  }
  async function mudarStatus(l, status) {
    try { const up = await atualizarLancamento(l.id, { ...l, status }); setLista((c) => c.map((x) => x.id === up.id ? up : x)); }
    catch { flash("error", "Não foi possível atualizar o status."); }
  }
  async function remover(l) {
    if ((await confirmar({ titulo: "Excluir lançamento", mensagem: "Excluir este lançamento?", confirmar: "Excluir" })) === null) return;
    try { await excluirLancamento(l.id); setLista((c) => c.filter((x) => x.id !== l.id)); flash("success", "Lançamento excluído."); }
    catch { flash("error", "Não foi possível excluir."); }
  }

  const hoje = hojeLocal();
  // Lançamento de nota fiscal (documentoFiscalId) aparece na lista, mas não soma de novo: a mesma venda já entra em "Vendas (pedidos)".
  const ativos = lista.filter((l) => l.status !== "cancelado" && !l.documentoFiscalId);
  const receitasPagas = ativos.filter((l) => l.tipo === "receita" && l.status === "pago").reduce((s, l) => s + l.valor, 0);
  const despesasPagas = ativos.filter((l) => l.tipo === "despesa" && l.status === "pago").reduce((s, l) => s + l.valor, 0);
  const aReceber = ativos.filter((l) => l.tipo === "receita" && l.status === "pendente").reduce((s, l) => s + l.valor, 0);
  const aPagar = ativos.filter((l) => l.tipo === "despesa" && l.status === "pendente").reduce((s, l) => s + l.valor, 0);

  // Vendas (pedidos pagos) — receita AUTOMÁTICA, virtual/somente-leitura (não gravada).
  const pedidosPagos = orders.filter((o) => o.paymentStatus === "paid");
  const vendasPagas = pedidosPagos.reduce((s, o) => s + orderTotal(o), 0);
  const autoRows = pedidosPagos.map((o) => ({
    id: `venda-${o.id}`, auto: true, data: (o.createdAtISO ? o.createdAtISO.slice(0, 10) : hoje),
    descricao: `Venda ${o.command || o.table || ""}`.trim(), tipo: "receita", categoria: "Vendas",
    valor: orderTotal(o), status: "pago", formaPagamento: o.pagamentoForma || "", vencimento: null,
  }));
  const saldo = receitasPagas + vendasPagas - despesasPagas;

  // Receitas × Despesas por mês (últimos 6) — para o gráfico
  const meses = (() => { const arr = []; const now = new Date(); for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); arr.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: d.toLocaleDateString("pt-BR", { month: "short" }), rec: 0, desp: 0 }); } return arr; })();
  const mesMap = Object.fromEntries(meses.map((m) => [m.key, m]));
  lista.filter((l) => l.status === "pago" && !l.documentoFiscalId).forEach((l) => { const k = (l.data || "").slice(0, 7); if (mesMap[k]) { if (l.tipo === "receita") mesMap[k].rec += l.valor; else mesMap[k].desp += l.valor; } });
  pedidosPagos.forEach((o) => { const k = (o.createdAtISO || "").slice(0, 7); if (mesMap[k]) mesMap[k].rec += orderTotal(o); });
  const maxMes = Math.max(1, ...meses.flatMap((m) => [m.rec, m.desp]));
  const barH = (v) => Math.max(v > 0 ? 3 : 0, Math.round((v / maxMes) * 120));

  const q = termoBusca.trim().toLowerCase();
  const base = mostrarVendas ? [...autoRows, ...lista] : lista;
  const filtrada = base.filter((l) => {
    const okTipo = filtroTipo === "todos" || l.tipo === filtroTipo;
    const okStatus = filtroStatus === "todos" ? true
      : filtroStatus === "vencidas" ? (l.status === "pendente" && l.vencimento && l.vencimento < hoje)
      : l.status === filtroStatus;
    const okBusca = !q || `${l.descricao} ${l.categoria}`.toLowerCase().includes(q);
    return okTipo && okStatus && okBusca;
  });

  function exportarCSV() {
    let csv = "Data;Descricao;Tipo;Categoria;Valor;Status;Forma;Vencimento\n";
    filtrada.forEach((l) => { csv += `${l.data};${l.descricao};${l.tipo};${l.categoria};${l.valor.toFixed(2)};${l.status};${l.formaPagamento};${l.vencimento || ""}\n`; });
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "lancamentos.csv"; a.click(); URL.revokeObjectURL(url);
  }
  const novoVazio = () => ({ descricao: "", tipo: modo === "receber" ? "receita" : "despesa", valor: "", data: hoje, vencimento: "", status: "pendente", categoria: "", formaPagamento: "" });
  const badgeStatus = { pendente: "bg-[rgba(243,133,37,0.12)] text-[var(--pp-laranja)]", pago: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]", cancelado: "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]" };
  const CARDS = [
    { l: "Vendas (pedidos)", v: formatCurrency(vendasPagas), c: "text-[#5E8C31]" },
    { l: "Receitas manuais", v: formatCurrency(receitasPagas), c: "text-[#5E8C31]" },
    { l: "Despesas (pago)", v: formatCurrency(despesasPagas), c: "text-[#C81E4A]" },
    { l: "Saldo", v: formatCurrency(saldo), c: saldo < 0 ? "text-[#C81E4A]" : "text-[var(--pp-text)]" },
    { l: "A receber", v: formatCurrency(aReceber), c: "text-[var(--pp-laranja)]" },
    { l: "A pagar", v: formatCurrency(aPagar), c: "text-[var(--pp-laranja)]" },
  ];

  return (
    <main
      className="space-y-5"
    >
      <PageHeader icone={<IconPagamento />} titulo={meta.t} descricao={meta.d}
        acao={<PrimeButton onClick={() => setModalAberto(novoVazio())}><span className="text-lg leading-none">+</span> Novo lançamento</PrimeButton>} />

      {msg && <div className={`rounded-2xl border px-4 py-2.5 text-sm font-semibold ${msg.t === "error" ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>{msg.m}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {CARDS.map((c) => (
          <div key={c.l} className="pp-cartao-valor rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{c.l}</p>
            <p className={`page-title pp-valor-cartao mt-1.5 font-semibold ${c.c}`}>{c.v}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div
          className="flex flex-wrap gap-2"
        >
          {[["todos", "Todos"], ["receita", "Receitas"], ["despesa", "Despesas"]].map(([id, l]) => (
            <FilterChip
              key={id}
              size="sm"
              selected={filtroTipo === id}
              label={l}
              onClick={() => setFiltroTipo(id)}
            />
          ))}
          <span className="mx-1 h-6 w-px self-center bg-[var(--pp-border)]" />
          {[["todos", "Todos"], ["pendente", "Pendentes"], ["pago", "Pagos"], ["vencidas", "Vencidas"], ["cancelado", "Cancelados"]].map(([id, l]) => (
            <FilterChip
              key={id}
              size="sm"
              selected={filtroStatus === id}
              label={l}
              onClick={() => setFiltroStatus(id)}
            />
          ))}
        </div>
        <div
          className="flex flex-wrap gap-2"
        >
          <FilterChip
            selected={mostrarVendas}
            label={mostrarVendas ? "Vendas: on" : "Vendas: off"}
            onClick={() => setMostrarVendas((v) => !v)}
            tooltip="Listar as vendas dos pedidos pagos (sempre somadas ao saldo)"
          />
          <input value={termoBusca} onChange={(e) => setTermoBusca(e.target.value)} placeholder="Buscar descrição ou categoria…" className="min-w-[12rem] flex-1 rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/60 placeholder:text-[var(--pp-text-muted)] lg:w-56 lg:flex-none" />
          <button onClick={exportarCSV} disabled={filtrada.length === 0} className="shrink-0 rounded-2xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--pp-text)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:opacity-40">Exportar CSV</button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[2rem] border border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        {carregando ? (
          <p className="py-14 text-center text-sm text-[var(--pp-text-muted)]">Carregando lançamentos…</p>
        ) : filtrada.length === 0 ? (
          <EmptyState titulo="Nenhum lançamento" dica={lista.length === 0 ? "Cadastre o primeiro lançamento. (Requer a migration 063 aplicada no Supabase.)" : "Ajuste os filtros para ver os lançamentos."} acao={<PrimeButton onClick={() => setModalAberto(novoVazio())}>+ Novo lançamento</PrimeButton>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-[var(--pp-border)] text-left text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">
                <th className="px-5 py-3">Data</th><th className="px-3 py-3">Descrição</th><th className="px-3 py-3">Categoria</th><th className="px-3 py-3 text-right">Valor</th><th className="px-3 py-3">Status</th><th className="px-5 py-3 text-right">Ações</th>
              </tr></thead>
              <tbody className="divide-y divide-[var(--pp-border)]">
                {filtrada.map((l) => (
                  <tr key={l.id} className="hover:bg-[rgba(1,46,70,0.03)]">
                    <td className="whitespace-nowrap px-5 py-3 text-[var(--pp-text-body)]">{l.data ? new Date(`${l.data}T00:00:00`).toLocaleDateString("pt-BR") : "—"}{l.vencimento && l.status === "pendente" && l.vencimento < hoje && <span className="ml-1.5 rounded-full bg-[rgba(200,30,74,0.08)] px-1.5 py-0.5 text-[9px] font-semibold text-[#C81E4A]">vencida</span>}</td>
                    <td className="px-3 py-3"><span className="font-semibold text-[var(--pp-text)]">{l.descricao}</span><span className={`ml-2 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${l.tipo === "receita" ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{l.tipo}</span></td>
                    <td className="px-3 py-3 text-[var(--pp-text-muted)]">{l.categoria || "—"}</td>
                    <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${l.tipo === "receita" ? "text-[#5E8C31]" : "text-[#C81E4A]"}`}>{l.tipo === "receita" ? "+" : "−"} {formatCurrency(l.valor)}</td>
                    <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${badgeStatus[l.status] || badgeStatus.pendente}`}>{l.status}</span></td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {l.auto ? (
                        <span className="rounded-full border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] px-2.5 py-1 text-[10px] font-semibold text-[#3F6420]">venda automática</span>
                      ) : l.documentoFiscalId ? (
                        <span title="Gerado pela nota fiscal; mudanças acontecem na nota (cancelamento)" className="rounded-full border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.08)] px-2.5 py-1 text-[10px] font-semibold text-[#012E46]">nota fiscal</span>
                      ) : (<>
                        {l.status === "pendente" && <button onClick={() => mudarStatus(l, "pago")} className="mr-1.5 rounded-lg bg-[rgba(94,140,49,0.12)] px-2.5 py-1 text-[11px] font-semibold text-[#3F6420] hover:bg-[rgba(94,140,49,0.2)]">Baixar</button>}
                        <button onClick={() => setModalAberto({ ...l })} className="mr-1.5 rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[11px] font-semibold text-[var(--pp-text)] transition hover:bg-[rgba(1,46,70,0.04)]">Editar</button>
                        <button onClick={() => remover(l)} className="rounded-lg bg-[rgba(200,30,74,0.08)] px-2.5 py-1 text-[11px] font-semibold text-[#C81E4A] hover:bg-[rgba(200,30,74,0.16)]">Excluir</button>
                      </>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modo === "todos" && (
        <div className={CARTAO_ADMIN}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="page-title text-base font-semibold text-[var(--pp-text)]">Receitas × Despesas — últimos 6 meses</h3>
            <div className="flex items-center gap-4 text-[11px] text-[var(--pp-text-muted)]">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#5E8C31]" /> Receitas (com vendas)</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#C81E4A]" /> Despesas</span>
            </div>
          </div>
          <div className="mt-5 flex items-end justify-between gap-2" style={{ height: 148 }}>
            {meses.map((m) => (
              <div key={m.key} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                <div className="flex items-end justify-center gap-1">
                  <div style={{ height: barH(m.rec) }} className="w-3.5 rounded-t bg-gradient-to-t from-[#3F6420] to-[#5E8C31]" title={`Receitas: ${formatCurrency(m.rec)}`} />
                  <div style={{ height: barH(m.desp) }} className="w-3.5 rounded-t bg-gradient-to-t from-[#8C1537] to-[#C81E4A]" title={`Despesas: ${formatCurrency(m.desp)}`} />
                </div>
                <span className="text-[10px] font-semibold uppercase text-[var(--pp-text-muted)]">{m.label.replace(".", "")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {modalAberto && (
        <LancamentoModal
          inicial={modalAberto}
          contexto={modo}
          salvando={salvando}
          onFechar={() => setModalAberto(null)}
          onSalvar={salvar}
        />
      )}
    </main>
  );
}

// ── Financeiro → Convênio (migration 258) — empresas conveniadas, títulos e fechamento ──
// "AAAA-MM-DD" + N dias, em string ISO — usado só para comparar com "hoje" (sem bloqueio
// de verdade: o bloqueio real é sempre no servidor, em app_convenio_empresa_bloqueada, 282).
function addDiasIso(iso, dias) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + (Number(dias) || 0));
  return d.toISOString().slice(0, 10);
}
const CONDICOES_VENCIMENTO_CONVENIO = [
  { id: "dia_fixo", label: "Dia fixo do mês" },
  { id: "prazo_dias", label: "Prazo em dias corridos (a partir da venda)" },
];
// Migration 282 — opções novas da tela "Financeiro › Convênios › Empresas".
const FORMAS_COBRANCA_CONVENIO = [
  { id: "boleto", label: "Boleto" },
  { id: "pix", label: "Pix" },
  { id: "manual", label: "Manual (combinado fora do sistema)" },
];
// Aba "Relatório" (Convênio): filtro salvo no navegador — "Salvar filtro" (sem
// backend; é uma preferência pessoal de quem gera o relatório, não um dado da loja).
const CHAVE_FILTRO_RELATORIO_CONVENIO = "pp_filtro_relatorio_convenio";
function lerFiltroRelatorioConvenioSalvo() {
  try { return JSON.parse(localStorage.getItem(CHAVE_FILTRO_RELATORIO_CONVENIO) || "null") || null; } catch { return null; }
}
const IDENTIFICACAO_PDV_CONVENIO = [
  { id: "telefone", label: "Telefone do cliente" },
  { id: "cpf_pin", label: "CPF + PIN do cliente" },
];
const VAZIO_EMPRESA_CONVENIO = {
  razaoSocial: "",
  nomeFantasia: "",
  documentoTipo: "cnpj",
  cnpj: "",
  cpf: "",
  ie: "",
  contatoNome: "",
  contatoTelefone: "",
  condicaoVencimento: "dia_fixo", diaFechamento: 10, prazoDias: 30, limiteCredito: "", ativo: true,
  endereco: null, // { CEP, xLgr, nro, xCpl, xBairro, xMun, UF, cMun, fone } — mesmo formato do destinatário da NF-e
  emailNfe: "", naturezaCfopPadrao: "", limiteClientePadrao: "", formaCobranca: "boleto",
  descontoPercentual: 0, bloquearAposDiasVencido: 0, identificacaoPdv: "telefone",
  imprimirComprovante: true, enviarExtratoMensal: false, aceitarTaxaServico: false,
};
// Resumo "em branco" do ciclo de uma empresa — ver calcResumoConvenio em ConvenioAdmin.
const RESUMO_CONVENIO_VAZIO = { usadoCiclo: 0, disponivel: null, aReceber: 0, vencido: 0 };

// ── Painel de detalhe (lista + detalhe, substitui o modal antigo) ───────
// `empresa` pode ser um rascunho sem `id` ("+ Nova empresa"): `onSalvar` decide
// entre inserir/atualizar olhando `dados.id`.
function EmpresaConvenioDetalhe({ empresa, resumo = RESUMO_CONVENIO_VAZIO, onSalvar, onInativar, salvando }) {
  const [f, setF] = useState(empresa);
  const [cnpjEstado, setCnpjEstado] = useState({ buscando: false, erro: "", aviso: "" });
  const [enderecoAberto, setEnderecoAberto] = useState(!empresa?.endereco?.xLgr);
  useEffect(() => { setF(empresa); setEnderecoAberto(!empresa?.endereco?.xLgr); }, [empresa]);
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const setEnd = (k, v) => setF((c) => ({ ...c, endereco: { ...(c.endereco || {}), [k]: v } }));
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const secao = "mb-3 text-[12px] font-semibold uppercase tracking-widest text-[#012E46]";
  const pessoaFisica = f.documentoTipo === "cpf";
  const qtdDigitosCpf = String(f.cpf || "").replace(/\D/g, "").length;
  const qtdDigitosCnpj = String(f.cnpj || "").replace(/\D/g, "").length;
  const valido = f.razaoSocial.trim().length > 0 && (pessoaFisica ? qtdDigitosCpf === 11 : qtdDigitosCnpj >= 11);
  const enderecoResumo = [f.endereco?.xLgr && `${f.endereco.xLgr}${f.endereco.nro ? `, ${f.endereco.nro}` : ""}`, f.endereco?.xBairro, f.endereco?.xMun && f.endereco?.UF ? `${f.endereco.xMun}/${f.endereco.UF}` : f.endereco?.xMun, f.endereco?.CEP]
    .filter(Boolean).join(" · ");
  const convenioDesde = f.criadoEm ? new Date(f.criadoEm).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric" }) : null;
  // Busca o cadastro completo (razão social, IE e endereço) na Receita Federal — mesmo
  // padrão já usado para o destinatário da NF-e no PDV (PdvNotaFiscalCampos.jsx).
  async function buscarCnpjDados() {
    setCnpjEstado({ buscando: true, erro: "", aviso: "" });
    const r = await consultarCnpj(f.cnpj);
    if (!r.ok) { setCnpjEstado({ buscando: false, erro: r.motivo, aviso: "" }); return; }
    const c = r.dados.campos;
    setCnpjEstado({
      buscando: false, erro: "",
      aviso: r.dados.situacao.descricao && !r.dados.situacao.ativa
        ? `Situação cadastral na Receita: ${r.dados.situacao.descricao}. A SEFAZ não autoriza nota para CNPJ que não está ativo.` : "",
    });
    setEnderecoAberto(true);
    setF((cur) => ({
      ...cur,
      razaoSocial: r.dados.nome || cur.razaoSocial,
      endereco: {
        ...(cur.endereco || {}),
        CEP: c.cep || cur.endereco?.CEP || "", xLgr: c.logradouro || cur.endereco?.xLgr || "",
        nro: c.numero || cur.endereco?.nro || "", xCpl: c.complemento || cur.endereco?.xCpl || "",
        xBairro: c.bairro || cur.endereco?.xBairro || "", xMun: c.municipio || cur.endereco?.xMun || "",
        UF: c.uf || cur.endereco?.UF || "", cMun: c.codigoMunicipioIbge || cur.endereco?.cMun || "",
        fone: c.telefoneFiscal || cur.endereco?.fone || "",
      },
    }));
  }
  return (
    <>
      {!f.id && (
        <div className="mb-4 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => set("documentoTipo", "cnpj")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${!pessoaFisica ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
          >
            CNPJ
          </button>
          <button
            type="button"
            onClick={() => set("documentoTipo", "cpf")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${pessoaFisica ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}
          >
            CPF
          </button>
        </div>
      )}
      {convenioDesde && <p className="-mt-2 mb-4 text-[11px] text-[var(--pp-text-muted)]">Convênio desde {convenioDesde}</p>}

      <p className={secao}>Dados para a NF-e</p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        {pessoaFisica ? (
          <CampoDocumentoFiscal label="CPF" obrigatorio value={f.cpf} onChange={(v) => set("cpf", v)} className={CAMPO_INPUT_CLS} labelClassName={CAMPO_LABEL_CLS} />
        ) : (
          <div>
            <label className={lbl}>CNPJ *</label>
            <div className="flex gap-2">
              <div className="flex-1">
                <CampoDocumentoFiscal
                  value={f.cnpj}
                  onChange={(v) => set("cnpj", v)}
                  placeholder="00.000.000/0000-00"
                  className={`${CAMPO_INPUT_CLS} w-full`}
                />
              </div>
              <button
                type="button"
                onClick={buscarCnpjDados}
                disabled={cnpjEstado.buscando}
                className="h-11 shrink-0 self-start whitespace-nowrap rounded-2xl bg-[#012E46] px-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {cnpjEstado.buscando ? "Buscando…" : "Buscar"}
              </button>
            </div>
            {cnpjEstado.erro && <p className="mt-1 text-[11px] font-semibold text-red-600">{cnpjEstado.erro}</p>}
            {cnpjEstado.aviso && <p className="mt-1 text-[11px] font-semibold text-amber-600">{cnpjEstado.aviso}</p>}
          </div>
        )}
        <div><label className={lbl}>{pessoaFisica ? "Nome completo *" : "Razão social *"}</label><input value={f.razaoSocial} onChange={(e) => set("razaoSocial", e.target.value)} placeholder={pessoaFisica ? "Ex.: Marco Antonio Antunes Junior" : "Ex.: Transportadora Rota Sul Ltda"} className={inp} /></div>
        {!pessoaFisica && (
          <div>
            <label className={lbl}>Inscrição estadual</label>
            <input value={f.ie} onChange={(e) => set("ie", e.target.value)} className={inp} />
          </div>
        )}
        <div className={pessoaFisica ? "sm:col-span-2" : ""}>
          <label className={lbl}>Endereço completo</label>
          {enderecoAberto ? (
            <div className="grid gap-2 rounded-2xl border border-[var(--pp-border)] p-3 sm:grid-cols-2">
              <input value={f.endereco?.CEP || ""} onChange={(e) => setEnd("CEP", e.target.value)} placeholder="CEP" className={inp} />
              <input value={f.endereco?.xLgr || ""} onChange={(e) => setEnd("xLgr", e.target.value)} placeholder="Rua" className={inp} />
              <input value={f.endereco?.nro || ""} onChange={(e) => setEnd("nro", e.target.value)} placeholder="Número" className={inp} />
              <input value={f.endereco?.xCpl || ""} onChange={(e) => setEnd("xCpl", e.target.value)} placeholder="Complemento" className={inp} />
              <input value={f.endereco?.xBairro || ""} onChange={(e) => setEnd("xBairro", e.target.value)} placeholder="Bairro" className={inp} />
              <input value={f.endereco?.xMun || ""} onChange={(e) => setEnd("xMun", e.target.value)} placeholder="Município" className={inp} />
              <input value={f.endereco?.UF || ""} onChange={(e) => setEnd("UF", e.target.value.toUpperCase())} maxLength={2} placeholder="UF" className={inp} />
              <input value={f.endereco?.cMun || ""} onChange={(e) => setEnd("cMun", e.target.value)} maxLength={7} placeholder="Código IBGE" className={inp} />
              {enderecoResumo && <button type="button" onClick={() => setEnderecoAberto(false)} className="sm:col-span-2 text-left text-[11px] font-semibold text-[#012E46] hover:underline">Recolher</button>}
            </div>
          ) : (
            <button type="button" onClick={() => setEnderecoAberto(true)} className={`${inp} text-left text-[var(--pp-text-muted)] hover:border-[#012E46]/40`}>
              {enderecoResumo || "Rua, nº, bairro, cidade/UF, CEP"}
            </button>
          )}
        </div>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div><label className={lbl}>E-mail para NF-e e boleto</label><input type="email" value={f.emailNfe} onChange={(e) => set("emailNfe", e.target.value)} placeholder="financeiro@empresa.com.br" className={inp} /></div>
        <div className="space-y-2">
          <div><label className={lbl}>Contato financeiro</label><input value={f.contatoNome} onChange={(e) => set("contatoNome", e.target.value)} placeholder="Nome" className={inp} /></div>
          <input value={f.contatoTelefone} onChange={(e) => set("contatoTelefone", e.target.value)} placeholder="Telefone" className={inp} />
        </div>
        <div>
          <label className={lbl}>Natureza / CFOP padrão</label>
          <input value={f.naturezaCfopPadrao} onChange={(e) => set("naturezaCfopPadrao", e.target.value)} placeholder="Venda a consumidor · 5.102" className={inp} />
        </div>
      </div>

      <p className={secao}>Regras do convênio</p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={lbl}>Dia de fechamento</label>
          <input type="number" min="1" max="28" value={f.diaFechamento} onChange={(e) => set("diaFechamento", Number(e.target.value) || 10)}
            disabled={f.condicaoVencimento === "prazo_dias"} className={`${inp} disabled:bg-[var(--pp-bg)] disabled:text-[var(--pp-text-muted)]`} />
        </div>
        <div>
          <label className={lbl}>Vencimento</label>
          <div
            className="flex gap-2"
          >
            <select value={f.condicaoVencimento} onChange={(e) => set("condicaoVencimento", e.target.value)} className={CAMPO_SELECT_CLS}>
              {CONDICOES_VENCIMENTO_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            {f.condicaoVencimento === "prazo_dias" && (
              <input type="number" min="1" value={f.prazoDias} onChange={(e) => set("prazoDias", Number(e.target.value) || 30)} className={`${inp} w-20 shrink-0 px-2 text-center`} />
            )}
          </div>
        </div>
        <CampoMoeda rotulo="Limite da empresa / mês" value={f.limiteCredito} onChange={(v) => set("limiteCredito", v)} placeholder="Sem limite" />
        <CampoMoeda rotulo="Limite padrão por cliente" value={f.limiteClientePadrao} onChange={(v) => set("limiteClientePadrao", v)} placeholder="Sem limite" />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={lbl}>Cobrança</label>
          <select value={f.formaCobranca} onChange={(e) => set("formaCobranca", e.target.value)} className={CAMPO_SELECT_CLS}>
            {FORMAS_COBRANCA_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div><label className={lbl}>Desconto do convênio</label>
          <div className="relative"><input type="number" min="0" max="100" step="0.5" value={f.descontoPercentual} onChange={(e) => set("descontoPercentual", Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className={inp} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[12px] text-[var(--pp-text-muted)]">%</span></div>
        </div>
        <div><label className={lbl}>Bloquear se vencido há</label>
          <div className="relative"><input type="number" min="0" value={f.bloquearAposDiasVencido} onChange={(e) => set("bloquearAposDiasVencido", Math.max(0, Number(e.target.value) || 0))} className={inp} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[12px] text-[var(--pp-text-muted)]">dias</span></div>
        </div>
        <div>
          <label className={lbl}>Identificação no PDV</label>
          <select value={f.identificacaoPdv} onChange={(e) => set("identificacaoPdv", e.target.value)} className={CAMPO_SELECT_CLS}>
            {IDENTIFICACAO_PDV_CONVENIO.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {f.identificacaoPdv === "cpf_pin" && <p className="mt-1 text-[11px] text-amber-700">Em implantação — o PDV ainda identifica por telefone.</p>}
        </div>
      </div>
      <div className="mb-5 space-y-2">
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.imprimirComprovante} onChange={(e) => set("imprimirComprovante", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Imprimir comprovante para o cliente assinar</label>
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.enviarExtratoMensal} onChange={(e) => set("enviarExtratoMensal", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Enviar extrato mensal por cliente (desconto em folha)</label>
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.aceitarTaxaServico} onChange={(e) => set("aceitarTaxaServico", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Aceitar taxa de serviço no convênio</label>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Usado no ciclo</p><p className="text-[18px] font-semibold text-[#012E46]">{formatCurrency(resumo.usadoCiclo)}</p></div>
        <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Disponível</p><p className="text-[18px] font-semibold text-[#012E46]">{resumo.disponivel == null ? "Sem limite" : formatCurrency(resumo.disponivel)}</p></div>
        <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">A receber (faturado)</p><p className="text-[18px] font-semibold text-amber-700">{formatCurrency(resumo.aReceber)}</p></div>
        <div className="rounded-2xl bg-[var(--pp-bg)] p-3.5"><p className="text-[11px] text-[var(--pp-text-muted)]">Vencido</p><p className={`text-[18px] font-semibold ${resumo.vencido > 0 ? "text-red-700" : "text-emerald-700"}`}>{formatCurrency(resumo.vencido)}</p></div>
      </div>
      <p className="-mt-3 mb-4 text-[11px] text-[var(--pp-text-muted)]">Valor = consumo do ciclo atual, ainda não faturado.</p>

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--pp-border)] pt-4">
        {f.id && <button onClick={() => onInativar(f)} className="rounded-xl border border-[#DDE4E8] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46] transition hover:border-[#AFC2CC] hover:bg-[#F7F9FA]">{f.ativo === false ? "Reativar convênio" : "Inativar convênio"}</button>}
        <PrimeButton onClick={() => valido && onSalvar(f)} disabled={!valido || salvando}>{salvando ? "Salvando…" : "Salvar empresa"}</PrimeButton>
      </div>
    </>
  );
}

// ── Painel "Vincular cliente" (aba Clientes vinculados) — mesmo papel do
// VincularClienteConvenioModal (busca por telefone, cadastra na hora se não existir),
// só que fixo ao lado da tabela (sem modal) e com os campos do vínculo (matrícula,
// limite no ciclo, validade, PIN, setor, autorizações) direto na mesma tela —
// migration 283. `clienteEditando`: quando vindo da tabela, já populado; `null` =
// painel em branco, pronto pra buscar/cadastrar um cliente novo.
function ClienteConvenioDetalhe({ empresa, clienteEditando, onSalvo, onBloquear, bloqueando }) {
  const vazio = { telefone: "", nome: "", documento: "", matriculaConvenio: "", limiteCicloConvenio: "", validadeVinculoConvenio: "", pin: "", setorConvenio: "", autorizouDescontoFolha: false, podeComprarDependentes: false };
  const [f, setF] = useState(() => clienteEditando ? { ...vazio, telefone: clienteEditando.telefone, nome: clienteEditando.nome, documento: clienteEditando.documento || "", matriculaConvenio: clienteEditando.matriculaConvenio || "", limiteCicloConvenio: clienteEditando.limiteCicloConvenio ?? "", validadeVinculoConvenio: clienteEditando.validadeVinculoConvenio || "", setorConvenio: clienteEditando.setorConvenio || "", autorizouDescontoFolha: clienteEditando.autorizouDescontoFolha, podeComprarDependentes: clienteEditando.podeComprarDependentes } : vazio);
  const [clienteEncontrado, setClienteEncontrado] = useState(clienteEditando ? clienteEditando : undefined);
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setClienteEncontrado(clienteEditando ? clienteEditando : undefined);
    setF(clienteEditando ? { ...vazio, telefone: clienteEditando.telefone, nome: clienteEditando.nome, documento: clienteEditando.documento || "", matriculaConvenio: clienteEditando.matriculaConvenio || "", limiteCicloConvenio: clienteEditando.limiteCicloConvenio ?? "", validadeVinculoConvenio: clienteEditando.validadeVinculoConvenio || "", setorConvenio: clienteEditando.setorConvenio || "", autorizouDescontoFolha: clienteEditando.autorizouDescontoFolha, podeComprarDependentes: clienteEditando.podeComprarDependentes } : vazio);
    setErro("");
  }, [clienteEditando]);
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }));
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const telefoneMascarado = (t) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d[2] === "9" ? "9" : ""}•••••-${d.slice(-4)}` : t; };

  async function buscarTelefone() {
    setErro(""); setBuscando(true);
    try {
      const cli = await buscarClientePorTelefone(empresa.lojaId, f.telefone);
      setClienteEncontrado(cli || null);
      if (cli) set("nome", cli.nome || "");
    } catch (e) { setErro(e?.message || "Não foi possível buscar."); }
    setBuscando(false);
  }
  async function salvar() {
    setErro(""); setSalvando(true);
    try {
      let cliente = clienteEncontrado;
      if (cliente) {
        cliente = await vincularClienteConvenio(cliente.id, { empresaConvenioId: empresa.id, documento: f.documento || undefined, nome: f.nome || undefined });
      } else {
        cliente = await criarClienteConvenio({ nome: f.nome, telefone: f.telefone, lojaId: empresa.lojaId, empresaConvenioId: empresa.id, documento: f.documento || null });
      }
      cliente = await salvarVinculoConvenio(cliente.id, f);
      if (f.pin) await definirPinClienteConvenio(cliente.id, f.pin);
      onSalvo(cliente);
    } catch (e) { setErro(e?.message || "Não foi possível salvar o vínculo."); }
    setSalvando(false);
  }
  const podeSalvar = (clienteEncontrado ? true : f.nome.trim().length > 0) && String(f.telefone || "").replace(/\D/g, "").length >= 10;

  return (
    <>
      <div className="mb-3">
        <label className={lbl}>Cliente já cadastrado</label>
        {clienteEditando ? (
          <p className="rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3 text-sm text-[var(--pp-text)]">{clienteEditando.nome} · {telefoneMascarado(clienteEditando.telefone)}</p>
        ) : (
          <div className="flex gap-2">
            <input value={f.telefone} onChange={(e) => { set("telefone", e.target.value); setClienteEncontrado(undefined); }} placeholder="Telefone do cliente" className={inp} />
            <button type="button" onClick={buscarTelefone} disabled={buscando || !f.telefone.trim()} className="shrink-0 whitespace-nowrap rounded-2xl bg-[#012E46] px-3 text-sm font-semibold text-white disabled:opacity-60">
              {buscando ? "Buscando…" : "Buscar"}
            </button>
          </div>
        )}
        {clienteEncontrado === null && <p className="mt-1 text-[11px] font-semibold text-amber-700">Telefone novo — preencha o nome abaixo para cadastrar.</p>}
        {!clienteEditando && clienteEncontrado === undefined && <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">+ Cadastrar cliente novo: busque um telefone que ainda não existe.</p>}
      </div>
      {(clienteEncontrado === null || (!clienteEditando && clienteEncontrado === undefined && f.telefone)) && (
        <div className="mb-3"><label className={lbl}>Nome *</label><input value={f.nome} onChange={(e) => set("nome", e.target.value)} className={inp} /></div>
      )}

      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <CampoDocumentoFiscal label="CPF" obrigatorio value={f.documento} onChange={(v) => set("documento", v)} placeholder="000.000.000-00" className={CAMPO_INPUT_CLS} labelClassName={CAMPO_LABEL_CLS} />
        <div><label className={lbl}>Matrícula na empresa</label><input value={f.matriculaConvenio} onChange={(e) => set("matriculaConvenio", e.target.value)} placeholder="Ex.: RS-0045" className={inp} /></div>
      </div>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <CampoMoeda rotulo="Limite no ciclo" value={f.limiteCicloConvenio || null} onChange={(v) => set("limiteCicloConvenio", v ?? "")} placeholder={empresa?.limiteClientePadrao != null ? formatCurrency(empresa.limiteClientePadrao) : "Sem limite"} />
        <div><label className={lbl}>Validade do vínculo</label><input type="date" value={f.validadeVinculoConvenio || ""} onChange={(e) => set("validadeVinculoConvenio", e.target.value)} placeholder="Sem validade" className={inp} /></div>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div><label className={lbl}>PIN para compras</label><input type="password" inputMode="numeric" maxLength={8} value={f.pin} onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))} placeholder="••••" className={inp} /></div>
        <div><label className={lbl}>Setor / centro de custo</label><input value={f.setorConvenio} onChange={(e) => set("setorConvenio", e.target.value)} placeholder="Ex.: Motoristas" className={inp} /></div>
      </div>
      <div className="mb-5 space-y-2">
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.autorizouDescontoFolha} onChange={(e) => set("autorizouDescontoFolha", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Cliente autorizou o desconto em folha (termo assinado)</label>
        <label className="flex items-center gap-2 text-[13px] text-[var(--pp-text)]"><input type="checkbox" checked={f.podeComprarDependentes} onChange={(e) => set("podeComprarDependentes", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />Pode comprar para dependentes</label>
      </div>
      {erro && <p className="mb-3 text-[12px] font-semibold text-red-600">{erro}</p>}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--pp-border)] pt-4">
        {clienteEditando && (
          <button onClick={() => onBloquear(clienteEditando)} disabled={bloqueando}
            className="rounded-xl border border-[#DDE4E8] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46] transition hover:border-[#AFC2CC] hover:bg-[#F7F9FA] disabled:opacity-60">
            {clienteEditando.bloqueadoConvenio ? "Desbloquear" : "Bloquear"}
          </button>
        )}
        <PrimeButton onClick={() => podeSalvar && salvar()} disabled={!podeSalvar || salvando}>{salvando ? "Salvando…" : "Salvar vínculo"}</PrimeButton>
      </div>
    </>
  );
}

function ConvenioAdmin({ lojaId = null, lojaInfo = null, emitenteFiscal = null, configFiscalVenda = undefined, ctxFiscal = undefined, produtos = [], formasPagamento = [], currentUser = null }) {
  const [emitindoNfe, setEmitindoNfe] = useState(null); // id do fechamento em emissão
  const [aba, setAba] = useState("empresas"); // empresas | clientes | titulos | relatorio
  const [empresas, setEmpresas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [novaEmpresa, setNovaEmpresa] = useState(null); // rascunho em edição ("+ Nova empresa", sem id ainda)
  const [buscaEmpresa, setBuscaEmpresa] = useState("");
  const [clienteSelecionado, setClienteSelecionado] = useState(null); // aba Clientes vinculados — cliente em edição no modal "Vincular cliente"
  const [vincularClienteAberto, setVincularClienteAberto] = useState(false); // controla o modal, independente de clienteSelecionado (que também serve pro "novo")
  const [buscaCliente, setBuscaCliente] = useState("");
  const [filtroSituacaoCliente, setFiltroSituacaoCliente] = useState("todos"); // todos | ativo | perto_limite | bloqueado
  const [bloqueandoCliente, setBloqueandoCliente] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [empresaSelecionada, setEmpresaSelecionada] = useState(null); // empresa em foco (Empresas/Clientes)
  // Todos os títulos/fechamentos de convênio da loja — a lista de empresas, o Relatório e a
  // aba Títulos e fechamento agregam daqui (cada um filtra client-side do seu jeito).
  const [todosTitulos, setTodosTitulos] = useState([]);
  const [todosFechamentos, setTodosFechamentos] = useState([]);
  // Período padrão da aba "Títulos e fechamento": mês corrente, igual ao mockup.
  const [ini, setIni] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); });
  const [fim, setFim] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10); });
  const [msg, setMsg] = useState(null);
  const [clientesConv, setClientesConv] = useState([]); // p/ reimprimir 2ª via com o nome do cliente
  const [filtroCliente, setFiltroCliente] = useState(""); // setado pelo link "ver títulos" (aba Clientes vinculados)
  const [bloqueada, setBloqueada] = useState(false); // empresa com boleto vencido sem pagamento (259)
  const [vendaDetalhe, setVendaDetalhe] = useState(null); // título em visualização ("Ver venda")
  const [emitindoBoleto, setEmitindoBoleto] = useState(null); // id do fechamento com boleto em emissão
  const [modalBaixa, setModalBaixa] = useState(null); // fechamento em baixa (pede a data — migration 267)
  const [boletoAtivo, setBoletoAtivo] = useState(false); // provedor de boleto (Cora) configurado neste ambiente
  const [fechamentosSelecionados, setFechamentosSelecionados] = useState(new Set()); // mesclar em 1 NF-e (263)
  const [mesclando, setMesclando] = useState(false);
  const [fechamentosAbertos, setFechamentosAbertos] = useState(new Set()); // expandir (+) e ver os títulos de dentro
  // Aba "Títulos e fechamento" (redesenhada) — escopo próprio, independente da empresa
  // selecionada nas abas Empresas/Clientes (lá continua sendo uma única empresa por vez;
  // aqui dá pra ver "Todas" de uma vez, como no mockup).
  const [filtroEmpresaTitulos, setFiltroEmpresaTitulos] = useState(""); // "" = Todas
  const [verPorTitulos, setVerPorTitulos] = useState("empresa"); // empresa | cliente
  const [gruposTituloAbertos, setGruposTituloAbertos] = useState(new Set()); // expandir (+) um grupo de títulos em aberto
  const [gruposSelecionados, setGruposSelecionados] = useState(new Set()); // checkbox por grupo (empresa ou cliente, conforme verPorTitulos)
  const [fechandoLote, setFechandoLote] = useState(false);
  // Aba "Relatório" — gerador de relatório de convênio (mockup): filtro de período
  // (com atalhos), status, empresa (ou "Todas"), seleção manual de títulos (por
  // padrão todos marcados), opções do documento e geração do PDF igual ao mesmo
  // modelo de fechamento já usado na aba Títulos e fechamento.
  const [relatorioEmpresaId, setRelatorioEmpresaId] = useState(() => lerFiltroRelatorioConvenioSalvo()?.relatorioEmpresaId ?? ""); // "" = Todas as empresas
  const [relatorioIni, setRelatorioIni] = useState(() => lerFiltroRelatorioConvenioSalvo()?.relatorioIni || (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); })());
  const [relatorioFim, setRelatorioFim] = useState(() => lerFiltroRelatorioConvenioSalvo()?.relatorioFim || (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10); })());
  const [relatorioStatusFiltro, setRelatorioStatusFiltro] = useState(() => lerFiltroRelatorioConvenioSalvo()?.relatorioStatusFiltro || "todos"); // todos | aberto | fechado
  const [relatorioSelecionarPor, setRelatorioSelecionarPor] = useState(() => lerFiltroRelatorioConvenioSalvo()?.relatorioSelecionarPor || "empresa"); // empresa | cliente (agrupamento da prévia)
  const [relatorioTitulosSelecionados, setRelatorioTitulosSelecionados] = useState(new Set());
  const [relatorioOpcoes, setRelatorioOpcoes] = useState(() => ({ subtotalPorCliente: true, mostrarProdutos: false, esconderCpf: true, espacoAssinatura: true, umaPaginaPorCliente: false, ...lerFiltroRelatorioConvenioSalvo()?.relatorioOpcoes }));
  const [relatorioSalvandoFiltro, setRelatorioSalvandoFiltro] = useState(false);
  const [gerandoRelatorio, setGerandoRelatorio] = useState(false);
  function toggleRelatorioTitulo(id) {
    setRelatorioTitulosSelecionados((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function salvarFiltroRelatorioConvenio() {
    setRelatorioSalvandoFiltro(true);
    try {
      localStorage.setItem(CHAVE_FILTRO_RELATORIO_CONVENIO, JSON.stringify({ relatorioEmpresaId, relatorioIni, relatorioFim, relatorioStatusFiltro, relatorioSelecionarPor, relatorioOpcoes }));
      setMsg({ tipo: "sucesso", texto: "Filtro salvo neste navegador — abre já aplicado da próxima vez." });
    } catch { setMsg({ tipo: "erro", texto: "Não foi possível salvar o filtro neste navegador." }); }
    setRelatorioSalvandoFiltro(false);
  }

  useEffect(() => { if (filtroCliente) setVerPorTitulos("cliente"); }, [filtroCliente]);
  useEffect(() => { fetchClientes().then(setClientesConv).catch(() => {}); }, []);
  useEffect(() => { boletoConvenioConfigurado().then(setBoletoAtivo).catch(() => {}); }, []);
  // Título em aberto ou faturado (vencido entra no filtro "todos"/"fechado" normalmente —
  // só "cancelado" fica de fora, pois não compõe nenhum relatório de cobrança).
  const relatorioEmpresaIdNum = relatorioEmpresaId ? Number(relatorioEmpresaId) : null;
  const relatorioTitulosBase = todosTitulos.filter((t) =>
    t.empresaConvenioId != null && // só lançamentos de convênio — fetchLancamentos(lojaId) traz TODO o financeiro da loja
    (!relatorioEmpresaIdNum || t.empresaConvenioId === relatorioEmpresaIdNum) &&
    (!relatorioIni || t.data >= relatorioIni) && (!relatorioFim || t.data <= relatorioFim) &&
    (relatorioStatusFiltro === "todos" || (relatorioStatusFiltro === "aberto" ? (t.status === "pendente" && !t.fechamentoConvenioId) : !!t.fechamentoConvenioId))
  );
  // `todosTitulos` chega assíncrono (depois do 1º render, com a lista ainda vazia) — sem
  // reagir ao tamanho dela aqui, a seleção "marca tudo" rodava cedo demais e ficava vazia.
  const relatorioEscopoChave = `${relatorioEmpresaId}|${relatorioIni}|${relatorioFim}|${relatorioStatusFiltro}|${todosTitulos.length}`;
  useEffect(() => { setRelatorioTitulosSelecionados(new Set(relatorioTitulosBase.map((t) => t.id))); }, [relatorioEscopoChave]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let vivo = true;
    fetchEmpresasConvenio(lojaId).then((l) => { if (vivo) { setEmpresas(l); setCarregando(false); } }).catch(() => { if (vivo) setCarregando(false); });
    return escutarEmpresasConvenio((l) => { if (vivo) setEmpresas(l); });
  }, [lojaId]);

  // Títulos/fechamentos de TODA a loja — a lista de empresas (consumo do ciclo) e o
  // Relatório agregam daqui; a empresa selecionada só filtra client-side (useMemo acima).
  const recarregarTitulosEFechamentos = useCallback(() => {
    fetchLancamentos(lojaId).then(setTodosTitulos).catch(() => {});
    fetchFechamentosConvenio(null).then((l) => setTodosFechamentos(l.filter((f) => empresas.some((e) => e.id === f.empresaConvenioId)))).catch(() => {});
  }, [lojaId, empresas]);
  useEffect(() => { if (empresas.length > 0) recarregarTitulosEFechamentos(); }, [empresas.length, lojaId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setFechamentosSelecionados(new Set());
    if (!empresaSelecionada?.id) { setBloqueada(false); return; }
    let vivo = true;
    empresaConvenioBloqueada(empresaSelecionada.id).then((b) => { if (vivo) setBloqueada(b); }).catch(() => {});
    return () => { vivo = false; };
  }, [empresaSelecionada]);

  // Mesma conta de app_convenio_empresa_bloqueada (282), só que client-side — serve para
  // o selo da LISTA de empresas; o bloqueio de verdade continua no servidor (app_fechar_conta).
  const hoje = hojeLocal();
  const empresaBloqueadaClient = useCallback((empresa) => todosFechamentos.some((f) =>
    f.empresaConvenioId === empresa.id && f.status === "faturado" && ["emitido", "vencido"].includes(f.boletoStatus)
    && f.vencimento && addDiasIso(f.vencimento, empresa.bloquearAposDiasVencido || 0) < hoje
  ), [todosFechamentos, hoje]);
  function calcResumoConvenio(empresa) {
    const usadoCiclo = todosTitulos.filter((t) => t.empresaConvenioId === empresa.id && t.status === "pendente" && !t.fechamentoConvenioId).reduce((s, t) => s + t.valor, 0);
    const doEmpresa = todosFechamentos.filter((f) => f.empresaConvenioId === empresa.id && f.status === "faturado");
    const aReceber = doEmpresa.reduce((s, f) => s + f.valorTotal, 0);
    const vencido = doEmpresa.filter((f) => f.vencimento && f.vencimento < hoje).reduce((s, f) => s + f.valorTotal, 0);
    const disponivel = empresa.limiteCredito != null ? Math.max(0, empresa.limiteCredito - usadoCiclo) : null;
    return { usadoCiclo, disponivel, aReceber, vencido };
  }

  // Resumo do cliente dentro do convênio (aba Clientes vinculados): "usado no ciclo"
  // são os mesmos títulos pendentes/ainda-não-faturados já usados em calcResumoConvenio,
  // só que filtrados por cliente em vez de por empresa.
  function calcResumoCliente(cliente, empresa) {
    const titulosCliente = todosTitulos.filter((t) => t.clienteId === cliente.id);
    const usadoCiclo = titulosCliente.filter((t) => t.status === "pendente" && !t.fechamentoConvenioId).reduce((s, t) => s + t.valor, 0);
    const limite = cliente.limiteCicloConvenio ?? empresa?.limiteClientePadrao ?? null;
    return { usadoCiclo, limite, compras: titulosCliente.length };
  }
  function situacaoCliente(cliente, resumoCli) {
    if (cliente.bloqueadoConvenio) return "bloqueado";
    if (resumoCli.limite && resumoCli.usadoCiclo / resumoCli.limite >= 0.9) return "perto_limite";
    return "ativo";
  }

  async function salvarEmpresa(dados) {
    setSalvando(true);
    let sucesso = false;
    try {
      const salva = dados.id ? await atualizarEmpresaConvenio(dados.id, { ...dados, lojaId }) : await inserirEmpresaConvenio({ ...dados, lojaId });
      setNovaEmpresa(null);
      setEmpresaSelecionada(salva);
      setMsg({ tipo: "sucesso", texto: "Empresa conveniada salva." });
      sucesso = true;
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao salvar empresa." }); }
    setSalvando(false);
    return sucesso;
  }
  async function inativarEmpresa(empresa) {
    const acao = empresa.ativo === false ? "reativar" : "inativar";
    if ((await confirmar({ titulo: acao === "inativar" ? "Inativar convênio" : "Reativar convênio", mensagem: `Deseja ${acao} o convênio com "${empresa.razaoSocial}"? Títulos já lançados não são afetados.`, confirmar: acao === "inativar" ? "Inativar" : "Reativar", perigo: acao === "inativar" })) === null) return;
    try {
      const salva = await atualizarEmpresaConvenio(empresa.id, { ...empresa, ativo: !(empresa.ativo !== false) });
      setEmpresaSelecionada(salva);
      setMsg({ tipo: "sucesso", texto: acao === "inativar" ? "Convênio inativado." : "Convênio reativado." });
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao atualizar." }); }
  }

  const clientesDaEmpresa = clientesConv.filter((c) => c.empresaConvenioId === empresaSelecionada?.id);
  const dataBr = (iso) => { const [y, m, d] = String(iso || "").split("-"); return d && m && y ? `${d}/${m}/${y}` : (iso || "—"); };
  const nomeCliente = (clienteId) => clientesConv.find((c) => c.id === clienteId)?.nome || "Cliente não identificado";
  const empresaNomeDe = (id) => empresas.find((e) => e.id === id)?.razaoSocial || "—";
  // Nº da venda (identifica o pagamento que originou o título) e como essa venda
  // específica foi documentada: NFC-e própria (com número), nota própria emitida mas
  // sem número ainda em cache, ou "Venda Balcão" (sem nota própria — entra na NF-e
  // consolidada do fechamento) — identificação pedida pelo usuário pra controle preciso
  // no financeiro, sem precisar abrir "Ver venda" só pra descobrir.
  const refVenda = (t) => `Venda #${t.pagamentoId ?? "—"}`;
  const refCupom = (t) => t.numeroCupomFiscal ? `NFC-e ${t.numeroCupomFiscal}` : (t.notaIndividualId ? "Nota própria emitida" : "Venda Balcão");
  function toggleFechamentoAberto(id) {
    setFechamentosAbertos((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  // ── Aba "Títulos e fechamento" — escopo próprio (não depende de empresaSelecionada,
  // que fica só para Empresas/Clientes): "Todas" olha a loja inteira, ou uma empresa só. ──
  const empresaFiltroIdNum = filtroEmpresaTitulos ? Number(filtroEmpresaTitulos) : null;
  const titulosEscopo = todosTitulos.filter((t) => t.empresaConvenioId != null && (!empresaFiltroIdNum || t.empresaConvenioId === empresaFiltroIdNum));
  const fechamentosEscopo = todosFechamentos.filter((f) => !empresaFiltroIdNum || f.empresaConvenioId === empresaFiltroIdNum);
  const titulosNoPeriodo = titulosEscopo.filter((t) => (!ini || t.data >= ini) && (!fim || t.data <= fim));
  const abertosNoPeriodo = titulosNoPeriodo.filter((t) => t.status === "pendente" && !t.fechamentoConvenioId);
  const totalAbertoPeriodo = abertosNoPeriodo.reduce((s, t) => s + t.valor, 0);
  const totalFaturadoNfe = fechamentosEscopo.filter((f) => f.status === "faturado" && f.documentoFiscalId).reduce((s, f) => s + f.valorTotal, 0);
  const totalVencidoTab = fechamentosEscopo.filter((f) => f.status === "faturado" && f.vencimento && f.vencimento < hoje).reduce((s, f) => s + f.valorTotal, 0);
  const agora = new Date();
  const mesAtualNome = agora.toLocaleDateString("pt-BR", { month: "long" });
  const inicioMesIso = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
  const fimMesIso = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).toISOString().slice(0, 10);
  const totalRecebidoMes = fechamentosEscopo.filter((f) => f.status === "pago" && f.pagoEm && f.pagoEm.slice(0, 10) >= inicioMesIso && f.pagoEm.slice(0, 10) <= fimMesIso).reduce((s, f) => s + f.valorTotal, 0);

  // "Lote NNNN": numeração sequencial GLOBAL (qualquer empresa), pela ordem de criação —
  // estável, só cresce (nenhuma tela remove um fechamento, só cancela).
  const fechamentosGlobaisPorId = [...todosFechamentos].sort((a, b) => a.id - b.id);
  const numeroLote = (f) => String(fechamentosGlobaisPorId.findIndex((x) => x.id === f.id) + 1).padStart(4, "0");

  // "Títulos em aberto" — agrupado por empresa (padrão) ou por cliente ("Ver por").
  // `filtroCliente` vem do link "ver títulos" da aba Clientes vinculados — quando setado,
  // restringe a esse cliente só (o useEffect abaixo já troca "Ver por" pra Cliente).
  const abertosParaAgrupar = filtroCliente ? abertosNoPeriodo.filter((t) => t.clienteId === Number(filtroCliente)) : abertosNoPeriodo;
  const gruposTitulosAbertos = Object.values(
    abertosParaAgrupar.reduce((acc, t) => {
      const chave = verPorTitulos === "cliente" ? (t.clienteId ?? "sem-cliente") : t.empresaConvenioId;
      if (!acc[chave]) acc[chave] = {
        chave, empresaId: t.empresaConvenioId,
        nome: verPorTitulos === "cliente" ? nomeCliente(t.clienteId) : empresaNomeDe(t.empresaConvenioId),
        titulos: [], valor: 0,
      };
      acc[chave].titulos.push(t);
      acc[chave].valor += t.valor;
      return acc;
    }, {})
  ).map((g) => {
    const datas = g.titulos.map((t) => t.data).filter(Boolean).sort();
    return { ...g, vendas: g.titulos.length, periodoInicio: datas[0], periodoFim: datas[datas.length - 1] };
  }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const totalSelecionadoTitulos = gruposTitulosAbertos.filter((g) => gruposSelecionados.has(g.chave)).reduce((s, g) => s + g.valor, 0);

  function toggleGrupoSelecionado(chave) {
    setGruposSelecionados((cur) => { const n = new Set(cur); n.has(chave) ? n.delete(chave) : n.add(chave); return n; });
  }
  function toggleGrupoTituloAberto(chave) {
    setGruposTituloAbertos((cur) => { const n = new Set(cur); n.has(chave) ? n.delete(chave) : n.add(chave); return n; });
  }
  async function verVenda(titulo) {
    setVendaDetalhe({ titulo, carregando: true, pedidos: [] });
    try {
      const pedidos = await fetchPedidosDePagamentos([titulo.pagamentoId]);
      setVendaDetalhe({ titulo, carregando: false, pedidos });
    } catch (e) {
      setVendaDetalhe({ titulo, carregando: false, pedidos: [], erro: e?.message || "Não encontrei os itens desta venda." });
    }
  }
  // Fecha o lote (gera o fechamento) e já emite a NF-e consolidada em seguida — uma
  // única ação por grupo selecionado (empresa ou cliente, conforme "Ver por"). Processa
  // em sequência; se algum grupo falhar, os outros continuam e o resumo mostra o que deu certo.
  async function fecharLoteEEmitir() {
    const grupos = gruposTitulosAbertos.filter((g) => gruposSelecionados.has(g.chave));
    if (grupos.length === 0) return;
    setFechandoLote(true);
    let sucesso = 0;
    const falhas = [];
    for (const g of grupos) {
      try {
        const fech = await gerarFechamentoConvenio(g.empresaId, g.titulos.map((t) => t.id));
        await emitirNfeFechamento(fech, g.titulos);
        sucesso++;
      } catch (e) { falhas.push(`${g.nome}: ${e?.message || "erro ao fechar/emitir"}`); }
    }
    setGruposSelecionados(new Set());
    recarregarTitulosEFechamentos();
    if (falhas.length === 0) setMsg({ tipo: "sucesso", texto: `${sucesso} lote(s) fechado(s) e NF-e emitida(s).` });
    else setMsg({ tipo: "erro", texto: `${sucesso} lote(s) ok. ${falhas.join(" · ")}` });
    setFechandoLote(false);
  }

  // "Imprimir relatório do período" — um só botão no lugar dos 3 exports antigos (CSV/Excel/PDF),
  // igual ao mockup; imprime os grupos selecionados ou, sem seleção, todos os títulos em aberto do período.
  // "Imprimir relatório do período" — documento de conferência por empresa (modelo do
  // mockup): agrupado por cliente com subtotal, resumo (clientes/vendas/desconto já
  // aplicado) e as linhas de assinatura. Precisa de UMA empresa em foco (pelo filtro,
  // ou — se nada selecionado no filtro — pelos grupos marcados, desde que todos sejam
  // da mesma empresa); com mais de uma, pede pra escolher antes de imprimir.
  function imprimirRelatorioPeriodo() {
    const gruposParaImprimir = gruposSelecionados.size > 0 ? gruposTitulosAbertos.filter((g) => gruposSelecionados.has(g.chave)) : gruposTitulosAbertos;
    const empresaIdsEnvolvidos = [...new Set(gruposParaImprimir.map((g) => g.empresaId))];
    const empresaIdAlvo = empresaFiltroIdNum || (empresaIdsEnvolvidos.length === 1 ? empresaIdsEnvolvidos[0] : null);
    if (!empresaIdAlvo) { setMsg({ tipo: "erro", texto: "Escolha uma empresa (no filtro, ou selecione só grupos da mesma empresa) para imprimir o relatório." }); return; }
    const titulosDaEmpresa = gruposParaImprimir.flatMap((g) => g.titulos).filter((t) => t.empresaConvenioId === empresaIdAlvo);
    if (titulosDaEmpresa.length === 0) { setMsg({ tipo: "erro", texto: "Nenhum título em aberto para imprimir." }); return; }
    imprimirRelatorioDeEmpresa(empresaIdAlvo, ini, fim, titulosDaEmpresa);
  }
  // Monta e abre o PDF do "Relatório de fechamento de convênio" (mesmo modelo do
  // mockup impresso) para UMA empresa e um conjunto de títulos já filtrados —
  // reaproveitado pelo botão da aba "Títulos e fechamento" e pela prévia da aba "Relatório".
  function imprimirRelatorioDeEmpresa(empresaIdAlvo, periodoIni, periodoFim, titulosDaEmpresa) {
    const emp = empresas.find((e) => e.id === empresaIdAlvo);
    const vRef = (t) => `V#${t.pagamentoId ?? "—"}`;
    const matriculaDe = (clienteId) => clientesConv.find((c) => c.id === clienteId)?.matriculaConvenio || "—";
    const gruposPorCliente = Object.values(
      titulosDaEmpresa.reduce((acc, t) => {
        const chave = t.clienteId ?? "sem-cliente";
        if (!acc[chave]) acc[chave] = { clienteId: t.clienteId, nome: nomeCliente(t.clienteId), documento: clientesConv.find((c) => c.id === t.clienteId)?.documento || "", titulos: [], subtotal: 0 };
        acc[chave].titulos.push(t);
        acc[chave].subtotal += t.valor;
        return acc;
      }, {})
    ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const totalAFaturar = titulosDaEmpresa.reduce((s, t) => s + t.valor, 0);
    const totalVendas = titulosDaEmpresa.length;
    const desconto = emp?.descontoPercentual || 0;
    const valorDesconto = desconto > 0 ? (totalAFaturar / (1 - desconto / 100)) - totalAFaturar : 0;

    const nomeEstabelecimento = escHtml(emitenteFiscal?.nomeFantasia || emitenteFiscal?.razaoSocial || lojaInfo?.nome || "Estabelecimento");
    const cnpjEstabelecimento = escHtml(formatarDoc(lojaInfo?.documento || ""));
    const enderecoEstabelecimento = escHtml([emitenteFiscal?.logradouro && `${emitenteFiscal.logradouro}${emitenteFiscal?.numero ? `, ${emitenteFiscal.numero}` : ""}`, emitenteFiscal?.bairro, emitenteFiscal?.municipio && emitenteFiscal?.uf ? `${emitenteFiscal.municipio}/${emitenteFiscal.uf}` : null].filter(Boolean).join(" · ") || "Endereço não cadastrado");
    const telefoneEstabelecimento = escHtml(emitenteFiscal?.telefoneFiscal || "—");
    const agoraFmt = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const empNomeHtml = escHtml(emp?.razaoSocial || "—");
    const empDocumento = escHtml(formatarDoc(emp?.documentoTipo === "cpf" ? emp?.cpf : emp?.cnpj) || "—");
    const fechamentoTxt = emp?.diaFechamento ? `dia ${emp.diaFechamento}` : "—";
    const vencimentoTxt = emp?.condicaoVencimento === "prazo_dias" ? `${emp.prazoDias || 0} dias` : fechamentoTxt;
    const cobrancaLabel = (FORMAS_COBRANCA_CONVENIO.find((c) => c.id === emp?.formaCobranca)?.label || "Boleto").toLowerCase();

    const janela = window.open("", "_blank", "width=900,height=700");
    if (!janela) { setMsg({ tipo: "erro", texto: "Libere os pop-ups do navegador para gerar o PDF." }); return; }
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório de fechamento — ${empNomeHtml}</title>
      <style>
        @page { size: A4; margin: 16mm; } * { box-sizing: border-box; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; font-size:12px; }
        .topo { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid #d1d5db; padding-bottom:10px; }
        .topo .nome { font-weight:700; font-size:14px; }
        .topo .sub { color:#475569; font-size:11px; margin-top:2px; }
        .topo .dir { text-align:right; color:#475569; font-size:11px; }
        h1 { font-size:22px; margin:16px 0 4px; color:#012E46; letter-spacing:.02em; }
        .periodo { color:#475569; font-size:12px; margin-bottom:14px; }
        .infobox { display:flex; justify-content:space-between; gap:24px; background:#f1f5f9; border-radius:10px; padding:12px 16px; margin-bottom:14px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .infobox div { font-size:12px; color:#334155; line-height:1.6; }
        .infobox b { color:#012E46; }
        table { width:100%; border-collapse:collapse; font-size:12px; }
        th { text-align:left; padding:6px 4px; border-bottom:2px solid #012E46; color:#334155; font-size:11px; text-transform:uppercase; letter-spacing:.03em; }
        td { padding:5px 4px; border-bottom:1px solid #e2e8f0; }
        .r { text-align:right; } .cliente-row td { background:#f8fafc; font-weight:700; color:#012E46; padding-top:10px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .subtotal-row td { font-weight:700; border-bottom:2px solid #cbd5e1; }
        .resumo { margin-top:18px; display:flex; justify-content:flex-end; }
        .resumo table { width:auto; min-width:280px; } .resumo td { padding:3px 4px; border:none; }
        .total-row td { font-weight:700; color:#012E46; font-size:18px; border-top:2px solid #012E46; padding-top:8px; }
        .nota { margin-top:18px; color:#475569; font-size:11px; line-height:1.5; }
        .assinaturas { margin-top:48px; display:flex; justify-content:space-between; gap:40px; }
        .assinaturas div { flex:1; border-top:1px solid #0f172a; padding-top:4px; font-size:11px; color:#475569; }
      </style></head><body>
      <div class="topo">
        <div><div class="nome">${nomeEstabelecimento}</div><div class="sub">CNPJ ${cnpjEstabelecimento} · ${enderecoEstabelecimento} · ${telefoneEstabelecimento}</div></div>
        <div class="dir">Emitido em ${agoraFmt}<br/>por ${escHtml(currentUser?.name || "—")} · Página 1 de 1</div>
      </div>
      <h1>RELATÓRIO DE FECHAMENTO DE CONVÊNIO</h1>
      <p class="periodo">Período de ${periodoIni ? dataBr(periodoIni) : "—"} a ${periodoFim ? dataBr(periodoFim) : "—"} · títulos em aberto · base para emissão da NF-e</p>
      <div class="infobox">
        <div>Empresa: <b>${empNomeHtml}</b><br/>Fechamento: ${fechamentoTxt} · vencimento ${vencimentoTxt}</div>
        <div>CNPJ: ${empDocumento}<br/>Cobrança: ${escHtml(cobrancaLabel)}${emp?.emailNfe ? ` · ${escHtml(emp.emailNfe)}` : ""}</div>
      </div>
      <table><thead><tr><th>Venda / Cupom</th><th>Data</th><th>Matrícula</th><th class="r">Valor (R$)</th></tr></thead><tbody>
        ${gruposPorCliente.map((g) => `
          <tr class="cliente-row"><td colspan="4">${escHtml(g.nome)}${g.documento ? ` · CPF ${escHtml(g.documento)}` : ""}</td></tr>
          ${[...g.titulos].sort((a, b) => (a.data || "").localeCompare(b.data || "")).map((t) => `<tr><td>${vRef(t)}</td><td>${dataBr(t.data)}</td><td>${escHtml(matriculaDe(t.clienteId))}</td><td class="r">${t.valor.toFixed(2).replace(".", ",")}</td></tr>`).join("")}
          <tr class="subtotal-row"><td colspan="3">Subtotal ${escHtml(g.nome)} · ${g.titulos.length} venda${g.titulos.length === 1 ? "" : "s"}</td><td class="r">${g.subtotal.toFixed(2).replace(".", ",")}</td></tr>
        `).join("")}
      </tbody></table>
      <div class="resumo"><table>
        <tr><td>Clientes</td><td class="r">${gruposPorCliente.length}</td></tr>
        <tr><td>Vendas</td><td class="r">${totalVendas}</td></tr>
        ${desconto > 0 ? `<tr><td>Desconto do convênio (${desconto}%) já aplicado</td><td class="r">${valorDesconto.toFixed(2).replace(".", ",")}</td></tr>` : ""}
        <tr class="total-row"><td>TOTAL A FATURAR</td><td class="r">${formatCurrency(totalAFaturar)}</td></tr>
      </table></div>
      <p class="nota">Após a conferência, este período vira um lote: é emitida uma NF-e para a empresa e gerado o ${escHtml(cobrancaLabel)} com vencimento em ${vencimentoTxt}. O relatório por cliente pode ser enviado ao RH para desconto em folha.</p>
      <div class="assinaturas"><div>Conferido pelo estabelecimento</div><div>De acordo — ${empNomeHtml} (nome e data)</div></div>
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    janela.document.close();
  }

  // Aba "Relatório": gera o PDF de fechamento (mesmo modelo de documento) a partir dos
  // títulos marcados manualmente na tela, com as opções escolhidas (agrupar por cliente,
  // mostrar produtos, esconder CPF, espaço p/ assinatura, 1 página por cliente). Pode
  // reunir mais de uma empresa num só relatório — cada empresa vira um bloco com seu
  // próprio infobox/desconto, já que fechamento/vencimento/desconto são por empresa.
  async function gerarRelatorioConvenio(titulosObjs, opcoes) {
    if (titulosObjs.length === 0) { setMsg({ tipo: "erro", texto: "Marque ao menos um título para gerar o relatório." }); return; }
    let itensPorTitulo = {};
    if (opcoes.mostrarProdutos) {
      setGerandoRelatorio(true);
      const pares = await Promise.all(titulosObjs.map(async (t) => {
        try { const pedidos = await fetchPedidosDePagamentos([t.pagamentoId]); return [t.id, pedidos.flatMap((p) => p.items || [])]; }
        catch { return [t.id, []]; }
      }));
      itensPorTitulo = Object.fromEntries(pares);
      setGerandoRelatorio(false);
    }

    const cpfExibir = (doc) => {
      if (!doc) return "";
      if (!opcoes.esconderCpf) return formatarDoc(doc);
      const d = String(doc).replace(/\D/g, "");
      return d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "***.$2.$3-**") : formatarDoc(doc);
    };
    const matriculaDe = (clienteId) => clientesConv.find((c) => c.id === clienteId)?.matriculaConvenio || "—";

    const blocosPorEmpresa = Object.values(
      titulosObjs.reduce((acc, t) => {
        const k = t.empresaConvenioId;
        if (!acc[k]) acc[k] = { empresaId: k, titulos: [] };
        acc[k].titulos.push(t);
        return acc;
      }, {})
    ).sort((a, b) => empresaNomeDe(a.empresaId).localeCompare(empresaNomeDe(b.empresaId), "pt-BR"));

    const nomeEstabelecimento = escHtml(emitenteFiscal?.nomeFantasia || emitenteFiscal?.razaoSocial || lojaInfo?.nome || "Estabelecimento");
    const cnpjEstabelecimento = escHtml(formatarDoc(lojaInfo?.documento || ""));
    const enderecoEstabelecimento = escHtml([emitenteFiscal?.logradouro && `${emitenteFiscal.logradouro}${emitenteFiscal?.numero ? `, ${emitenteFiscal.numero}` : ""}`, emitenteFiscal?.bairro, emitenteFiscal?.municipio && emitenteFiscal?.uf ? `${emitenteFiscal.municipio}/${emitenteFiscal.uf}` : null].filter(Boolean).join(" · ") || "Endereço não cadastrado");
    const telefoneEstabelecimento = escHtml(emitenteFiscal?.telefoneFiscal || "—");
    const agoraFmt = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

    const blocosHtml = blocosPorEmpresa.map((bloco, idxBloco) => {
      const emp = empresas.find((e) => e.id === bloco.empresaId);
      const empNomeHtml = escHtml(emp?.razaoSocial || "—");
      const empDocumento = escHtml(formatarDoc(emp?.documentoTipo === "cpf" ? emp?.cpf : emp?.cnpj) || "—");
      const fechamentoTxt = emp?.diaFechamento ? `dia ${emp.diaFechamento}` : "—";
      const vencimentoTxt = emp?.condicaoVencimento === "prazo_dias" ? `${emp.prazoDias || 0} dias` : fechamentoTxt;
      const cobrancaLabel = (FORMAS_COBRANCA_CONVENIO.find((c) => c.id === emp?.formaCobranca)?.label || "Boleto").toLowerCase();
      const desconto = emp?.descontoPercentual || 0;
      const totalBloco = bloco.titulos.reduce((s, t) => s + t.valor, 0);
      const valorDesconto = desconto > 0 ? (totalBloco / (1 - desconto / 100)) - totalBloco : 0;

      const linhaVenda = (t) => {
        const itens = itensPorTitulo[t.id] || [];
        const linhaBase = `<tr><td>V#${t.pagamentoId ?? "—"}</td><td>${dataBr(t.data)}</td><td>${escHtml(matriculaDe(t.clienteId))}</td><td class="r">${t.valor.toFixed(2).replace(".", ",")}</td></tr>`;
        if (!opcoes.mostrarProdutos || itens.length === 0) return linhaBase;
        const linhasItens = itens.map((it) => `<tr class="produto-row"><td colspan="3">${escHtml(it.quantity)}x ${escHtml(it.name)}</td><td class="r">${(Number(it.price || 0) * Number(it.quantity || 0)).toFixed(2).replace(".", ",")}</td></tr>`).join("");
        return linhaBase + linhasItens;
      };

      let corpoTabela, totalClientes;
      if (opcoes.subtotalPorCliente) {
        const gruposPorCliente = Object.values(
          bloco.titulos.reduce((acc, t) => {
            const chave = t.clienteId ?? "sem-cliente";
            if (!acc[chave]) acc[chave] = { clienteId: t.clienteId, nome: nomeCliente(t.clienteId), documento: clientesConv.find((c) => c.id === t.clienteId)?.documento || "", titulos: [], subtotal: 0 };
            acc[chave].titulos.push(t);
            acc[chave].subtotal += t.valor;
            return acc;
          }, {})
        ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        totalClientes = gruposPorCliente.length;
        corpoTabela = gruposPorCliente.map((g, idxG) => `
          <tr class="cliente-row${opcoes.umaPaginaPorCliente && idxG > 0 ? " quebra-pagina" : ""}"><td colspan="4">${escHtml(g.nome)}${g.documento ? ` · CPF ${escHtml(cpfExibir(g.documento))}` : ""}</td></tr>
          ${[...g.titulos].sort((a, b) => (a.data || "").localeCompare(b.data || "")).map(linhaVenda).join("")}
          <tr class="subtotal-row"><td colspan="3">Subtotal ${escHtml(g.nome)} · ${g.titulos.length} venda${g.titulos.length === 1 ? "" : "s"}</td><td class="r">${g.subtotal.toFixed(2).replace(".", ",")}</td></tr>
        `).join("");
      } else {
        totalClientes = new Set(bloco.titulos.map((t) => t.clienteId)).size;
        corpoTabela = [...bloco.titulos].sort((a, b) => (a.data || "").localeCompare(b.data || "")).map(linhaVenda).join("")
          + `<tr class="subtotal-row"><td colspan="3">Subtotal ${empNomeHtml} · ${bloco.titulos.length} venda${bloco.titulos.length === 1 ? "" : "s"}</td><td class="r">${totalBloco.toFixed(2).replace(".", ",")}</td></tr>`;
      }

      return `
      <div class="${idxBloco > 0 ? "bloco-empresa quebra-pagina" : "bloco-empresa"}">
        <h1>RELATÓRIO DE FECHAMENTO DE CONVÊNIO</h1>
        <p class="periodo">Período de ${relatorioIni ? dataBr(relatorioIni) : "—"} a ${relatorioFim ? dataBr(relatorioFim) : "—"} · base para emissão da NF-e</p>
        <div class="infobox">
          <div>Empresa: <b>${empNomeHtml}</b><br/>Fechamento: ${fechamentoTxt} · vencimento ${vencimentoTxt}</div>
          <div>CNPJ: ${empDocumento}<br/>Cobrança: ${escHtml(cobrancaLabel)}${emp?.emailNfe ? ` · ${escHtml(emp.emailNfe)}` : ""}</div>
        </div>
        <table><thead><tr><th>Venda / Cupom</th><th>Data</th><th>Matrícula</th><th class="r">Valor (R$)</th></tr></thead><tbody>
          ${corpoTabela}
        </tbody></table>
        <div class="resumo"><table>
          <tr><td>Clientes</td><td class="r">${totalClientes}</td></tr>
          <tr><td>Vendas</td><td class="r">${bloco.titulos.length}</td></tr>
          ${desconto > 0 ? `<tr><td>Desconto do convênio (${desconto}%) já aplicado</td><td class="r">${valorDesconto.toFixed(2).replace(".", ",")}</td></tr>` : ""}
          <tr class="total-row"><td>TOTAL A FATURAR</td><td class="r">${formatCurrency(totalBloco)}</td></tr>
        </table></div>
        <p class="nota">Após a conferência, este período vira um lote: é emitida uma NF-e para a empresa e gerado o ${escHtml(cobrancaLabel)} com vencimento em ${vencimentoTxt}. O relatório por cliente pode ser enviado ao RH para desconto em folha.</p>
        ${opcoes.espacoAssinatura ? `<div class="assinaturas"><div>Conferido pelo estabelecimento</div><div>De acordo — ${empNomeHtml} (nome e data)</div></div>` : ""}
      </div>`;
    }).join("");

    const janela = window.open("", "_blank", "width=900,height=700");
    if (!janela) { setMsg({ tipo: "erro", texto: "Libere os pop-ups do navegador para gerar o PDF." }); return; }
    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Relatório de convênio</title>
      <style>
        @page { size: A4; margin: 16mm; } * { box-sizing: border-box; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; font-size:12px; }
        .topo { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid #d1d5db; padding-bottom:10px; }
        .topo .nome { font-weight:700; font-size:14px; }
        .topo .sub { color:#475569; font-size:11px; margin-top:2px; }
        .topo .dir { text-align:right; color:#475569; font-size:11px; }
        h1 { font-size:22px; margin:16px 0 4px; color:#012E46; letter-spacing:.02em; }
        .periodo { color:#475569; font-size:12px; margin-bottom:14px; }
        .infobox { display:flex; justify-content:space-between; gap:24px; background:#f1f5f9; border-radius:10px; padding:12px 16px; margin-bottom:14px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .infobox div { font-size:12px; color:#334155; line-height:1.6; }
        .infobox b { color:#012E46; }
        table { width:100%; border-collapse:collapse; font-size:12px; }
        th { text-align:left; padding:6px 4px; border-bottom:2px solid #012E46; color:#334155; font-size:11px; text-transform:uppercase; letter-spacing:.03em; }
        td { padding:5px 4px; border-bottom:1px solid #e2e8f0; }
        .r { text-align:right; } .cliente-row td { background:#f8fafc; font-weight:700; color:#012E46; padding-top:10px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .produto-row td { color:#64748b; font-size:11px; border-bottom:none; padding-left:16px; }
        .subtotal-row td { font-weight:700; border-bottom:2px solid #cbd5e1; }
        .resumo { margin-top:18px; display:flex; justify-content:flex-end; }
        .resumo table { width:auto; min-width:280px; } .resumo td { padding:3px 4px; border:none; }
        .total-row td { font-weight:700; color:#012E46; font-size:18px; border-top:2px solid #012E46; padding-top:8px; }
        .nota { margin-top:18px; color:#475569; font-size:11px; line-height:1.5; }
        .assinaturas { margin-top:48px; display:flex; justify-content:space-between; gap:40px; }
        .assinaturas div { flex:1; border-top:1px solid #0f172a; padding-top:4px; font-size:11px; color:#475569; }
        .quebra-pagina, .bloco-empresa.quebra-pagina { page-break-before: always; }
      </style></head><body>
      <div class="topo">
        <div><div class="nome">${nomeEstabelecimento}</div><div class="sub">CNPJ ${cnpjEstabelecimento} · ${enderecoEstabelecimento} · ${telefoneEstabelecimento}</div></div>
        <div class="dir">Emitido em ${agoraFmt}<br/>por ${escHtml(currentUser?.name || "—")} · ${blocosPorEmpresa.length} empresa${blocosPorEmpresa.length === 1 ? "" : "s"}</div>
      </div>
      ${blocosHtml}
      <script>window.onload=function(){window.print();}</script>
      </body></html>`);
    janela.document.close();
  }

  // "Enviar por e-mail": não existe (ainda) um backend de disparo de e-mail arbitrário
  // para este relatório (só o de reenvio de XML fiscal já emitido, que refaz a busca no
  // servidor por segurança). Em vez de fingir um envio, abre o cliente de e-mail do
  // usuário já preenchido — real e funcional, mas não anexa o PDF sozinho (é preciso
  // gerar o relatório e anexar à mão antes de enviar).
  function enviarRelatorioPorEmail(titulosObjs) {
    const empresaIds = [...new Set(titulosObjs.map((t) => t.empresaConvenioId))];
    if (empresaIds.length !== 1) { setMsg({ tipo: "erro", texto: "Escolha uma única empresa (no filtro) para enviar por e-mail." }); return; }
    const emp = empresas.find((e) => e.id === empresaIds[0]);
    if (!emp?.emailNfe) { setMsg({ tipo: "erro", texto: "Essa empresa não tem e-mail cadastrado (Dados para a NF-e)." }); return; }
    const assunto = `Relatório de fechamento de convênio — ${emp.razaoSocial} — ${dataBr(relatorioIni)} a ${dataBr(relatorioFim)}`;
    const corpo = `Olá,\n\nSegue o relatório de fechamento de convênio de ${emp.razaoSocial}, período de ${dataBr(relatorioIni)} a ${dataBr(relatorioFim)}.\n\nGere o PDF em "Gerar relatório" e anexe aqui antes de enviar.\n\nAtenciosamente.`;
    const a = document.createElement("a");
    a.href = `mailto:${emp.emailNfe}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
    a.click();
  }

  function reimprimirSegundaVia(titulo) {
    const cli = clientesConv.find((c) => c.id === titulo.clienteId);
    const emp = empresas.find((e) => e.id === titulo.empresaConvenioId);
    imprimirComprovanteConvenio({
      lojaInfo, cliente: cli?.nome || "", documentoCliente: cli?.documento || "",
      empresaRazaoSocial: emp?.razaoSocial || "", empresaCnpj: emp?.documentoTipo === "cpf" ? emp?.cpf : emp?.cnpj,
      itens: [{ name: titulo.descricao, quantity: 1, price: titulo.valor }],
      subtotal: titulo.valor, total: titulo.valor, numeroCupomFiscal: titulo.numeroCupomFiscal || "",
      dataHora: titulo.data ? new Date(titulo.data) : new Date(),
    });
  }
  // Emite a NF-e consolidada do fechamento: reaproveita o MESMO motor de
  // emissão do PDV (emitirNotaDaVenda), buscando os pedidos reais por trás
  // dos pagamentos — a tributação por item (NCM/CFOP/CST) continua vindo do
  // cadastro fiscal dos produtos, igual a qualquer outra venda. Se os pedidos
  // não existirem mais (removidos/arquivados), não há como montar a nota
  // automaticamente — a tela já avisa para emitir pelo módulo Fiscal.
  // `titulosOverride`: usado por fecharLoteEEmitir, logo após criar o fechamento — nesse
  // instante titulosEscopo ainda não foi recarregado do servidor, então não teria como
  // filtrar por fechamentoConvenioId (que acabou de ser gravado); os títulos já são
  // conhecidos ali (os mesmos que viraram o fechamento), por isso são passados direto.
  async function emitirNfeFechamento(fechamento, titulosOverride = null) {
    if (!emitenteFiscal) { setMsg({ tipo: "erro", texto: "Esta empresa não tem dados fiscais cadastrados (Configurações › Dados da Empresa)." }); return; }
    const emp = empresas.find((e) => e.id === fechamento.empresaConvenioId);
    if (!emp?.endereco?.xLgr) { setMsg({ tipo: "erro", texto: "Cadastre o endereço completo da empresa (Editar empresa) antes de emitir a NF-e." }); return; }
    setEmitindoNfe(fechamento.id);
    try {
      const titulosFechamento = titulosOverride || titulosEscopo.filter((t) => t.fechamentoConvenioId === fechamento.id);
      // Venda que já tem nota fiscal individual (NFC-e/NF-e emitida na hora ou depois pela
      // Venda Balcão — migration 260) sai da consolidada: só é referenciada no infCpl, nunca
      // tributada de novo. A consolidada cobre só as vendas que ainda não têm nota própria.
      const comNotaIndividual = titulosFechamento.filter((t) => t.notaIndividualId);
      const semNotaIndividual = titulosFechamento.filter((t) => !t.notaIndividualId);
      const refsComNota = comNotaIndividual.slice(0, 20).map((t) => `${t.descricao} em ${dataBr(t.data)} (já com nota fiscal individual)`);
      if (!semNotaIndividual.length) {
        setMsg({ tipo: "sucesso", texto: "Todas as vendas deste fechamento já têm nota fiscal individual — nada a consolidar. Pode dar baixa direto." });
        return;
      }
      const pagamentoIds = semNotaIndividual.map((t) => t.pagamentoId).filter(Boolean);
      const pedidos = await fetchPedidosDePagamentos(pagamentoIds);
      if (!pedidos.length) {
        setMsg({ tipo: "erro", texto: "Não encontrei os pedidos originais desta venda para montar a nota. Emita manualmente pelo módulo Fiscal, usando o CNPJ e o valor deste fechamento." });
        return;
      }
      // Dados adicionais (infCpl): referencia pedido/mesa + data de cada venda incluída, e
      // também as vendas que já têm nota individual (fora da consolidada, só pra rastreio).
      const refsSemNota = semNotaIndividual.slice(0, 20).map((t) => `${t.descricao} em ${dataBr(t.data)}`);
      let infCpl = `Nota consolidada de convênio referente às vendas: ${refsSemNota.join("; ")}.`;
      if (semNotaIndividual.length > 20) infCpl += ` E mais ${semNotaIndividual.length - 20} venda(s) no mesmo fechamento.`;
      if (refsComNota.length) infCpl += ` Vendas deste fechamento não incluídas aqui por já terem nota fiscal individual: ${refsComNota.join("; ")}.`;
      // Composição real da venda (mesmo padrão de dadosNotaContaOperacional): recalcula o
      // subtotal a partir dos itens reais dos pedidos (só os sem nota individual), e a taxa
      // de serviço pela diferença, pra não ficar zerada nem divergir da composição fiscal.
      const subtotalC = pedidos.reduce((s, p) => {
        if (["cancelled", "cancelado", "canceled"].includes(String(p?.status ?? "").toLowerCase())) return s;
        return s + (p?.items || []).reduce((ss, it) => {
          const q = Number(it?.quantity ?? it?.quantidade ?? 0);
          return q > 0 ? ss + Math.round(paraCentavos(it?.price ?? it?.valorUnitario) * q) : ss;
        }, 0);
      }, 0);
      const valorNota = semNotaIndividual.reduce((s, t) => s + t.valor, 0);
      const taxaServico = deCentavos(Math.max(0, paraCentavos(valorNota) - subtotalC));
      const r = await emitirNotaDaVenda({
        supabase, emitente: emitenteFiscal, pedidos, produtos, formas: formasPagamento,
        composicao: { subtotal: deCentavos(subtotalC), taxaServico },
        pagamento: { total: valorNota, troco: 0, detalhes: [{ forma: "Convênio", valor: valorNota }] },
        config: configFiscalVenda, ctxFiscal, modelo: 55, infCpl,
        destinatario: { documento: emp.cnpj, nome: emp.razaoSocial, ie: emp.ie || "", ender: emp.endereco },
      });
      if (r?.documentoId && ["autorizada", "contingencia"].includes(r.estado)) {
        await vincularDocumentoFiscalFechamento(fechamento.id, r.documentoId);
        recarregarTitulosEFechamentos();
        // Sem provedor de boleto configurado neste ambiente, emite só a NF-e — não tenta o
        // boleto nem mostra erro de configuração (parâmetro automático, não precisa de tela própria).
        if (boletoAtivo) {
          setMsg({ tipo: "sucesso", texto: "NF-e consolidada emitida. Emitindo o boleto…" });
          await emitirBoleto({ ...fechamento, documentoFiscalId: r.documentoId }, emp);
        } else {
          setMsg({ tipo: "sucesso", texto: "NF-e consolidada emitida." });
        }
      } else {
        setMsg({ tipo: "erro", texto: r?.detalhe || r?.titulo || "Não foi possível emitir a NF-e." });
      }
    } catch (e) {
      setMsg({ tipo: "erro", texto: e?.message || "Erro ao emitir a NF-e consolidada." });
    }
    setEmitindoNfe(null);
  }
  // Boleto do fechamento (259) — NÃO dá baixa (decisão do usuário): só gera o boleto e
  // guarda o link/linha digitável. A baixa acontece quando o boleto é pago de verdade,
  // manualmente ("Dar baixa") ou sozinha pelo webhook do Cora quando configurado.
  async function emitirBoleto(fechamento, empresa) {
    setEmitindoBoleto(fechamento.id);
    try {
      await emitirBoletoFechamento(fechamento, empresa);
      setMsg({ tipo: "sucesso", texto: "Boleto emitido. Envie o link ao cliente para pagamento." });
    } catch (e) {
      const semCora = /CORA_NAO_CONFIGURADO/.test(e?.message || "");
      setMsg({ tipo: "erro", texto: semCora
        ? "NF-e emitida, mas o boleto ainda não pode ser gerado: o provedor Cora não está configurado neste ambiente."
        : (e?.message || "Erro ao emitir o boleto.") });
    }
    recarregarTitulosEFechamentos();
    setEmitindoBoleto(null);
  }
  function darBaixa(fechamento) {
    setModalBaixa({ fechamento, data: hojeLocal() });
  }
  async function confirmarBaixa() {
    if (!modalBaixa) return;
    try {
      await darBaixaFechamentoConvenio(modalBaixa.fechamento.id, modalBaixa.data);
      recarregarTitulosEFechamentos();
      setMsg({ tipo: "sucesso", texto: `Baixa registrada em ${dataBr(modalBaixa.data)}.` });
      setModalBaixa(null);
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao dar baixa." }); }
  }
  function toggleFechamentoSelecionado(id) {
    setFechamentosSelecionados((cur) => { const n = new Set(cur); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  async function mesclarFechamentos() {
    if (fechamentosSelecionados.size < 2) return;
    const selecionadosObjs = fechamentosEscopo.filter((f) => fechamentosSelecionados.has(f.id));
    const empresaIds = [...new Set(selecionadosObjs.map((f) => f.empresaConvenioId))];
    if (empresaIds.length > 1) { setMsg({ tipo: "erro", texto: "Selecione fechamentos da mesma empresa para mesclar." }); return; }
    if ((await confirmar({ titulo: "Juntar fechamentos", mensagem: `Juntar ${fechamentosSelecionados.size} fechamentos num só? Depois disso, uma única NF-e cobrirá todos os títulos deles.`, confirmar: "Juntar" })) === null) return;
    setMesclando(true);
    try {
      await mesclarFechamentosConvenio(empresaIds[0], Array.from(fechamentosSelecionados));
      setFechamentosSelecionados(new Set());
      setMsg({ tipo: "sucesso", texto: "Fechamentos mesclados. Use \"Emitir NF-e\" para gerar a nota única." });
      recarregarTitulosEFechamentos();
    } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao mesclar fechamentos." }); }
    setMesclando(false);
  }

  return (
    <main className="tema-claro-area mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Financeiro</p>
        <h2 className="page-title text-xl font-semibold text-[var(--pp-text)]">Convênios</h2>
        <p className="text-[12px] text-[var(--pp-text-muted)]">Empresas que pagam depois, em um fechamento único (venda a prazo). Títulos entram automaticamente em "Contas a Receber" ao fechar a conta com a forma Convênio.</p>
      </div>
      {msg && <div className={`mb-4 rounded-xl px-4 py-2.5 text-sm font-medium ${msg.tipo === "erro" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.texto}</div>}

      <div className="mb-4 flex flex-wrap gap-1 border-b border-[var(--pp-border)]">
        {[["empresas", "Empresas"], ["clientes", "Clientes vinculados"], ["titulos", "Títulos e fechamento"], ["relatorio", "Relatório"]].map(([v, l]) => (
          <button key={v} type="button" onClick={() => setAba(v)}
            className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-[13px] font-semibold transition ${aba === v ? "border-[#F38525] text-[#012E46]" : "border-transparent text-[var(--pp-text-muted)] hover:text-[#012E46]"}`}>
            {l}
          </button>
        ))}
      </div>

      {aba === "empresas" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--pp-text)]">Empresas conveniadas · {empresas.length}</h3>
            <PrimeButton onClick={() => { setNovaEmpresa({ ...VAZIO_EMPRESA_CONVENIO, lojaId }); setEmpresaSelecionada(null); }} className="!px-3 !py-2 text-[12px]">
              <span className="text-lg leading-none">+</span> Nova empresa
            </PrimeButton>
          </div>
          <input value={buscaEmpresa} onChange={(e) => setBuscaEmpresa(e.target.value)} placeholder="Buscar por nome ou CNPJ"
            className={CAMPO_INPUT_CLS} />
          {carregando ? <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p> : empresas.length === 0 ? (
            <p className="rounded-2xl border border-[var(--pp-border)] bg-white p-5 text-center text-[12px] text-[var(--pp-text-muted)]">Nenhuma empresa conveniada cadastrada ainda.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {empresas
                .filter((e) => { const termo = buscaEmpresa.trim().toLowerCase(); if (!termo) return true; return `${e.razaoSocial} ${e.cnpj} ${e.cpf}`.toLowerCase().includes(termo); })
                .map((e) => {
                  const resumo = calcResumoConvenio(e);
                  const bloqueadaNaLista = empresaBloqueadaClient(e);
                  return (
                    <button key={e.id} type="button" onClick={() => { setNovaEmpresa(null); setEmpresaSelecionada(e); }}
                      className="block w-full rounded-2xl border border-[var(--pp-border)] bg-white p-3.5 text-left transition hover:border-[#012E46]/30">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{e.razaoSocial}</p>
                        <span className="shrink-0 text-[13px] font-semibold text-[#012E46]">{formatCurrency(resumo.usadoCiclo)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">
                        {clientesConv.filter((c) => c.empresaConvenioId === e.id).length} clientes
                        {e.condicaoVencimento === "prazo_dias" ? ` · vence ${e.prazoDias} dias` : ` · fecha dia ${e.diaFechamento}`}
                      </p>
                      <span className={`mt-1.5 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        e.ativo === false ? "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"
                        : bloqueadaNaLista ? "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]" : "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]"}`}>
                        {e.ativo === false ? "Inativa" : bloqueadaNaLista ? "Bloqueada · título vencido" : "Ativa"}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}

          {(novaEmpresa || empresaSelecionada) && (
            <PrimeModal titulo={novaEmpresa ? "Nova empresa conveniada" : empresaSelecionada.razaoSocial}
              subtitulo={novaEmpresa ? "Cadastro de convênio" : "Editar convênio"}
              maxWidth="max-w-3xl"
              onFechar={() => { setNovaEmpresa(null); setEmpresaSelecionada(null); }}>
              <EmpresaConvenioDetalhe empresa={novaEmpresa || empresaSelecionada}
                resumo={novaEmpresa ? undefined : calcResumoConvenio(empresaSelecionada)}
                onSalvar={async (dados) => { const ok = await salvarEmpresa(dados); if (ok) { setNovaEmpresa(null); setEmpresaSelecionada(null); } }}
                onInativar={novaEmpresa ? () => setNovaEmpresa(null) : inativarEmpresa}
                salvando={salvando} />
            </PrimeModal>
          )}
        </div>
      )}

      {aba === "clientes" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--pp-text)]">Clientes vinculados</h3>
              <PrimeButton onClick={() => { setClienteSelecionado(null); setVincularClienteAberto(true); }} disabled={!empresaSelecionada} className="!px-3 !py-2 text-[12px]">
                <span className="text-lg leading-none">+</span> Vincular cliente
              </PrimeButton>
            </div>
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className={CAMPO_LABEL_CLS}>Empresa conveniada</label>
                <select value={empresaSelecionada?.id || ""} onChange={(e) => { setEmpresaSelecionada(empresas.find((x) => x.id === Number(e.target.value)) || null); setClienteSelecionado(null); }}
                  className={CAMPO_SELECT_CLS}>
                  <option value="">Selecione…</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial} · {clientesConv.filter((c) => c.empresaConvenioId === e.id).length} clientes</option>)}
                </select>
              </div>
              <div>
                <label className={CAMPO_LABEL_CLS}>Buscar cliente</label>
                <input value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} placeholder="Nome, CPF ou matrícula"
                  className={CAMPO_INPUT_CLS} />
              </div>
              <div>
                <label className={CAMPO_LABEL_CLS}>Situação</label>
                <select value={filtroSituacaoCliente} onChange={(e) => setFiltroSituacaoCliente(e.target.value)}
                  className={CAMPO_SELECT_CLS}>
                  <option value="todos">Todos</option>
                  <option value="ativo">Ativo</option>
                  <option value="perto_limite">Perto do limite</option>
                  <option value="bloqueado">Bloqueado</option>
                </select>
              </div>
            </div>

            {!empresaSelecionada ? (
              <p className="rounded-2xl border border-dashed border-[var(--pp-border)] p-6 text-center text-[13px] text-[var(--pp-text-muted)]">Selecione uma empresa para ver os clientes vinculados.</p>
            ) : (() => {
              const termo = buscaCliente.trim().toLowerCase();
              const linhas = clientesDaEmpresa
                .map((c) => ({ c, resumoCli: calcResumoCliente(c, empresaSelecionada), situacao: situacaoCliente(c, calcResumoCliente(c, empresaSelecionada)) }))
                .filter(({ c }) => !termo || `${c.nome} ${c.documento} ${c.matriculaConvenio}`.toLowerCase().includes(termo))
                .filter(({ situacao }) => filtroSituacaoCliente === "todos" || situacao === filtroSituacaoCliente);
              if (clientesDaEmpresa.length === 0) return <p className="rounded-2xl border border-dashed border-[var(--pp-border)] p-6 text-center text-[13px] text-[var(--pp-text-muted)]">Nenhum cliente vinculado a {empresaSelecionada.razaoSocial} ainda.</p>;
              if (linhas.length === 0) return <p className="rounded-2xl border border-dashed border-[var(--pp-border)] p-6 text-center text-[13px] text-[var(--pp-text-muted)]">Nenhum cliente encontrado com esse filtro.</p>;
              const SITUACAO_BADGE = {
                ativo: "border-[#5E8C31]/30 bg-[#5E8C31]/10 text-[#3F6420]",
                perto_limite: "border-[#F38525]/40 bg-[#F38525]/10 text-[var(--pp-laranja)]",
                bloqueado: "border-[#C81E4A]/30 bg-[#C81E4A]/10 text-[#A0173B]",
              };
              const SITUACAO_LABEL = { ativo: "Ativo", perto_limite: "Perto do limite", bloqueado: "Bloqueado" };
              return (
                <>
                {/* Celular: cartões (a tabela de 6 colunas não cabe confortavelmente numa tela pequena) */}
                <div className="space-y-2 sm:hidden">
                  {linhas.map(({ c, resumoCli, situacao }) => {
                    const pct = resumoCli.limite ? Math.min(100, (resumoCli.usadoCiclo / resumoCli.limite) * 100) : 0;
                    const corBarra = situacao === "bloqueado" || resumoCli.usadoCiclo === 0 ? "bg-[var(--pp-border)]" : pct >= 90 ? "bg-red-600" : pct >= 70 ? "bg-[#F38525]" : "bg-[#012E46]";
                    return (
                      <button key={c.id} type="button" onClick={() => { setClienteSelecionado(c); setVincularClienteAberto(true); }}
                        className={`block w-full rounded-2xl border p-3.5 text-left transition ${clienteSelecionado?.id === c.id ? "border-[#F38525] bg-[#F38525]/[0.07]" : "border-[var(--pp-border)] bg-white"}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{c.nome}</p>
                            <p className="text-[11px] text-[var(--pp-text-muted)]">{c.documento ? `CPF ${c.documento.replace(/^(\d{3})\d{3}(\d{3})\d{2}$/, "***.$2-**")}` : "sem CPF"}{c.matriculaConvenio ? ` · ${c.matriculaConvenio}` : ""}</p>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SITUACAO_BADGE[situacao]}`}>
                            {situacao === "bloqueado" && c.motivoBloqueioConvenio ? `Bloqueado · ${c.motivoBloqueioConvenio}` : SITUACAO_LABEL[situacao]}
                          </span>
                        </div>
                        <p className="mt-2 text-[12px] text-[var(--pp-text)]">{formatCurrency(resumoCli.usadoCiclo)} de {resumoCli.limite != null ? formatCurrency(resumoCli.limite) : "sem limite"} · {resumoCli.compras} compra{resumoCli.compras === 1 ? "" : "s"}</p>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--pp-bg)]"><div className={`h-full rounded-full ${corBarra}`} style={{ width: `${pct}%` }} /></div>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setFiltroCliente(String(c.id)); setAba("titulos"); }} className="mt-2 text-[12px] font-semibold text-[#012E46] underline hover:no-underline">ver títulos</button>
                      </button>
                    );
                  })}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[720px] text-left text-[13px]">
                    <thead><tr className="text-[11px] uppercase tracking-widest text-[var(--pp-text-muted)]">
                      <th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Matrícula</th><th className="px-3 py-2">Limite / usado no ciclo</th><th className="px-3 py-2">Compras</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2"></th>
                    </tr></thead>
                    <tbody className="divide-y divide-[var(--pp-border)]">
                      {linhas.map(({ c, resumoCli, situacao }) => {
                        const pct = resumoCli.limite ? Math.min(100, (resumoCli.usadoCiclo / resumoCli.limite) * 100) : 0;
                        const corBarra = situacao === "bloqueado" || resumoCli.usadoCiclo === 0 ? "bg-[var(--pp-border)]" : pct >= 90 ? "bg-red-600" : pct >= 70 ? "bg-[#F38525]" : "bg-[#012E46]";
                        return (
                          <tr key={c.id} onClick={() => { setClienteSelecionado(c); setVincularClienteAberto(true); }}
                            className={`cursor-pointer transition ${clienteSelecionado?.id === c.id ? "bg-[#F38525]/[0.08]" : "hover:bg-[var(--pp-bg)]"}`}>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-[var(--pp-text)]">{c.nome}</p>
                              <p className="text-[11px] text-[var(--pp-text-muted)]">{c.documento ? `CPF ${c.documento.replace(/^(\d{3})\d{3}(\d{3})\d{2}$/, "***.$2-**")}` : "sem CPF"}</p>
                            </td>
                            <td className="px-3 py-2.5 text-[var(--pp-text)]">{c.matriculaConvenio || "—"}</td>
                            <td className="px-3 py-2.5">
                              <p className="text-[var(--pp-text)]">{formatCurrency(resumoCli.usadoCiclo)} de {resumoCli.limite != null ? formatCurrency(resumoCli.limite) : "sem limite"}</p>
                              <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-[var(--pp-bg)]"><div className={`h-full rounded-full ${corBarra}`} style={{ width: `${pct}%` }} /></div>
                            </td>
                            <td className="px-3 py-2.5 text-[var(--pp-text)]">{resumoCli.compras}</td>
                            <td className="px-3 py-2.5">
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${SITUACAO_BADGE[situacao]}`}>
                                {situacao === "bloqueado" && c.motivoBloqueioConvenio ? `Bloqueado · ${c.motivoBloqueioConvenio}` : SITUACAO_LABEL[situacao]}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button type="button" onClick={(e) => { e.stopPropagation(); setFiltroCliente(String(c.id)); setAba("titulos"); }} className="text-[12px] font-semibold text-[#012E46] underline hover:no-underline">ver títulos</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              );
            })()}
            <p className="mt-4 text-[11px] text-[var(--pp-text-muted)]">O limite é renovado no dia de fechamento da empresa. Cliente bloqueado não compra no convênio, mas o histórico e os títulos continuam visíveis.</p>
          </div>

          {vincularClienteAberto && empresaSelecionada && (
            <PrimeModal titulo={clienteSelecionado ? clienteSelecionado.nome : "Vincular cliente"}
              subtitulo={empresaSelecionada.razaoSocial}
              onFechar={() => setVincularClienteAberto(false)}>
              <ClienteConvenioDetalhe empresa={empresaSelecionada} clienteEditando={clienteSelecionado}
                onSalvo={(cli) => { setMsg({ tipo: "sucesso", texto: "Vínculo salvo." }); setClientesConv((cs) => [...cs.filter((x) => x.id !== cli.id), cli]); setClienteSelecionado(cli); setVincularClienteAberto(false); }}
                onBloquear={async (cli) => {
                  const bloquear = !cli.bloqueadoConvenio;
                  const motivo = bloquear ? await confirmar({ titulo: "Bloquear cliente no convênio", mensagem: `Bloquear ${cli.nome} para novas compras no convênio?`, confirmar: "Bloquear", campo: { rotulo: "Motivo do bloqueio (opcional)" } }) : null;
                  if (bloquear && motivo === null) return;
                  setBloqueandoCliente(true);
                  try {
                    const atualizado = await bloquearClienteConvenio(cli.id, bloquear, motivo);
                    setClientesConv((cs) => [...cs.filter((x) => x.id !== atualizado.id), atualizado]);
                    setClienteSelecionado(atualizado);
                    setMsg({ tipo: "sucesso", texto: bloquear ? "Cliente bloqueado no convênio." : "Cliente desbloqueado." });
                  } catch (e) { setMsg({ tipo: "erro", texto: e?.message || "Erro ao atualizar bloqueio." }); }
                  setBloqueandoCliente(false);
                }}
                bloqueando={bloqueandoCliente} />
            </PrimeModal>
          )}
        </div>
      )}

      {aba === "relatorio" && (() => {
        const titulosFiltrados = relatorioTitulosBase;
        const tituloEstaAberto = (t) => t.status === "pendente" && !t.fechamentoConvenioId;
        const loteDoTitulo = (t) => (t.fechamentoConvenioId ? todosFechamentos.find((f) => f.id === t.fechamentoConvenioId) || null : null);
        const titulosSelecionadosObjs = titulosFiltrados.filter((t) => relatorioTitulosSelecionados.has(t.id));
        const totalSelecionado = titulosSelecionadosObjs.reduce((s, t) => s + t.valor, 0);
        const totalAbertoSel = titulosSelecionadosObjs.filter(tituloEstaAberto).reduce((s, t) => s + t.valor, 0);
        const totalFechadoSel = totalSelecionado - totalAbertoSel;
        const previaNomeDe = (t) => (relatorioSelecionarPor === "cliente" ? nomeCliente(t.clienteId) : empresaNomeDe(t.empresaConvenioId));
        const previaGrupos = Object.values(
          titulosSelecionadosObjs.reduce((acc, t) => {
            const k = relatorioSelecionarPor === "cliente" ? (t.clienteId ?? "sem-cliente") : t.empresaConvenioId;
            if (!acc[k]) acc[k] = { chave: k, nome: previaNomeDe(t), vendas: 0, subtotal: 0 };
            acc[k].vendas += 1; acc[k].subtotal += t.valor;
            return acc;
          }, {})
        ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        const mesAtualLabel = mesAtualNome.replace(/^./, (c) => c.toUpperCase());
        const statusBadge = (t) => {
          if (tituloEstaAberto(t)) return <span className="inline-flex rounded-full bg-[#F38525]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--pp-laranja)]">Em aberto</span>;
          const f = loteDoTitulo(t);
          const rotulo = f?.status === "cancelado" ? "Cancelado" : f?.status === "pago" ? "Pago" : "Faturado";
          const cor = f?.status === "cancelado" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700";
          return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${cor}`}>{rotulo}</span>;
        };
        const loteLabel = (t) => { const f = loteDoTitulo(t); return f ? `Lote ${numeroLote(f)}` : "—"; };

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
              <h3 className="page-title mb-4 text-lg font-semibold uppercase tracking-tight text-[var(--pp-text)]">Gerar relatório</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <CampoPeriodo className="contents" ini={relatorioIni} fim={relatorioFim} onIniChange={setRelatorioIni} onFimChange={setRelatorioFim} />
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Status</label>
                  <div className="flex rounded-2xl border border-[var(--pp-border)] p-1">
                    {[["todos", "Todos"], ["aberto", "Em aberto"], ["fechado", "Fechados (NF-e)"]].map(([v, l]) => (
                      <button key={v} type="button" onClick={() => setRelatorioStatusFiltro(v)}
                        className={`flex-1 rounded-xl px-2 py-2 text-[12px] font-semibold transition ${relatorioStatusFiltro === v ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}>{l}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Selecionar por</label>
                  <div className="flex rounded-2xl border border-[var(--pp-border)] p-1">
                    <button type="button" onClick={() => setRelatorioSelecionarPor("empresa")} className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${relatorioSelecionarPor === "empresa" ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}>Empresa</button>
                    <button type="button" onClick={() => setRelatorioSelecionarPor("cliente")} className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${relatorioSelecionarPor === "cliente" ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}>Cliente</button>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px]">
                <span className="font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Atalhos</span>
                <button type="button" onClick={() => { const d = new Date(); setRelatorioIni(new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)); setRelatorioFim(new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)); }}
                  className="font-semibold text-[#012E46] underline hover:no-underline">{mesAtualLabel}</button>
                <button type="button" onClick={() => { const d = new Date(); setRelatorioIni(new Date(d.getFullYear(), d.getMonth() - 2, 1).toISOString().slice(0, 10)); setRelatorioFim(new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)); }}
                  className="font-semibold text-[#012E46] underline hover:no-underline">Últimos 3 meses</button>
              </div>
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Empresa conveniada</label>
                <select value={relatorioEmpresaId} onChange={(e) => setRelatorioEmpresaId(e.target.value)}
                  className="w-full max-w-sm rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/60">
                  <option value="">Todas as empresas</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial}</option>)}
                </select>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
              <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--pp-text)]">Títulos encontrados · {titulosFiltrados.length}</h3>
                  <div className="flex items-center gap-3 text-[12px] font-semibold text-[#012E46]">
                    <button type="button" onClick={() => setRelatorioTitulosSelecionados(new Set(titulosFiltrados.map((t) => t.id)))} className="underline hover:no-underline">Marcar todos</button>
                    <button type="button" onClick={() => setRelatorioTitulosSelecionados(new Set())} className="underline hover:no-underline">Desmarcar todos</button>
                  </div>
                </div>
                <p className="mb-3 text-[11px] text-[var(--pp-text-muted)]">Só os marcados entram no relatório.</p>
                {titulosFiltrados.length === 0 ? (
                  <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum título encontrado para esse filtro.</p>
                ) : (
                  <>
                    <div className="space-y-2 sm:hidden">
                      {titulosFiltrados.map((t) => (
                        <label key={t.id} className="flex items-start gap-2.5 rounded-xl border border-[var(--pp-border)] p-3">
                          <input type="checkbox" checked={relatorioTitulosSelecionados.has(t.id)} onChange={() => toggleRelatorioTitulo(t.id)} className="mt-0.5 h-4 w-4 accent-[#012E46]" />
                          <span className="flex-1 text-[13px]">
                            <span className="block font-semibold text-[var(--pp-text)]">V#{t.pagamentoId ?? "—"} · {nomeCliente(t.clienteId)}</span>
                            <span className="block text-[11px] text-[var(--pp-text-muted)]">{empresaNomeDe(t.empresaConvenioId)} · {dataBr(t.data)} · {loteLabel(t)}</span>
                            <span className="mt-1 flex items-center justify-between gap-2">
                              {statusBadge(t)}
                              <span className="font-semibold text-[var(--pp-text)]">{formatCurrency(t.valor)}</span>
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[680px] text-left text-[13px]">
                        <thead><tr className="border-b border-[var(--pp-border)] text-[11px] uppercase tracking-widest text-[var(--pp-text-muted)]">
                          <th className="w-8 px-2 py-2"></th><th className="px-2 py-2">Venda</th><th className="px-2 py-2">Data</th><th className="px-2 py-2">Cliente</th><th className="px-2 py-2">Empresa</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Lote / NF-e</th><th className="px-2 py-2 text-right">Valor</th>
                        </tr></thead>
                        <tbody className="divide-y divide-[var(--pp-border)]">
                          {titulosFiltrados.map((t) => (
                            <tr key={t.id}>
                              <td className="px-2 py-2"><input type="checkbox" checked={relatorioTitulosSelecionados.has(t.id)} onChange={() => toggleRelatorioTitulo(t.id)} className="h-4 w-4 accent-[#012E46]" /></td>
                              <td className="px-2 py-2 font-semibold text-[var(--pp-text)]">V#{t.pagamentoId ?? "—"}</td>
                              <td className="px-2 py-2 text-[var(--pp-text-muted)]">{dataBr(t.data)}</td>
                              <td className="px-2 py-2">{nomeCliente(t.clienteId)}</td>
                              <td className="px-2 py-2 text-[var(--pp-text-muted)]">{empresaNomeDe(t.empresaConvenioId)}</td>
                              <td className="px-2 py-2">{statusBadge(t)}</td>
                              <td className="px-2 py-2 text-[var(--pp-text-muted)]">{loteLabel(t)}</td>
                              <td className="px-2 py-2 text-right font-semibold text-[var(--pp-text)]">{formatCurrency(t.valor)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl bg-[#012E46] p-4 text-white">
                  <p className="text-[11px] uppercase tracking-widest text-white/70">No relatório · {titulosSelecionadosObjs.length} de {titulosFiltrados.length} títulos</p>
                  <p className="mt-1 text-[26px] font-semibold">{formatCurrency(totalSelecionado)}</p>
                  <p className="mt-1 text-[11px] text-white/80">Em aberto: {formatCurrency(totalAbertoSel)} · Faturado: {formatCurrency(totalFechadoSel)}</p>
                </div>

                <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Prévia · subtotal por {relatorioSelecionarPor === "cliente" ? "cliente" : "empresa"}</p>
                  {previaGrupos.length === 0 ? (
                    <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhum título marcado.</p>
                  ) : (
                    <ul className="space-y-1.5 text-[13px]">
                      {previaGrupos.map((g) => (
                        <li key={g.chave} className="flex items-center justify-between gap-2">
                          <span className="text-[var(--pp-text)]">{g.nome} <span className="text-[11px] text-[var(--pp-text-muted)]">· {g.vendas} venda{g.vendas === 1 ? "" : "s"}</span></span>
                          <span className="font-semibold text-[#012E46]">{formatCurrency(g.subtotal)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Opções do relatório</p>
                  <div className="space-y-2 text-[13px] text-[var(--pp-text)]">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={relatorioOpcoes.subtotalPorCliente} onChange={(e) => setRelatorioOpcoes((o) => ({ ...o, subtotalPorCliente: e.target.checked }))} className="h-4 w-4 accent-[#012E46]" /> Subtotal por cliente dentro da empresa</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={relatorioOpcoes.mostrarProdutos} onChange={(e) => setRelatorioOpcoes((o) => ({ ...o, mostrarProdutos: e.target.checked }))} className="h-4 w-4 accent-[#012E46]" /> Mostrar os produtos de cada venda</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={relatorioOpcoes.esconderCpf} onChange={(e) => setRelatorioOpcoes((o) => ({ ...o, esconderCpf: e.target.checked }))} className="h-4 w-4 accent-[#012E46]" /> Esconder parte do CPF</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={relatorioOpcoes.espacoAssinatura} onChange={(e) => setRelatorioOpcoes((o) => ({ ...o, espacoAssinatura: e.target.checked }))} className="h-4 w-4 accent-[#012E46]" /> Espaço para assinatura de aceite</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={relatorioOpcoes.umaPaginaPorCliente} onChange={(e) => setRelatorioOpcoes((o) => ({ ...o, umaPaginaPorCliente: e.target.checked }))} className="h-4 w-4 accent-[#012E46]" /> Uma página por cliente (para o RH)</label>
                  </div>
                  <div className="mt-3">
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Formato</label>
                    <select disabled value="pdf" className="w-full cursor-not-allowed rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-2.5 text-sm text-[var(--pp-text-muted)] outline-none">
                      <option value="pdf">PDF (A4)</option>
                    </select>
                  </div>
                </div>

                <PrimeButton className="!w-full !py-3 !text-[14px]" disabled={titulosSelecionadosObjs.length === 0 || gerandoRelatorio}
                  onClick={() => gerarRelatorioConvenio(titulosSelecionadosObjs, relatorioOpcoes)}>
                  {gerandoRelatorio ? "Gerando…" : "Gerar relatório"}
                </PrimeButton>
                <div className="grid grid-cols-2 gap-2">
                  <PrimeButton variante="ghost" disabled={titulosSelecionadosObjs.length === 0} onClick={() => enviarRelatorioPorEmail(titulosSelecionadosObjs)}>Enviar por e-mail</PrimeButton>
                  <PrimeButton variante="ghost" disabled={relatorioSalvandoFiltro} onClick={salvarFiltroRelatorioConvenio}>{relatorioSalvandoFiltro ? "Salvando…" : "Salvar filtro"}</PrimeButton>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {aba === "titulos" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4"><p className="text-[11px] text-[var(--pp-text-muted)]">Em aberto no período (a fechar)</p><p className="text-[20px] font-semibold text-[#012E46]">{formatCurrency(totalAbertoPeriodo)}</p></div>
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4"><p className="text-[11px] text-[var(--pp-text-muted)]">Faturado a receber (NF-e emitida)</p><p className="text-[20px] font-semibold text-[#012E46]">{formatCurrency(totalFaturadoNfe)}</p></div>
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4"><p className="text-[11px] text-[var(--pp-text-muted)]">Vencido</p><p className={`text-[20px] font-semibold ${totalVencidoTab > 0 ? "text-red-700" : "text-emerald-700"}`}>{formatCurrency(totalVencidoTab)}</p></div>
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4"><p className="text-[11px] text-[var(--pp-text-muted)]">Recebido em {mesAtualNome}</p><p className="text-[20px] font-semibold text-emerald-700">{formatCurrency(totalRecebidoMes)}</p></div>
          </div>

          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CampoPeriodo className="contents" ini={ini} fim={fim} onIniChange={setIni} onFimChange={setFim} />
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Empresa</label>
                <select value={filtroEmpresaTitulos} onChange={(e) => { setFiltroEmpresaTitulos(e.target.value); setGruposSelecionados(new Set()); }}
                  className="w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/60">
                  <option value="">Todas</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Ver por</label>
                <div className="flex rounded-2xl border border-[var(--pp-border)] p-1">
                  <button type="button" onClick={() => { setVerPorTitulos("empresa"); setGruposSelecionados(new Set()); setFiltroCliente(""); }}
                    className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${verPorTitulos === "empresa" ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}>Empresa</button>
                  <button type="button" onClick={() => { setVerPorTitulos("cliente"); setGruposSelecionados(new Set()); }}
                    className={`flex-1 rounded-xl px-3 py-2 text-[13px] font-semibold transition ${verPorTitulos === "cliente" ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}>Cliente</button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
            <h3 className="page-title mb-3 text-lg font-semibold uppercase tracking-tight text-[var(--pp-text)]">Títulos em aberto</h3>
            {filtroCliente && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#F38525]/10 px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">
                Filtrado por {nomeCliente(Number(filtroCliente))}
                <button type="button" onClick={() => setFiltroCliente("")} className="underline hover:no-underline">limpar</button>
              </div>
            )}
            {gruposTitulosAbertos.length === 0 ? (
              <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum título em aberto no período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead><tr className="text-[11px] uppercase tracking-widest text-[var(--pp-text-muted)]">
                    <th className="w-10 px-2 py-2"></th>
                    <th className="px-2 py-2">{verPorTitulos === "cliente" ? "Cliente" : "Empresa"}</th>
                    <th className="px-2 py-2">Vendas</th>
                    <th className="px-2 py-2">Período</th>
                    <th className="px-2 py-2 text-right">Valor</th>
                  </tr></thead>
                  <tbody>
                    {gruposTitulosAbertos.map((g) => {
                      const aberto = gruposTituloAbertos.has(g.chave);
                      return (
                        <React.Fragment key={g.chave}>
                          <tr className="border-t border-[var(--pp-border)]">
                            <td className="px-2 py-2">
                              <button type="button" onClick={() => toggleGrupoTituloAberto(g.chave)} aria-expanded={aberto}
                                className="flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--pp-border)] text-[13px] font-semibold leading-none text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">
                                {aberto ? "−" : "+"}
                              </button>
                            </td>
                            <td className="px-2 py-2 font-semibold text-[var(--pp-text)]">
                              <label className="flex items-center gap-2">
                                <input type="checkbox" checked={gruposSelecionados.has(g.chave)} onChange={() => toggleGrupoSelecionado(g.chave)} className="h-4 w-4 accent-[#012E46]" />
                                {g.nome}
                              </label>
                            </td>
                            <td className="px-2 py-2 text-[var(--pp-text)]">{g.vendas}</td>
                            <td className="px-2 py-2 text-[var(--pp-text-muted)]">{dataBr(g.periodoInicio)} a {dataBr(g.periodoFim)}</td>
                            <td className="px-2 py-2 text-right font-semibold text-[#012E46]">{formatCurrency(g.valor)}</td>
                          </tr>
                          {aberto && (
                            <tr><td colSpan={5} className="bg-[rgba(1,46,70,0.03)] p-0">
                              <div className="divide-y divide-[var(--pp-border)]">
                                {g.titulos.map((t) => (
                                  <div key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[12px]">
                                    <span className="w-16 shrink-0 text-[var(--pp-text-muted)]">{refVenda(t)}</span>
                                    <span className="w-16 shrink-0 text-[var(--pp-text-muted)]">{dataBr(t.data)}</span>
                                    <span className="min-w-0 flex-1 truncate text-[var(--pp-text)]">{verPorTitulos === "empresa" ? nomeCliente(t.clienteId) : refCupom(t)}</span>
                                    <span className="font-semibold text-[#012E46]">{formatCurrency(t.valor)}</span>
                                    <button type="button" onClick={() => verVenda(t)} className="rounded-lg border border-[var(--pp-border)] px-2 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Ver venda</button>
                                    <button type="button" onClick={() => reimprimirSegundaVia(t)} className="rounded-lg border border-[var(--pp-border)] px-2 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">2ª via{t.numeroCupomFiscal ? "" : " (sem cupom)"}</button>
                                  </div>
                                ))}
                              </div>
                            </td></tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-4">
              <span className="text-[12px] font-semibold text-[var(--pp-text-muted)]">
                {gruposSelecionados.size} {verPorTitulos === "cliente" ? "cliente(s)" : "empresa(s)"} selecionado(s) · {formatCurrency(totalSelecionadoTitulos)}
              </span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={imprimirRelatorioPeriodo} disabled={gruposTitulosAbertos.length === 0}
                  className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-40 hover:bg-[rgba(1,46,70,0.06)]">
                  Imprimir relatório do período
                </button>
                <PrimeButton onClick={fecharLoteEEmitir} disabled={gruposSelecionados.size === 0 || fechandoLote}>
                  {fechandoLote ? "Fechando…" : "Fechar lote e emitir NF-e"}
                </PrimeButton>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="page-title text-lg font-semibold uppercase tracking-tight text-[var(--pp-text)]">Lotes faturados (NF-e)</h3>
                <p className="text-[12px] text-[var(--pp-text-muted)]">Clique no + para ver as vendas de cada lote.</p>
              </div>
              {fechamentosSelecionados.size > 0 && (
                <button onClick={mesclarFechamentos} disabled={fechamentosSelecionados.size < 2 || mesclando}
                  className="rounded-xl border border-[#012E46] bg-[#012E46] px-4 py-2 text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:border-[#CBD5DA] disabled:bg-[#E8EDF0] disabled:text-[#8798A1]">
                  {mesclando ? "Mesclando…" : `Mesclar em 1 fechamento (${fechamentosSelecionados.size})`}
                </button>
              )}
            </div>
            <div className="space-y-2">
              {fechamentosEscopo.length === 0 ? (
                <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum lote faturado ainda.</p>
              ) : [...fechamentosEscopo].sort((a, b) => b.id - a.id).map((f) => {
                const boletoVencido = f.boletoStatus !== "pago" && f.vencimento && f.vencimento < hoje;
                const mesclavel = f.status === "faturado" && !f.documentoFiscalId && f.boletoStatus === "nao_emitido";
                const titulosDoFechamento = titulosEscopo.filter((t) => t.fechamentoConvenioId === f.id);
                const aberto = fechamentosAbertos.has(f.id);
                return (
                <div key={f.id} className={`overflow-hidden rounded-2xl border bg-white ${fechamentosSelecionados.has(f.id) ? "border-[#012E46]" : "border-[var(--pp-border)]"}`}>
                  <div className="p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--pp-text)]">
                        {mesclavel && (
                          <input type="checkbox" checked={fechamentosSelecionados.has(f.id)} onChange={() => toggleFechamentoSelecionado(f.id)}
                            aria-label={`Selecionar lote ${numeroLote(f)} para mesclar`} className="h-4 w-4 accent-[#012E46]" />
                        )}
                        <button type="button" onClick={() => toggleFechamentoAberto(f.id)} aria-expanded={aberto}
                          aria-label={`${aberto ? "Fechar" : "Abrir"} a lista de vendas do lote ${numeroLote(f)}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--pp-border)] text-[13px] font-semibold leading-none text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">
                          {aberto ? "−" : "+"}
                        </button>
                        <div>
                          <p className="font-semibold">Lote {numeroLote(f)}</p>
                          {!empresaFiltroIdNum && <p className="text-[11px] text-[var(--pp-text-muted)]">{empresaNomeDe(f.empresaConvenioId)}</p>}
                        </div>
                        <span className="text-[var(--pp-text-muted)]">{dataBr(f.periodoInicio)} a {dataBr(f.periodoFim)} · {titulosDoFechamento.length} venda{titulosDoFechamento.length === 1 ? "" : "s"}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${f.status === "pago" ? "bg-emerald-50 text-emerald-700" : f.status === "cancelado" ? "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]" : boletoVencido ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                          {f.status === "pago" ? `Pago em ${dataBr(f.pagoEm?.slice(0, 10))}` : f.status === "cancelado" ? "Cancelado" : boletoVencido ? `Vencido há ${Math.floor((new Date(hoje) - new Date(f.vencimento)) / 86400000)} dias` : "A receber"}
                        </span>
                        {f.documentoFiscalId && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">NF-e emitida</span>}
                      </div>
                      <span className="text-[16px] font-semibold text-[#012E46]">{formatCurrency(f.valorTotal)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {f.status === "faturado" && !f.documentoFiscalId && (
                        <button onClick={() => emitirNfeFechamento(f)} disabled={emitindoNfe === f.id}
                          className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)] disabled:opacity-50">
                          {emitindoNfe === f.id ? "Emitindo…" : boletoAtivo ? "Emitir NF-e + boleto" : "Emitir NF-e"}
                        </button>
                      )}
                      {boletoAtivo && f.status === "faturado" && f.documentoFiscalId && f.boletoStatus === "nao_emitido" && (
                        <button onClick={() => emitirBoleto(f, empresas.find((e) => e.id === f.empresaConvenioId))} disabled={emitindoBoleto === f.id}
                          className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)] disabled:opacity-50">
                          {emitindoBoleto === f.id ? "Emitindo…" : "Boleto"}
                        </button>
                      )}
                      {f.boletoUrl && (
                        <a href={f.boletoUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Ver boleto</a>
                      )}
                      {f.status === "faturado" && <button onClick={() => darBaixa(f)} className="rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Baixar pgto</button>}
                    </div>
                  </div>
                  {aberto && (
                    <div className="border-t border-[var(--pp-border)] bg-[rgba(1,46,70,0.03)] p-3">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Vendas deste lote</p>
                      {titulosDoFechamento.length === 0 ? (
                        <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma venda encontrada (fora do filtro de período/empresa atual).</p>
                      ) : (
                        <div className="space-y-1.5">
                          {[...titulosDoFechamento].sort((a, b) => (a.data || "").localeCompare(b.data || "")).map((t) => (
                            <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-sm">
                              <span className="min-w-0 flex-1 truncate text-[var(--pp-text)]">{refVenda(t)} <span className="text-[11px] text-[var(--pp-text-muted)]">· {dataBr(t.data)} · {nomeCliente(t.clienteId)}</span></span>
                              <span className="font-semibold text-[#012E46]">{formatCurrency(t.valor)}</span>
                              <button type="button" onClick={() => verVenda(t)} className="rounded-lg border border-[var(--pp-border)] px-2 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Ver venda</button>
                            </div>
                          ))}
                          <div className="flex items-center justify-between rounded-xl border border-[#012E46] bg-[rgba(1,46,70,0.06)] px-3 py-2 text-[13px] font-semibold text-[#012E46]">
                            <span>Total do lote · {titulosDoFechamento.length} venda{titulosDoFechamento.length === 1 ? "" : "s"}</span>
                            <span>{formatCurrency(f.valorTotal)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );})}
            </div>
            <p className="mt-4 text-[11px] text-[var(--pp-text-muted)]">Cancelar a NF-e devolve as vendas do lote para "em aberto". Baixar pagamento registra o recebimento no financeiro e desbloqueia a empresa.</p>
          </div>
        </div>
      )}

      {modalBaixa && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4" onClick={() => setModalBaixa(null)}>
          <div onClick={(e) => e.stopPropagation()} className="tema-claro-area w-full max-w-sm rounded-[1.75rem] border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-[var(--pp-text)]">Dar baixa no fechamento</h3>
            <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">Confirma que a empresa pagou {formatCurrency(modalBaixa.fechamento.valorTotal)} (período {dataBr(modalBaixa.fechamento.periodoInicio)} a {dataBr(modalBaixa.fechamento.periodoFim)}). Todos os títulos vinculados sobem como pagos na conta do cliente, na data abaixo.</p>
            <label className="mt-4 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Data da baixa *</label>
            <input type="date" value={modalBaixa.data} onChange={(e) => setModalBaixa((c) => ({ ...c, data: e.target.value }))}
              max={hojeLocal()}
              className="mt-1 w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/60" />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setModalBaixa(null)} className="rounded-xl border border-[#DDE4E8] bg-white px-5 py-2.5 text-sm font-semibold text-[#012E46]">Cancelar</button>
              <button onClick={confirmarBaixa} disabled={!modalBaixa.data} className="rounded-xl border border-emerald-600 bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Confirmar baixa</button>
            </div>
          </div>
        </div>
      )}
      {vendaDetalhe && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4" onClick={() => setVendaDetalhe(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[var(--pp-text)]">Venda · {dataBr(vendaDetalhe.titulo?.data)}</h3>
              <button onClick={() => setVendaDetalhe(null)} className="rounded-full p-1 text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">✕</button>
            </div>
            {vendaDetalhe.carregando ? (
              <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
            ) : vendaDetalhe.erro ? (
              <p className="text-sm text-red-700">{vendaDetalhe.erro}</p>
            ) : !vendaDetalhe.pedidos.length ? (
              <p className="text-sm text-[var(--pp-text-muted)]">Não encontrei os itens originais desta venda (pedido removido/arquivado).</p>
            ) : (
              <div className="space-y-3">
                {vendaDetalhe.pedidos.map((p) => (
                  <div key={p.id} className="rounded-xl border border-[var(--pp-border)] p-3">
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--pp-text-muted)]">{rotuloMesa(p.table) || rotuloNumeroPedidoDia(p)}</p>
                    <div className="space-y-1">
                      {(p.items || []).map((it, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--pp-text)]">{it.quantity}× {it.name}</span>
                          <span className="font-semibold text-[#012E46]">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-[var(--pp-border)] pt-3">
              <span className="text-[13px] font-semibold text-[var(--pp-text)]">Total da venda</span>
              <span className="text-[16px] font-semibold text-[#012E46]">{formatCurrency(vendaDetalhe.titulo?.valor || 0)}</span>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

// ── Command Palette (Ctrl/Cmd + K) — navegação rápida do admin ──
// Aditivo: só navega pelas seções existentes (setAdminSection) e Sair.
function CommandPalette({ open, onClose, sections = [], onNavigate, onSair, pedidos = [], onAbrirPedido }) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const base = [...sections, ...(onSair ? [{ id: "__sair", label: "Sair do sistema", grupo: "Ações", sair: true }] : [])];
  const query = q.trim();
  // Pedidos: acha por número, tipo, pagamento, cliente, telefone, item… (lib/buscaPedido) — até 6, os mais recentes primeiro.
  const pedidoItens = query && pedidos.length ? pedidos.filter((o) => pedidoCombinaBuscaCompleta(o, query))
    .sort((a, b) => new Date(b.createdAtISO || 0) - new Date(a.createdAtISO || 0)).slice(0, 6)
    .map((o) => ({ id: `__pedido:${o.id}`, pedido: o, label: identificacaoPedido(o, { dia: true }), grupo: `Pedido · ${rotuloStatusPedido(o.status).label} · ${o.paymentStatus === "paid" ? "Pago" : "Em aberto"} · ${formatCurrency(totalPedido(o))}` })) : [];
  const itens = [...filtrarBuscaTelas(base, query), ...pedidoItens];
  useEffect(() => { if (open) { setQ(""); setIdx(0); const t = setTimeout(() => inputRef.current?.focus(), 20); return () => clearTimeout(t); } }, [open]);
  useEffect(() => { setIdx(0); }, [q]);
  useEffect(() => { const el = listRef.current?.querySelector('[data-on="1"]'); el?.scrollIntoView({ block: "nearest" }); }, [idx, q]);
  if (!open) return null;
  const escolher = (item) => { if (!item) return; if (item.pedido) { onAbrirPedido?.(item.pedido); return; } if (item.sair) { onClose(); onSair?.(); return; } onNavigate?.(item.id); };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(itens.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); escolher(itens[idx]); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-[#012E46]/55 px-3 pt-[10vh] backdrop-blur-sm sm:px-4 sm:pt-[14vh]" onClick={onClose} onKeyDown={onKey} style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Busca rápida de telas" className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#012E46]/15 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[#012E46]/10 px-4 py-3 transition-colors focus-within:border-[#012E46]">
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[var(--pp-text-muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder="Digite uma tela, ação ou Pedido Nº, cliente, telefone…"
            aria-label="Buscar telas, ações e pedidos"
            className="w-full bg-transparent text-sm text-[#012E46] outline-none placeholder:text-slate-400" />
          <span className="shrink-0 rounded-md border border-[var(--pp-border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">ESC</span>
        </div>
        <div ref={listRef} className="max-h-[58dvh] space-y-1 overflow-y-auto p-2">
          {itens.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-[var(--pp-text-muted)]">Nada encontrado para “{q}”.</p>
          ) : itens.map((it, i) => {
            const on = i === idx;
            return (
              <button key={it.id + i} data-on={on ? "1" : "0"} onMouseEnter={() => setIdx(i)} onClick={() => escolher(it)}
                className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] ${on ? "border-[#012E46]/20 bg-[#E8F0F3]" : "border-transparent hover:bg-[#F4F7F8]"}`}>
                <span className={`${ITEM_ATALHO_BASE} ${on ? ITEM_ATALHO_ATIVO : CHIP_NEUTRO}`}>
                  {it.sair
                    ? <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
                    : <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 6 15 12 9 18" /></svg>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`${TEXTO_ITEM_ATALHO_BASE} ${on ? TEXTO_PETROLEO : TEXTO_PADRAO}`}>{it.label}</span>
                  {it.grupo && <span className="block text-[11px] text-[var(--pp-text-muted)]">{it.grupo}</span>}
                </span>
                {it.blocked && <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-[var(--pp-text-muted)]" aria-label="Disponível em outro plano" />}
                {on && !it.blocked && <span className="shrink-0 text-[11px] font-semibold text-[#012E46]">Abrir ↵</span>}
                {on && it.blocked && <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)]">Indisponível</span>}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#012E46]/10 bg-[#F7F9FA] px-4 py-2 text-[10px] text-slate-500">
          <span className="font-semibold text-[#012E46]">Navegação rápida e pedidos</span>
          <span>↑↓ selecionar · Enter abrir · Esc fechar</span>
        </div>
      </div>
    </div>
  );
}

// ── Controle de Comandas (visão gerencial · SOMENTE LEITURA) ──
// Agrupa os pedidos por comanda e mostra situação, valor e tempo em aberto.
// Não altera dados: apenas lista/filtra/busca (ações ficam no Caixa/Operacional).
// Selos de situação — tema CLARO do painel, paleta oficial (laranja de ação,
// azul petróleo institucional, verde de sucesso, âmbar semântico, vermelho erro).
const SIT_COMANDA = {
  aberta:               { label: "Aberta",            cls: SELO_LARANJA },
  em_preparo:           { label: "Em preparo",        cls: SELO_PETROLEO },
  pronta:               { label: "Pronta",            cls: "border-[rgba(94,140,49,0.35)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]" },
  aguardando_pagamento: { label: "Aguard. pagamento", cls: SELO_LARANJA_TEXTO_PETROLEO },
  finalizada:           { label: "Finalizada",        cls: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]" },
  cancelada:            { label: "Cancelada",         cls: "border-[rgba(200,30,74,0.35)] bg-[rgba(200,30,74,0.1)] text-[#C81E4A]" },
};
// Rótulo da última movimentação por situação da comanda.
const MOV_COMANDA = {
  aberta: "Novo pedido", em_preparo: "Itens enviados", pronta: "Pronto para servir",
  aguardando_pagamento: "Aguardando pagamento", finalizada: "Pagamento recebido", cancelada: "Comanda cancelada",
};
// Formatação de horário / tempo relativo / duração para a tabela de comandas.
function fmtHoraComanda(iso) {
  if (!iso) return "—";
  const d = new Date(iso); if (isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
  const hoje = d.toDateString() === new Date().toDateString();
  return hoje ? `Hoje, ${hh}:${mm}` : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}, ${hh}:${mm}`;
}
function fmtRelativoComanda(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return "Agora mesmo";
  if (min < 60) return `Há ${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return `Há ${h}h${r ? ` ${String(r).padStart(2, "0")}min` : ""}`;
}
function fmtDuracaoComanda(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return `${String(h).padStart(2, "0")}h ${String(r).padStart(2, "0")}min`;
}
// Chave (YYYY-MM-DD) e rótulo legível do DIA de um pedido — base para separar
// a lista por data (independentemente da comanda). Usa a data de criação.
function diaChaveComanda(iso) {
  if (!iso) return "sem-data";
  const d = new Date(iso); if (isNaN(d.getTime())) return "sem-data";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDiaComanda(iso) {
  if (!iso) return "Sem data";
  const d = new Date(iso); if (isNaN(d.getTime())) return "Sem data";
  const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
  const longo = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const rotulo = longo.charAt(0).toUpperCase() + longo.slice(1);
  if (mesmoDia(d, hoje)) return `Hoje · ${rotulo}`;
  if (mesmoDia(d, ontem)) return `Ontem · ${rotulo}`;
  return rotulo;
}
// Tempo (min) entre as etapas do fluxo da comanda: recebido→preparo→pronto→fim.
function temposEtapaComanda(g) {
  const ms = (iso) => (iso ? new Date(iso).getTime() : null);
  const iniMs = ms(g.iso);
  const prepISO = g.pedidos.map((o) => o.preparoEmISO).filter(Boolean).sort()[0] || null;
  const pronISO = g.pedidos.map((o) => o.prontoEmISO).filter(Boolean).sort()[0] || null;
  const prepMs = ms(prepISO), pronMs = ms(pronISO), fimMs = ms(g.ultima);
  const delta = (a, b) => (a != null && b != null && b >= a ? Math.round((b - a) / 60000) : null);
  return {
    prepISO, pronISO,
    recebidoPreparo: delta(iniMs, prepMs),
    preparoPronto: delta(prepMs, pronMs),
    prontoFim: delta(pronMs, fimMs),
  };
}
// Documento imprimível (A4) da comanda — visão gerencial, com a marca Pedido
// Prime na paleta oficial. Abre a caixa de impressão (o usuário salva em PDF).
// opts.catDe: mapa nome do item → categoria (para o resumo por categoria).
// opts.prefixoLoja / opts.origin: montam o QR de consulta pública por comanda.
async function abrirPDFComanda(g, opts = {}) {
  const { catDe = {}, prefixoLoja = "", origin = "" } = opts;
  const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  // Abre a janela AGORA (dentro do clique) para não cair no bloqueador de pop-up;
  // o QR é gerado logo depois, de forma assíncrona, antes de escrever o conteúdo.
  const j = window.open("", "_blank", "width=820,height=1040");
  if (!j) return;
  const sit = SIT_COMANDA[g.sit] || SIT_COMANDA.aberta;
  const t = temposEtapaComanda(g);
  const taxaPDF = g.taxa || 0;
  const totalComTaxaPDF = g.totalComTaxa ?? (g.total + taxaPDF);
  const fin = g.sit === "finalizada" ? `Pago${g.forma ? ` · ${g.forma}` : ""}` : g.sit === "aguardando_pagamento" ? "Pagamento pendente" : g.sit === "cancelada" ? "Cancelada" : "Em aberto";
  const kpi = (l, v) => `<div class="kpi"><span class="kl">${l}</span><span class="kv">${v}</span></div>`;
  const etapa = (l, v) => (v == null ? "" : `<div class="et"><span class="el">${l}</span><span class="ev">${v} min</span></div>`);
  const passo = (l, iso) => (!iso ? "" : `<div class="ts"><span class="td"></span><span class="tl">${l}</span><span class="tv">${fmtHoraComanda(iso)}</span></div>`);

  // ── Mini-resumo: itens mais pedidos (por quantidade) e valor por categoria ──
  const porItem = {}, porCat = {};
  g.pedidos.forEach((o) => (o.items || []).forEach((it) => {
    const q = it.quantity || 0, v = (it.price || 0) * q;
    if (!porItem[it.name]) porItem[it.name] = { nome: it.name, qtd: 0, valor: 0 };
    porItem[it.name].qtd += q; porItem[it.name].valor += v;
    const cat = catDe[it.name] || "Outros";
    if (!porCat[cat]) porCat[cat] = { nome: cat, qtd: 0, valor: 0 };
    porCat[cat].qtd += q; porCat[cat].valor += v;
  }));
  const topItens = Object.values(porItem).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor).slice(0, 6);
  const cats = Object.values(porCat).sort((a, b) => b.valor - a.valor).slice(0, 6);
  const maxQtd = Math.max(1, ...topItens.map((i) => i.qtd));
  const maxVal = Math.max(1, ...cats.map((c) => c.valor));
  const larguraBarra = (v, max) => Math.max(6, Math.round((v / max) * 100));
  const barItem = (i) => `<div class="rb"><div class="rbh"><span class="rbl">${esc(i.nome)}</span><span class="rbv">${i.qtd} un · ${formatCurrency(i.valor)}</span></div><div class="rbt"><div class="rbf rbf-o" style="width:${larguraBarra(i.qtd, maxQtd)}%"></div></div></div>`;
  const barCat = (c) => `<div class="rb"><div class="rbh"><span class="rbl">${esc(c.nome)}</span><span class="rbv">${formatCurrency(c.valor)} · ${c.qtd} un</span></div><div class="rbt"><div class="rbf rbf-p" style="width:${larguraBarra(c.valor, maxVal)}%"></div></div></div>`;
  const resumoHTML = topItens.length ? `<h3>Resumo da comanda</h3><div class="resumo">
      <div class="rcard"><h4>Itens mais pedidos</h4>${topItens.map(barItem).join("")}</div>
      <div class="rcard"><h4>Valor por categoria</h4>${cats.map(barCat).join("")}</div>
    </div>` : "";

  // ── QR Code de consulta pública por comanda (/cardapio?e=PREFIXO&c=COMANDA) ──
  let qrHTML = "";
  try {
    const pref = (prefixoLoja || String(g.comanda || "").split("-")[0] || "").toUpperCase();
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    if (g.comanda && pref && base) {
      const url = `${base}/cardapio?e=${encodeURIComponent(pref)}&c=${encodeURIComponent(g.comanda)}&consulta=1`;
      const QRCode = (await import("qrcode")).default;
      const qrData = await QRCode.toDataURL(url, { width: 320, margin: 1, color: { dark: PETROLEO, light: "#ffffff" }, errorCorrectionLevel: "H" });
      qrHTML = `<div class="qr"><img src="${qrData}" alt="QR de consulta da comanda ${esc(g.comanda)}"/><span>Consultar comanda</span></div>`;
    }
  } catch { /* sem QR se a geração falhar — o documento continua válido */ }

  const pedidos = g.pedidos.map((o, idx) => `
    <div class="ped">
      <div class="ph"><b>${esc(rotuloNumeroPedidoDia(o) || `Pedido ${idx + 1}`)}</b><span>${fmtHoraComanda(o.createdAtISO)}</span></div>
      ${o.items.map((it) => `<div class="it"><span><b>${it.quantity}×</b> ${esc(it.name)}${it.observation ? ` <i>— ${esc(it.observation)}</i>` : ""}</span><span>${formatCurrency((it.price || 0) * (it.quantity || 0))}</span></div>`).join("")}
    </div>`).join("");
  j.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Comanda ${esc(g.comanda || g.mesa || "")}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; color:#2B2320; margin:0; }
    .top { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid ${LARANJA}; padding-bottom:12px; }
    .brand { font-size:20px; font-weight:800; } .brand b{ color:${LARANJA}; }
    .brand .sub{ display:block; font-size:11px; font-weight:600; color:#8A7D73; margin-top:2px; }
    .cod { text-align:right; } .cod .c{ font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; font-size:16px; font-weight:800; }
    .badge{ display:inline-block; margin-top:4px; padding:3px 10px; border-radius:999px; font-size:11px; font-weight:800; border:1px solid ${PETROLEO}; color:${PETROLEO}; }
    .meta{ margin:10px 0 16px; font-size:12px; color:#8A7D73; }
    .kpis{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:16px; }
    .kpi{ border:1px solid #EAE0D6; border-radius:10px; padding:8px 10px; }
    .kl{ display:block; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; }
    .kv{ display:block; font-size:16px; font-weight:800; margin-top:2px; }
    h3{ font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:#8A7D73; margin:0 0 8px; }
    .resumo{ display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px; }
    .rcard{ border:1px solid #EAE0D6; border-radius:10px; padding:10px 12px; }
    .rcard h4{ font-size:10px; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; margin:0 0 8px; font-weight:800; }
    .rb{ margin-bottom:7px; } .rb:last-child{ margin-bottom:0; }
    .rbh{ display:flex; justify-content:space-between; gap:10px; font-size:11px; margin-bottom:3px; }
    .rbl{ font-weight:700; color:#2B2320; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .rbv{ color:#8A7D73; white-space:nowrap; font-weight:700; }
    .rbt{ height:7px; border-radius:999px; background:#F1E9E0; overflow:hidden; }
    .rbf{ height:100%; border-radius:999px; } .rbf-o{ background:${LARANJA}; } .rbf-p{ background:${PETROLEO}; }
    .qr{ margin-top:10px; display:flex; flex-direction:column; align-items:flex-end; }
    .qr img{ width:88px; height:88px; border:1px solid #EAE0D6; border-radius:8px; padding:3px; background:#fff; }
    .qr span{ font-size:8.5px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; margin-top:3px; }
    .etapas{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; }
    .et{ border:1px solid #EAE0D6; border-left:3px solid ${PETROLEO}; border-radius:8px; padding:6px 10px; }
    .el{ font-size:11px; font-weight:700; color:#2B2320; } .ev{ display:block; font-size:14px; font-weight:800; color:${PETROLEO}; }
    .tl-wrap{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; }
    .ts{ display:flex; align-items:center; gap:6px; border:1px solid #EAE0D6; border-radius:8px; padding:5px 10px; font-size:12px; }
    .td{ width:8px; height:8px; border-radius:50%; background:${LARANJA}; display:inline-block; } .tv{ color:#8A7D73; }
    .fin{ display:flex; justify-content:space-between; align-items:center; border:1px solid #EAE0D6; background:${BRANCO_CSS}; border-radius:10px; padding:10px 12px; margin-bottom:16px; }
    .fin .fl{ font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; } .fin .fs{ font-weight:700; } .fin .ft{ font-size:20px; font-weight:800; }
    .ped{ border:1px solid #EAE0D6; border-radius:10px; padding:10px; margin-bottom:8px; }
    .ph{ display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px; color:#2B2320; } .ph span{ color:#8A7D73; }
    .it{ display:flex; justify-content:space-between; gap:12px; font-size:13px; padding:2px 0; } .it i{ color:#8A7D73; font-style:italic; }
    .foot{ margin-top:18px; border-top:1px solid #EAE0D6; padding-top:8px; font-size:10px; color:#8A7D73; text-align:center; }
  </style></head><body>
    <div class="top">
      <div class="brand">PEDIDO <b>PRIME</b><span class="sub">Controle de Comandas · Relatório da comanda</span></div>
      <div class="cod"><div class="c">${esc(g.comanda ? rotuloComanda(g.comanda) : rotuloMesa(`Mesa ${g.mesa || "—"}`))}</div><span class="badge">${sit.label}</span>${qrHTML}</div>
    </div>
    <div class="meta">${esc(g.mesa || "Externo")}${g.cliente ? ` · ${esc(g.cliente)}` : ""} · ${g.externo ? "Externo" : "Atendimento local"} — aberta em ${fmtHoraComanda(g.iso)}</div>
    <div class="kpis">
      ${kpi("Pedidos", g.pedidos.length)}${kpi("Itens", g.itens)}${kpi("Subtotal", formatCurrency(g.total))}
      ${kpi("Taxa de serviço", formatCurrency(taxaPDF))}${kpi("Total c/ taxa", formatCurrency(totalComTaxaPDF))}${kpi(g.finalizado ? "Duração total" : "Aberta há", fmtDuracaoComanda(g.finalizado ? g.duracao : g.mins))}
    </div>
    ${resumoHTML}
    ${(t.recebidoPreparo != null || t.preparoPronto != null || t.prontoFim != null) ? `<h3>Tempo de preparo por etapa</h3><div class="etapas">${etapa("Recebido → Preparo", t.recebidoPreparo)}${etapa("Preparo → Pronto", t.preparoPronto)}${etapa("Pronto → Finalização", t.prontoFim)}</div>` : ""}
    <h3>Linha do tempo</h3><div class="tl-wrap">${passo("Abertura", g.iso)}${passo("Início do preparo", t.prepISO)}${passo("Pronto", t.pronISO)}${passo("Última movimentação", g.ultima)}</div>
    <div class="fin"><div><div class="fl">Financeiro</div><div class="fs">${fin}${taxaPDF > 0 ? ` · Subtotal ${formatCurrency(g.total)} + Taxa ${formatCurrency(taxaPDF)}` : ""}</div></div><div class="ft">${formatCurrency(totalComTaxaPDF)}</div></div>
    <h3>Pedidos e itens</h3>${pedidos}
    <div class="foot">Gerado por Pedido Prime em ${new Date().toLocaleString("pt-BR")}</div>
    <script>window.onload=function(){window.print();}</script>
  </body></html>`);
  j.document.close();
}
function situacaoComanda(pedidos) {
  if (!pedidos.length) return "aberta";
  const ativos = pedidos.filter((o) => o.status !== "cancelled");
  if (!ativos.length) return "cancelada";
  if (ativos.some((o) => o.paymentStatus === "requested")) return "aguardando_pagamento";
  if (ativos.every((o) => o.paymentStatus === "paid")) return "finalizada";
  if (ativos.some((o) => o.status === "preparing")) return "em_preparo";
  if (ativos.every((o) => o.status === "ready" || o.status === "delivered")) return "pronta";
  return "aberta";
}
const ABERTAS_KEYS = ["aberta", "em_preparo", "pronta", "aguardando_pagamento"];
const ehComandaExterna = (o) => o.table === "Externo" || /^EXT-/.test(o.command || "");
function ComandasGestaoAdmin({ orders = [], products = [], lojaPrefixo = "", lojaId = null }) {
  // Mapa nome do item → categoria do produto, para o resumo por categoria do PDF.
  const catDe = useMemo(() => {
    const m = {};
    (products || []).forEach((p) => { if (p?.name) m[p.name] = p.category || "Outros"; });
    return m;
  }, [products]);
  const origemPublica = (typeof window !== "undefined") ? window.location.origin : "";
  const pdfOpts = { catDe, prefixoLoja: lojaPrefixo, origin: origemPublica };
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("em_andamento");
  const [periodo, setPeriodo] = useState("hoje");
  const [periodoIni, setPeriodoIni] = useState(""); // data inicial (modo "período")
  const [periodoFim, setPeriodoFim] = useState(""); // data final (modo "período")
  const [origem, setOrigem] = useState("todas");
  const [ordenacao, setOrdenacao] = useState("recentes");
  const [porPagina, setPorPagina] = useState(20);
  const [pagina, setPagina] = useState(1);
  const [atualizadoEm, setAtualizadoEm] = useState(() => Date.now());
  const [menu, setMenu] = useState(null);       // { chave, top, left } — menu de Ações posicionado
  const [detalhe, setDetalhe] = useState(null); // comanda aberta no modal de detalhes
  const [copiado, setCopiado] = useState(null);
  const agora = Date.now();

  // Reinicia a paginação quando qualquer filtro muda.
  const comReset = (setter) => (v) => { setter(v); setPagina(1); };

  // Taxa de serviço da empresa — a mesma que o Caixa aplica e o servidor confere no
  // fechamento (cobrança desligada, "não cobrar", retirada e entrega externas: zero).
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaId);
  const taxaServico = parametrosCaixa.taxaServico;

  // Uma linha por PEDIDO (sem agrupar por comanda). Cada linha mantém o formato
  // de "grupo" (pedidos: [o]) para reaproveitar detalhes/PDF/CSV, mas representa
  // um único pedido — a separação por DIA é feita ao renderizar a tabela.
  const grupos = useMemo(() => {
    return orders.map((o) => {
      const iso = o.createdAtISO;
      const ultima = o.updatedAtISO || o.prontoEmISO || o.preparoEmISO || o.createdAtISO;
      const total = orderTotal(o);
      const taxa = o.cobrado ? o.cobrado.taxa : valorDaTaxa(total, taxaDaMesa(taxaServico, o.table));
      const totalComTaxa = o.cobrado ? o.cobrado.total : total + taxa;
      const itens = (o.items || []).reduce((a, it) => a + (it.quantity || 0), 0);
      const mins = iso ? Math.max(0, Math.round((agora - new Date(iso).getTime()) / 60000)) : 0;
      const sit = situacaoComanda([o]);
      const finalizado = sit === "finalizada" || sit === "cancelada";
      const duracao = finalizado && iso && ultima ? Math.max(0, Math.round((new Date(ultima).getTime() - new Date(iso).getTime()) / 60000)) : mins;
      const movMs = ultima ? agora - new Date(ultima).getTime() : agora - new Date(iso || agora).getTime();
      return {
        chave: String(o.id), comanda: o.command, mesa: o.table, cliente: o.customer,
        telefone: o.clienteTelefone, pedidos: [o], iso, ultima, diaKey: diaChaveComanda(iso),
        forma: o.pagamentoForma || null, externo: ehComandaExterna(o),
        total, taxa, totalComTaxa, itens, mins, sit, finalizado, duracao, movMs,
      };
    });
  }, [orders, agora, taxaServico]);

  const abertos = grupos.filter((g) => ABERTAS_KEYS.includes(g.sit));
  const mediaMin = abertos.length ? abertos.reduce((s, g) => s + g.mins, 0) / abertos.length : 0;
  const kAbertas = grupos.filter((g) => g.sit === "aberta").length;
  const kPreparo = grupos.filter((g) => g.sit === "em_preparo").length;
  const kPronta = grupos.filter((g) => g.sit === "pronta").length;
  const kPagto = grupos.filter((g) => g.sit === "aguardando_pagamento").length;
  const kValor = abertos.reduce((s, g) => s + g.totalComTaxa, 0);
  const kTempo = abertos.length ? Math.round(mediaMin) : 0;

  const q = busca.trim().toLowerCase();
  // Reutiliza o mesmo helper de período dos relatórios (hoje/ontem/7/15/30 e
  // intervalo personalizado data inicial→final). "todos" não filtra por data.
  const [periodoIniData, periodoFimData] = periodo === "todos" ? [null, null] : intervaloPeriodo(periodo, periodoIni, periodoFim);
  const dentroPeriodo = (g) => {
    if (periodo === "todos" || !g.iso) return true;
    const d = new Date(g.iso);
    return d >= periodoIniData && d <= periodoFimData;
  };
  const casaStatus = (g) => filtro === "todas" ? true : filtro === "em_andamento" ? ABERTAS_KEYS.includes(g.sit) : g.sit === filtro;
  const casaOrigem = (g) => origem === "todas" ? true : origem === "externo" ? g.externo : !g.externo;
  // Ordena SEMPRE pelo dia primeiro (para manter cada data em um bloco contíguo)
  // e, dentro do dia, pela ordenação escolhida. Dias mais recentes no topo —
  // exceto quando o usuário pede "Mais antigas".
  const ORDENADORES = {
    recentes: (a, b) => new Date(b.ultima || b.iso || 0) - new Date(a.ultima || a.iso || 0),
    antigas: (a, b) => new Date(a.ultima || a.iso || 0) - new Date(b.ultima || b.iso || 0),
    maior: (a, b) => b.totalComTaxa - a.totalComTaxa,
    menor: (a, b) => a.totalComTaxa - b.totalComTaxa,
  };
  const diaDir = ordenacao === "antigas" ? 1 : -1;
  const filtradas = grupos
    .filter((g) => casaStatus(g) && casaOrigem(g) && dentroPeriodo(g) && (!q || pedidoCombinaBuscaCompleta(g.pedidos[0], busca)))
    .sort((a, b) => diaDir * a.diaKey.localeCompare(b.diaKey) || (ORDENADORES[ordenacao] || ORDENADORES.recentes)(a, b));

  // Totais por dia (sobre o conjunto filtrado, não só a página) — alimentam o
  // cabeçalho de cada seção de data, já com a taxa de serviço somada.
  const totaisPorDia = {};
  for (const l of filtradas) {
    const k = l.diaKey;
    if (!totaisPorDia[k]) totaisPorDia[k] = { count: 0, subtotal: 0, taxa: 0, total: 0 };
    totaisPorDia[k].count += 1;
    totaisPorDia[k].subtotal += l.total;
    totaisPorDia[k].taxa += l.taxa;
    totaisPorDia[k].total += l.totalComTaxa;
  }

  const totalItens = filtradas.length;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / porPagina));
  const pgAtual = Math.min(pagina, totalPaginas);
  const inicio = (pgAtual - 1) * porPagina;
  const visiveis = filtradas.slice(inicio, inicio + porPagina);
  const paginasVisiveis = () => {
    if (totalPaginas <= 7) return Array.from({ length: totalPaginas }, (_, i) => i + 1);
    if (pgAtual <= 4) return [1, 2, 3, 4, 5, "…", totalPaginas];
    if (pgAtual >= totalPaginas - 3) return [1, "…", totalPaginas - 4, totalPaginas - 3, totalPaginas - 2, totalPaginas - 1, totalPaginas];
    return [1, "…", pgAtual - 1, pgAtual, pgAtual + 1, "…", totalPaginas];
  };

  function limparFiltros() { setBusca(""); setFiltro("em_andamento"); setPeriodo("hoje"); setPeriodoIni(""); setPeriodoFim(""); setOrigem("todas"); setOrdenacao("recentes"); setPagina(1); }
  function atualizar() { setAtualizadoEm(Date.now()); }
  function exportar() {
    const dataCurta = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR") : ""; };
    const cab = ["Data", "Comanda", "Mesa", "Cliente", "Origem", "Status", "Itens", "Horario", "Pagamento", "Subtotal", "Taxa", "Total"];
    const linhas = filtradas.map((g) => [
      dataCurta(g.iso), g.comanda || "", g.mesa || "", g.cliente || "", g.externo ? "Externo" : "Local", SIT_COMANDA[g.sit]?.label || "",
      g.itens, fmtHoraComanda(g.iso), g.forma || "",
      (g.total || 0).toFixed(2).replace(".", ","), (g.taxa || 0).toFixed(2).replace(".", ","), (g.totalComTaxa || 0).toFixed(2).replace(".", ","),
    ]);
    const csv = [cab, ...linhas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "pedidos.csv"; a.click(); URL.revokeObjectURL(url);
  }
  function exportarUma(g) {
    const cab = ["Pedido", "Item", "Qtd", "Preco", "Subtotal", "Observacao"];
    const linhas = g.pedidos.flatMap((o) => o.items.map((it) => [
      o.id || "", it.name || "", it.quantity || 0, (it.price || 0).toFixed(2).replace(".", ","),
      ((it.price || 0) * (it.quantity || 0)).toFixed(2).replace(".", ","), it.observation || "",
    ]));
    const csv = [cab, ...linhas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `comanda-${g.comanda || g.mesa || g.chave}.csv`; a.click(); URL.revokeObjectURL(url);
    setMenu(null);
  }
  function copiarCodigo(g) {
    const txt = g.comanda || `Mesa ${g.mesa || ""}`.trim();
    try { navigator.clipboard?.writeText(txt); } catch { /* clipboard indisponível */ }
    setCopiado(g.chave); setMenu(null); setTimeout(() => setCopiado(null), 1600);
  }
  function abrirMenu(e, chave) {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu((m) => m?.chave === chave ? null : { chave, top: r.bottom + 6, left: Math.max(12, r.right - 208) });
  }
  const grupoMenu = menu ? filtradas.find((g) => g.chave === menu.chave) : null;

  const CHIPS = [
    { id: "em_andamento", label: "Em andamento", dot: true }, { id: "todas", label: "Todas" }, { id: "aberta", label: "Abertas" },
    { id: "em_preparo", label: "Em preparo" }, { id: "pronta", label: "Prontas" }, { id: "aguardando_pagamento", label: "Aguard. pagamento" },
    { id: "finalizada", label: "Finalizadas" }, { id: "cancelada", label: "Canceladas" },
  ];
  const KPIS = [
    { rot: "Pedidos abertos", val: kAbertas, cor: LARANJA, Icone: IconComanda },
    { rot: "Em preparo", val: kPreparo, cor: PETROLEO, Icone: IconRecibo },
    { rot: "Prontos", val: kPronta, cor: "#5E8C31", Icone: IconCheck },
    { rot: "Aguardando pagamento", val: kPagto, cor: LARANJA, Icone: IconPagamento },
    { rot: "Valor em aberto", val: formatCurrency(kValor), cor: "#5E8C31", Icone: IconCarteira },
    { rot: "Tempo médio em aberto", val: kTempo ? fmtDuracaoComanda(kTempo) : "—", cor: PETROLEO, Icone: IconRelogio },
  ];
  const horaAtualizacao = `${String(new Date(atualizadoEm).getHours()).padStart(2, "0")}:${String(new Date(atualizadoEm).getMinutes()).padStart(2, "0")}`;
  const selBox = "flex min-w-0 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5";

  return (
    <main className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="page-title flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-dash-navy">
            <span className={ICONE_LARANJA_10}><IconComanda /></span>
            Controle de Comandas
          </h2>
          <p className="mt-1 text-sm text-[var(--pp-text-muted)]">Pedidos separados por dia, com status, taxa de serviço e valores em tempo real.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-[var(--pp-text-muted)]"><b className="text-dash-navy">{totalItens}</b> {totalItens === 1 ? "pedido encontrado" : "pedidos encontrados"}</span>
          <span className="hidden items-center gap-1.5 text-sm text-[var(--pp-text-muted)] sm:inline-flex">Última atualização: hoje às {horaAtualizacao} <span className="h-1.5 w-1.5 rounded-full bg-[#5E8C31]" /></span>
          <button onClick={atualizar} className="inline-flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]"><IconRelogio /> Atualizar</button>
          <button onClick={exportar} disabled={totalItens === 0} className="btn-laranja inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40"><IconRecibo /> Exportar</button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {KPIS.map((k) => (
          <div key={k.rot} className="flex items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_2px_8px_rgba(43,35,32,0.04)]">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl [&>svg]:h-6 [&>svg]:w-6" style={{ background: `${k.cor}1A`, color: k.cor }}><k.Icone /></span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">{k.rot}</p>
              <p className="page-title text-xl font-semibold text-dash-navy">{k.val}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Chips de status */}
      <div className="flex flex-wrap gap-2">
        {CHIPS.map((c) => (
          <button key={c.id} onClick={() => comReset(setFiltro)(c.id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition ${filtro === c.id ? "border-[#F38525] bg-[#F38525] text-[#012E46] shadow-sm" : "border-[var(--pp-border)] bg-white text-dash-navy hover:border-[#F38525]/50 hover:text-[#F38525]"}`}>
            {c.label}{c.dot && <span className={`${PONTO_BASE_6} ${filtro === c.id ? FUNDO_BRANCO : FUNDO_LARANJA}`} />}
          </button>
        ))}
      </div>

      {/* Barra de filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3 xl:flex-row xl:items-center">
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2">
          <span className="text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => comReset(setBusca)(e.target.value)} placeholder="Buscar por Pedido Nº, comanda, mesa, externo, whatsapp, pix, cliente, telefone…"
            className="pp-busca-pedidos w-full bg-transparent text-sm text-dash-navy outline-none placeholder:text-[var(--pp-text-muted)]" />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:items-center">
          {[
            { rot: "Status", val: filtro, set: setFiltro, ops: [["em_andamento", "Em andamento"], ["todas", "Todos"], ["aberta", "Abertas"], ["em_preparo", "Em preparo"], ["pronta", "Prontas"], ["aguardando_pagamento", "Aguard. pagamento"], ["finalizada", "Finalizadas"], ["cancelada", "Canceladas"]] },
            { rot: "Origem", val: origem, set: setOrigem, ops: [["todas", "Todas"], ["local", "Local"], ["externo", "Externo"]] },
            { rot: "Ordenação", val: ordenacao, set: setOrdenacao, ops: [["recentes", "Mais recentes"], ["antigas", "Mais antigas"], ["maior", "Maior valor"], ["menor", "Menor valor"]] },
          ].map((s) => (
            <label key={s.rot} className={selBox}>
              <div className="min-w-0 flex-1">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{s.rot}</span>
                <select value={s.val} onChange={(e) => comReset(s.set)(e.target.value)} className="w-full cursor-pointer bg-transparent text-[13px] font-semibold text-dash-navy outline-none">
                  {s.ops.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </label>
          ))}
          <FiltroPeriodo valor={periodo === "todos" ? "tudo" : periodo} onMudar={(v) => comReset(setPeriodo)(v === "tudo" ? "todos" : v)} ini={periodoIni} fim={periodoFim} onIni={comReset(setPeriodoIni)} onFim={comReset(setPeriodoFim)} className="col-span-full" />
          <button onClick={limparFiltros} className={BOTAO_LIMPAR_FILTROS}>Limpar filtros</button>
        </div>
      </div>

      {/* Tabela */}
      {totalItens === 0 ? (
        <EmptyState titulo="Nenhum pedido encontrado" dica="Ajuste os filtros ou aguarde novas movimentações no salão." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b border-[var(--pp-border)] text-left text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">
                  <th className="py-3 pl-4 pr-3">Comanda</th>
                  <th className="py-3 pr-3">Cliente/Origem</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-3">Itens</th>
                  <th className="py-3 pr-3">Horário</th>
                  <th className="py-3 pr-3">Tempo/Duração</th>
                  <th className="py-3 pr-3">Financeiro</th>
                  <th className="py-3 pr-3 text-right">Total</th>
                  <th className="py-3 pr-3">Última movimentação</th>
                  <th className="py-3 pr-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  let ultimoDia = null;
                  const linhas = [];
                  visiveis.forEach((g) => {
                    // Cabeçalho de seção sempre que o dia muda — separa os pedidos
                    // por data, com o total do dia (já com a taxa de serviço).
                    if (g.diaKey !== ultimoDia) {
                      ultimoDia = g.diaKey;
                      const td = totaisPorDia[g.diaKey] || { count: 0, taxa: 0, total: 0 };
                      linhas.push(
                        <tr key={`dia-${g.diaKey}`} className="bg-[var(--pp-bg)]">
                          <td colSpan={10} className="border-y border-[var(--pp-border)] px-4 py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-[13px] font-semibold text-dash-navy">
                                <span className={ICONE_LARANJA_6}><IconRelogio /></span>
                                {fmtDiaComanda(g.iso)}
                                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">{td.count} {td.count === 1 ? "pedido" : "pedidos"}</span>
                              </span>
                              <span className="text-[13px] font-semibold text-dash-navy">
                                {formatCurrency(td.total)}
                                {td.taxa > 0 && <span className="ml-1.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">(inclui taxa {formatCurrency(td.taxa)})</span>}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                    const sit = SIT_COMANDA[g.sit] || SIT_COMANDA.aberta;
                    const acimaMedia = ABERTAS_KEYS.includes(g.sit) && mediaMin > 0 && g.mins > mediaMin;
                    const corTempo = g.sit === "em_preparo" ? "#012E46" : g.sit === "pronta" ? "#3F6420" : g.sit === "aguardando_pagamento" ? "#012E46" : acimaMedia ? "#F38525" : "#F38525";
                    const itensPed = g.pedidos[0]?.items || [];
                    const preview = itensPed.map((it) => `${it.quantity}× ${it.name}`);
                    const previewTxt = preview.slice(0, 2).join(", ") + (preview.length > 2 ? ` +${preview.length - 2}` : "");
                    linhas.push(
                      <tr key={g.chave} className="border-b border-[var(--pp-border)] last:border-0 transition hover:bg-[var(--pp-bg)]">
                        <td className="py-3 pl-4 pr-3 font-mono text-[13px] font-semibold text-dash-navy">{g.comanda || `Mesa ${g.mesa || "—"}`}</td>
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-dash-navy">{g.mesa ? `${g.mesa}` : "Externo"}{g.cliente ? ` · ${g.cliente}` : ""}</p>
                          <p className="text-xs text-[var(--pp-text-muted)]">{g.externo ? "Externo" : "Atendimento local"}</p>
                        </td>
                        <td className="py-3 pr-3"><span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sit.cls}`}>{sit.label}</span></td>
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-dash-navy">{g.itens} {g.itens === 1 ? "item" : "itens"}</p>
                          {previewTxt && <p className="max-w-[220px] truncate text-xs text-[var(--pp-text-muted)]" title={preview.join(", ")}>{previewTxt}</p>}
                        </td>
                        <td className="py-3 pr-3"><p className="font-medium text-dash-navy">{fmtHoraComanda(g.iso)}</p></td>
                        <td className="py-3 pr-3">
                          <p className="font-semibold" style={{ color: corTempo }}>
                            {g.finalizado ? `${sit.label} · ${fmtDuracaoComanda(g.duracao)}` : `${g.sit === "em_preparo" ? "Em preparo há" : g.sit === "pronta" ? "Pronta há" : g.sit === "aguardando_pagamento" ? "Aguardando há" : "Aberto há"} ${fmtDuracaoComanda(g.mins)}`}
                          </p>
                          <p className="text-xs text-[var(--pp-text-muted)]">{g.finalizado ? "Duração total" : acimaMedia ? "Acima da média" : "Dentro da média"}</p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-medium text-dash-navy">{formatCurrency(g.totalComTaxa)}</p>
                          {g.taxa > 0 && <p className="text-[11px] text-[var(--pp-text-muted)]">{formatCurrency(g.total)} + taxa {formatCurrency(g.taxa)}</p>}
                          <p className={`text-xs font-semibold ${g.sit === "finalizada" ? "text-[#3F6420]" : g.sit === "aguardando_pagamento" ? "text-[#012E46]" : "text-[var(--pp-text-muted)]"}`}>
                            {g.sit === "finalizada" ? `Pago${g.forma ? ` · ${g.forma}` : ""}` : g.sit === "aguardando_pagamento" ? "Pagamento pendente" : g.sit === "cancelada" ? "Cancelada" : "Em aberto"}
                          </p>
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold text-dash-navy">{formatCurrency(g.totalComTaxa)}</td>
                        <td className="py-3 pr-3">
                          <p className="font-medium text-dash-navy">{fmtRelativoComanda(g.movMs)}</p>
                          <p className="text-xs text-[var(--pp-text-muted)]">{MOV_COMANDA[g.sit] || "—"}</p>
                        </td>
                        <td className="py-3 pr-4 text-right">
                          <button onClick={(e) => abrirMenu(e, g.chave)} aria-label="Ações do pedido" aria-haspopup="menu" aria-expanded={menu?.chave === g.chave}
                            className={`${MENU_ACAO_BASE} ${menu?.chave === g.chave ? MENU_ACAO_ABERTO : MENU_ACAO_FECHADO}`}>⋮</button>
                        </td>
                      </tr>
                    );
                  });
                  return linhas;
                })()}
              </tbody>
            </table>
          </div>

          {/* Rodapé / paginação */}
          <div className="flex flex-col gap-3 border-t border-[var(--pp-border)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[var(--pp-text-muted)]">Mostrando {totalItens === 0 ? 0 : inicio + 1}–{Math.min(inicio + porPagina, totalItens)} de {totalItens} {totalItens === 1 ? "pedido" : "pedidos"}</p>
            <div className="flex items-center gap-2">
              <span className="text-sm text-[var(--pp-text-muted)]">Itens por página</span>
              <select value={porPagina} onChange={(e) => comReset(setPorPagina)(Number(e.target.value))} className="cursor-pointer rounded-lg border border-[var(--pp-border)] bg-white px-2 py-1 text-sm font-semibold text-dash-navy outline-none">
                {[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => setPagina(Math.max(1, pgAtual - 1))} disabled={pgAtual <= 1} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-white text-dash-navy transition hover:bg-[var(--pp-bg)] disabled:opacity-40">‹</button>
              {paginasVisiveis().map((p, i) => p === "…" ? (
                <span key={`e${i}`} className="px-1.5 text-sm text-[var(--pp-text-muted)]">…</span>
              ) : (
                <button key={p} onClick={() => setPagina(p)} className={`flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm font-semibold transition ${p === pgAtual ? "border-[#F38525] bg-[#F38525] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-dash-navy hover:bg-[var(--pp-bg)]"}`}>{p}</button>
              ))}
              <button onClick={() => setPagina(Math.min(totalPaginas, pgAtual + 1))} disabled={pgAtual >= totalPaginas} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-white text-dash-navy transition hover:bg-[var(--pp-bg)] disabled:opacity-40">›</button>
            </div>
          </div>
        </div>
      )}

      {/* Menu de Ações (posição fixa para não ser cortado pela tabela) */}
      {menu && grupoMenu && (
        <>
          <div className="fixed inset-0 z-[110]" onClick={() => setMenu(null)} />
          <div role="menu" onClick={(e) => e.stopPropagation()} style={{ position: "fixed", top: menu.top, left: menu.left, width: 208 }}
            className="z-[120] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white py-1 shadow-xl">
            {[
              { ic: <IconBusca />, label: "Ver detalhes", on: () => { setDetalhe(grupoMenu); setMenu(null); } },
              { ic: <IconRecibo />, label: "Copiar código", on: () => copiarCodigo(grupoMenu) },
              { ic: <IconCarteira />, label: "Exportar CSV", on: () => exportarUma(grupoMenu) },
              { ic: <IconImpressora />, label: "Exportar PDF", on: () => { abrirPDFComanda(grupoMenu, pdfOpts); setMenu(null); } },
            ].map((a) => (
              <button key={a.label} role="menuitem" onClick={a.on} className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[14px] font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)] [&>svg]:h-4 [&>svg]:w-4 [&>span>svg]:h-4 [&>span>svg]:w-4">
                <span className="text-[var(--pp-text-muted)]">{a.ic}</span>{a.label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Modal de detalhes — visão gerencial da comanda */}
      {detalhe && (() => {
        const g = detalhe;
        const sit = SIT_COMANDA[g.sit] || SIT_COMANDA.aberta;
        const t = temposEtapaComanda(g);
        const metricas = [
          ["Itens", g.itens], ["Subtotal", formatCurrency(g.total)],
          ["Taxa de serviço", formatCurrency(g.taxa || 0)], ["Total c/ taxa", formatCurrency(g.totalComTaxa ?? g.total)],
          [g.finalizado ? "Duração" : "Aberto há", fmtDuracaoComanda(g.finalizado ? g.duracao : g.mins)],
        ];
        const passos = [["Abertura", g.iso], ["Início do preparo", t.prepISO], ["Pronto", t.pronISO], ["Última movimentação", g.ultima]].filter(([, v]) => v);
        const etapas = [["Recebido → Preparo", t.recebidoPreparo], ["Preparo → Pronto", t.preparoPronto], ["Pronto → Finalização", t.prontoFim]].filter(([, v]) => v != null);
        return (
          <div className="fixed inset-0 z-[130] flex items-center justify-center bg-[rgba(15,23,42,0.5)] p-4 backdrop-blur-sm" onClick={() => setDetalhe(null)}>
            <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-dash-navy">{g.comanda ? rotuloComanda(g.comanda) : rotuloMesa(`Mesa ${g.mesa || "—"}`)}</span>
                    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${sit.cls}`}>{sit.label}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--pp-text-muted)]">{g.mesa || "Externo"}{g.cliente ? ` · ${g.cliente}` : ""} · {g.externo ? "Externo" : "Atendimento local"}</p>
                </div>
                <button onClick={() => setDetalhe(null)} aria-label="Fechar" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--pp-border)] text-[var(--pp-text-muted)] transition hover:bg-[var(--pp-bg)]">✕</button>
              </div>
              <div className="space-y-5 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {metricas.map(([l, v]) => (
                    <div key={l} className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
                      <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{l}</p>
                      <p className="page-title mt-0.5 text-base font-semibold text-dash-navy">{v}</p>
                    </div>
                  ))}
                </div>
                {etapas.length > 0 && (
                  <div>
                    <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Tempo de preparo por etapa</p>
                    <div className="flex flex-wrap gap-2">
                      {etapas.map(([l, v]) => (
                        <div key={l} className={LINHA_ETAPA_PETROLEO}>
                          <span className="text-xs font-semibold text-dash-navy">{l}</span>
                          <span className="text-sm font-semibold text-[#012E46]">{v} min</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Linha do tempo</p>
                  <div className="flex flex-wrap gap-2">
                    {passos.map(([l, v]) => (
                      <div key={l} className="flex items-center gap-2 rounded-lg border border-[var(--pp-border)] bg-white px-3 py-1.5">
                        <span className={PONTO_LARANJA_8} />
                        <span className="text-xs font-semibold text-dash-navy">{l}</span>
                        <span className="text-xs text-[var(--pp-text-muted)]">{fmtHoraComanda(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Financeiro</p>
                    <p className={`text-sm font-semibold ${g.sit === "finalizada" ? "text-[#3F6420]" : g.sit === "aguardando_pagamento" ? "text-[#012E46]" : "text-[var(--pp-text-muted)]"}`}>
                      {g.sit === "finalizada" ? `Pago${g.forma ? ` · ${g.forma}` : ""}` : g.sit === "aguardando_pagamento" ? "Pagamento pendente" : g.sit === "cancelada" ? "Cancelada" : "Em aberto"}
                    </p>
                  </div>
                  <span className="page-title text-xl font-semibold text-dash-navy">{formatCurrency(g.totalComTaxa ?? g.total)}</span>
                </div>
                <div>
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Pedidos e itens</p>
                  <div className="space-y-3">
                    {g.pedidos.map((o, idx) => (
                      <div key={o.id || idx} className="rounded-xl border border-[var(--pp-border)] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-dash-navy">{rotuloNumeroPedidoDia(o) || `Pedido ${idx + 1}`}</span>
                          <span className="text-xs text-[var(--pp-text-muted)]">{fmtHoraComanda(o.createdAtISO)}</span>
                        </div>
                        <ul className="space-y-1">
                          {o.items.map((it, i) => (
                            <li key={i} className="flex items-start justify-between gap-3 text-sm">
                              <span className="text-dash-navy"><b className={TEXTO_PETROLEO}>{it.quantity}×</b> {it.name}{it.observation ? <em className="text-[var(--pp-text-muted)]"> — {it.observation}</em> : ""}</span>
                              <span className="shrink-0 font-semibold text-dash-navy">{formatCurrency((it.price || 0) * (it.quantity || 0))}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--pp-border)] p-4">
                <button onClick={() => copiarCodigo(g)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]">Copiar código</button>
                <button onClick={() => exportarUma(g)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]">Exportar CSV</button>
                <button onClick={() => abrirPDFComanda(g, pdfOpts)} className="btn-laranja rounded-xl px-4 py-2 text-sm font-semibold">Exportar PDF</button>
              </div>
            </div>
          </div>
        );
      })()}

      {copiado && <div className="fixed bottom-6 left-1/2 z-[140] -translate-x-1/2 rounded-full bg-[#012E46] px-4 py-2 text-sm font-semibold text-white shadow-lg">Código copiado</div>}
    </main>
  );
}

function AdminView({ setAuditoria = () => {}, confirmarRetirada = async () => {}, onAbrirTelaExterna = () => {}, fiscalVendaPdv = null, currentUser = null, products, categories, adminForm, setAdminForm, addProduct, toggleProduct, users, accesses, userForm, setUserForm, addUser, accessForm, setAccessForm, addAccess, toggleUserAccess, definirAcessos, definirAcoesUsuario, toggleUserStatus, toggleAccessStatus, usersLoja, filtraLoja = (a) => a, pesquisas = [], adminSection, setAdminSection, relatorioSub = "geral", onRelatorioSubChange = () => {}, formasPagamento, addFormaPagamento, toggleFormaPagamento, removerFormaPagamento, editarFormaPagamento = async()=>{}, editarProduto, removerProduto, editarUsuario, removerUsuario, categoriasDb, addCategoria, toggleCategoria, removerCategoria, renomearCategoria, lojas = [], toggleLoja, editarLoja, emitenteFiscalApi = null, setLicencaEmpresa = async()=>{}, setValidadeLicenca = async()=>{}, lojaInfo, orders: pedidosDoApp = [], onSair, isSuperAdmin = false, updateOrderStatus = async()=>{}, marcarEntregue = async()=>{}, marcarSetorPronto = async()=>{}, baixarComandas = async()=>{}, cancelarPedido, criarEmpresa, cargos = [], addCargo, editarCargo, toggleCargo, removerCargo, lojaContexto, setLojaContexto, registrarComandas, comandasRegistradas = [], excluirComandaFn = async()=>{}, renomearComandaFn = async()=>{}, toggleComandaFn = async()=>{}, salvarLogoEmpresa = async()=>{}, salvarConfigExterno = async()=>{}, salvarConfigCrm = async()=>{}, mesas = [], mesasErro = "", addMesa, editarMesa, toggleMesa, removerMesa, clientes = [], planoAtual = null, assinaturaAtual = null, assinaturas = [], planos = [], planoModulos = [], definirAssinatura = async()=>{}, liberacoes = [], definirLiberacao = async()=>{}, promocoes = [], addPromocao = async()=>{}, editarPromocao = async()=>{}, togglePromocao = async()=>{}, removerPromocao = async()=>{}, cupons = [], cuponsErro = "", addCupom = async()=>{}, editarCupom = async()=>{}, toggleCupom = async()=>{}, removerCupom = async()=>{}, opcoesApi = null, fiscalIcms = [], fiscalNcm = [], carregandoNcm = false, fiscalCfop = [], fiscalPis = [], fiscalCofins = [], fiscalIpi = [], fiscalCest = [], fiscalLoteLog = [], fiscalApi = null, centralFiscal = null, centralFiscalApi = null, fiscalRegras = [], fiscalRegraVersoes = [], regrasFiscalApi = null, lojaFiscalRegras = [], lojaFiscalApi = null, fiscalTemplates = [], fiscalTemplateRegras = [], templatesFiscalApi = null, impressoras = [], impressorasApi = null, setores = [], setoresApi = null, vincularProdutoSetor = async () => {}, salvarProdutoQr = async () => {}, irParaCozinha = () => {}, forcarBloqueioCozinha = false, caixaAberto = null, caixasLoja = [], caixaApi = null, operadoresCaixa = [], operadoresCaixaApi = null, operadorCaixaAtual = null, fidRegra = null, fidRecompensas = [], fidTransacoes = [], fidApi = null, chamados = [], atenderChamado = async()=>{}, assumirChamado = async()=>{}, auditoria = [], fidCaixa = null, impressoesCozinha = [], onAtualizarImpressao = async () => {}, onRecarregarImpressoes = async () => {}, editarCategoriaCampos = async () => {}, empresasConvenio = [], notify = () => {} }) {
  // Valor realmente cobrado em cada pedido (migration 221); em aberto, a taxa atual da empresa em foco.
  const { parametros: parametrosCobranca, doServidor: temParametros } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const percentualAberto = temParametros && parametrosCobranca.taxaServico.enabled !== false && parametrosCobranca.taxaServico.chargingRule !== "nao_cobrar"
    ? Number(parametrosCobranca.taxaServico.percent) || 0 : temParametros ? 0 : null;
  const orders = useCobranca(supabase, pedidosDoApp, lojaInfo?.id ?? null, percentualAberto);
  // Mensagens não lidas do WhatsApp da loja (contador no item do menu lateral).
  const naoLidasWhatsapp = useNaoLidasWhatsapp(lojaInfo?.id ?? null);
  const foraDaMetaWhatsapp = useForaDaMetaWhatsapp(lojaInfo?.id ?? null);
  // Plano + ajustes da empresa em foco: a mesma regra para menu, busca, abas e conteúdo.
  const planoCtx = { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes };
  // Menu por contexto: grupos, ícones e o que cada perfil enxerga ficam em app/menuDoAdmin.jsx.
  const menu = montarMenuDoAdmin({ naoLidasWhatsapp, foraDaMetaWhatsapp, isSuperAdmin, currentUser });
  // "kitchen" é aba operacional (/admin/cozinha), não seção interna do AdminView.
  const itensValidos = menu.flatMap((g) => g.itens).map((i) => i.id).filter((id) => id !== ADMIN_COZINHA_NAV.id);
  const ativo = itensValidos.includes(adminSection) ? adminSection : "dashboard";
  // Drawer de navegação mobile (substitui o menu fixo em telas pequenas)
  const [menuMobileAberto, setMenuMobileAberto] = useState(false);
  const botaoMenuRef = useRef(null);
  // Menu lateral: grupos fixos (abertos) e recolher para ícones no computador — salvos neste navegador.
  const prefMenu = usePreferenciasMenu();
  useEffect(() => { setMenuMobileAberto(false); }, [adminSection]); // fecha ao navegar
  // Toda tela do admin começa do topo: o conteúdo (pp-admin-content) é um único
  // container rolável reaproveitado entre as seções (só remonta ao trocar a
  // "Empresa em foco"), então sem isso a tela nova abria com o scroll onde a
  // anterior tinha ficado, em vez de do início.
  const conteudoAdminRef = useRef(null);
  // "Vendas por quilo" só aparece para loja que vende por peso (balança).
  const vendePorPeso = useMemo(() => lojaVendePorPeso(products), [products]);
  useEffect(() => { conteudoAdminRef.current?.scrollTo(0, 0); }, [ativo, relatorioSub]);
  // Painel Fiscal → abre a Configuração Fiscal já na aba certa; some ao sair da tela (menu volta ao padrão).
  const [fiscalAba, setFiscalAba] = useState(null);
  useEffect(() => { if (adminSection !== "config-fiscal") setFiscalAba(null); }, [adminSection]);
  // Configurações: a aba "Atalhos do caixa" fica na mesma tela de "Geral"; sair dela volta ao padrão.
  const [abaAtalhos, setAbaAtalhos] = useState(false);
  if (abaAtalhos && adminSection !== "config") setAbaAtalhos(false);
  // Atalho do assistente "Ativar nota fiscal": o que a tela de destino deve destacar ao abrir.
  const [fiscalFoco, setFiscalFoco] = useState(null);
  useEffect(() => { if (!["emissao-fiscal", "dados-fiscais-empresa"].includes(adminSection)) setFiscalFoco(null); }, [adminSection]);
  // Mesmo contexto fiscal que o caixa usa ao emitir (regras da loja + cadastros de NCM, CFOP, ICMS, PIS…). As telas
  // do módulo fiscal precisam dele para enxergar o que foi vinculado ao produto pela "Atualização em lote".
  const ctxFiscalAdmin = useMemo(() => fiscalVendaPdv?.ctx || { lojaFiscalRegras, fiscalNcm, fiscalIcms, fiscalCfop, fiscalPis, fiscalCofins, fiscalIpi, fiscalCest },
    [fiscalVendaPdv, lojaFiscalRegras, fiscalNcm, fiscalIcms, fiscalCfop, fiscalPis, fiscalCofins, fiscalIpi, fiscalCest]);
  // Command Palette (Ctrl/Cmd + K) — navegação rápida (aditivo)
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pedidoRapido, setPedidoRapido] = useState(null);
  const navegarAdmin = (id) => (ehAtalhoTelaExterna(id) ? onAbrirTelaExterna(id) : setAdminSection(id));
  const cmdSections = montarSecoesBuscaAdmin(menu, {
    user: currentUser,
    planoCtx,
  });
  useEffect(() => {
    const h = (e) => { if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); setCmdOpen((o) => !o); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  // Super admin precisa escolher "Empresa em foco" para gerenciar cadastros de uma empresa
  const precisaEmpresa = !lojaInfo;
  // Indicadores gerenciais nunca aceitam o escopo global nem registros sem
  // loja_id: cada número precisa pertencer inequivocamente à loja em foco.
  const dashboardOrders = filtrarPorLojaEstrita(orders, lojaInfo?.id);
  const dashboardProducts = filtrarPorLojaEstrita(products, lojaInfo?.id);
  const dashboardClientes = filtrarPorLojaEstrita(clientes, lojaInfo?.id);
  const abrirProdutos = () => setAdminSection("products");
  const abrirRelatorio = (sub) => { setAdminSection("relatorios"); onRelatorioSubChange(sub); };
  const avisoEmpresa = (
    <main className="mx-auto max-w-lg">
      <section className={CARTAO_ADMIN_FOLGADO}>
        <div className="text-center">
          <span className={ICONE_VAZIO_EMPRESA}>🏪</span>
          <h3 className="text-lg font-semibold text-[var(--pp-text)]">Selecione uma empresa</h3>
          <p className="mt-2 text-sm text-[var(--pp-text-muted)]">{isSuperAdmin ? <>Como administrador geral, escolha a <b className="font-semibold text-[#F38525]">Empresa em foco</b> para visualizar somente os dados reais desta empresa, sem misturar informações de outras lojas.</> : <>Seu usuário precisa estar vinculado a uma empresa válida para visualizar os indicadores. Solicite o ajuste ao administrador geral.</>}</p>
          {isSuperAdmin && <SelectEmpresaFoco lojas={lojas} valor={lojaContexto} onChange={(id) => setLojaContexto(id != null ? Number(id) : null)} />}
        </div>
      </section>
    </main>
  );
  const buscaRapida = (aoAbrir = () => setCmdOpen(true)) => (
    <div className="border-b border-white/10 px-3 py-2">
      <button onClick={aoAbrir} aria-label="Abrir busca rápida (Ctrl K)"
        className={`group ${CAMPO_MENU} border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]`}>
        <span className={CAMPO_MENU_ICONE}><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg></span>
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-white/80">Buscar telas</span>
        <span className="hidden shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[12px] font-medium text-white/55 lg:inline">Ctrl K</span>
      </button>
    </div>
  );
  return (
    <div data-theme="light" className="pp-admin-module fixed inset-0 z-50 flex bg-white overflow-hidden">

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} sections={cmdSections} pedidos={dashboardOrders} onAbrirPedido={(o) => { setCmdOpen(false); setPedidoRapido(o); }}
        onNavigate={(id) => { if (id === ADMIN_COZINHA_NAV.id) irParaCozinha(); else navegarAdmin(id); setCmdOpen(false); }} onSair={onSair} />

      {pedidoRapido && <PedidoRapido pedido={pedidoRapido} onFechar={() => setPedidoRapido(null)} />}

      {/* ── Menu lateral esquerdo (fixo) — hierarquia oficial: Logo → Usuário
          → Empresa → Menu (protagonista) → Rodapé → Sair ── */}
      <aside className={juntarClasses("hidden lg:flex h-full shrink-0 flex-col overflow-hidden bg-[var(--pp-nav)] transition-[width] duration-200", prefMenu.recolhido ? "w-[72px]" : "w-64")}
        data-recolhido={prefMenu.recolhido ? "true" : "false"}>
        {prefMenu.recolhido ? (
          <SidebarTrilho menu={menu} ativo={ativo} setAdminSection={navegarAdmin} canAccessModule={canAccessModule}
            assinaturaAtual={assinaturaAtual} planoAtual={planoAtual} planoModulos={planoModulos} isSuperAdmin={isSuperAdmin} liberacoes={liberacoes} irParaCozinha={irParaCozinha}
            onExpandir={prefMenu.alternarRecolhido} onBuscar={() => setCmdOpen(true)} />
        ) : (
          <>
            <SidebarHeader subtitulo={isSuperAdmin ? "Administrador geral" : (lojaInfo ? lojaInfo.nome : "Painel gerencial")} onRecolher={prefMenu.alternarRecolhido} />
            {isSuperAdmin && (
              <div className="border-b border-white/10 px-3 py-2">
                <label className="mb-1 block text-[12px] font-semibold uppercase tracking-widest text-white/55">Empresa em foco</label>
                <CompanySelector lojas={lojas} valor={lojaContexto} onChange={setLojaContexto} />
              </div>
            )}
            {buscaRapida()}
            <SidebarNavItems subitensRelatorios={RELATORIOS_SUBMENU_ITENS} menu={menu} ativo={ativo} setAdminSection={navegarAdmin} canAccessModule={canAccessModule}
              assinaturaAtual={assinaturaAtual} planoAtual={planoAtual} planoModulos={planoModulos} isSuperAdmin={isSuperAdmin} liberacoes={liberacoes} irParaCozinha={irParaCozinha}
              relatorioSub={relatorioSub} onRelatorioSubChange={onRelatorioSubChange} vendePorPeso={vendePorPeso} />
          </>
        )}
      </aside>

      {/* ── Drawer de navegação mobile (substitui o menu fixo) — mesma
          hierarquia e mesmos componentes oficiais do Sidebar desktop ── */}
      <MobileAdminDrawer open={menuMobileAberto} onClose={() => setMenuMobileAberto(false)} triggerRef={botaoMenuRef} titulo="Menu Pedido Prime">
        <SidebarHeader subtitulo={isSuperAdmin ? "Administrador geral" : (lojaInfo ? lojaInfo.nome : "Painel gerencial")} onClose={() => setMenuMobileAberto(false)} />
        {isSuperAdmin && (
          <div className="border-b border-white/10 px-3 py-2">
            <label className="mb-1 block text-[12px] font-semibold uppercase tracking-widest text-white/55">Empresa em foco</label>
            <CompanySelector lojas={lojas} valor={lojaContexto} onChange={setLojaContexto} />
          </div>
        )}
        {buscaRapida(() => { setCmdOpen(true); setMenuMobileAberto(false); })}
        <SidebarNavItems subitensRelatorios={RELATORIOS_SUBMENU_ITENS} menu={menu} ativo={ativo} setAdminSection={navegarAdmin} canAccessModule={canAccessModule}
          assinaturaAtual={assinaturaAtual} planoAtual={planoAtual} planoModulos={planoModulos} isSuperAdmin={isSuperAdmin} liberacoes={liberacoes}
          onNavigate={() => setMenuMobileAberto(false)} irParaCozinha={irParaCozinha}
          relatorioSub={relatorioSub} onRelatorioSubChange={onRelatorioSubChange} vendePorPeso={vendePorPeso} />
      </MobileAdminDrawer>

      {/* ── Conteúdo ─────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Cabeçalho mobile/tablet — azul petróleo, mesma cor da sidebar desktop
            (botão de menu abre o drawer de navegação, lg:hidden) */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#DDE4E8] bg-white px-3 py-2 sm:px-5" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button ref={botaoMenuRef} onClick={() => setMenuMobileAberto(true)} aria-label="Abrir menu de navegação" aria-expanded={menuMobileAberto} aria-controls="drawer-admin-mobile"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DDE4E8] bg-[#F7F9FA] text-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-nav-accent)] lg:hidden">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></svg>
            </button>
          </div>
          <AdminUserActions currentUser={currentUser} isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} onSair={onSair} />
        </div>

        {/* Conteúdo rolável — remonta ao trocar a "Empresa em foco" para refletir a empresa selecionada em todas as telas.
            Padding responsivo: no celular usa p-4 (mais largura útil, sem estourar em telas de 320px);
            cresce para p-5/p-6 em telas maiores. */}
        {lojaInfo?.id != null && !ehDominioProducao() && ativo !== "ifood" && canAccessModule("ifood", planoCtx) && (
          <React.Suspense fallback={null}><IfoodAlerta key={lojaInfo.id} supabase={supabase} lojaId={lojaInfo.id} onAbrir={() => setAdminSection("ifood")} /></React.Suspense>
        )}
        <div ref={conteudoAdminRef} key={`ctx-${lojaContexto ?? "geral"}`} className="tema-claro-area pp-admin-content flex-1 overflow-y-auto overflow-x-hidden bg-white p-4 sm:p-5 lg:p-6">
          {forcarBloqueioCozinha ? (
            <ModuloBloqueado slug={ADMIN_COZINHA_NAV.id} liberacoes={liberacoes} />
          ) : !canAccessModule(ativo, planoCtx) ? (
            <ModuloBloqueado slug={ativo} liberacoes={liberacoes} />
          ) : (<SecaoErrorBoundary key={ativo}><React.Suspense fallback={<Carregando rotulo="Abrindo a tela…" />}>
          {ehTelaDeConfiguracao(ativo) && (
            <AbasConfiguracoes abas={comAbaAtalhos(abasDisponiveis(itensValidos))} ativa={ativo === "config" && abaAtalhos ? ABA_ATALHOS.id : ativo}
              onAbrir={(id) => { setAbaAtalhos(id === ABA_ATALHOS.id); setAdminSection(id === ABA_ATALHOS.id ? "config" : id); }}
              bloqueada={(id) => !canAccessModule(id === ABA_ATALHOS.id ? "config" : id, planoCtx)} />
          )}
          {ativo === "dashboard"  && (precisaEmpresa ? avisoEmpresa : (
            <DashboardGerencial orders={dashboardOrders} products={dashboardProducts} clientes={dashboardClientes}
              lojaNome={lojaInfo?.nome || ""} supabase={supabase} lojaId={lojaInfo?.id ?? null}
              irParaProdutos={abrirProdutos} irParaRelatorio={abrirRelatorio} />
          ))}
          {ativo === "copiloto"   && (precisaEmpresa ? avisoEmpresa : (
            <CopilotoIA
              key={lojaInfo?.id}
              orders={dashboardOrders}
              products={dashboardProducts}
              pesquisas={filtrarPorLojaEstrita(pesquisas, lojaInfo?.id)}
              lojaNome={lojaInfo?.nome || ""}
              irPara={setAdminSection}
              irParaRelatorio={abrirRelatorio}
            />
          ))}
          {ativo === "relatorios" && <RelatoriosAdmin orders={orders} products={products} lojaInfo={lojaInfo} pesquisas={filtraLoja(pesquisas)} irParaMesas={() => setAdminSection("mesas")} irParaProdutos={() => setAdminSection("products")} currentUser={currentUser} aba={relatorioSub} onAbaChange={onRelatorioSubChange} vendePorPeso={vendePorPeso} />}
          {ativo === "crm"        && <CrmClientesAdmin key={lojaInfo?.id} lojaId={lojaInfo?.id} statusMap={statusMap} statusLabels={STATUS_TABLET_LABEL} clientes={clientes} orders={orders} fidTransacoes={fidTransacoes} fidRecompensas={fidRecompensas} lancarPontos={fidApi?.lancarPontos} configCrm={lojaInfo?.configCrm || {}} salvarConfigCrm={salvarConfigCrm} />}
          {ativo === "fidelidade" && (precisaEmpresa ? avisoEmpresa : <FidelidadeAdmin key={lojaInfo?.id ?? "sem-loja"} supabase={supabase} lojaId={lojaInfo?.id ?? null} regra={fidRegra} recompensas={fidRecompensas} transacoes={fidTransacoes} clientes={clientes} orders={orders} api={fidApi} onVerClientes={() => setAdminSection("crm")} />)}
          {ativo === "products"   && (precisaEmpresa ? avisoEmpresa : <ProductAdmin   products={products} categories={categories} categoriasDb={categoriasDb} adminForm={adminForm} setAdminForm={setAdminForm} addProduct={addProduct} toggleProduct={toggleProduct} editarProduto={editarProduto} removerProduto={removerProduto} lojaId={lojaInfo?.id} opcoesApi={opcoesApi} setores={setores} impressoras={impressoras} fiscalNcm={fiscalNcm} fiscalIcms={fiscalIcms} fiscalCfop={fiscalCfop} fiscalPis={fiscalPis} fiscalCofins={fiscalCofins} fiscalIpi={fiscalIpi} fiscalCest={fiscalCest} lojaFiscalRegras={lojaFiscalRegras} />)}
          {ativo === "fiscal"     && (precisaEmpresa ? avisoEmpresa : <FiscalAdmin supabase={supabase} ncm={fiscalNcm} carregandoNcm={carregandoNcm} icms={fiscalIcms} cfop={fiscalCfop} pis={fiscalPis} cofins={fiscalCofins} ipi={fiscalIpi} cest={fiscalCest} loteLog={fiscalLoteLog} api={fiscalApi} produtos={products} categoriasDb={categoriasDb} lojaInfo={lojaInfo} onIr={(destino) => setAdminSection(destino === "notas" ? "notas-fiscais" : "emissao-fiscal")} />)}
          {ativo === "como-funciona-fiscal" && (
            <main className="space-y-3">
              <PageHeader icone={<CircleHelp className="h-4 w-4" />} titulo="Como funciona" descricao="O caminho da nota fiscal, do cadastro da empresa até a produção, com atalho para cada tela. Não precisa de empresa selecionada: é só um guia." />
              <ComoFuncionaFiscal onIr={(tela) => { setFiscalAba(null); setAdminSection(tela); }} />
            </main>
          )}
          {ativo === "monitor-sefaz" && (
            <main className="space-y-3">
              <PageHeader icone={<Activity className="h-4 w-4" />} titulo="Monitor SEFAZ" descricao="Situação da NFC-e, da NF-e e do CT-e em todos os estados, com aviso de instabilidade e contingência." />
              <MonitorSefaz supabase={supabase} lojaInfo={lojaInfo} lojas={lojas} isSuperAdmin={isSuperAdmin} avisoApi={sefazAvisoApi} />
            </main>
          )}
          {ativo === "painel-fiscal" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<CheckCircle2 className="h-4 w-4" />} titulo="Painel Fiscal" descricao={`Situação da nota fiscal da ${lojaInfo?.nome || "sua loja"} em um só lugar: o que falta para emitir, o que precisa de atenção e como estão as notas.`} />
              <PainelFiscal supabase={supabase} lojaInfo={lojaInfo} formasPagamento={formasPagamento} produtos={products} regrasLoja={lojaFiscalRegras} ctxFiscal={ctxFiscalAdmin}
                emitenteLegado={emitenteFiscalApi?.fetch || null}
                onIr={({ tela, aba, foco = null }) => { setFiscalAba(aba); setFiscalFoco(foco); setAdminSection(tela); }} />
            </main>
          ))}
          {ativo === "notas-fiscais" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<ClipboardList className="h-4 w-4" />} titulo="Notas Emitidas" descricao={`Acompanhe as notas da ${lojaInfo?.nome || "sua loja"}: situação na SEFAZ, reenvio, correção, cancelamento e contingência.`} />
              <NotasFiscaisEmitidas supabase={supabase} lojaInfo={lojaInfo} produtos={products} regrasLoja={lojaFiscalRegras} ctxFiscal={ctxFiscalAdmin} />
            </main>
          ))}
          {ativo === "vendas-sem-nota" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<Receipt className="h-4 w-4" />} titulo="Venda Balcão" descricao={`Vendas já pagas da ${lojaInfo?.nome || "sua loja"} sem nota fiscal: consulte o cupom e emita a NFC-e ou a NF-e.`} />
              <VendasSemNotaFiscal supabase={supabase} lojaInfo={lojaInfo} orders={orders} produtos={products} formasPagamento={filtraLoja(formasPagamento)} ctxFiscal={ctxFiscalAdmin} impressoras={impressoras} />
            </main>
          ))}
          {ativo === "cancelamento-nfce" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<SearchX className="h-4 w-4" />} titulo="Cancelar NFC-e" descricao={`Só aparecem as NFC-e da ${lojaInfo?.nome || "sua loja"} que ainda estão dentro do prazo legal de cancelamento.`} />
              <CancelamentoNfce supabase={supabase} lojaInfo={lojaInfo} />
            </main>
          ))}
          {ativo === "cancelamento-nfe" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<SearchX className="h-4 w-4" />} titulo="Cancelar NF-e" descricao={`Só aparecem as NF-e da ${lojaInfo?.nome || "sua loja"} que ainda podem ser canceladas.`} />
              <CancelamentoNfe supabase={supabase} lojaInfo={lojaInfo} />
            </main>
          ))}
          {ativo === "xmls-fiscais" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<Download className="h-4 w-4" />} titulo="XMLs fiscais" descricao={`Pesquise os XMLs das notas autorizadas e canceladas da ${lojaInfo?.nome || "sua loja"} por período, chave de acesso ou qualquer campo, e exporte em ZIP.`} />
              <XmlsFiscais supabase={supabase} lojaInfo={lojaInfo} />
            </main>
          ))}
          {ativo === "dados-fiscais-empresa" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<Store className="h-4 w-4" />} titulo="Dados da Empresa" descricao={`Quem emite a nota fiscal: dados do emitente da ${lojaInfo?.nome || "sua loja"}. Confira o que falta e edite quando precisar.`} />
              <DadosEmpresaFiscal supabase={supabase} lojaInfo={lojaInfo} emitenteApi={emitenteFiscalApi} abrirEdicao={fiscalFoco === "empresa"} onEdicaoAberta={() => setFiscalFoco(null)}
                onSalvarIdentidade={(id, d) => emitenteFiscalApi.salvarIdentidade(id, { nome: d.nome, documento: d.documento })} />
            </main>
          ))}
          {ativo === "emissao-fiscal" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<LockKeyhole className="h-4 w-4" />} titulo="Emissão" descricao={`Certificado digital, CSC, séries e pagamentos na nota da ${lojaInfo?.nome || "sua loja"}, além de ligar a emissão em homologação.`} />
              {emitenteFiscalApi
                ? <EmissaoFiscalConfig supabase={supabase} lojaInfo={lojaInfo} formasPagamento={formasPagamento} emitenteLegado={emitenteFiscalApi.fetch || null} produtos={products} regrasLoja={lojaFiscalRegras} ctxFiscal={ctxFiscalAdmin} salvarEmitente={emitenteFiscalApi.salvar || null}
                    onIrPara={(aba) => { setFiscalAba(aba); setAdminSection("config-fiscal"); }}
                    onIrTela={(tela, foco) => { setFiscalFoco(foco || null); setAdminSection(tela); }}
                    focoInicial={fiscalFoco} onFocoConsumido={() => setFiscalFoco(null)} />
                : <EmptyState titulo="Emissão indisponível" dica="O cadastro fiscal da empresa ainda não está disponível neste ambiente." />}
            </main>
          ))}
          {ativo === "tributos-ibpt" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<TrendingUp className="h-4 w-4" />} titulo="Tributos (IBPT)" descricao="Tabela da Lei 12.741 usada para mostrar os tributos aproximados no cupom e na nota." />
              {emitenteFiscalApi
                ? <TabelaIbptConfig supabase={supabase} lojaInfo={lojaInfo} />
                : <EmptyState titulo="Tributos (IBPT) indisponível" dica="O cadastro fiscal da empresa ainda não está disponível neste ambiente." />}
            </main>
          ))}
          {ativo === "testes-fiscais" && (precisaEmpresa ? avisoEmpresa : (
            <main className="space-y-3">
              <PageHeader icone={<Hourglass className="h-4 w-4" />} titulo="Testes (homologação)" descricao="Simule uma nota antes de emitir de verdade: monta a NFC-e com um pedido real e mostra o que falta, sem enviar à SEFAZ." />
              {emitenteFiscalApi
                ? <LojaNfcePreValidacao lojaInfo={lojaInfo} produtos={products} importadas={lojaFiscalRegras} ctxFiscalBase={ctxFiscalAdmin} emitenteApi={emitenteFiscalApi} />
                : <EmptyState titulo="Testes indisponíveis" dica="O cadastro fiscal da empresa ainda não está disponível neste ambiente." />}
            </main>
          ))}
          {ativo === "config-fiscal" && (precisaEmpresa ? avisoEmpresa : <LojaFiscalConfig key={fiscalAba || "padrao"} abaInicial={fiscalAba} onIrTela={setAdminSection} importadas={lojaFiscalRegras} regras={fiscalRegras} versoes={fiscalRegraVersoes} api={lojaFiscalApi} templates={fiscalTemplates} templateRegras={fiscalTemplateRegras} produtos={products} ctxFiscal={ctxFiscalAdmin} emitenteFiscalApi={emitenteFiscalApi} lojaInfo={lojaInfo} />)}
          {ativo === "setores"    && (precisaEmpresa ? avisoEmpresa : <SetoresCozinhaAdmin setores={setores} produtos={products} orders={orders} api={setoresApi} vincularProduto={vincularProdutoSetor} irParaCozinha={irParaCozinha} />)}
          {ativo === "setor-impressoras" && (precisaEmpresa ? avisoEmpresa : <SetorImpressorasAdmin impressoras={impressoras} categorias={categoriasDb} produtos={products} api={impressorasApi} lojaInfo={lojaInfo} notify={notify} />)}
          {ativo === "impressoes" && (precisaEmpresa ? avisoEmpresa : (
            <ImpressoesCozinhaAdmin
              impressoes={impressoesCozinha}
              impressoras={impressoras}
              categorias={categoriasDb}
              lojaInfo={lojaInfo}
              onAtualizarStatus={onAtualizarImpressao}
              onRecarregar={onRecarregarImpressoes}
            />
          ))}
          {ativo === "operacaomobile" && <OperacaoMobileView fiscalVendaPdv={fiscalVendaPdv} orders={orders} updateOrderStatus={updateOrderStatus} marcarEntregue={marcarEntregue} confirmarRetirada={confirmarRetirada} marcarSetorPronto={marcarSetorPronto} baixarComandas={baixarComandas} products={products} setores={setores} formasPagamento={formasPagamento} lojaInfo={lojaInfo} perms={acessosOperacionais(currentUser)} usuarioNome={currentUser?.name || ""} onFechar={() => setAdminSection("dashboard")} cancelarPedido={cancelarPedido} podeCancelarPedido={canAccess(currentUser, "kitchen")} fidCaixa={fidCaixa} clientes={clientes} currentUser={currentUser} operadorCaixaAtual={operadorCaixaAtual} empresasConvenio={empresasConvenio} impressoras={impressoras} />}
          {ativo === "cardapioqr"  && (precisaEmpresa ? avisoEmpresa : <CardapioQrConfigAdmin products={products} setores={setores} salvarProdutoQr={salvarProdutoQr} irParaProdutos={() => setAdminSection("products")} />)}
          {ativo === "acessosop"   && <AcessosOperacionaisAdmin users={filtraLoja(users)} definirAcessos={definirAcessos} />}
          {ativo === "whatsapp"   && (precisaEmpresa ? avisoEmpresa : <AtendimentoWhatsAppAdmin key={lojaInfo?.id} lojaId={lojaInfo?.id} nomeUsuario={currentUser?.name || ""} pedidos={orders} onIrConfiguracao={() => setAdminSection("whatsapp-config")} />)}
          {ativo === "whatsapp-config" && (precisaEmpresa ? avisoEmpresa : <WhatsAppConfigAdmin key={lojaInfo?.id} lojaInfo={lojaInfo} superAdmin={isSuperAdmin} salvarConfigExterno={salvarConfigExterno} onAbrirAtendimento={() => setAdminSection("whatsapp")} />)}
          {ativo === "whatsapp-captacao" && isSuperAdmin && (precisaEmpresa ? avisoEmpresa : <CaptacaoFriaAdmin key={lojaInfo?.id} lojaId={lojaInfo?.id} />)}
          {ativo === "whatsapp-agente" && isSuperAdmin && (precisaEmpresa ? avisoEmpresa : <AgenteVendasAdmin key={lojaInfo?.id} lojaId={lojaInfo?.id} />)}
          {ativo === "whatsapp-crm" && (precisaEmpresa ? avisoEmpresa : <CrmWhatsAppAdmin key={lojaInfo?.id} lojaId={lojaInfo?.id} nomeLoja={lojaInfo?.nome} nomeUsuario={currentUser?.name || ""} superAdmin={isSuperAdmin} onAbrirAtendimento={() => setAdminSection("whatsapp")} />)}
          {ativo === "chamados"   && <ChamadosPainel chamados={chamados} atenderChamado={atenderChamado} assumirChamado={assumirChamado} usuarios={usersLoja} />}
          {ativo === "auditoria"  && <AuditoriaAdmin
            logs={auditoria} lojas={lojas}
            onAtualizar={async () => { try { setAuditoria(await fetchAuditoria(null)); } catch { throw new Error("falha"); } }}
            onMarcarAnalisado={async (id) => {
              const ok = await marcarAuditoriaAnalisada(id);
              setAuditoria((cur) => cur.map((l) => (l.id === id ? { ...l, analisado: true, statusAnalise: "Analisado" } : l)));
              return ok;
            }}
          />}
          {ativo === "controle-acessos" && <ControleAcessosSecao isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} lojas={lojas} lojaContexto={lojaContexto} onLojaContextoChange={setLojaContexto} />}
          {ativo === "audiencia-landing" && isSuperAdmin && <LandingAnalyticsAdmin />}
          {ativo === "financeiro" && (precisaEmpresa ? avisoEmpresa : <FinanceiroVisaoAdmin orders={filtraLoja(orders)} fidRegra={fidRegra} fidTransacoes={fidTransacoes} />)}
          {ativo === "lancamentos" && (precisaEmpresa ? avisoEmpresa : <LancamentosAdmin lojaId={lojaInfo?.id} orders={filtraLoja(orders)} />)}
          {ativo === "contas-receber" && (precisaEmpresa ? avisoEmpresa : <LancamentosAdmin lojaId={lojaInfo?.id} orders={filtraLoja(orders)} modo="receber" />)}
          {ativo === "contas-pagar" && (precisaEmpresa ? avisoEmpresa : <LancamentosAdmin lojaId={lojaInfo?.id} orders={filtraLoja(orders)} modo="pagar" />)}
          {ativo === "convenio" && (precisaEmpresa ? avisoEmpresa : <ConvenioAdmin lojaId={lojaInfo?.id} lojaInfo={lojaInfo}
            emitenteFiscal={fiscalVendaPdv?.emitente ?? null} configFiscalVenda={fiscalVendaPdv?.config} ctxFiscal={ctxFiscalAdmin}
            produtos={products} formasPagamento={formasPagamento} currentUser={currentUser} />)}
          {ativo === "caixa"      && (precisaEmpresa ? avisoEmpresa : <CaixaSessaoAdmin caixaAberto={caixaAberto} caixas={caixasLoja} api={caixaApi} operadores={operadoresCaixa} operadoresApi={operadoresCaixaApi} supabase={supabase} />)}
          {ativo === "users"      && <UsuariosAdmin  users={filtraLoja(users)} userForm={userForm} setUserForm={setUserForm} addUser={addUser} toggleUserStatus={toggleUserStatus} editarUsuario={editarUsuario} removerUsuario={removerUsuario} lojaInfo={lojaInfo} lojas={lojas} isSuperAdmin={isSuperAdmin} cargos={cargos} currentUser={currentUser} />}
          {ativo === "cargos"     && <CargosAdmin    cargos={filtraLoja(cargos)} users={filtraLoja(users)} addCargo={addCargo} editarCargo={editarCargo} toggleCargo={toggleCargo} removerCargo={removerCargo} />}
          {ativo === "access"     && <PermissoesAdmin accesses={accesses} accessForm={accessForm} setAccessForm={setAccessForm} addAccess={addAccess} toggleAccessStatus={toggleAccessStatus} />}
          {ativo === "link"       && <UsuarioAcessoAdmin users={filtraLoja(users)} accesses={accesses} toggleUserAccess={toggleUserAccess} definirAcessos={definirAcessos} definirAcoesUsuario={definirAcoesUsuario} lojaInfo={lojaInfo} lojas={lojas} isSuperAdmin={isSuperAdmin} />}
          {ativo === "categorias" && (precisaEmpresa ? avisoEmpresa : (
            <CategoriaAdmin
              categoriasDb={categoriasDb}
              produtos={products}
              setores={setores}
              impressoras={impressoras}
              addCategoria={addCategoria}
              toggleCategoria={toggleCategoria}
              removerCategoria={removerCategoria}
              renomearCategoria={renomearCategoria}
              editarCategoriaCampos={editarCategoriaCampos}
            />
          ))}
          {ativo === "mesas"      && (precisaEmpresa ? avisoEmpresa : <MesaAdmin mesas={mesas} mesasErro={mesasErro} addMesa={addMesa} editarMesa={editarMesa} toggleMesa={toggleMesa} removerMesa={removerMesa} orders={orders} />)}
          {ativo === "comandas-gestao" && (precisaEmpresa ? avisoEmpresa : <ComandasGestaoAdmin orders={filtraLoja(orders)} products={filtraLoja(products)} lojaPrefixo={lojaInfo?.prefixo || ""} lojaId={lojaInfo?.id} />)}
          {ativo === "comandas"   && (precisaEmpresa ? avisoEmpresa : <GeradorComandas prefixoLoja={lojaInfo?.prefixo || "CMD"} empresa={lojaInfo?.nome || "Restaurante"} onGerar={registrarComandas} comandasRegistradas={comandasRegistradas} orders={orders} onExcluirComanda={excluirComandaFn} onRenomearComanda={renomearComandaFn} onToggleComanda={toggleComandaFn} lojaId={lojaInfo?.id} logoSalvo={lojaInfo?.logoUrl || ""} onSalvarLogo={(url) => salvarLogoEmpresa(lojaInfo?.id, url)} onIrCardapioExterno={() => setAdminSection("cardapioext")} />)}
          {ativo === "pagamento"  && (precisaEmpresa ? avisoEmpresa : <PagamentoAdmin formasPagamento={formasPagamento} addFormaPagamento={addFormaPagamento} toggleFormaPagamento={toggleFormaPagamento} removerFormaPagamento={removerFormaPagamento} editarFormaPagamento={editarFormaPagamento} />)}
          {ativo === "fiscal-caixa" && (precisaEmpresa ? avisoEmpresa : <FiscalCaixaAdmin lojaInfo={lojaInfo} isSuperAdmin={isSuperAdmin} lojas={lojas} />)}
          {ativo === "config"     && <ConfiguracoesAdmin atalhos={abaAtalhos} lojaInfo={lojaInfo} currentUser={currentUser} supabase={supabase} />}
          {ativo === "plano"      && <MeuPlanoAdmin liberacoes={liberacoes} definirLiberacao={definirLiberacao} carregarHistorico={fetchHistoricoLiberacoes} planoAtual={planoAtual} assinaturaAtual={assinaturaAtual} planos={planos} planoModulos={planoModulos} lojaInfo={lojaInfo} isSuperAdmin={isSuperAdmin} lojaAtual={lojaInfo?.id} definirAssinatura={definirAssinatura} assinaturas={assinaturas} lojas={lojas} />}
          {ativo === "promocoes"  && (precisaEmpresa ? avisoEmpresa : <PromocoesAdmin promocoes={promocoes} produtos={products} categoriasDb={categoriasDb} addPromocao={addPromocao} editarPromocao={editarPromocao} togglePromocao={togglePromocao} removerPromocao={removerPromocao} />)}
          {ativo === "cupons"     && (precisaEmpresa ? avisoEmpresa : <CuponsAdmin cupons={cupons} cuponsErro={cuponsErro} addCupom={addCupom} editarCupom={editarCupom} toggleCupom={toggleCupom} removerCupom={removerCupom} />)}
          {ativo === "central-fiscal" && <CentralFiscalAdmin dados={centralFiscal} api={centralFiscalApi} regras={fiscalRegras} versoes={fiscalRegraVersoes} regrasApi={regrasFiscalApi} templates={fiscalTemplates} templateRegras={fiscalTemplateRegras} templatesApi={templatesFiscalApi} ehSuper={isSuperAdmin} />}
          {ativo === "lojas"      && <EmpresasAdmin lojas={lojas} toggleLoja={toggleLoja} editarLoja={editarLoja} lojaInfo={lojaInfo} criarEmpresa={criarEmpresa} emitenteFiscalApi={emitenteFiscalApi} />}
          {ativo === "licencas"   && <LicencasAdmin lojas={lojas} usuarios={users} setLicencaEmpresa={setLicencaEmpresa} setValidadeLicenca={setValidadeLicenca} />}
          {ativo === "versoes"    && <VersoesAdmin lojas={lojas} lojaFiltro={isSuperAdmin ? null : (lojaInfo?.id ?? null)} />}
          {ativo === "atualizar-producao" && (
            !isSuperAdmin || ehDominioProducao()
              ? (
                <main className={AVISO_EMPRESA_CAIXA}>
                  <h3 className="text-lg font-semibold text-[#012E46]">Acesso negado</h3>
                  <p className={TEXTO_AVISO_CINZA}>
                    {ehDominioProducao()
                      ? "Atualizar Produção só está disponível no site de homologação."
                      : "Atualizar Produção é exclusivo do administrador geral do projeto."}
                  </p>
                </main>
              )
              : <AtualizarProducaoAdmin onIrVersoes={() => setAdminSection("versoes")} />
          )}
          {ativo === "integracoes" && isSuperAdmin && <IntegracoesAdmin />}
          {ativo === "monitoramento-banco" && (
            isSuperAdmin
              ? <MonitoramentoBancoAdmin />
              : (
                <main className={AVISO_EMPRESA_CAIXA}>
                  <h3 className="text-lg font-semibold text-[#012E46]">Acesso negado</h3>
                  <p className={TEXTO_AVISO_CINZA}>
                    Monitoramento do Banco é exclusivo do administrador geral do projeto.
                  </p>
                </main>
              )
          )}
          {ativo === "ifood" && !ehDominioProducao() && (precisaEmpresa ? avisoEmpresa : <IfoodAdmin key={lojaInfo?.id} supabase={supabase} lojaInfo={lojaInfo} orders={orders} produtos={filtraLoja(products)} formasPagamento={filtraLoja(formasPagamento)} ctxFiscal={ctxFiscalAdmin} impressoras={impressoras} onMarcarPronto={(id) => updateOrderStatus(id, "ready")} />)}
          {ativo === "entregadores" && (precisaEmpresa ? avisoEmpresa : <EntregadoresAdmin lojaInfo={lojaInfo} orders={orders} usuarios={filtraLoja(users)} definirAcessos={definirAcessos} />)}
          {ativo === "cardapioext" && (precisaEmpresa ? avisoEmpresa : <CardapioExternoAdmin lojaInfo={lojaInfo} editarLoja={editarLoja} emitenteFiscalApi={emitenteFiscalApi} salvarConfigExterno={salvarConfigExterno} mesas={mesas} />)}
          {ativo === "minhaempresa" && (
            <MinhaEmpresaAdmin
              lojaInfo={lojaInfo}
              usuarios={usersLoja ?? users}
              produtos={products}
              formasPagamento={formasPagamento}
              categoriasDb={categoriasDb}
              comandas={comandasRegistradas}
              orders={orders}
              emitenteFiscalApi={emitenteFiscalApi}
            />
          )}
          </React.Suspense></SecaoErrorBoundary>)}
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Filtro de período + seletor de datas
// ════════════════════════════════════════════════════════════
function filtrarPedidosPorPeriodo(orders, periodo, ini, fim) {
  if (periodo === "tudo") return orders;
  const [a, b] = intervaloPeriodo(periodo, ini, fim);
  return orders.filter((o) => {
    if (!o.createdAtISO) return true;
    const d = new Date(o.createdAtISO);
    return d >= a && d <= b;
  });
}
function filtrarPesquisasPorPeriodo(pesquisas, periodo, ini, fim) {
  if (periodo === "tudo") return pesquisas;
  const [a, b] = intervaloPeriodo(periodo, ini, fim);
  return pesquisas.filter((p) => { if (!p.criadoEmISO) return true; const d = new Date(p.criadoEmISO); return d >= a && d <= b; });
}


function SeletorPeriodo({ periodo, setPeriodo, ini, setIni, fim, setFim }) {
  return <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />;
}

// `compact` (aditivo, default false) — versão mais enxuta e elegante do card,
// usada no Dashboard Gerencial (fonte/altura menores). As demais telas seguem
// idênticas ao passar sem a prop.
// `cor` (classe Tailwind) sobrepõe a cor do valor em qualquer tema (ex.:
// status da assinatura no Meu Plano). `escuro` troca o cartão inteiro para o
// tema escuro/dourado do Caixa (fora do .pp-admin-module) — os dois são
// independentes: sem nenhum dos dois, o card continua no padrão claro do admin.
function CardMetrica({ titulo, valor, sub, icon, variacao = null, compact = false, cor = null, escuro = false }) {
  return (
    <div className={`flex h-full min-w-0 flex-col rounded-2xl border ${escuro ? "border-white/10 bg-white/[0.04]" : "border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.05)]"} ${compact ? "p-3 sm:p-4" : "p-4 sm:p-5"}`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`min-w-0 text-[10.5px] font-semibold uppercase leading-snug tracking-wider ${escuro ? "text-slate-400" : "text-[#667085]"}`}>{titulo}</p>
        {icon && <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm [&>svg]:h-4 [&>svg]:w-4 ${escuro ? "bg-white/10 text-white" : "bg-[#012E46]/[0.07] text-[#012E46]"}`} aria-hidden="true">{icon}</span>}
      </div>
      <p className={`mt-1 text-xl font-semibold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] ${cor || (escuro ? "text-white" : "text-[#012E46]")}`}>{valor}</p>
      {variacao != null && (
        <p className="mt-1 text-[11px] font-semibold" style={{ color: variacao >= 0 ? (escuro ? "#34D399" : "#1F7A3D") : (escuro ? "#F87171" : "#C81E4A") }}>
          {variacao >= 0 ? "▲ +" : "▼ "}{variacao.toFixed(0)}% em relação ao período anterior
        </p>
      )}
      {sub && <p className={`mt-1 text-[11px] leading-snug ${escuro ? "text-slate-500" : "text-[#667085]"}`}>{sub}</p>}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Gestão de Acessos Operacionais — libera Pedidos/Cozinha/Bar/Caixa
//  por usuário (reaproveita ids_acesso; sem tabela nova). Marcador
//  "op_managed" sinaliza usuário configurado explicitamente.
// ════════════════════════════════════════════════════════════
function AcessosOperacionaisAdmin({ users = [], definirAcessos = async () => {} }) {
  const [busca, setBusca] = useState("");
  const elegiveis = users.filter((u) => !u.superAdmin);
  const termo = busca.trim().toLowerCase();
  const lista = (termo ? elegiveis.filter((u) => `${textoBuscaUsuario(u)} ${u.role}`.toLowerCase().includes(termo)) : elegiveis)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));

  // Aplica um novo conjunto de permissões efetivas, materializando os op_*
  function aplicar(user, eff) {
    const base = (user.accessIds || []).filter((id) => id !== "op_managed" && (id === "op_entregas" || !id.startsWith("op_")));
    const opIds = OP_MODULOS.filter((m) => eff[m.id]).map((m) => m.acesso);
    definirAcessos(user.id, [...base, "op_managed", ...opIds]);
  }
  const setModulo = (user, modId, val) => aplicar(user, { ...acessosOperacionais(user), [modId]: val });
  const setTotal = (user, val) => aplicar(user, { pedidos: val, cozinha: val, bar: val, caixa: val });
  function restaurarPadrao(user) {
    // Remove a configuração operacional → volta ao comportamento legado (acessos do usuário).
    definirAcessos(user.id, (user.accessIds || []).filter((id) => id !== "op_managed" && (id === "op_entregas" || !id.startsWith("op_"))));
  }

  return (
    <main className="space-y-5">
      <PageHeader icone={<IconPermissoes />} titulo="Acessos Operacionais"
        descricao="Libere Pedidos, Cozinha, Bar e Caixa para cada usuário. Acesso total libera todos os módulos. Use individual para operadores de um único setor."
        indicadores={[{ valor: elegiveis.length, rotulo: elegiveis.length === 1 ? "usuário" : "usuários" }]}
      />
      <div className={CARTAO_ADMIN}>
        <div className="relative mb-4">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar usuário..." className={CAMPO_BUSCA_ARREDONDADO_XL} />
        </div>
        {lista.length === 0 && <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum usuário encontrado.</p>}
        <div className="space-y-2">
          {lista.map((u) => {
            const eff = acessosOperacionais(u);
            const admin = !!u.superAdmin || (u.accessIds || []).includes("admin");
            return (
              <div key={u.id} className={CARTAO_USUARIO}>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={AVATAR_USUARIO}>{(u.name || "?").charAt(0)}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2"><p className={NOME_USUARIO}>{u.name}</p>{!u.active && <span className={SELO_INATIVO}>Inativo</span>}</div>
                      <p className="truncate text-[11px] text-[var(--pp-text-muted)]">{u.role || "Operador"}{rotuloAcesso(u) ? ` · ${rotuloAcesso(u)}` : ""}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {admin ? (
                      <span className={SELO_ACESSO_TOTAL}>⭐ Acesso total (admin)</span>
                    ) : (<>
                      <FilterChip size="sm" selected={eff.total} label="Acesso total" onClick={() => setTotal(u, !eff.total)} />
                      {OP_MODULOS.map((m) => (
                        <FilterChip key={m.id} size="sm" selected={eff[m.id]} icon={m.ic} label={m.label} onClick={() => setModulo(u, m.id, !eff[m.id])} />
                      ))}
                      <button onClick={() => restaurarPadrao(u)} title="Restaurar acesso padrão (legado)" className={BOTAO_PADRAO_LEGADO}>↺ Padrão</button>
                    </>)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-[var(--pp-text-muted)]">💡 Operadores com <b className="font-semibold text-[var(--pp-text-body)]">apenas 1 módulo</b> entram direto nele ao abrir a Operação Mobile; com mais de um, veem a <b className="font-semibold text-[var(--pp-text-body)]">Central Operacional</b>. Usuários nunca configurados aqui seguem os acessos atuais (Cozinha = quem tem "Cozinha"; Caixa = quem tem "Pagamento").</p>
      </div>
    </main>
  );
}

// ════════════════════════════════════════════════════════════
//  Cardápio QR — configuração por produto (seção 18 do briefing)
//  Reaproveita campos existentes do produto (visivel_qr, setor_id,
//  featured_order, ingredients, adicionais, categoria) — sem schema novo.
// ════════════════════════════════════════════════════════════
function CardapioQrConfigAdmin({ products = [], setores = [], salvarProdutoQr = async () => {}, irParaProdutos = () => {} }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos"); // todos | qr | foraqr | semsetor
  const setoresAtivos = setores.filter((s) => s.ativo !== false);
  const ehBebida = (p) => /bebida|drink|suco/i.test(p.category || "");
  const termo = busca.trim().toLowerCase();
  const lista = products
    .filter((p) => (termo ? `${p.name} ${p.category}`.toLowerCase().includes(termo) : true))
    .filter((p) => filtro === "todos" ? true : filtro === "qr" ? p.visivelQr !== false : filtro === "foraqr" ? p.visivelQr === false : filtro === "semsetor" ? !p.setorId : true)
    .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0) || String(a.name).localeCompare(String(b.name), "pt-BR"));
  const noQr = products.filter((p) => p.visivelQr !== false).length;
  const comSetor = products.filter((p) => p.setorId).length;
  const sugBebidas = products.filter(ehBebida).length;
  const inp = CAMPO_INPUT_CLS;

  return (
    <main className="space-y-5">
      <PageHeader icone={<IconQr />} titulo="Cardápio QR — Configuração"
        descricao="Defina o que aparece no QR Code da mesa, o setor responsável e a personalização de cada produto. Ingredientes e adicionais são gerenciados em Produtos."
        indicadores={[
          { valor: noQr, rotulo: "no QR", tom: "ok" },
          { valor: comSetor, rotulo: "com setor", tom: "gold" },
          { valor: sugBebidas, rotulo: "bebidas (sugestão)" },
        ]}
        acao={<PrimeButton variante="ghost" onClick={irParaProdutos}>Editar produtos</PrimeButton>}
      />

      <div className="pp-page-header rounded-[1.5rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className={`${inp} w-full pl-11`} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[["todos", "Todos"], ["qr", "No QR"], ["foraqr", "Fora do QR"], ["semsetor", "Sem setor"]].map(([k, l]) => (
              <FilterChip key={k} size="sm" selected={filtro === k} label={l} onClick={() => setFiltro(k)} />
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {lista.length === 0 && <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum produto encontrado.</p>}
          {lista.map((p) => {
            const noQrP = p.visivelQr !== false;
            const removivel = (p.ingredients || []).length > 0;
            const temExtras = (p.adicionais || []).length > 0;
            return (
              <div key={p.id} className={`rounded-2xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition ${noQrP ? "" : "opacity-60"}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <img src={p.imageUrl || fallbackImage} alt="" className="h-11 w-11 shrink-0 rounded-2xl object-cover" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--pp-text)]">{p.name}</p>
                      <p className="truncate text-[11px] text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · <b className="text-[#012E46]">{formatCurrency(p.price)}</b></p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {removivel && <span className="rounded-full border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[9px] font-semibold text-[#012E46]">remove ingredientes</span>}
                        {temExtras && <span className="rounded-full border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] px-2 py-0.5 text-[9px] font-semibold text-[#3F6420]">adicionais</span>}
                        {ehBebida(p) && <span className="rounded-full border border-[rgba(243,133,37,0.3)] bg-[var(--pp-destaque-soft)] px-2 py-0.5 text-[9px] font-semibold text-[#F38525]">sugestão bebida</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <select value={p.setorId ?? ""} onChange={(e) => salvarProdutoQr(p.id, { setorId: e.target.value ? Number(e.target.value) : null })} className={CAMPO_SELECT_CLS} title="Setor responsável">
                      <option value="">Sem setor</option>
                      {setoresAtivos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                    </select>
                    <button onClick={() => salvarProdutoQr(p.id, { visivelQr: !noQrP })}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${noQrP ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420] hover:bg-[rgba(94,140,49,0.2)]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.1)]"}`}>
                      {noQrP ? "✓ No QR" : "Fora do QR"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-[var(--pp-text-muted)]">💡 "Remove ingredientes", "adicionais" e "sugestão de bebida" são derivados do cadastro do produto (ingredientes, adicionais e categoria). Ajuste-os em <b className="text-[var(--pp-text-body)]">Produtos</b>.</p>
      </div>
    </main>
  );
}

// ════════════════════════════════════════════════════════════
//  Relatórios de vendas — filtros + exportação (Excel/PDF/imprimir)
// ════════════════════════════════════════════════════════════
// Limite de erro por seção: um crash em uma tela do admin mostra um aviso contido
// (com a mensagem do erro) em vez de derrubar o app inteiro (tela preta).
class SecaoErrorBoundary extends React.Component {
  constructor(p) { super(p); this.state = { erro: null }; }
  static getDerivedStateFromError(erro) { return { erro }; }
  componentDidCatch(erro, info) { console.error("Erro ao renderizar a seção do admin:", erro, info); }
  render() {
    if (this.state.erro) {
      return (
        <div className="rounded-[2rem] border border-red-400/25 bg-red-500/[0.06] p-8 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-2xl">⚠️</div>
          <h2 className="page-title text-lg font-semibold text-white">Não foi possível abrir esta tela</h2>
          <p className="mt-2 text-sm text-slate-300">Ocorreu um erro ao carregar esta seção. Tente novamente; se persistir, avise o suporte.</p>
          <p className="mt-2 break-words text-xs text-red-300/80">{String(this.state.erro?.message || this.state.erro)}</p>
          <button onClick={() => this.setState({ erro: null })} className="mt-4 rounded-2xl bg-gold-400 px-5 py-2.5 text-sm font-semibold text-blue-950 hover:bg-gold-300">Tentar novamente</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Relatório de clientes ─────────────────────────────────────
const COR_STATUS_CLIENTE = { novo: "#012E46", recorrente: "#2F9E52", recuperado: "#2A6F92", ativo: "#5591B0", risco: "#F38525", inativo: "#C81E4A", semDados: "#667085" };
const COLUNAS_CLIENTES = [
  ["cliente", "Cliente"], ["pedidosPeriodo", "Pedidos"], ["faturamentoPeriodo", "No período"], ["ticketPeriodo", "Ticket"],
  ["faturamentoTotal", "Histórico"], ["diasSemComprar", "Sem comprar"], ["status", "Status"], ["classificacao", "Classe"],
];

function RelatorioClientes({ orders, products, filtrados, periodo, ini, fim, lojaInfo }) {
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState({ campo: "faturamentoPeriodo", dir: "desc" });
  const [fStatus, setFStatus] = useState("todos");
  const [fClasse, setFClasse] = useState("todas");
  const [fCanal, setFCanal] = useState("todos");
  const [fForma, setFForma] = useState("todas");
  const [fGastoMin, setFGastoMin] = useState("");
  const [fGastoMax, setFGastoMax] = useState("");
  const [fTicketMin, setFTicketMin] = useState("");
  const [fTicketMax, setFTicketMax] = useState("");
  const [fPedidosMin, setFPedidosMin] = useState("");
  const [fDiasMin, setFDiasMin] = useState("");
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [perfil, setPerfil] = useState(null);
  const [toast, setToast] = useState({ texto: "", tipo: "success" });
  const [carregandoAcao, setCarregandoAcao] = useState(null);
  const [pedidoVisualizar, setPedidoVisualizar] = useState(null);
  const [cupomSel, setCupomSel] = useState(null);
  const POR_PAGINA = 10;

  const custoPorNome = Object.fromEntries(products.map((p) => [p.name, Number(p.cost) || 0]));
  const mapaProd = mapaDeProdutos(products);
  const chaveDe = (o) => o.customer || o.clienteTelefone;
  const historico = orders.reduce((m, o) => {
    const chave = chaveDe(o);
    if (o.status === "cancelled" || !chave) return m;
    if (!m[chave]) m[chave] = { telefone: null, pedidos: [] };
    m[chave].pedidos.push(o);
    if (!m[chave].telefone && o.clienteTelefone) m[chave].telefone = o.clienteTelefone;
    return m;
  }, {});
  const agora = Date.now();
  const topo = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  function analisar(chave) {
    const hist = historico[chave];
    const pagos = hist.pedidos.filter((o) => o.paymentStatus === "paid");
    const datas = hist.pedidos.map((o) => (o.createdAtISO ? new Date(o.createdAtISO) : null)).filter(Boolean).sort((a, b) => a - b);
    const primeira = datas[0] || null;
    const ultima = datas[datas.length - 1] || null;
    const penultima = datas.length >= 2 ? datas[datas.length - 2] : null;
    const faturamentoTotal = pagos.reduce((s, o) => s + totalComTaxa(o), 0);
    const contagem = { produto: {}, categoria: {}, hora: {}, forma: {}, mesa: {}, canal: {}, pares: {} };
    const somar = (grupo, k, n = 1) => { contagem[grupo][k] = (contagem[grupo][k] || 0) + n; };
    pagos.forEach((o) => {
      o.items.forEach((it) => { somar("produto", it.name, it.quantity); somar("categoria", mapaProd.get(it.name)?.categoria || "Outros", it.quantity); });
      if (o.createdAtISO) somar("hora", new Date(o.createdAtISO).getHours());
      somar("forma", o.pagamentoForma || "Não informado");
      if (o.table) somar("mesa", o.table);
      somar("canal", canalDoPedido(o));
      const nomes = Array.from(new Set(o.items.map((it) => it.name))).sort();
      for (let i = 0; i < nomes.length; i++) for (let j = i + 1; j < nomes.length; j++) somar("pares", `${nomes[i]} + ${nomes[j]}`);
    });
    const horaTop = topo(contagem.hora);
    const permanencias = pagos.map((o) => minutosEntreISO(o.createdAtISO, o.updatedAtISO)).filter((v) => v != null);
    const diasVida = primeira ? Math.max(1, (agora - primeira.getTime()) / 864e5) : null;
    return {
      telefone: hist.telefone, totalPedidosVida: hist.pedidos.length, primeira, ultima, penultima,
      diasSemComprar: ultima ? Math.floor((agora - ultima.getTime()) / 864e5) : null,
      faturamentoTotal, ticketMedioVida: pagos.length ? faturamentoTotal / pagos.length : 0,
      maiorCompra: pagos.length ? Math.max(...pagos.map((o) => totalComTaxa(o))) : 0,
      lucroGerado: margemDosPedidos(pagos, mapaProd).margem ?? 0,
      frequenciaMensal: diasVida && hist.pedidos.length > 1 ? hist.pedidos.length / (diasVida / 30) : null,
      parFavorito: topo(contagem.pares), produtoFavorito: topo(contagem.produto), categoriaFavorita: topo(contagem.categoria),
      horarioPreferido: horaTop != null ? `${String(horaTop).padStart(2, "0")}h` : null,
      formaPagamentoFavorita: topo(contagem.forma), mesaFavorita: topo(contagem.mesa),
      canalPredominante: topo(contagem.canal) || "—",
      tempoMedioPermanencia: mediaDe(permanencias),
      ultimosPedidos: [...hist.pedidos].sort((x, y) => new Date(y.createdAtISO || 0) - new Date(x.createdAtISO || 0)).slice(0, 50)
        .map((o) => ({ id: o.id, quando: o.createdAtISO ? new Date(o.createdAtISO) : null, valor: totalComTaxa(o), status: o.status, pago: o.paymentStatus === "paid", pedidoObj: o })),
    };
  }

  const resumirPorCliente = (lista) => lista.reduce((m, o) => {
    const chave = chaveDe(o);
    if (o.status === "cancelled" || !chave) return m;
    if (!m[chave]) m[chave] = { pedidos: 0, pagos: 0, faturamento: 0, ultimo: null };
    m[chave].pedidos += 1;
    if (o.paymentStatus === "paid") { m[chave].pagos += 1; m[chave].faturamento += totalComTaxa(o); }
    const d = o.createdAtISO ? new Date(o.createdAtISO) : null;
    if (d && (!m[chave].ultimo || d > m[chave].ultimo)) m[chave].ultimo = d;
    return m;
  }, {});
  const noPeriodo = resumirPorCliente(filtrados);
  const antes = resumirPorCliente(pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim)));
  const [inicioP, fimP] = intervaloPeriodo(periodo, ini, fim);
  const dentro = (d) => d && inicioP.getTime() > 0 && d >= inicioP && d <= fimP;

  function statusDe(c) {
    if (dentro(c.primeira)) return "novo";
    if (c.diasSemComprar == null) return "semDados";
    if (c.totalPedidosVida >= 2 && c.penultima && dentro(c.ultima) && (c.ultima - c.penultima) / 864e5 > 30) return "recuperado";
    if (c.diasSemComprar > 30) return "inativo";
    if (c.diasSemComprar > 15) return "risco";
    return c.totalPedidosVida > 1 ? "recorrente" : "ativo";
  }

  const base = Object.entries(noPeriodo).map(([cliente, p]) => ({
    cliente, pedidosPeriodo: p.pedidos, faturamentoPeriodo: p.faturamento, ticketPeriodo: p.pagos ? p.faturamento / p.pagos : 0,
    ultimaCompraPeriodo: p.ultimo, ...analisar(cliente),
  }));
  const porValor = [...base].sort((a, b) => b.faturamentoTotal - a.faturamentoTotal);
  const classeDe = Object.fromEntries(porValor.map((c, i) => {
    const posicao = (i + 1) / porValor.length;
    return [c.cliente, posicao <= 0.1 ? "vip" : posicao <= 0.3 ? "ouro" : posicao <= 0.6 ? "prata" : "bronze"];
  }));
  const maiorHistorico = porValor[0]?.faturamentoTotal || 0;
  const resumo = resumoVendas(filtrados, products);
  function pontuar(c) {
    if (!c.totalPedidosVida || c.diasSemComprar == null) return null;
    const recencia = c.diasSemComprar <= 7 ? 25 : c.diasSemComprar >= 60 ? 0 : Math.round(25 * (1 - (c.diasSemComprar - 7) / 53));
    const frequencia = Math.min(25, c.totalPedidosVida * 5);
    const ticket = resumo.ticket > 0 ? Math.min(25, Math.round((c.ticketMedioVida / resumo.ticket) * 12.5)) : 0;
    const valor = maiorHistorico > 0 ? Math.min(25, Math.round((c.faturamentoTotal / maiorHistorico) * 25)) : 0;
    return Math.max(0, Math.min(100, recencia + frequencia + ticket + valor));
  }
  const ranking = base.map((c) => {
    const ant = antes[c.cliente] || null;
    const status = statusDe(c);
    const score = pontuar(c);
    const scoreClassificacao = score == null ? null : status === "inativo" || score < 20 ? "Inativo" : score >= 80 ? "VIP" : score >= 60 ? "Frequente" : score >= 40 ? "Em crescimento" : "Em risco";
    return {
      ...c, status, score, scoreClassificacao, classificacao: classeDe[c.cliente], frequente: c.pedidosPeriodo >= 3,
      ticketAnterior: ant?.pagos ? ant.faturamento / ant.pagos : null,
      variacaoFaturamento: ant ? variacaoPct(c.faturamentoPeriodo, ant.faturamento) : null,
      variacaoPedidos: ant ? c.pedidosPeriodo - ant.pedidos : null,
    };
  });

  const pagosIdent = resumo.pagos.filter(chaveDe);
  const fatIdent = pagosIdent.reduce((s, o) => s + totalComTaxa(o), 0);
  const recorrentes = ranking.filter((c) => c.totalPedidosVida > 1);
  const intervalos = recorrentes.filter((c) => c.primeira && c.ultima).map((c) => (c.ultima - c.primeira) / 864e5 / (c.totalPedidosVida - 1));
  const topoConc = concentracao(ranking.map((c) => c.faturamentoPeriodo));
  const contar = (f) => ranking.filter(f).length;
  const faixa = (rotulo, f) => ({ rotulo, valor: contar(f) });

  const maisValiosos = [...ranking].sort((a, b) => b.faturamentoPeriodo - a.faturamentoPeriodo).filter((c) => c.faturamentoPeriodo > 0).slice(0, 8);
  const acoes = [
    { id: "vip", titulo: "VIP sem comprar há 30+ dias", acao: "Contato pessoal e oferta de volta.", lista: ranking.filter((c) => c.classificacao === "vip" && c.diasSemComprar > 30) },
    { id: "inativo", titulo: "Sem retorno há 30+ dias", acao: "Enviar oferta de reativação.", lista: ranking.filter((c) => c.diasSemComprar > 30 && c.classificacao !== "vip") },
    { id: "risco", titulo: "Em risco (16 a 30 dias)", acao: "Lembrar antes que esfrie.", lista: ranking.filter((c) => c.status === "risco") },
    { id: "ticket", titulo: "Ticket caiu mais de 30%", acao: "Sugerir combo ou adicional.", lista: ranking.filter((c) => c.ticketAnterior != null && c.ticketPeriodo < c.ticketAnterior * 0.7) },
    { id: "uma", titulo: "Compraram uma única vez", acao: "Incentivar a segunda visita.", lista: ranking.filter((c) => c.totalPedidosVida === 1 && c.status !== "inativo") },
  ].filter((g) => g.lista.length);

  const canais = Array.from(new Set(ranking.map((c) => c.canalPredominante))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const formas = Array.from(new Set(ranking.map((c) => c.formaPagamentoFavorita).filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const termo = busca.trim().toLowerCase();
  const numero = (v) => Number(String(v).replace(",", "."));
  // Pedidos de cada cliente (pelo telefone) para a busca achar por Pedido Nº, pix, externo…
  const pedidosPorTelefone = {};
  for (const o of orders) { const d = String(o.clienteTelefone || "").replace(/\D/g, ""); if (d) (pedidosPorTelefone[d] = pedidosPorTelefone[d] || []).push(o); }
  const filtradosRanking = ranking.filter((c) => {
    if (termo && !itemCombinaBusca(busca, [c.cliente, c.telefone, String(c.telefone || "").replace(/\D/g, ""), c.canalPredominante, c.formaPagamentoFavorita, c.status, c.classificacao], c.pedidos || pedidosPorTelefone[String(c.telefone || "").replace(/\D/g, "")] || [])) return false;
    if (fStatus !== "todos" && c.status !== fStatus) return false;
    if (fClasse !== "todas" && c.classificacao !== fClasse) return false;
    if (fCanal !== "todos" && c.canalPredominante !== fCanal) return false;
    if (fForma !== "todas" && c.formaPagamentoFavorita !== fForma) return false;
    if (fGastoMin && c.faturamentoTotal < numero(fGastoMin)) return false;
    if (fGastoMax && c.faturamentoTotal > numero(fGastoMax)) return false;
    if (fTicketMin && c.ticketPeriodo < numero(fTicketMin)) return false;
    if (fTicketMax && c.ticketPeriodo > numero(fTicketMax)) return false;
    if (fPedidosMin && c.pedidosPeriodo < Number(fPedidosMin)) return false;
    if (fDiasMin && (c.diasSemComprar == null || c.diasSemComprar < Number(fDiasMin))) return false;
    return true;
  });
  const ordenados = [...filtradosRanking].sort((x, y) => {
    const dir = ordenacao.dir === "asc" ? 1 : -1;
    const campo = ordenacao.campo;
    if (campo === "cliente" || campo === "status" || campo === "classificacao") return dir * String(x[campo] ?? "").localeCompare(String(y[campo] ?? ""), "pt-BR");
    return dir * ((x[campo] ?? 0) - (y[campo] ?? 0));
  });
  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = ordenados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, busca, fStatus, fClasse, fCanal, fForma, fGastoMin, fGastoMax, fTicketMin, fTicketMax, fPedidosMin, fDiasMin, ordenacao]);

  const filtrosAtivos = fStatus !== "todos" || fClasse !== "todas" || fCanal !== "todos" || fForma !== "todas"
    || !!fGastoMin || !!fGastoMax || !!fTicketMin || !!fTicketMax || !!fPedidosMin || !!fDiasMin;
  function limparFiltros() {
    setFStatus("todos"); setFClasse("todas"); setFCanal("todos"); setFForma("todas");
    setFGastoMin(""); setFGastoMax(""); setFTicketMin(""); setFTicketMax(""); setFPedidosMin(""); setFDiasMin("");
  }
  const ordenarPor = (campo) => setOrdenacao((o) => (o.campo === campo ? { campo, dir: o.dir === "desc" ? "asc" : "desc" } : { campo, dir: "desc" }));
  const abrirPorNome = (nome) => setPerfil(ranking.find((c) => c.cliente === nome) || null);

  // Telefone válido = DDD + número (10 ou 11 dígitos).
  const telefoneValido = (telefone) => {
    const digitos = String(telefone || "").replace(/\D/g, "");
    return digitos.length >= 10 && digitos.length <= 11 ? digitos : null;
  };
  function avisar(texto, tipo = "success") {
    setToast({ texto, tipo });
    setTimeout(() => setToast({ texto: "", tipo: "success" }), 2000);
  }
  async function copiar(chaveAcao, texto, sucesso) {
    setCarregandoAcao(chaveAcao);
    try { await navigator.clipboard.writeText(texto); avisar(sucesso); }
    catch { avisar("Não foi possível copiar.", "error"); }
    finally { setCarregandoAcao(null); }
  }
  function copiarTelefone(c) {
    if (!telefoneValido(c.telefone)) { avisar("Cliente sem telefone válido cadastrado.", "error"); return; }
    copiar(`telefone:${c.cliente}`, c.telefone, "Telefone copiado.");
  }
  function copiarCadastro(c) {
    copiar(`cadastro:${c.cliente}`, [
      `Nome: ${c.cliente}`, `Telefone: ${c.telefone || "—"}`, `Total de pedidos: ${c.totalPedidosVida}`,
      `Faturamento: ${formatCurrency(c.faturamentoTotal)}`, `Ticket médio: ${formatCurrency(c.ticketMedioVida)}`,
      `Última compra: ${c.ultima ? c.ultima.toLocaleDateString("pt-BR") : "—"}`, `Status: ${CLIENTE_STATUS[c.status]?.label || c.status}`,
    ].join("\n"), "Cadastro copiado.");
  }
  function abrirWhatsApp(c) {
    const digitos = telefoneValido(c.telefone);
    if (!digitos) { avisar("Cliente sem telefone válido cadastrado.", "error"); return; }
    window.open(`https://wa.me/55${digitos}?text=${encodeURIComponent(`Olá, ${c.cliente}. Tudo bem? Estamos entrando em contato pelo Pedido Prime.`)}`, "_blank");
  }
  function exportarHistorico(c) {
    if (!c.ultimosPedidos?.length) { avisar("Este cliente não tem pedidos para exportar.", "error"); return; }
    baixarCsv(`historico-${c.cliente.replace(/[^a-z0-9]+/gi, "-")}.csv`,
      ["Cupom", "Data", "Valor", "Status", "Mesa/Canal", "Itens", "Forma de pagamento"],
      c.ultimosPedidos.map((p) => [p.id, p.quando ? p.quando.toLocaleString("pt-BR") : "", Number(p.valor.toFixed(2)), statusMap[p.status]?.label || p.status,
        p.pedidoObj?.table || "Balcão", p.pedidoObj?.items?.reduce((s, it) => s + it.quantity, 0) || 0, p.pedidoObj?.pagamentoForma || ""]));
    avisar("Histórico exportado.");
  }
  function exportarClientes() {
    baixarCsv(`relatorio-clientes-${periodo}.csv`,
      ["Cliente", "Telefone", "Pedidos no período", "Faturamento no período", "Pedidos na vida", "Faturamento histórico", "Ticket médio", "Margem estimada", "Primeira compra", "Última compra", "Status", "Classificação", "Canal", "Forma de pagamento"],
      ordenados.map((c) => [c.cliente, c.telefone || "", c.pedidosPeriodo, Number(c.faturamentoPeriodo.toFixed(2)), c.totalPedidosVida, Number(c.faturamentoTotal.toFixed(2)), Number(c.ticketMedioVida.toFixed(2)), Number(c.lucroGerado.toFixed(2)),
        c.primeira ? c.primeira.toLocaleDateString("pt-BR") : "", c.ultima ? c.ultima.toLocaleDateString("pt-BR") : "", CLIENTE_STATUS[c.status]?.label || c.status, CLIENTE_TIER[c.classificacao]?.label || "", c.canalPredominante, c.formaPagamentoFavorita || ""]));
  }
  const botoesDoCliente = (c) => {
    const temTelefone = !!telefoneValido(c.telefone);
    const semTelefone = "Sem telefone válido cadastrado";
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <IconAcaoCliente icone={<Eye className="h-4 w-4" />} label="Ver perfil" onClick={() => setPerfil(c)} />
        <IconAcaoCliente icone={<MessageCircle className="h-4 w-4" />} label={temTelefone ? "Enviar WhatsApp" : semTelefone} disabled={!temTelefone} onClick={() => abrirWhatsApp(c)} />
        <IconAcaoCliente icone={<Phone className="h-4 w-4" />} label={temTelefone ? "Copiar telefone" : semTelefone} disabled={!temTelefone} carregando={carregandoAcao === `telefone:${c.cliente}`} onClick={() => copiarTelefone(c)} />
        <IconAcaoCliente icone={<Copy className="h-4 w-4" />} label="Copiar cadastro" carregando={carregandoAcao === `cadastro:${c.cliente}`} onClick={() => copiarCadastro(c)} />
      </div>
    );
  };
  const diasTexto = (c) => (c.diasSemComprar == null ? "—" : c.diasSemComprar === 0 ? "hoje" : `${c.diasSemComprar} dia(s)`);
  const contagemClientes = (v) => `${v} cliente(s)`;
  const filtroTexto = (rotulo, valor, definir, dica, modo = "decimal") => (
    <div><label className={ROTULO_FILTRO}>{rotulo}</label><input value={valor} onChange={(e) => definir(e.target.value.replace(modo === "decimal" ? /[^\d.,]/g : /[^\d]/g, ""))} placeholder={dica} inputMode={modo} className={CAMPO_FILTRO} aria-label={rotulo} /></div>
  );
  const filtroLista = (rotulo, valor, definir, opcoes) => (
    <div><label className={ROTULO_FILTRO}>{rotulo}</label><DropdownSelect ariaLabel={rotulo} valor={valor} onSelecionar={definir} className={`${CAMPO_FILTRO} flex items-center justify-between text-left`} opcoes={opcoes} /></div>
  );

  return (
    <div className="space-y-3">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarClientes} disabled={!ordenados.length}>Exportar CSV</BotaoAcao>
      </BarraDeAcoes>
      {toast.texto && (
        <div role="status" aria-live="polite" className="pp-anim-fade fixed bottom-5 left-1/2 z-[200] w-[calc(100%-2.5rem)] max-w-sm -translate-x-1/2 rounded-xl border bg-white px-4 py-3 text-xs font-semibold shadow-[0_12px_32px_rgba(13,27,42,0.16)]"
          style={{ borderColor: toast.tipo === "error" ? "#C81E4A" : "#2F9E52", color: toast.tipo === "error" ? "#C81E4A" : "#1F7A3D" }}>
          {toast.texto}
        </div>
      )}

      <GradeIndicadores colunas={6}>
        <Indicador rotulo="Clientes identificados" valor={ranking.length.toLocaleString("pt-BR")} icone={Users} detalhe="Com nome ou telefone no pedido" />
        <Indicador rotulo="Clientes novos" valor={periodo === "tudo" ? "—" : contar((c) => c.status === "novo")} icone={UserPlus} detalhe={periodo === "tudo" ? "Escolha um período" : "Primeira compra no período"} />
        <Indicador rotulo="Fidelização" valor={ranking.length ? `${Math.round((recorrentes.length / ranking.length) * 100)}%` : "—"} icone={Repeat} detalhe={`${recorrentes.length} compraram mais de uma vez`} />
        <Indicador rotulo="Valor médio por cliente" valor={ranking.length ? formatCurrency(ranking.reduce((s, c) => s + c.faturamentoTotal, 0) / ranking.length) : "—"} icone={Wallet} detalhe="Histórico completo" />
        <Indicador rotulo="Intervalo entre compras" valor={intervalos.length ? `${Math.round(mediana(intervalos))} dia(s)` : "—"} icone={Clock} detalhe="Mediana de quem voltou" />
        <Indicador rotulo="Concentração" valor={topoConc ? `${Math.round(topoConc.participacao)}%` : "—"} icone={Crown} detalhe={topoConc ? `das vendas vêm de ${topoConc.clientes} cliente(s) (top 20%)` : "Sem vendas identificadas"} />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Vendas com cliente identificado" descricao="Quanto do faturamento dá para acompanhar">
          <Composicao vazio="Nenhuma venda no período."
            partes={[
              { rotulo: "Identificadas", valor: fatIdent, cor: "#012E46", detalhe: `${pagosIdent.length} pedido(s)` },
              { rotulo: "Sem identificação", valor: Math.max(0, resumo.faturamento - fatIdent), cor: "#F38525", detalhe: `${resumo.qtdPagos - pagosIdent.length} pedido(s) · peça nome ou telefone no fechamento` },
            ]} />
        </Cartao>
        <Cartao titulo="Situação da base" descricao="Clientes que compraram no período">
          <Composicao formatar={contagemClientes} vazio="Sem clientes identificados."
            partes={["novo", "recorrente", "recuperado", "ativo", "risco", "inativo", "semDados"].map((s) => ({
              rotulo: s === "semDados" ? "Sem data" : CLIENTE_STATUS[s].label, valor: contar((c) => c.status === s), cor: COR_STATUS_CLIENTE[s],
            })).filter((p) => p.valor > 0)} />
        </Cartao>
        <Cartao titulo="Frequência de compra" descricao="Pedidos de cada cliente em todo o histórico">
          <GraficoColunas formatar={contagemClientes} formatarEixo={(v) => v} destacarMaior={false} rotuloMaior="Mais comum"
            dados={[faixa("1", (c) => c.totalPedidosVida === 1), faixa("2–4", (c) => c.totalPedidosVida >= 2 && c.totalPedidosVida <= 4), faixa("5–10", (c) => c.totalPedidosVida >= 5 && c.totalPedidosVida <= 10), faixa("11+", (c) => c.totalPedidosVida > 10)]} />
        </Cartao>
        <Cartao titulo="Faixa de ticket" descricao="Ticket médio de cada cliente (R$)">
          <GraficoColunas formatar={contagemClientes} formatarEixo={(v) => v} destacarMaior={false} rotuloMaior="Mais comum"
            dados={[faixa("até 30", (c) => c.ticketMedioVida > 0 && c.ticketMedioVida <= 30), faixa("30–70", (c) => c.ticketMedioVida > 30 && c.ticketMedioVida <= 70), faixa("70–150", (c) => c.ticketMedioVida > 70 && c.ticketMedioVida <= 150), faixa("150+", (c) => c.ticketMedioVida > 150)]} />
        </Cartao>
        <Cartao titulo="Clientes que mais compraram" descricao="No período · toque para abrir o perfil">
          <Ranking vazio="Sem clientes identificados no período." aoClicar={(i) => abrirPorNome(i.chave)}
            itens={maisValiosos.map((c) => ({ chave: c.cliente, rotulo: c.cliente, valor: c.faturamentoPeriodo, detalhe: `${c.pedidosPeriodo} pedido(s)${c.produtoFavorito ? ` · prefere ${c.produtoFavorito}` : ""}` }))} />
        </Cartao>
        <Cartao titulo="Ações sugeridas" descricao="Quem procurar e por quê">
          {acoes.length === 0 ? <Vazio titulo="Nenhuma ação pendente." dica="Sem clientes em risco no período." /> : (
            <ul className="space-y-2">
              {acoes.map((g) => (
                <li key={g.id} className="rounded-xl border border-[var(--pp-border)] p-3">
                  <p className="flex items-baseline justify-between gap-2 text-[13px] font-semibold text-[#012E46]"><span>{g.titulo}</span><span>{g.lista.length}</span></p>
                  <p className="text-xs text-[var(--pp-text-muted)]">{g.acao}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {g.lista.slice(0, 4).map((c) => (
                      <button key={c.cliente} type="button" onClick={() => setPerfil(c)} className="max-w-full truncate rounded-full border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]">{c.cliente}</button>
                    ))}
                    {g.lista.length > 4 && <span className="self-center text-[11px] text-[var(--pp-text-muted)]">+{g.lista.length - 4}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <Cartao titulo="Todos os clientes" descricao={`${ordenados.length} cliente(s) identificado(s) no período`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, telefone, Pedido Nº, pix, externo…" aria-label="Buscar cliente" className={`${CAMPO_FILTRO} min-w-0 flex-1`} />
          <BotaoAcao icone={SlidersHorizontal} ativo={mostrarFiltros || filtrosAtivos} aria-expanded={mostrarFiltros} onClick={() => setMostrarFiltros((v) => !v)}>Filtros{filtrosAtivos ? " •" : ""}</BotaoAcao>
        </div>
        {mostrarFiltros && (
          <div className="pp-anim-fade mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {filtroLista("Status", fStatus, setFStatus, [{ valor: "todos", rotulo: "Todos" }, ...Object.keys(CLIENTE_STATUS).map((s) => ({ valor: s, rotulo: CLIENTE_STATUS[s].label }))])}
            {filtroLista("Classificação", fClasse, setFClasse, [{ valor: "todas", rotulo: "Todas" }, ...Object.keys(CLIENTE_TIER).map((s) => ({ valor: s, rotulo: CLIENTE_TIER[s].label }))])}
            {filtroLista("Canal", fCanal, setFCanal, [{ valor: "todos", rotulo: "Todos" }, ...canais.map((c) => ({ valor: c, rotulo: c }))])}
            {filtroLista("Forma de pagamento", fForma, setFForma, [{ valor: "todas", rotulo: "Todas" }, ...formas.map((c) => ({ valor: c, rotulo: c }))])}
            {filtroTexto("Gasto mínimo", fGastoMin, setFGastoMin, "R$ 0")}
            {filtroTexto("Gasto máximo", fGastoMax, setFGastoMax, "R$ 999")}
            {filtroTexto("Ticket mínimo", fTicketMin, setFTicketMin, "R$ 0")}
            {filtroTexto("Ticket máximo", fTicketMax, setFTicketMax, "R$ 999")}
            {filtroTexto("Pedidos (mín.)", fPedidosMin, setFPedidosMin, "0", "numeric")}
            {filtroTexto("Dias sem comprar (mín.)", fDiasMin, setFDiasMin, "0", "numeric")}
            {filtrosAtivos && <button type="button" onClick={limparFiltros} className="col-span-2 text-left text-xs font-semibold text-[#012E46] underline lg:col-span-4">Limpar filtros</button>}
          </div>
        )}

        {visiveis.length === 0 ? (
          <Vazio titulo={ranking.length ? "Nenhum cliente encontrado." : "Nenhum cliente identificado no período."} dica={ranking.length ? "Ajuste a busca ou os filtros." : undefined} />
        ) : (
          <>
            <label className="mb-2 block xl:hidden">
              <span className={ROTULO_FILTRO}>Ordenar por</span>
              <select value={ordenacao.campo} onChange={(e) => setOrdenacao({ campo: e.target.value, dir: ["cliente", "status", "classificacao"].includes(e.target.value) ? "asc" : "desc" })} className={CAMPO_FILTRO}>
                {COLUNAS_CLIENTES.map(([campo, rotulo]) => <option key={campo} value={campo}>{rotulo}</option>)}
              </select>
            </label>
            <ul className="grid gap-2 md:grid-cols-2 xl:hidden">
              {visiveis.map((c) => (
                <li key={c.cliente} className="min-w-0 rounded-xl border border-[var(--pp-border)] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button type="button" onClick={() => setPerfil(c)} className="text-left text-sm font-semibold text-[#012E46] [overflow-wrap:anywhere]">{c.cliente}</button>
                      <p className="text-[11px] text-[var(--pp-text-muted)]">{c.telefone || "Sem telefone"}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1"><BadgeCliente mapa={CLIENTE_STATUS} chave={c.status} /><BadgeCliente mapa={CLIENTE_TIER} chave={c.classificacao} /></div>
                  </div>
                  <dl className="my-2 grid grid-cols-3 gap-2">
                    <Dado rotulo="No período">{formatCurrency(c.faturamentoPeriodo)}</Dado>
                    <Dado rotulo="Pedidos">{c.pedidosPeriodo}</Dado>
                    <Dado rotulo="Última">{diasTexto(c)}</Dado>
                  </dl>
                  {botoesDoCliente(c)}
                </li>
              ))}
            </ul>
            <table className="hidden w-full border-collapse text-[13px] xl:table">
              <thead className="text-[10px] uppercase tracking-wider text-[var(--pp-text-muted)]">
                <tr>
                  {COLUNAS_CLIENTES.map(([campo, rotulo]) => (
                    <th key={campo} aria-sort={ordenacao.campo === campo ? (ordenacao.dir === "asc" ? "ascending" : "descending") : "none"} className="border-b border-[var(--pp-border)] px-2 py-2 text-left">
                      <button type="button" onClick={() => ordenarPor(campo)} className="font-semibold uppercase hover:text-[#012E46]">{rotulo}{ordenacao.campo === campo ? (ordenacao.dir === "desc" ? " ▼" : " ▲") : ""}</button>
                    </th>
                  ))}
                  <th className="border-b border-[var(--pp-border)] px-2 py-2 text-left">Ações</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {visiveis.map((c) => (
                  <tr key={c.cliente} onClick={() => setPerfil(c)} className="cursor-pointer border-b border-[#F1F4F6] hover:bg-[rgba(1,46,70,0.04)]">
                    <td className="px-2 py-2"><span className="block font-semibold text-[#012E46]">{c.cliente}</span><span className="block text-[11px] text-[var(--pp-text-muted)]">{c.telefone || "—"}</span></td>
                    <td className="px-2 py-2 text-[var(--pp-text-body)]">{c.pedidosPeriodo}</td>
                    <td className="px-2 py-2 font-semibold text-[#012E46]">{formatCurrency(c.faturamentoPeriodo)}</td>
                    <td className="px-2 py-2 text-[var(--pp-text-muted)]">{formatCurrency(c.ticketPeriodo)}</td>
                    <td className="px-2 py-2 text-[var(--pp-text-body)]">{formatCurrency(c.faturamentoTotal)}</td>
                    <td className="px-2 py-2 text-[var(--pp-text-muted)]">{diasTexto(c)}</td>
                    <td className="px-2 py-2"><BadgeCliente mapa={CLIENTE_STATUS} chave={c.status} /></td>
                    <td className="px-2 py-2"><BadgeCliente mapa={CLIENTE_TIER} chave={c.classificacao} /></td>
                    <td className="px-2 py-2">{botoesDoCliente(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <Paginador pagina={paginaAtual} total={ordenados.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="cliente(s)" />
      </Cartao>

      {perfil && (
        <ClientePerfilPainel cliente={perfil} onFechar={() => setPerfil(null)}
          onWhatsApp={abrirWhatsApp} onCopiarTelefone={copiarTelefone}
          onAbrirCupom={setPedidoVisualizar} onExportarHistorico={exportarHistorico} />
      )}
      {pedidoVisualizar && (
        <ModalVisualizarCupom pedido={pedidoVisualizar} lojaInfo={lojaInfo} custoPorNome={custoPorNome}
          onFechar={() => setPedidoVisualizar(null)}
          onReimprimir={() => { setCupomSel(pedidoVisualizar); setPedidoVisualizar(null); }}
          onEnviar={() => { setCupomSel(pedidoVisualizar); setPedidoVisualizar(null); }} />
      )}
      {cupomSel && <CupomNaoFiscalModal pedido={cupomSel} lojaInfo={lojaInfo} onFechar={() => setCupomSel(null)} />}
    </div>
  );
}

// ── Relatórios: cabeçalho, período e abas ─────────────────────
const ROTULOS_PERIODO = { hoje: "Hoje", ontem: "Ontem", "7": "Últimos 7 dias", "15": "Últimos 15 dias", "30": "Últimos 30 dias", mes: "Este mês", tudo: "Todo o período" };
const DESCRICAO_RELATORIO = {
  geral: "Resultado do período: quanto, quando e por onde você vende.",
  vendas: "Produtos, categorias e combinações que mais faturam.",
  canais: "Quanto cada canal representa nos pedidos, com o período anterior.",
  quilo: "Quilos, pratos e horário de pico do buffet.",
  cupom: "Cada venda paga: valores, tempos e itens.",
  estoque: "Situação, reposição e dinheiro parado em estoque.",
  clientes: "Quem compra, com que frequência e quem procurar.",
  permanencia: "Quanto tempo cada atendimento leva até o pagamento.",
  satisfacao: "Notas, NPS e comentários da pesquisa.",
};

function AtalhoRelatorio({ icone: Icone, titulo, texto, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className="flex min-w-0 items-start gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3 text-left transition hover:border-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/10 text-[#012E46]"><Icone className="h-4 w-4" aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#012E46]">{titulo}</span>
        <span className="block text-[11px] leading-snug text-[var(--pp-text-muted)]">{texto}</span>
      </span>
    </button>
  );
}

/** Alterna entre as duas visões de uma aba de relatório. */
function AlternarVisao({ rotulo, valor, onMudar, opcoes }) {
  return (
    <div role="group" aria-label={rotulo} className="pp-filter-panel flex flex-wrap gap-2">
      {opcoes.map(([id, texto]) => <FilterChip key={id} size="sm" selected={valor === id} label={texto} onClick={() => onMudar(id)} />)}
    </div>
  );
}

function RelatoriosAdmin({ orders, products, lojaInfo, pesquisas = [], irParaMesas = () => {}, irParaProdutos = () => {}, currentUser = null, aba: abaProp = "geral", onAbaChange = () => {}, vendePorPeso = false }) {
  const [periodo, setPeriodo] = useState("7");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  // Controlado pelo App (Microgate 03) — fonte única de verdade é o estado
  // central integrado à URL; nenhum useState local para a aba aqui. Sub
  // inválido/ausente cai em "geral" (mesmo fallback do contrato de rota).
  // "quilo" (Vendas por quilo) só para loja com produto por peso; sem isso cai na Visão geral.
  const aba = ehIdRelatorioValido(abaProp) && relatorioVisivelNaLoja(abaProp, { vendePorPeso }) ? abaProp : "geral"; // geral | vendas | quilo | cupom | estoque | clientes | permanencia | satisfacao
  const [drill, setDrill] = useState(null);  // produto clicado → cupons
  const [visaoVendas, setVisaoVendas] = useState("analise");   // analise | historico
  const [visaoEstoque, setVisaoEstoque] = useState("situacao"); // situacao | movimentos
  const dados = useDadosVendas();

  const filtrados = useMemo(() => filtrarPedidosPorPeriodo(orders, periodo, ini, fim), [orders, periodo, ini, fim]);
  const rotuloPeriodo = periodo === "periodo" ? `${formatarDataBR(ini) || "início"} a ${formatarDataBR(fim) || "hoje"}` : ROTULOS_PERIODO[periodo];
  const comum = { orders, products, filtrados, periodo, ini, fim, lojaInfo };
  // Cupons (pedidos pagos) que contêm um determinado produto
  const verCupons = (nome) => setDrill({ nome, cupons: filtrados.filter((o) => ehPago(o) && o.items.some((it) => it.name === nome)) });

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h2 className="page-title flex items-center gap-2.5 text-xl font-semibold tracking-tight text-dash-navy">
            <span className={ICONE_LARANJA_9}><IconRelatorios /></span>
            {aba === "geral" ? "Relatórios" : `Relatórios — ${RELATORIOS_SUBMENU_LABELS[aba]}`}
          </h2>
          <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">{DESCRICAO_RELATORIO[aba]}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          <div className="pp-filter-panel min-w-0">
            <SeletorPeriodo periodo={periodo} setPeriodo={setPeriodo} ini={ini} setIni={setIni} fim={fim} setFim={setFim} />
          </div>
          <SituacaoDados dados={dados} />
        </div>
      </div>

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && orders.length === 0 ? <Carregando /> : (
        // RelatorioVisaoGeral/RelatorioVendas/HistoricoVendas/MovimentacoesEstoque
        // são React.lazy() sem Suspense próprio: sem este, a 1ª visita a cada
        // aba (chunk ainda não baixado) bolhava pro Suspense raiz (main.jsx) e
        // apagava a tela inteira (cabeçalho, menu) em vez de só este painel.
        <React.Suspense fallback={<FallbackPainel rotulo="Abrindo o relatório…" />}>
        <>
          {aba === "geral" && (
            <>
              <RelatorioVisaoGeral {...comum} irParaMesas={irParaMesas} irParaVendas={() => onAbaChange("vendas")} />
              <nav aria-label="Outros relatórios" className="grid gap-2 min-[400px]:grid-cols-2 lg:grid-cols-3">
                <AtalhoRelatorio icone={Store} titulo="Canais" texto="Entrega, WhatsApp, balcão, mesa…" onClick={() => onAbaChange("canais")} />
                <AtalhoRelatorio icone={ShoppingBag} titulo="Vendas" texto="Produtos e curva ABC" onClick={() => onAbaChange("vendas")} />
                {vendePorPeso && <AtalhoRelatorio icone={Scale} titulo="Vendas por quilo" texto="Quilos, pratos e pico do buffet" onClick={() => onAbaChange("quilo")} />}
                <AtalhoRelatorio icone={Receipt} titulo="Cupom / Mesa / Comanda" texto="Venda a venda" onClick={() => onAbaChange("cupom")} />
                <AtalhoRelatorio icone={Package} titulo="Estoque" texto="Reposição e cobertura" onClick={() => onAbaChange("estoque")} />
                <AtalhoRelatorio icone={Users} titulo="Clientes" texto="Frequência e retorno" onClick={() => onAbaChange("clientes")} />
                <AtalhoRelatorio icone={Clock} titulo="Permanência" texto="Tempo até o pagamento" onClick={() => onAbaChange("permanencia")} />
                <AtalhoRelatorio icone={Star} titulo="Satisfação" texto="Notas e comentários" onClick={() => onAbaChange("satisfacao")} />
              </nav>
            </>
          )}
          {aba === "vendas" && (
            <>
              <AlternarVisao rotulo="Visão de vendas" valor={visaoVendas} onMudar={setVisaoVendas} opcoes={[["analise", "Análise"], ["historico", "Histórico de vendas"]]} />
              {visaoVendas === "analise"
                ? <RelatorioVendas {...comum} rotuloPeriodo={rotuloPeriodo} onVerCupons={verCupons} />
                : <HistoricoVendas key={lojaInfo?.id ?? "todas"} supabase={supabase} lojaId={lojaInfo?.id ?? null} periodo={periodo} ini={ini} fim={fim} />}
            </>
          )}
          {aba === "canais" && <RelatorioControleCanais orders={orders} filtrados={filtrados} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} rotuloPeriodo={rotuloPeriodo} />}
          {aba === "quilo" && <RelatorioVendasPorQuilo {...comum} rotuloPeriodo={rotuloPeriodo} />}
          {aba === "cupom" && <RelatorioCupom pedidos={filtrados} products={products} lojaInfo={lojaInfo} periodo={periodo} ini={ini} fim={fim} currentUser={currentUser} />}
          {aba === "estoque" && (
            <>
              <AlternarVisao rotulo="Visão de estoque" valor={visaoEstoque} onMudar={setVisaoEstoque} opcoes={[["situacao", "Situação"], ["movimentos", "Movimentações"]]} />
              {visaoEstoque === "situacao"
                ? <RelatorioEstoque {...comum} irParaProdutos={irParaProdutos} />
                : <MovimentacoesEstoque key={lojaInfo?.id ?? "todas"} supabase={supabase} lojaId={lojaInfo?.id ?? null} products={products} periodo={periodo} ini={ini} fim={fim} />}
            </>
          )}
          {aba === "clientes" && <RelatorioClientes {...comum} />}
          {aba === "permanencia" && <RelatorioPermanencia pedidos={filtrados} orders={orders} products={products} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} />}
          {aba === "satisfacao" && <RelatorioSatisfacao pesquisas={filtrarPesquisasPorPeriodo(pesquisas, periodo, ini, fim)} todasPesquisas={pesquisas} pedidos={filtrados} orders={orders} periodo={periodo} ini={ini} fim={fim} lojaInfo={lojaInfo} />}
        </>
        </React.Suspense>
      )}

      {/* Drill-down: cupons de um produto */}
      {drill && <CuponsProdutoModal nome={drill.nome} cupons={drill.cupons} lojaInfo={lojaInfo} onFechar={() => setDrill(null)} />}
    </div>
  );
}

// ── Relatórios por cupom: ver src/app/relatorios/ ────

// ════════════════════════════════════════════════════════════
//  Admin — Formas de pagamento
// ════════════════════════════════════════════════════════════
//  Admin — Minha empresa (usuário comum: somente a própria empresa)
// ════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════
//  Controle de versões / dispositivos (painel admin)
// ════════════════════════════════════════════════════════════
// Modal obrigatório de identificação do aparelho na instalação do APK:
// informa o CNPJ/CPF → valida no cadastro de empresas → mostra a empresa → e
// pede uma referência do tablet (ex.: Mesa 1).
function NomearDispositivoModal({ lojas = [], onSalvar }) {
  const [doc, setDoc] = useState("");
  const [ref, setRef] = useState("");
  const [salvando, setSalvando] = useState(false);
  const docOk = docValido(doc);
  const empresa = docOk ? lojas.find((l) => l.documento && soDigitos(l.documento) === soDigitos(doc) && l.active !== false) : null;
  const naoEncontrada = docOk && !empresa;
  const valido = !!empresa && ref.trim();

  async function salvar() {
    if (!valido || salvando) return;
    setSalvando(true);
    await onSalvar(`${empresa.nome} — ${ref.trim()}`, empresa.id);
  }
  const inp = "w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none focus:border-gold-400/60 placeholder:text-slate-600";
  const lbl = "mb-1.5 block text-[11px] font-semibold uppercase tracking-widest text-slate-500";
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="w-full max-w-md overflow-hidden rounded-[2rem] border border-white/10 bg-slate-900 shadow-2xl">
        <div className="border-b border-white/10 px-6 py-4">
          <h2 className="text-lg font-semibold text-white">📱 Identifique este aparelho</h2>
          <p className="mt-0.5 text-xs text-slate-400">Informe o CNPJ/CPF da empresa e uma referência deste tablet para o controle de versões.</p>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div>
            <span className={lbl}>CNPJ ou CPF da empresa *</span>
            <input autoFocus inputMode="numeric" value={formatarDoc(doc)}
              onChange={(e) => setDoc(soDigitos(e.target.value).slice(0, 14))}
              placeholder="00.000.000/0000-00 ou 000.000.000-00" className={`${inp} font-mono`} />
            {empresa && (
              <p className="mt-1.5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200">✓ Empresa: {empresa.nome}</p>
            )}
            {naoEncontrada && (
              <p className="mt-1.5 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200">CNPJ/CPF não encontrado no cadastro de empresas.</p>
            )}
          </div>
          <div>
            <span className={lbl}>Referência do tablet *</span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Ex.: Tablet Mesa 1, Cozinha, Caixa" className={inp}
              onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} />
          </div>
          {valido && (
            <p className="rounded-2xl border border-blue-400/20 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-white">
              Será salvo como: <span className="text-white">{empresa.nome} — {ref.trim()}</span>
            </p>
          )}
        </div>
        <div className="border-t border-white/10 px-6 py-4">
          <button onClick={salvar} disabled={!valido || salvando}
            className="w-full rounded-2xl bg-[#F38525] py-3.5 text-sm font-semibold text-white hover:brightness-95 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed">
            {salvando ? "Salvando…" : "Salvar e continuar"}
          </button>
        </div>
      </div>
    </div>
  );
}


// ════════════════════════════════════════════════════════════
//  Cardápio externo (tela admin) — link + QR + ativar modo
// ════════════════════════════════════════════════════════════
// Máscara de moeda enquanto digita: preenche centavos da direita (ex.: "2000" → "20,00").
function fmtMoedaDigitando(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  if (!d) return "";
  return (parseInt(d, 10) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
// Normaliza um valor já salvo (ex.: "20", "20.5", "20,00") para o formato pt-BR "20,00".
function normalizaMoedaReais(v) {
  if (v == null || v === "") return "";
  let s = String(v).replace(/[^\d.,]/g, "");
  if (!s) return "";
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const num = parseFloat(s);
  if (!isFinite(num)) return "";
  return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
const Toggle = ({ on, onClick, label, hint }) => (
  <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)]">
    <span><span className="text-sm font-semibold text-[var(--pp-text)]">{label}</span>{hint && <span className="block text-[11px] text-[var(--pp-text-muted)]">{hint}</span>}</span>
    <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#5E8C31]" : "bg-[var(--pp-border)]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
  </button>
);

function CardapioExternoAdmin({ lojaInfo, editarLoja = async () => {}, emitenteFiscalApi = null, salvarConfigExterno = async () => {}, mesas = [] }) {
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [editarEmpresa, setEditarEmpresa] = useState(false); // abre o cadastro na aba Operação
  const origem = (typeof window !== "undefined") ? window.location.origin : "";
  const prefixo = lojaInfo?.prefixo || "";
  const link = `${origem}/cardapio?e=${prefixo}`;
  const modo = lojaInfo?.modoUso || "interno";
  const ativo = externalOrderingEnabled(modo);   // link público / pedido externo
  const podeMesa = qrMesaEnabled(modo);           // QR por mesa (recurso local)

  // ── QR por mesa (selecionar mesas cadastradas, sem duplicar, gerar em lote) ──
  const mesasAtivas = (mesas || []).filter((m) => m.ativo !== false).sort((a, b) => a.numero - b.numero);
  const [selMesas, setSelMesas] = useState([]); // números selecionados
  const [addNum, setAddNum] = useState("");      // valor do select
  const [qrMap, setQrMap] = useState({});        // numero -> dataURL
  const disponiveis = mesasAtivas.filter((m) => !selMesas.includes(m.numero));
  // `mid` (id persistente da mesa, migration 066) somado ao `mesa=NN` de sempre
  // — QR novo fica imune a uma futura renumeração; QR já impresso (sem `mid`)
  // continua funcionando pelo número, sem qualquer mudança.
  const linkDaMesa = (n) => {
    const m = mesasAtivas.find((x) => x.numero === n);
    return `${origem}/cardapio?e=${prefixo}&mesa=${n}${m?.id != null ? `&mid=${m.id}` : ""}`;
  };

  function adicionar(n) { const num = Number(n); if (!num || selMesas.includes(num)) return; setSelMesas((s) => [...s, num].sort((a, b) => a - b)); setAddNum(""); }
  function adicionarTodas() { setSelMesas(mesasAtivas.map((m) => m.numero)); }
  function removerMesaSel(n) { setSelMesas((s) => s.filter((x) => x !== n)); }

  // Gera o QR de cada mesa selecionada
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const novos = {};
        for (const n of selMesas) {
          if (qrMap[n]) { novos[n] = qrMap[n]; continue; }
          novos[n] = await QRCode.toDataURL(linkDaMesa(n), { width: 520, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } });
        }
        if (vivo) setQrMap(novos);
      } catch { /* Falha de geração afeta apenas a imagem QR desta mesa */ }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selMesas.join(","), prefixo]);

  function imprimirTodas() {
    if (selMesas.length === 0) return;
    const w = window.open("", "_blank", "width=820,height=900"); if (!w) return;
    const cards = selMesas.map((n) => `
      <div class="card">
        <p class="t">${(lojaInfo?.nome || "").toUpperCase()}</p>
        <p class="m">Mesa Nº ${String(n).padStart(2, "0")}</p>
        <div class="qr"><img src="${qrMap[n] || ""}" /></div>
        <p class="h">📷 Aponte a câmera e faça seu pedido</p>
        <p class="s">Peça e acompanhe pelo seu celular</p>
      </div>`).join("");
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR das mesas — ${lojaInfo?.nome || ""}</title>
      <style>*{box-sizing:border-box;font-family:Arial,Helvetica,sans-serif}body{margin:0;padding:16px;color:#0f172a}
      .grid{display:flex;flex-wrap:wrap;gap:14px;justify-content:center}
      .card{width:300px;border:2px solid #e2e8f0;border-radius:22px;padding:20px;text-align:center;page-break-inside:avoid}
      .t{font-size:12px;font-weight:800;color:#475569;letter-spacing:.1em}.m{font-size:26px;font-weight:900;margin:4px 0 2px}
      .qr{width:230px;height:230px;margin:12px auto}.qr img{width:100%}.h{margin-top:6px;font-size:12px;font-weight:800}.s{margin-top:2px;font-size:10px;color:#94a3b8}</style>
      </head><body><div class="grid">${cards}</div>
      <script>window.onload=function(){setTimeout(function(){window.print()},400)}</script></body></html>`);
    w.document.close();
  }

  useEffect(() => {
    let vivo = true;
    (async () => {
      try { const QRCode = (await import("qrcode")).default; const u = await QRCode.toDataURL(link, { width: 520, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } }); if (vivo) setQr(u); } catch { /* Falha de geração deixa o QR individual sem imagem */ }
    })();
    return () => { vivo = false; };
  }, [link]);

  const copiar = () => { try { navigator.clipboard?.writeText(link); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* Clipboard pode estar indisponível por permissão ou contexto */ } };

  // ── Configurações do cardápio externo (migration 033 — config_externo) ──
  const CFG_PADRAO = {
    aceitaPedidoExterno: true, consumoLocal: true, entrega: false, retirada: true, pedidoMinimo: "",
    pedidoViaWhatsapp: false, whatsappNumero: "", whatsappMensagem: "Olá! Fiz um pedido pelo cardápio digital.",
    pagOnline: false, pagEntrega: true, pagRetirada: true, pagPix: true, pagCartao: true, pagDinheiro: true,
    taxaEntrega: "", tempoEntregaMin: "", areaAtendimento: "", areasAtendimento: [], obsEntrega: "",
    enderecoLoja: "", telefoneLoja: "", // aparecem no cardápio do cliente (migration 285)
    horarios: { seg: "", ter: "", qua: "", qui: "", sex: "", sab: "", dom: "" }, bloquearForaHorario: false,
  };
  const [aba, setAba] = useState("link"); // link | qrmesa | pedido | pagamento | entrega | horarios
  const [novaArea, setNovaArea] = useState(""); // input do cadastro de áreas de atendimento
  const montarCfg = () => {
    const ext = lojaInfo?.configExterno || {};
    const areas = Array.isArray(ext.areasAtendimento) ? ext.areasAtendimento
      : (ext.areaAtendimento ? String(ext.areaAtendimento).split(",").map((s) => s.trim()).filter(Boolean) : []);
    return { ...CFG_PADRAO, ...ext, pedidoMinimo: normalizaMoedaReais(ext.pedidoMinimo), taxaEntrega: normalizaMoedaReais(ext.taxaEntrega), areasAtendimento: areas, horarios: { ...CFG_PADRAO.horarios, ...(ext.horarios || {}) } };
  };
  const [cfg, setCfg] = useState(montarCfg);
  const [salvandoCfg, setSalvandoCfg] = useState(false);
  const [feedbackCfg, setFeedbackCfg] = useState(null);
  useEffect(() => { setCfg(montarCfg()); /* eslint-disable-next-line */ }, [lojaInfo?.id]);
  const setC = (k, v) => { setFeedbackCfg(null); setCfg((c) => ({ ...c, [k]: v })); };
  // Cadastro de áreas de atendimento (chips)
  const addArea = () => { const v = novaArea.trim(); if (!v) return; setCfg((c) => ({ ...c, areasAtendimento: [...(c.areasAtendimento || []), v] })); setNovaArea(""); };
  const removerArea = (i) => setCfg((c) => ({ ...c, areasAtendimento: (c.areasAtendimento || []).filter((_, idx) => idx !== i) }));
  // Salva sincronizando a string legada areaAtendimento com a lista de áreas
  async function salvarCfg() {
    if (cfg.pedidoViaWhatsapp && !numeroWhatsAppValido(cfg.whatsappNumero)) {
      setFeedbackCfg({ tipo: "error", texto: "Informe um WhatsApp comercial válido com DDI, DDD e número." });
      return false;
    }
    setSalvandoCfg(true);
    setFeedbackCfg(null);
    try {
      const ok = await salvarConfigExterno(lojaInfo?.id, { ...cfg, areaAtendimento: (cfg.areasAtendimento || []).join(", ") });
      setFeedbackCfg(ok === true
        ? { tipo: "success", texto: "Configurações do cardápio externo atualizadas com sucesso." }
        : { tipo: "error", texto: "Não foi possível salvar. Verifique sua permissão e tente novamente." });
      return ok === true;
    } catch (e) {
      setFeedbackCfg({ tipo: "error", texto: `Não foi possível salvar: ${e?.message || "tente novamente."}` });
      return false;
    } finally {
      setSalvandoCfg(false);
    }
  }

  const inpCfg = "w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]";
  const lblCfg = "mb-1.5 block text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
  const botaoSalvarCfg = () => (
    <div className="space-y-2 pt-1">
      {feedbackCfg && (
        <p role={feedbackCfg.tipo === "error" ? "alert" : "status"} aria-live="polite"
          className={`rounded-2xl border px-3 py-2.5 text-xs font-semibold ${feedbackCfg.tipo === "error" ? "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
          {feedbackCfg.tipo === "success" ? "✓ " : "⚠ "}{feedbackCfg.texto}
        </p>
      )}
      <div className="flex justify-end">
        <PrimeButton variante="gold" onClick={salvarCfg} disabled={salvandoCfg}>{salvandoCfg ? "Salvando…" : feedbackCfg?.tipo === "success" ? "Salvo ✓" : "Salvar configurações"}</PrimeButton>
      </div>
    </div>
  );
  const ABAS = [
    ["link", "Link público"], ["qrmesa", "QR por mesa"], ["pedido", "Pedido externo"],
    ["pagamento", "Pagamento"], ["entrega", "Entrega"], ["horarios", "Horários"],
  ];
  const DIAS = [["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"], ["sex", "Sexta"], ["sab", "Sábado"], ["dom", "Domingo"]];

  return (
    <main className="space-y-5">
      <PageHeader icone={<IconCardapio />} titulo="Cardápio Digital Externo"
        descricao={`Cardápio do cliente no celular — visualizar, pedir e acompanhar. Empresa: ${lojaInfo?.nome || "—"}.`}
        indicadores={[{ valor: ativo ? "Ativo" : "Inativo", rotulo: "canal externo", tom: ativo ? "ok" : "alerta" }, { valor: modo === "ambos" ? "Interno e externo" : modo === "externo" ? "Externo" : "Interno", rotulo: "modo de operação" }]} />

      {/* Modo de uso — SOMENTE LEITURA. Fonte única: Cadastro da Empresa → Operação.
          Esta tela apenas CONSULTA; a edição acontece no cadastro unificado. */}
      <div className={CARTAO_ADMIN}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[rgba(1,46,70,0.06)] text-xl">{modo === "externo" ? "📱" : modo === "ambos" ? "🔀" : "🖥️"}</span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Modo de uso</p>
              <p className="text-base font-semibold text-[var(--pp-text)]">{modo === "externo" ? "Externo" : modo === "ambos" ? "Ambos" : "Interno"}</p>
              <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">
                {modo === "externo" ? "Cardápio digital acessado pelo celular do cliente através de link ou QR Code."
                  : modo === "ambos" ? "Atendimento interno e pedidos pelo cardápio digital externo."
                  : "Uso por tablets e dispositivos dentro do estabelecimento."}
              </p>
              <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Configurado no Cadastro da Empresa.</p>
            </div>
          </div>
          <button type="button" onClick={() => setEditarEmpresa(true)}
            className="shrink-0 rounded-xl bg-[#012E46] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B4561]">✏️ Alterar no Cadastro da Empresa</button>
        </div>
        {/* Aviso conforme o modo (derivado do mesmo campo) */}
        {!ativo && (
          <div className="mt-3 rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--pp-laranja)]">⚠ Cardápio externo desativado</p>
            <p className="mt-0.5 text-[11px] text-[var(--pp-text-muted)]">O estabelecimento está configurado somente para atendimento interno. Altere para Externo ou Ambos para disponibilizar link e QR Code aos clientes.</p>
          </div>
        )}
        {ativo && (
          <p className="mt-3 rounded-2xl border border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] px-3 py-2 text-xs font-semibold text-[#3F6420]">
            {modo === "ambos" ? "✓ Atendimento interno e externo ativos — o link abaixo abre para o cliente." : "✓ Cardápio externo ativo — clientes acessam pelo link ou QR Code."}
          </p>
        )}
      </div>

      {editarEmpresa && (
        <LojaCadastroModal
          mode="edit"
          loja={lojaInfo}
          emitenteApi={emitenteFiscalApi}
          initialTab="operacao"
          onSalvarOperacional={(id, d) => editarLoja(id, d)}
          onFechar={() => setEditarEmpresa(false)}
        />
      )}

      {/* ── Abas (item 19) ─────────────────────────────────── */}
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {ABAS.map(([id, label]) => (
          <FilterChip key={id} selected={aba === id} label={label} onClick={() => setAba(id)} />
        ))}
      </div>

      {/* Aba: Link público */}
      {aba === "link" && (
      <div className="grid gap-5 lg:grid-cols-[1fr_auto]">
        <div className={CARTAO_ADMIN}>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Link geral (divulgação)</p>
          <input readOnly disabled={!ativo} value={ativo ? link : "Disponível apenas nos modos Externo ou Ambos"} onClick={ativo ? (e) => e.target.select() : undefined}
            className={`mt-2 w-full rounded-2xl border border-[var(--pp-border)] px-4 py-3 font-mono text-xs outline-none ${ativo ? "bg-white text-[#3F6420]" : "cursor-not-allowed select-none bg-[rgba(1,46,70,0.04)] text-[var(--pp-text-muted)] opacity-60"}`} />
          <div className="mt-2 flex gap-2">
            <button onClick={copiar} disabled={!ativo} className={`rounded-2xl px-4 py-2.5 text-xs font-semibold transition ${ativo ? "border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420] hover:bg-[rgba(94,140,49,0.2)]" : "border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] text-[var(--pp-text-muted)] pointer-events-none opacity-50"}`}>{copiado ? "✓ Copiado" : "Copiar link"}</button>
            <a href={link} target="_blank" rel="noreferrer" className={`rounded-2xl px-4 py-2.5 text-xs font-semibold transition ${ativo ? "bg-[#012E46] text-white hover:bg-[#0B4561]" : "border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] text-[var(--pp-text-muted)] pointer-events-none opacity-50"}`}>🔗 Abrir cardápio</a>
          </div>
          <p className="mt-3 text-xs text-[var(--pp-text-muted)]">Por mesa: acrescente <code className="rounded bg-[rgba(1,46,70,0.08)] px-1 text-[#012E46]">&amp;mesa=NN&amp;c=COMANDA</code> ao link (ex.: pedido já vinculado à comanda da mesa).</p>
        </div>
        <div className={`flex flex-col items-center justify-center rounded-[2rem] border border-[var(--pp-border)] p-5 ${ativo ? "bg-white" : "bg-[rgba(1,46,70,0.03)]"}`}>
          {!ativo ? (
            <div className="flex h-44 w-44 flex-col items-center justify-center gap-2 text-[var(--pp-text-muted)]">
              <span className="text-3xl">🔒</span>
              <span className="px-3 text-center text-[11px] font-semibold">QR indisponível no modo Interno</span>
            </div>
          ) : qr ? <img src={qr} alt="QR do cardápio" className="h-44 w-44" /> : <div className="flex h-44 w-44 items-center justify-center text-xs text-[var(--pp-text-muted)]">gerando QR…</div>}
          <p className={`mt-2 text-[11px] font-semibold ${ativo ? "text-[var(--pp-text-muted)]" : "text-[var(--pp-text-muted)]"}`}>{ativo ? "Aponte a câmera no cardápio" : "Ative Externo ou Ambos para gerar"}</p>
        </div>
      </div>
      )}

      {/* Aba: QR por mesa — selecionar mesas cadastradas e gerar em lote */}
      {aba === "qrmesa" && (
      <div className={CARTAO_ADMIN}>
        <h3 className="text-base font-semibold text-[var(--pp-text)]">🪧 QR Code das mesas (colar na mesa)</h3>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Selecione as mesas cadastradas para gerar um QR por mesa. O cliente aponta a câmera, abre o cardápio já na mesa e pede pelo celular.</p>

        {!podeMesa ? (
          <p className="mt-4 rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2 text-xs font-semibold text-[var(--pp-laranja)]">
            ⚠️ O QR Code por mesa está disponível nos modos Interno ou Ambos.
          </p>
        ) : mesasAtivas.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-2 text-xs font-semibold text-[var(--pp-laranja)]">
            Nenhuma mesa cadastrada. Cadastre em <b className="text-[var(--pp-text)]">Cadastros → Mesas</b> para gerar os QRs.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="flex-1">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Adicionar mesa</span>
                <select value={addNum} onChange={(e) => adicionar(e.target.value)} disabled={disponiveis.length === 0}
                  className="w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] disabled:opacity-50">
                  <option value="">{disponiveis.length === 0 ? "Todas as mesas já selecionadas" : "Selecione uma mesa…"}</option>
                  {disponiveis.map((m) => <option key={m.numero} value={m.numero}>Mesa {String(m.numero).padStart(2, "0")}{m.nome ? ` — ${m.nome}` : ""}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <button onClick={adicionarTodas} disabled={disponiveis.length === 0} className="rounded-2xl border border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.08)] px-4 py-2.5 text-xs font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.14)] disabled:opacity-40">+ Adicionar todas</button>
                <button onClick={imprimirTodas} disabled={selMesas.length === 0} className="btn-imprimir rounded-2xl px-4 py-2.5 text-xs font-semibold">🖨️ Imprimir todas ({selMesas.length})</button>
              </div>
            </div>

            {selMesas.length === 0 ? (
              <p className="mt-4 text-xs text-[var(--pp-text-muted)]">Nenhuma mesa selecionada ainda.</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {selMesas.map((n) => (
                  <div key={n} className="flex flex-col items-center rounded-3xl border border-[var(--pp-border)] bg-white p-4">
                    <div className="flex w-full items-center justify-between">
                      <span className="text-sm font-semibold text-[var(--pp-text)]">Mesa Nº {String(n).padStart(2, "0")}</span>
                      <button onClick={() => removerMesaSel(n)} title="Remover" className="rounded-lg bg-[rgba(200,30,74,0.08)] px-2 py-0.5 text-xs font-semibold text-[#C81E4A] hover:bg-[rgba(200,30,74,0.16)]">✕</button>
                    </div>
                    {qrMap[n] ? <img src={qrMap[n]} alt={`QR mesa ${n}`} className="mt-2 h-36 w-36" /> : <div className="mt-2 flex h-36 w-36 items-center justify-center text-xs text-[var(--pp-text-muted)]">gerando…</div>}
                    <p className="mt-1 text-[10px] font-semibold text-[var(--pp-text-muted)]">📷 Aponte a câmera</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      )}

      {/* Aba: Pedido externo */}
      {aba === "pedido" && (
        <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] space-y-3">
          <h3 className="text-base font-semibold text-[var(--pp-text)]">Pedido externo</h3>
          <Toggle on={cfg.aceitaPedidoExterno} onClick={() => setC("aceitaPedidoExterno", !cfg.aceitaPedidoExterno)} label="Aceitar pedido externo" hint="Cliente pode pedir pelo link/QR de divulgação" />
          <Toggle on={cfg.consumoLocal} onClick={() => setC("consumoLocal", !cfg.consumoLocal)} label="Aceita consumo no local" hint="Pedido para consumir no estabelecimento" />
          <Toggle on={cfg.retirada} onClick={() => setC("retirada", !cfg.retirada)} label="Aceita retirada" hint="Cliente retira no balcão" />
          <Toggle on={cfg.entrega} onClick={() => setC("entrega", !cfg.entrega)} label="Aceita entrega" hint="Delivery na área de atendimento" />
          <div>
            <label className={lblCfg}>Pedido mínimo (R$)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--pp-text-muted)]">R$</span>
              <input inputMode="numeric" value={cfg.pedidoMinimo} onChange={(e) => setC("pedidoMinimo", fmtMoedaDigitando(e.target.value))} placeholder="0,00" className={`${inpCfg} pl-11`} />
            </div>
          </div>
          {botaoSalvarCfg()}
        </div>
      )}

      {/* Aba: Pagamento */}
      {aba === "pagamento" && (
        <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] space-y-3">
          <h3 className="text-base font-semibold text-[var(--pp-text)]">Pagamento</h3>
          <Toggle on={cfg.pagOnline} onClick={() => setC("pagOnline", !cfg.pagOnline)} label="Aceita pagamento online" hint="Cobrança no momento do pedido" />
          <Toggle on={cfg.pagEntrega} onClick={() => setC("pagEntrega", !cfg.pagEntrega)} label="Pagamento na entrega" />
          <Toggle on={cfg.pagRetirada} onClick={() => setC("pagRetirada", !cfg.pagRetirada)} label="Pagamento na retirada" />
          <div>
            <label className={lblCfg}>Formas permitidas</label>
            <div className="flex flex-wrap gap-2">
              {[["pagPix", "PIX"], ["pagCartao", "Cartão"], ["pagDinheiro", "Dinheiro"]].map(([k, t]) => (
                <button key={k} type="button" onClick={() => setC(k, !cfg[k])}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${cfg[k] ? "border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.08)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}>
                  <span className={`mr-1.5 ${cfg[k] ? "" : "opacity-40"}`}>{cfg[k] ? "✓" : "○"}</span>{t}
                </button>
              ))}
            </div>
          </div>
          {botaoSalvarCfg()}
        </div>
      )}

      {/* Aba: Entrega e retirada */}
      {aba === "entrega" && (
        <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] space-y-3">
          <h3 className="text-base font-semibold text-[var(--pp-text)]">Entrega e retirada</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={lblCfg}>Taxa de entrega (R$)</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--pp-text-muted)]">R$</span>
                <input inputMode="numeric" value={cfg.taxaEntrega} onChange={(e) => setC("taxaEntrega", fmtMoedaDigitando(e.target.value))} placeholder="0,00" className={`${inpCfg} pl-11`} />
              </div>
            </div>
            <div>
              <label className={lblCfg}>Tempo médio de entrega (min)</label>
              <input inputMode="numeric" value={cfg.tempoEntregaMin} onChange={(e) => setC("tempoEntregaMin", e.target.value.replace(/[^\d-]/g, "").slice(0, 7))} placeholder="Ex.: 45 ou 30-45" className={inpCfg} />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {["20", "30", "40", "45", "60", "30-45", "45-60"].map((t) => (
                  <button key={t} type="button" onClick={() => setC("tempoEntregaMin", t)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${cfg.tempoEntregaMin === t ? "border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.1)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>{t} min</button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className={lblCfg}>Área de atendimento</label>
            <div className="flex gap-2">
              <input value={novaArea} onChange={(e) => setNovaArea(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addArea(); } }} placeholder="Ex.: Centro" className={inpCfg} />
              <button type="button" onClick={addArea} disabled={!novaArea.trim()} className="shrink-0 rounded-2xl bg-[#012E46] px-4 text-sm font-semibold text-white transition hover:bg-[#0B4561] disabled:opacity-40">+ Adicionar</button>
            </div>
            {(cfg.areasAtendimento || []).length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(cfg.areasAtendimento || []).map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pp-border)] bg-white px-3 py-1 text-xs font-semibold text-[var(--pp-text)]">📍 {a}
                    <button type="button" onClick={() => removerArea(i)} className="text-[#C81E4A] hover:opacity-80">✕</button></span>
                ))}
              </div>
            ) : <p className="mt-1.5 text-[11px] text-[var(--pp-text-muted)]">Cadastre os bairros/regiões atendidos. Digite e clique em “Adicionar” (ou Enter).</p>}
          </div>
          <div>
            <label className={lblCfg}>Observações de entrega</label>
            <textarea value={cfg.obsEntrega} onChange={(e) => setC("obsEntrega", e.target.value)} rows={3} maxLength={500} placeholder="Texto livre — ex.: Não entregamos em condomínios fechados após 22h. Pedido mínimo para bairros distantes." className={`${inpCfg} resize-y`} />
            <p className="mt-1 text-right text-[10px] text-[var(--pp-text-muted)]">{(cfg.obsEntrega || "").length}/500</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={lblCfg}>Endereço da loja</label>
              <input value={cfg.enderecoLoja || ""} onChange={(e) => setC("enderecoLoja", e.target.value.slice(0, 120))} maxLength={120} placeholder="Ex.: Rua das Flores, 123 — Centro" className={inpCfg} />
            </div>
            <div>
              <label className={lblCfg}>Telefone da loja</label>
              <input inputMode="numeric" value={cfg.telefoneLoja || ""} onChange={(e) => setC("telefoneLoja", e.target.value.replace(/D/g, "").slice(0, 11))} placeholder="DDD + número" className={inpCfg} />
            </div>
          </div>
          <p className="text-[11px] text-[var(--pp-text-muted)]">Endereço, telefone, taxa e tempo de entrega aparecem para o cliente no cardápio. A taxa é só um aviso — ela não é somada ao valor do pedido.</p>
          {botaoSalvarCfg()}
          <p className="text-[11px] text-[var(--pp-text-muted)]">Os entregadores são cadastrados em Gestão → Entregadores.</p>
        </div>
      )}

      {/* Aba: Horários — SOMENTE LEITURA. Fonte única: Cadastro da Empresa → Operação. */}
      {aba === "horarios" && (() => {
        const func = normalizarFuncionamento(lojaInfo?.funcionamento, cfg.horarios);
        const grade = gradeDoCanal(func, "externo");
        const aval = avaliarFuncionamentoLoja(func, "externo", new Date());
        return (
        <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--pp-text)]">Horário de pedidos externos</h3>
              <p className="text-xs text-[var(--pp-text-muted)]">Somente leitura. Configurado no Cadastro da Empresa → Operação.</p>
            </div>
            <button type="button" onClick={() => setEditarEmpresa(true)} className="shrink-0 rounded-xl bg-[#012E46] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B4561]">✏️ Alterar horários</button>
          </div>
          <p className={`rounded-2xl border px-3 py-2 text-xs font-semibold ${aval.aberto ? "border-[rgba(94,140,49,0.25)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]" : "border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] text-[var(--pp-laranja)]"}`}>
            {aval.aberto
              ? `✓ Aberto agora${aval.intervaloAtual ? ` — fecha às ${aval.intervaloAtual.fecha}` : ""}`
              : aval.proximaAbertura
                ? `Fechado para novos pedidos. Próxima abertura: ${aval.proximaAbertura.emDias === 0 ? "hoje" : aval.proximaAbertura.diaRotulo} às ${aval.proximaAbertura.hora}`
                : "Sem horário configurado."}
          </p>
          <div className="space-y-1.5">
            {DIAS.map(([k, label]) => {
              const ivs = grade[k] || [];
              return (
                <div key={k} className="flex items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-white px-3 py-2 text-sm">
                  <span className="w-24 shrink-0 font-semibold text-[var(--pp-text)]">{label}</span>
                  {ivs.length ? <span className="text-[var(--pp-text-body)]">{ivs.map((iv) => `${iv.abre}–${iv.fecha}`).join("  ·  ")}</span> : <span className="text-[var(--pp-text-muted)]">Fechado</span>}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--pp-text-muted)]">Bloqueio de novos pedidos fora do horário: <b className="text-[var(--pp-text-body)]">{func.bloquearForaHorario ? "ligado" : "desligado"}</b> · Fuso: {func.timezone}</p>
        </div>
        );
      })()}
    </main>
  );
}




// ════════════════════════════════════════════════════════════
//  Admin — Configurações
// ════════════════════════════════════════════════════════════
// Tela elegante exibida quando o módulo não está incluso no plano contratado.
function ModuloBloqueado({ slug, liberacoes = [] }) {
  const msg = getBlockedModuleMessage(slug, liberacoes);
  const moduloNome = MODULOS_LABEL[slug] || nomeDaTela(slug);
  // Telas padrão reutilizáveis (Falar com consultor / Ver planos)
  const up = useUpgradeModais(moduloNome);
  return (
    <main className="flex min-h-[60vh] items-center justify-center">
      <div className="w-full max-w-lg rounded-[2rem] border border-gold-400/30 bg-gold-400/[0.05] p-8 text-center shadow-2xl">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-400/10 text-gold-300">
          <svg className="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        </span>
        <h2 className="page-title mt-4 text-2xl font-semibold tracking-tight text-white">{msg.titulo}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">{msg.descricao}</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button onClick={() => up.abrirConsultor(`Quero contratar o módulo ${moduloNome}`)} className="font-display rounded-2xl bg-gold-400 px-6 py-3 text-sm font-semibold text-blue-950 hover:bg-gold-300 transition active:scale-95 shadow-lg shadow-gold-900/30">Falar com consultor</button>
          <button onClick={up.abrirPlanos} className="rounded-2xl border border-gold-400/40 bg-gold-400/10 px-6 py-3 text-sm font-semibold text-gold-200 hover:bg-gold-400/20 transition">Ver planos</button>
        </div>
      </div>
      {up.modais}
    </main>
  );
}

// Selo de status da assinatura (sidebar do admin). Some quando não há assinatura.

// ════════════════════════════════════════════════════════════
//  Admin — Promoções (migration 039)
// ════════════════════════════════════════════════════════════
const PROMO_TIPOS = [
  { id: "percentual", label: "Percentual", icon: "％" },
  { id: "valor", label: "Valor fixo", icon: "R$" },
  { id: "combo", label: "Combo", icon: "🍔" },
  { id: "destaque", label: "Destaque", icon: "⭐" },
  { id: "horario", label: "Por horário", icon: "⏰" },
];
const PROMO_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function promoLabelTipo(t) { return PROMO_TIPOS.find((x) => x.id === t)?.label || t; }
export function promoResumoDesconto(p) {
  if (p.tipo === "percentual" && p.descontoPercent) return `${p.descontoPercent}% OFF`;
  if (p.tipo === "valor" && p.descontoValor) return `− ${formatCurrency(p.descontoValor)}`;
  if (p.tipo === "combo" && p.descontoValor) return `Combo ${formatCurrency(p.descontoValor)}`;
  return promoLabelTipo(p.tipo);
}
// Promoção está vigente agora? (data + horário + dia da semana)
export function promocaoVigente(p, agora = new Date()) {
  if (!p || p.ativo === false) return false;
  const hojeISO = hojeLocal(agora);
  if (p.dataInicio && hojeISO < p.dataInicio) return false;
  if (p.dataFim && hojeISO > p.dataFim) return false;
  if (Array.isArray(p.diasSemana) && p.diasSemana.length > 0 && !p.diasSemana.includes(agora.getDay())) return false;
  if (p.horaInicio || p.horaFim) {
    const hm = agora.toTimeString().slice(0, 5);
    if (p.horaInicio && hm < p.horaInicio.slice(0, 5)) return false;
    if (p.horaFim && hm > p.horaFim.slice(0, 5)) return false;
  }
  return true;
}

function PromocoesAdmin({ promocoes = [], produtos = [], categoriasDb = [], addPromocao, editarPromocao, togglePromocao, removerPromocao }) {
  const [fStatus, setFStatus] = useState("todas"); // todas | ativas | inativas
  const [fTipo, setFTipo] = useState("todos");
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState(null);  // promo | "novo"
  const [confirmar, setConfirmar] = useState(null); // promo a excluir
  const [excluindo, setExcluindo] = useState(false);

  const termo = busca.trim().toLowerCase();
  const lista = promocoes.filter((p) =>
    (fStatus === "todas" || (fStatus === "ativas" ? p.ativo : !p.ativo)) &&
    (fTipo === "todos" || p.tipo === fTipo) &&
    (!termo || `${p.nome} ${p.descricao || ""} ${promoLabelTipo(p.tipo)}`.toLowerCase().includes(termo))
  ).sort((a, b) => Number(b.ativo) - Number(a.ativo) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  const nomeProduto = (id) => produtos.find((x) => x.id === id)?.name || null;
  const nomeCategoria = (id) => categoriasDb.find((x) => x.id === id)?.nome || null;
  const totalAtivas = promocoes.filter((p) => p.ativo).length;
  const totalInativas = promocoes.length - totalAtivas;
  const totalVigentes = promocoes.filter((p) => promocaoVigente(p)).length;
  const semFiltro = fStatus === "todas" && fTipo === "todos" && !termo;

  async function confirmarExclusao() {
    if (!confirmar || excluindo) return; // trava clique duplo
    setExcluindo(true);
    await removerPromocao(confirmar.id);
    setExcluindo(false);
    setConfirmar(null);
  }

  return (
    <main className="space-y-5">
      <PageHeader icone={<IconPromocao />} titulo="Promoções" descricao="Planeje campanhas, destaque produtos e acompanhe onde cada oferta será exibida."
        indicadores={[
          { valor: promocoes.length, rotulo: promocoes.length === 1 ? "promoção" : "promoções" },
          { valor: totalAtivas, rotulo: "ativas", tom: "ok" },
          { valor: totalVigentes, rotulo: "vigentes agora" },
          { valor: totalInativas, rotulo: "inativas" },
        ]}
        acao={<PrimeButton onClick={() => setEditando("novo")}><span className="text-lg leading-none">+</span> Nova promoção</PrimeButton>} />

      {/* KPIs — superfícies brancas, acento na paleta oficial */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: "Total de promoções", v: promocoes.length, cor: "#012E46" },
          { l: "Ativas", v: totalAtivas, cor: "#2F9E52" },
          { l: "Vigentes agora", v: totalVigentes, cor: "#F38525" },
          { l: "Inativas", v: totalInativas, cor: "#8A7D73" },
        ].map((c) => (
          <div key={c.l} className={CARTAO_INDICADOR}>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{c.l}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums" style={{ color: c.cor }}>{c.v}</p>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <section className="rounded-3xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5" aria-label="Pesquisa e filtros de promoções">
        <div className="relative mb-4">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar promoção por nome, descrição ou tipo..." aria-label="Buscar promoção"
            className="w-full rounded-2xl border border-[var(--pp-border)] bg-white py-2.5 pl-11 pr-16 text-sm text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]" />
          {busca && <button type="button" onClick={() => setBusca("")} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.05)]">Limpar</button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[["todas", "Todas"], ["ativas", "Ativas"], ["inativas", "Inativas"]].map(([v, t]) => (
            <FilterChip key={v} size="sm" selected={fStatus === v} label={t} onClick={() => setFStatus(v)} />
          ))}
          <span className="mx-1 hidden h-5 w-px bg-[var(--pp-border)] sm:block" />
          <select value={fTipo} onChange={(e) => setFTipo(e.target.value)} aria-label="Filtrar por tipo de promoção"
            className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[var(--pp-text)] outline-none transition focus:border-[#012E46]">
            <option value="todos">Todos os tipos</option>
            {PROMO_TIPOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <span className="ml-auto text-xs font-semibold text-[var(--pp-text-muted)]">{lista.length} {lista.length === 1 ? "resultado" : "resultados"}</span>
        </div>
      </section>

      {/* Lista */}
      {lista.length === 0 ? (
        <EmptyState icone={<IconPromocao />}
          titulo={`Nenhuma promoção ${semFiltro ? "cadastrada" : "encontrada neste filtro"}.`}
          dica={semFiltro ? "Crie sua primeira campanha para destacar ofertas no cardápio e no tablet." : "Ajuste a busca ou os filtros para ver outras promoções."}
          acao={semFiltro ? <PrimeButton onClick={() => setEditando("novo")}><span className="text-lg leading-none">+</span> Nova promoção</PrimeButton> : null} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((p) => {
            const vigente = p.ativo && promocaoVigente(p);
            const produtoIds = Array.isArray(p.produtoIds) && p.produtoIds.length ? p.produtoIds : (p.produtoId ? [p.produtoId] : []);
            const nomesProdutos = produtoIds.map((id) => nomeProduto(id)).filter(Boolean);
            return (
              <article key={p.id} className={`flex flex-col rounded-2xl border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:-translate-y-0.5 hover:shadow-md ${p.ativo ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#012E46]">{promoLabelTipo(p.tipo)}</span>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${p.ativo ? "bg-[rgba(47,158,82,0.12)] text-[#2F9E52]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{p.ativo ? "Ativa" : "Inativa"}</span>
                </div>
                <h3 className="page-title mt-3 text-base font-semibold tracking-tight text-[#012E46]">{p.nome}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#F38525]/10 px-2.5 py-1 text-sm font-semibold text-[var(--pp-laranja)]">{promoResumoDesconto(p)}</span>
                  {p.ativo && (vigente
                    ? <span className="text-[11px] font-semibold text-[#2F9E52]">● vigente agora</span>
                    : <span className="text-[11px] font-semibold text-[var(--pp-text-muted)]">fora de vigência</span>)}
                </div>
                {p.descricao && <p className="mt-1.5 line-clamp-2 text-xs text-[var(--pp-text-muted)]">{p.descricao}</p>}
                <ul className="mt-3 flex-1 space-y-1 text-[11px] leading-5 text-[var(--pp-text-muted)]">
                  {(p.dataInicio || p.dataFim) && <li>📅 {p.dataInicio ? dataLocal(p.dataInicio).toLocaleDateString("pt-BR") : "—"} → {p.dataFim ? dataLocal(p.dataFim).toLocaleDateString("pt-BR") : "—"}</li>}
                  {(p.horaInicio || p.horaFim) && <li>⏰ {horaCurta(p.horaInicio) || "—"} às {horaCurta(p.horaFim) || "—"}</li>}
                  {Array.isArray(p.diasSemana) && p.diasSemana.length > 0 && p.diasSemana.length < 7 && <li>🗓️ {p.diasSemana.map((d) => PROMO_DIAS[d]).join(", ")}</li>}
                  {nomesProdutos.length > 0 && <li className="truncate">🍽️ {nomesProdutos.join(", ")}</li>}
                  {nomeCategoria(p.categoriaId) && <li>📂 {nomeCategoria(p.categoriaId)}</li>}
                  <li>{[p.mostrarCardapio && "Cardápio", p.mostrarTablet && "Tablet"].filter(Boolean).join(" · ") || "Oculta no cardápio e no tablet"}</li>
                </ul>
                <div className="mt-4 flex items-center gap-2 border-t border-[var(--pp-border)] pt-3">
                  <button type="button" onClick={() => togglePromocao(p.id)} className="min-h-11 flex-1 rounded-xl border border-[var(--pp-border)] bg-white text-xs font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:min-h-9">{p.ativo ? "Pausar" : "Ativar"}</button>
                  <button type="button" onClick={() => setEditando(p)} aria-label={`Editar promoção ${p.nome}`} title="Editar"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)] sm:h-9 sm:w-9">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                  </button>
                  <button type="button" onClick={() => setConfirmar(p)} aria-label={`Excluir promoção ${p.nome}`} title="Excluir"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 sm:h-9 sm:w-9">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editando && (
        <PromocaoModal promocao={editando === "novo" ? null : editando} produtos={produtos} categoriasDb={categoriasDb}
          onFechar={() => setEditando(null)}
          onSalvar={async (dados) => { const ok = editando === "novo" ? await addPromocao(dados) : await editarPromocao(editando.id, dados); if (ok) setEditando(null); }} />
      )}
      {confirmar && (
        <ConfirmModal tema="claro"
          titulo="Excluir promoção?"
          mensagem={<>Você está prestes a excluir a promoção <b className="font-semibold text-[var(--pp-text)]">{confirmar.nome}</b>.<br />Esta ação não poderá ser desfeita.</>}
          confirmar="Excluir promoção"
          processando={excluindo}
          textoProcessando="Excluindo..."
          focoInicial
          escFecha
          onConfirmar={confirmarExclusao}
          onCancelar={() => !excluindo && setConfirmar(null)}
        />
      )}
    </main>
  );
}

function PromocaoModal({ promocao, produtos = [], categoriasDb = [], onSalvar, onFechar }) {
  const [f, setF] = useState({
    nome: promocao?.nome || "", descricao: promocao?.descricao || "", tipo: promocao?.tipo || "percentual",
    descontoPercent: promocao?.descontoPercent ?? "", descontoValor: promocao?.descontoValor ?? "",
    produtoIds: Array.isArray(promocao?.produtoIds) && promocao.produtoIds.length ? promocao.produtoIds : (promocao?.produtoId ? [promocao.produtoId] : []),
    categoriaId: promocao?.categoriaId || "",
    dataInicio: promocao?.dataInicio || "", dataFim: promocao?.dataFim || "", horaInicio: promocao?.horaInicio || "", horaFim: promocao?.horaFim || "",
    diasSemana: Array.isArray(promocao?.diasSemana) ? promocao.diasSemana : [],
    mostrarCardapio: promocao?.mostrarCardapio !== false, mostrarTablet: promocao?.mostrarTablet !== false, ativo: promocao?.ativo !== false,
  });
  const [addProd, setAddProd] = useState(""); // select temporário p/ adicionar produto
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const hojeISO = hojeLocal();
  const horaAgora = new Date().toTimeString().slice(0, 5);
  const dataInvalida = f.dataInicio && f.dataFim && f.dataFim < f.dataInicio;
  const horaInvalida = f.horaInicio && f.horaFim && f.horaFim < f.horaInicio;
  // Não permite início retroativo (data/hora no passado). Ao EDITAR, mantém o início original (grandfather).
  const inicioRetroativo = f.dataInicio && f.dataInicio < hojeISO && f.dataInicio !== (promocao?.dataInicio || "");
  const horaRetroativa = !inicioRetroativo && f.dataInicio === hojeISO && f.horaInicio && f.horaInicio < horaAgora && f.horaInicio !== (promocao?.horaInicio || "");
  const valorBeneficio = Number(String(f.tipo === "percentual" ? f.descontoPercent : f.descontoValor).replace(",", "."));
  const beneficioInvalido = f.tipo === "percentual" ? !(valorBeneficio > 0 && valorBeneficio <= 100)
    : (f.tipo === "valor" || f.tipo === "combo") ? !(valorBeneficio > 0) : false;
  const valido = f.nome.trim() && !beneficioInvalido && !dataInvalida && !horaInvalida && !inicioRetroativo && !horaRetroativa;
  const toggleDia = (d) => setF((s) => ({ ...s, diasSemana: s.diasSemana.includes(d) ? s.diasSemana.filter((x) => x !== d) : [...s.diasSemana, d].sort() }));
  const adicionarProduto = (id) => { const pid = Number(id); if (!pid || f.produtoIds.includes(pid)) return; setF((s) => ({ ...s, produtoIds: [...s.produtoIds, pid] })); };
  const removerProduto = (id) => setF((s) => ({ ...s, produtoIds: s.produtoIds.filter((x) => x !== id) }));
  const nomeProd = (id) => produtos.find((p) => p.id === id)?.name || `#${id}`;
  const produtosDisponiveis = produtos.filter((p) => !f.produtoIds.includes(p.id));

  return (
    <div className="fixed inset-0 z-[180] flex items-center justify-center bg-[#012E46]/75 p-2 backdrop-blur-sm sm:p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[calc(100dvh-1rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[1.75rem] border border-[var(--pp-border)] bg-white shadow-2xl sm:max-h-[92dvh]">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.07)] text-[#012E46]"><IconPromocao /></span>
            <div><h2 className="page-title text-lg font-semibold tracking-tight text-[#012E46]">{promocao ? "Editar promoção" : "Nova promoção"}</h2><p className="text-xs text-[var(--pp-text-muted)]">Configure benefício, público e período</p></div>
          </div>
          <button onClick={onFechar} aria-label="Fechar promoção" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)] sm:h-9 sm:w-9">✕</button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-4 py-3 text-xs leading-5 text-[var(--pp-text-body)]"><b className="font-semibold text-[#012E46]">Dica:</b> use um nome curto, descreva o benefício e defina produtos ou categoria. Sem vínculo, a promoção pode ser aplicada de forma geral.</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className={lbl}>Nome da promoção *</span>
              <input autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Terça do Hambúrguer" className={inp} />
            </div>
            <div>
              <span className={lbl}>Descrição</span>
              <input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Detalhes da oferta" className={inp} />
            </div>
          </div>
          <div>
            <span className={lbl}>Tipo de promoção</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {PROMO_TIPOS.map((t) => (
                <button key={t.id} type="button" onClick={() => setF({ ...f, tipo: t.id })}
                  className={`rounded-xl border px-2 py-2.5 text-center transition ${f.tipo === t.id ? "border-[#F38525] bg-[#F38525]/10 shadow-sm" : "border-[var(--pp-border)] bg-white hover:bg-[rgba(1,46,70,0.04)]"}`}>
                  <p className="text-base leading-none">{t.icon}</p>
                  <p className={`mt-1 text-[10px] font-semibold ${f.tipo === t.id ? "text-[var(--pp-laranja)]" : "text-[var(--pp-text-muted)]"}`}>{t.label}</p>
                </button>
              ))}
            </div>
          </div>
          {(f.tipo === "percentual" || f.tipo === "valor") && (
            <div className="grid grid-cols-2 gap-3">
              {f.tipo === "percentual" ? (
                <div><span className={lbl}>Desconto (%)</span><input inputMode="numeric" value={f.descontoPercent} onChange={(e) => setF({ ...f, descontoPercent: e.target.value.replace(/[^\d.]/g, "") })} placeholder="10" className={inp} /></div>
              ) : (
                <div><span className={lbl}>Desconto (R$)</span><input inputMode="decimal" value={f.descontoValor} onChange={(e) => setF({ ...f, descontoValor: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="5,00" className={inp} /></div>
              )}
            </div>
          )}
          {beneficioInvalido && (f.tipo === "percentual" || f.tipo === "valor" || f.tipo === "combo") && (
            <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[var(--pp-laranja)]">
              {f.tipo === "percentual" ? "Informe um desconto entre 1% e 100%." : f.tipo === "combo" ? "Informe um preço de combo maior que zero." : "Informe um desconto maior que zero."}
            </p>
          )}
          {f.tipo === "combo" && (
            <div>
              <span className={lbl}>Preço do combo (R$) *</span>
              <input inputMode="decimal" value={f.descontoValor} onChange={(e) => setF({ ...f, descontoValor: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="49,90" className={inp} />
              <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Preço fechado do combo. Selecione abaixo os <b className="font-semibold text-[#012E46]">produtos que compõem o combo</b> — o cliente adiciona todos de uma vez por este valor.</p>
            </div>
          )}
          <div>
            <span className={lbl}>Produtos da oferta (opcional)</span>
            <div className="flex gap-2">
              <select value={addProd} onChange={(e) => { adicionarProduto(e.target.value); setAddProd(""); }} className={CAMPO_SELECT_CLS}>
                <option value="">{produtosDisponiveis.length ? "+ Adicionar produto…" : "Todos os produtos já adicionados"}</option>
                {produtosDisponiveis.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {f.produtoIds.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {f.produtoIds.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-[#F38525]/30 bg-[#F38525]/10 px-3 py-1 text-xs font-semibold text-[var(--pp-laranja)]">🍽️ {nomeProd(id)}
                    <button type="button" onClick={() => removerProduto(id)} aria-label={`Remover ${nomeProd(id)}`} className="text-red-600 hover:text-red-700">✕</button></span>
                ))}
                <button type="button" onClick={() => setF({ ...f, produtoIds: [] })} className="rounded-full px-2 py-1 text-[11px] font-semibold text-[var(--pp-text-muted)] underline hover:text-[var(--pp-text)]">limpar</button>
              </div>
            ) : <p className="mt-1.5 text-[11px] text-[var(--pp-text-muted)]">Selecione um ou mais produtos. Deixe vazio para a oferta valer no geral.</p>}
          </div>
          <div>
            <span className={lbl}>Categoria vinculada (opcional)</span>
            <select value={f.categoriaId} onChange={(e) => setF({ ...f, categoriaId: e.target.value ? Number(e.target.value) : "" })} className={CAMPO_SELECT_CLS}>
              <option value="">— Nenhuma —</option>
              {categoriasDb.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><span className={lbl}>Início</span><input type="date" min={promocao ? undefined : hojeISO} value={f.dataInicio || ""} onChange={(e) => setF({ ...f, dataInicio: e.target.value })} className={`${inp} ${inicioRetroativo ? "!border-red-400/70" : ""}`} /></div>
            <div><span className={lbl}>Fim</span><input type="date" min={f.dataInicio || hojeISO} value={f.dataFim || ""} onChange={(e) => setF({ ...f, dataFim: e.target.value })} className={`${inp} ${dataInvalida ? "!border-red-400/70" : ""}`} /></div>
            <div><span className={lbl}>Hora início</span><input type="time" value={f.horaInicio || ""} onChange={(e) => setF({ ...f, horaInicio: e.target.value })} className={`${inp} ${horaRetroativa ? "!border-red-400/70" : ""}`} /></div>
            <div><span className={lbl}>Hora fim</span><input type="time" value={f.horaFim || ""} onChange={(e) => setF({ ...f, horaFim: e.target.value })} className={`${inp} ${horaInvalida ? "!border-red-400/70" : ""}`} /></div>
          </div>
          {inicioRetroativo && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">⚠ A data de <b>Início</b> não pode ser retroativa. Use a data de hoje ({new Date(hojeISO + "T00:00").toLocaleDateString("pt-BR")}) ou futura.</p>}
          {horaRetroativa && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">⚠ Como o início é hoje, a <b>Hora início</b> não pode ser anterior ao horário atual ({horaAgora}).</p>}
          {dataInvalida && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">⚠ A data <b>Fim</b> é anterior à data <b>Início</b>. Assim a promoção nunca fica vigente — ajuste para salvar.</p>}
          {horaInvalida && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">⚠ A <b>Hora fim</b> é anterior à <b>Hora início</b>. Para promoção que vira a madrugada, deixe a hora fim em branco.</p>}
          <div>
            <span className={lbl}>Dias da semana válidos</span>
            <SeletorDiasSemana selecionados={f.diasSemana} onToggle={toggleDia} />
          </div>
          <div className="flex flex-wrap gap-2">
            {[["mostrarCardapio", "📱 Exibir no cardápio externo"], ["mostrarTablet", "📲 Exibir no tablet"]].map(([k, t]) => (
              <button key={k} type="button" onClick={() => setF({ ...f, [k]: !f[k] })}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${f[k] ? "border-[#F38525]/50 bg-[#F38525]/10 text-[var(--pp-laranja)]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}>
                <span className={`mr-1.5 ${f[k] ? "" : "opacity-40"}`}>{f[k] ? "✓" : "○"}</span>{t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 gap-3 border-t border-[var(--pp-border)] bg-white px-5 py-4 sm:px-6">
          <button onClick={onFechar} className="flex-1 rounded-2xl border border-[var(--pp-border)] bg-white py-3.5 text-sm font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]">Cancelar</button>
          <button onClick={() => valido && onSalvar(f)} disabled={!valido}
            className="btn-laranja flex-[2] rounded-2xl py-3.5 text-sm font-semibold text-[#012E46] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50">
            {promocao ? "Salvar alterações" : "+ Criar promoção"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Fidelidade — tela admin
// ════════════════════════════════════════════════════════════
// ── Ícones inline (tema claro) para o Programa de Fidelidade ──
const FidIco = {
  pessoas: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  estrela: (p) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77 5.82 21l1.18-6.88-5-4.87 7.1-1.01z" /></svg>,
  presente: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></svg>,
  dinheiro: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><circle cx="12" cy="12" r="9" /><path d="M14.5 9a2.5 2 0 0 0-2.5-1.5c-1.4 0-2.5.7-2.5 1.8 0 2.4 5 1.2 5 3.6 0 1.1-1.1 1.8-2.5 1.8A2.5 2 0 0 1 9.5 15M12 6.5v11" /></svg>,
  config: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>,
  info: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>,
  download: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>,
  lapis: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>,
  lixo: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /></svg>,
  mais: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M12 5v14M5 12h14" /></svg>,
  check: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M20 6L9 17l-5-5" /></svg>,
  seta: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M5 12h14M12 5l7 7-7 7" /></svg>,
};
const fmtInt = (n) => Number(n || 0).toLocaleString("pt-BR");
// Variação mês a mês de uma métrica (soma no mês atual vs. anterior)
function deltaMesFid(atual, anterior) {
  if (anterior > 0) { const pct = Math.round(((atual - anterior) / anterior) * 100); return { txt: `${pct >= 0 ? "+" : ""}${pct}% este mês`, cor: pct >= 0 ? "#3F6420" : "#C81E4A" }; }
  if (atual > 0) return { txt: `${fmtInt(atual)} este mês`, cor: "#3F6420" };
  return { txt: "sem movimento este mês", cor: "var(--pp-text-muted)" };
}

function FidelidadeAdmin({ supabase, lojaId = null, regra, recompensas = [], transacoes = [], clientes = [], orders = [], api, onVerClientes }) {
  const [visao, setVisao] = useState("programa"); // programa | pontos
  const [clienteHistorico, setClienteHistorico] = useState(null);
  const [validade, setValidade] = useState(String(regra?.validadeDias ?? ""));
  const [valorPorPonto, setValorPorPonto] = useState(regra?.valorPorPonto ?? 1);
  const [pontosPorReal, setPontosPorReal] = useState(regra?.pontosPorReal ?? 100); // resgate: pts que valem R$1
  const [configAberto, setConfigAberto] = useState(false);
  const [modalRec, setModalRec] = useState(null); // null | {} (nova) | recompensa (editar)
  const [confirmarExcluir, setConfirmarExcluir] = useState(null);
  const [verTodasRec, setVerTodasRec] = useState(false);
  const regraRef = useRef(null);
  useEffect(() => { setValorPorPonto(regra?.valorPorPonto ?? 1); setPontosPorReal(regra?.pontosPorReal ?? 100); setValidade(String(regra?.validadeDias ?? "")); }, [regra?.id, regra?.valorPorPonto, regra?.pontosPorReal, regra?.validadeDias]);

  const programaAtivo = fidelidadeHabilitada(regra);
  const vpp = numeroFidelidade(regra?.valorPorPonto ?? valorPorPonto, 1);
  // Valores DIGITADOS ao vivo (antes de salvar) — alimentam os textos-exemplo e a
  // descrição de funcionamento, que atualizam a cada tecla para facilitar a leitura.
  const vppLive = numeroFidelidade(valorPorPonto, 0);   // R$ para ganhar 1 ponto
  const pprLive = numeroFidelidade(pontosPorReal, 0);   // pts que valem R$ 1,00
  const regraLiveAtiva = vppLive > 0 && pprLive > 0;
  const ptsEmCem = regraLiveAtiva ? Math.floor(100 / vppLive) : 0;
  const creditoCem = regraLiveAtiva ? ptsEmCem / pprLive : 0;

  // ── Métricas 100% reais ──
  const saldo = useMemo(() => { const m = {}; transacoes.forEach((t) => { if (t.clienteId != null) m[t.clienteId] = (m[t.clienteId] || 0) + t.pontos; }); return m; }, [transacoes]);
  const now = new Date();
  const mesAtual = (iso) => { const d = new Date(iso); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); };
  const mesAnterior = (iso) => { const d = new Date(iso); const p = new Date(now.getFullYear(), now.getMonth() - 1, 1); return d.getMonth() === p.getMonth() && d.getFullYear() === p.getFullYear(); };

  const met = useMemo(() => {
    const earn = transacoes.filter((t) => t.tipo === "earn");
    const redeem = transacoes.filter((t) => t.tipo === "redeem");
    const somaPts = (arr, filtro) => arr.reduce((s, t) => s + (filtro && !filtro(t.criadoEmISO) ? 0 : (Number(t.pontos) || 0)), 0);
    const emitidos = somaPts(earn);
    const emitidosMes = somaPts(earn, mesAtual), emitidosAnt = somaPts(earn, mesAnterior);
    const resgatados = Math.abs(somaPts(redeem));
    const resgMes = Math.abs(somaPts(redeem, mesAtual)), resgAnt = Math.abs(somaPts(redeem, mesAnterior));
    const cadMes = clientes.filter((c) => c.criadoEm && mesAtual(c.criadoEm)).length;
    const cadAnt = clientes.filter((c) => c.criadoEm && mesAnterior(c.criadoEm)).length;
    return {
      totalClientes: clientes.length, cadMes, cadAnt,
      emitidos, emitidosMes, emitidosAnt,
      resgatados, resgMes, resgAnt,
      valorGerado: emitidos * vpp, valorMes: emitidosMes * vpp, valorAnt: emitidosAnt * vpp,
    };
  }, [transacoes, clientes, vpp]);

  // Gasto/última compra por cliente (casado pelo telefone, mesmo critério do CRM)
  const gastoPorCliente = useMemo(() => {
    const m = {};
    (clientes || []).forEach((c) => {
      const peds = (orders || []).filter((o) => o.clienteTelefone && o.clienteTelefone === c.telefone && o.status !== "cancelled");
      const total = peds.reduce((s, o) => s + o.items.reduce((a, i) => a + i.price * i.quantity, 0), 0);
      const ultimo = peds.map((o) => o.createdAtISO).filter(Boolean).sort().slice(-1)[0] || null;
      m[c.id] = { total, ultimo };
    });
    return m;
  }, [clientes, orders]);

  const ranking = clientes.map((c) => ({ ...c, pontos: saldo[c.id] || 0, ...(gastoPorCliente[c.id] || { total: 0, ultimo: null }) }))
    .filter((c) => c.pontos > 0).sort((a, b) => b.pontos - a.pontos);
  const recVisiveis = verTodasRec ? recompensas : recompensas.slice(0, 5);

  const KPIS = [
    { rot: "Clientes Cadastrados", val: fmtInt(met.totalClientes), d: deltaMesFid(met.cadMes, met.cadAnt), cor: LARANJA, Icone: FidIco.pessoas },
    { rot: "Pontos Emitidos", val: fmtInt(met.emitidos), d: deltaMesFid(met.emitidosMes, met.emitidosAnt), cor: PETROLEO, Icone: FidIco.estrela },
    { rot: "Pontos Resgatados", val: fmtInt(met.resgatados), d: deltaMesFid(met.resgMes, met.resgAnt), cor: "#5E8C31", Icone: FidIco.presente },
    { rot: "Valor Gerado", val: formatCurrency(met.valorGerado), d: deltaMesFid(met.valorMes, met.valorAnt), cor: PETROLEO, Icone: FidIco.dinheiro },
  ];

  // Exportações CSV (dados reais)
  function baixarCsv(nome, linhas) {
    const csv = linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); URL.revokeObjectURL(url);
  }
  function exportarClientes() {
    baixarCsv("fidelidade-clientes.csv", [["Cliente", "Telefone", "Pontos", "Total gasto", "Última compra"],
      ...ranking.map((c) => [c.nome, c.telefone || "", c.pontos, c.total.toFixed(2).replace(".", ","), c.ultimo ? new Date(c.ultimo).toLocaleDateString("pt-BR") : "—"])]);
  }
  function exportarMovimentacoes() {
    const nomeCli = {}; clientes.forEach((c) => (nomeCli[c.id] = c.nome));
    baixarCsv("fidelidade-movimentacoes.csv", [["Data", "Cliente", "Tipo", "Pontos", "Descrição"],
      ...transacoes.map((t) => [t.criadoEmISO ? new Date(t.criadoEmISO).toLocaleString("pt-BR") : "", nomeCli[t.clienteId] || "—", rotuloDoLancamento(t), t.pontos, t.descricao || ""])]);
  }

  const inpCard = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2.5 text-sm text-dash-navy outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]";
  const COMO = [
    { n: 1, cor: LARANJA, Icone: FidIco.dinheiro, t: "Cliente faz compra", d: "A cada real gasto, pontos são acumulados automaticamente." },
    { n: 2, cor: PETROLEO, Icone: FidIco.estrela, t: "Pontos acumulam", d: "Os pontos ficam disponíveis na conta do cliente." },
    { n: 3, cor: "#5E8C31", Icone: FidIco.presente, t: "Troca por recompensas", d: "Cliente troca pontos por recompensas incríveis!" },
  ];
  const DICAS = ["Divulgue o programa nas redes sociais", "Informe os clientes no momento do pedido", "Crie recompensas atrativas", "Acompanhe os relatórios regularmente"];

  return (
    <main className="space-y-5">
      {/* Cabeçalho */}
      <PageHeader icone={<FidIco.presente />} titulo="Programa de Fidelidade"
        descricao="Gerencie regras de pontuação, recompensas e acompanhe a performance do programa."
        indicadores={[{ valor: programaAtivo ? "Ativo" : "Inativo", rotulo: "status", tom: programaAtivo ? "ok" : "alerta" }]}
        acao={<div className="relative">
          <button onClick={() => setConfigAberto((v) => !v)} className="inline-flex items-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 py-2.5 text-sm font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525] [&>svg]:h-4 [&>svg]:w-4"><FidIco.config /> Configurações do Programa</button>
          {configAberto && (
            <>
              <div className="fixed inset-0 z-[90]" onClick={() => setConfigAberto(false)} />
              <div className="absolute right-0 z-[95] mt-2 w-64 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-xl">
                <p className="text-sm font-semibold text-dash-navy">Status do programa</p>
                <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Quando inativo, novas compras não creditam pontos.</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-semibold text-dash-navy">{programaAtivo ? "Ativo" : "Inativo"}</span>
                  <button type="button" role="switch" aria-checked={programaAtivo} onClick={() => { api?.salvarRegra({ valorPorPonto: vppLive, pontosPorReal: pprLive, ativo: !programaAtivo && regraLiveAtiva }); setConfigAberto(false); }}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${programaAtivo ? "bg-[#5E8C31]" : "bg-[var(--pp-border)]"}`}>
                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${programaAtivo ? "translate-x-5" : "translate-x-0.5"}`} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>} />

      <AlternarVisao rotulo="Visão do programa" valor={visao} onMudar={setVisao} opcoes={[["programa", "Programa"], ["pontos", "Usados e vencidos"]]} />
      {visao === "pontos" && (
        <React.Suspense fallback={<FallbackPainel rotulo="Carregando…" />}>
          <PontosUsadosVencidos supabase={supabase} lojaId={lojaId} />
        </React.Suspense>
      )}
      {visao === "programa" && (<>
      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {KPIS.map((k) => (
          <div key={k.rot} className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_2px_8px_rgba(43,35,32,0.04)]">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl [&>svg]:h-5 [&>svg]:w-5" style={{ background: `${k.cor}1A`, color: k.cor }}><k.Icone /></span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">{k.rot}</p>
                <p className="page-title text-xl font-semibold text-dash-navy">{k.val}</p>
                <p className="mt-0.5 text-[11px] font-semibold" style={{ color: k.d.cor }}>{k.d.txt}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Corpo: 2/3 (regra + recompensas + ranking) · 1/3 (como funciona + dicas + exportar) */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Regra de Pontuação */}
          <section ref={regraRef} className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <h3 className="flex items-center gap-1.5 text-base font-semibold text-dash-navy">Regra de Pontuação <span className="text-[var(--pp-text-muted)] [&>svg]:h-3.5 [&>svg]:w-3.5" title="A cada R$ gasto o cliente acumula pontos."><FidIco.info /></span></h3>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {/* Ganho */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Ganho — valor em R$ para ganhar 1 ponto:</span>
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-sm font-semibold text-[var(--pp-text-muted)]">R$</span>
                  <input inputMode="decimal" value={valorPorPonto} onChange={(e) => setValorPorPonto(e.target.value.replace(/[^\d.,]/g, ""))} className={`${inpCard} font-semibold`} />
                  <span className="shrink-0 text-sm font-semibold text-[var(--pp-text-muted)]">= 1 ponto</span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">A cada <b className="text-dash-navy">R$ {String(vppLive).replace(".", ",")}</b> em compras o cliente ganha <b className="text-dash-navy">1 ponto</b> · R$ {String(Math.round(vppLive * 50 * 100) / 100).replace(".", ",")} = <b className="text-dash-navy">50 pontos</b></p>
              </div>
              {/* Resgate */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Resgate — pontos que valem R$ 1,00:</span>
                <div className="flex items-center gap-2">
                  <input inputMode="numeric" value={pontosPorReal} onChange={(e) => setPontosPorReal(e.target.value.replace(/[^\d]/g, ""))} className={`${inpCard} font-semibold`} />
                  <span className="shrink-0 text-sm font-semibold text-[var(--pp-text-muted)]">pts = R$ 1</span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">O cliente pode pagar a conta com pontos: <b className="text-dash-navy">{fmtInt(pprLive)} pts = R$ 1,00</b>.</p>
              </div>
            </div>
            {/* Descrição viva de como o programa funciona com a configuração atual */}
            <p className="mt-4 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3 text-sm leading-6 text-[var(--pp-text-body)]">
              {regraLiveAtiva ? <><b className="text-dash-navy">Como funciona hoje:</b> o cliente ganha <b className="text-dash-navy">1 ponto</b> a cada <b className="text-dash-navy">R$ {String(vppLive).replace(".", ",")}</b> em compras e pode usar <b className="text-dash-navy">{fmtInt(pprLive)} pontos</b> para abater <b className="text-dash-navy">R$ 1,00</b> no pagamento da conta. Exemplo: uma compra de <b className="text-dash-navy">R$ 100,00</b> gera <b className="text-dash-navy">{fmtInt(ptsEmCem)} pontos</b> (≈ <b className="text-dash-navy">{formatCurrency(creditoCem)}</b> em créditos para resgate).</> : <><b className="text-dash-navy">Programa sem pontuação:</b> ao salvar ganho e resgate com valor zero, novos pontos não serão acumulados ou trocados. Os saldos já existentes permanecerão armazenados internamente e não serão exibidos aos clientes.</>}
            </p>
            {regra?.temValidade && (
              <div className="mt-4">
                <label htmlFor="validade-pontos" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Validade dos pontos (dias)</label>
                <input id="validade-pontos" inputMode="numeric" value={validade} onChange={(e) => setValidade(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Não vencem" className={`${inpCard} max-w-[12rem] font-semibold`} />
                <p className="mt-1.5 text-xs text-[var(--pp-text-muted)]">{Number(validade) > 0
                  ? <>Pontos lançados a partir de agora vencem em <b className="text-dash-navy">{Number(validade)} dia(s)</b>. Os que o cliente já tem não mudam. No resgate saem primeiro os que vencem antes.</>
                  : "Vazio: os pontos novos não vencem. Os que já têm data continuam com ela."}</p>
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <button onClick={() => api?.salvarRegra({ valorPorPonto: vppLive, pontosPorReal: pprLive, ativo: regraLiveAtiva && (programaAtivo || !regra), ...(regra?.temValidade ? { validadeDias: validade } : {}) })} className="btn-laranja rounded-xl px-5 py-2.5 text-sm font-semibold">Salvar Regra</button>
            </div>
          </section>

          {/* Recompensas Disponíveis */}
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-dash-navy">Recompensas Disponíveis</h3>
              <button onClick={() => setModalRec({})} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(1,46,70,0.3)] bg-[rgba(1,46,70,0.08)] px-3.5 py-2 text-sm font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.14)] [&>svg]:h-4 [&>svg]:w-4"><FidIco.mais /> Nova Recompensa</button>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--pp-border)] text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">
                    <th className="pb-2 pr-3">Recompensa</th><th className="pb-2 pr-3">Descrição</th><th className="pb-2 pr-3">Pontos Necessários</th><th className="pb-2 pr-3">Status</th><th className="pb-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {recompensas.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[var(--pp-text-muted)]">Nenhuma recompensa cadastrada.</td></tr>}
                  {recVisiveis.map((r) => (
                    <tr key={r.id} className="border-b border-[var(--pp-border)] last:border-0">
                      <td className="py-3 pr-3">
                        <span className="flex items-center gap-2 font-semibold text-dash-navy">
                          <span className={ICONE_LARANJA_7}><FidIco.presente /></span>
                          {r.nome}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-[var(--pp-text-muted)]">{r.descricao || "—"}</td>
                      <td className="py-3 pr-3 font-semibold text-dash-navy">{fmtInt(r.pontosNecessarios)} pts</td>
                      <td className="py-3 pr-3">
                        <button onClick={() => api?.editarRecompensa?.(r.id, { ativo: r.ativo === false })} title="Alternar status"
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${r.ativo === false ? "bg-[var(--pp-border)] text-[var(--pp-text-muted)]" : "bg-[#5E8C31]/15 text-[#3F6021] hover:bg-[#5E8C31]/25"}`}>
                          {r.ativo === false ? "Inativa" : "Ativa"}
                        </button>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => setModalRec(r)} title="Editar" className={BOTAO_EDITAR_RECOMPENSA}><FidIco.lapis /></button>
                          <button onClick={() => setConfirmarExcluir(r)} title="Excluir" className="rounded-lg border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] p-1.5 text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.12)] [&>svg]:h-4 [&>svg]:w-4"><FidIco.lixo /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {recompensas.length > 5 && (
              <div className="mt-3 text-center">
                <button onClick={() => setVerTodasRec((v) => !v)} className="text-sm font-semibold text-[#012E46] hover:underline">{verTodasRec ? "Mostrar menos" : `Ver todas as recompensas (${recompensas.length})`}</button>
              </div>
            )}
          </section>

          {/* Clientes com Mais Pontos */}
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-dash-navy">Clientes com Mais Pontos</h3>
              {onVerClientes && <button onClick={onVerClientes} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#012E46] hover:underline [&>svg]:h-3.5 [&>svg]:w-3.5">Ver todos os clientes <FidIco.seta /></button>}
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--pp-border)] text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">
                    <th className="pb-2 pr-3">Posição</th><th className="pb-2 pr-3">Cliente</th><th className="pb-2 pr-3">Pontos</th><th className="pb-2 pr-3">Última Compra</th><th className="pb-2 text-right">Total Gasto</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[var(--pp-text-muted)]">Nenhum cliente com pontos ainda.</td></tr>}
                  {ranking.slice(0, 5).map((c, i) => {
                    const medalha = [LARANJA, "#9CA3AF", PETROLEO][i];
                    return (
                      <tr key={c.id} className="border-b border-[var(--pp-border)] last:border-0">
                        <td className="py-3 pr-3">
                          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${medalha ? "text-white" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`} style={medalha ? { background: medalha } : undefined}>{i + 1}</span>
                        </td>
                        <td className="py-3 pr-3 font-semibold text-dash-navy">
                          <button type="button" onClick={() => setClienteHistorico(c.id)} title="Ver histórico" className="text-left font-semibold text-[#012E46] underline-offset-2 hover:underline">{c.nome}</button>
                        </td>
                        <td className="py-3 pr-3 font-semibold text-dash-navy">{fmtInt(c.pontos)} pts</td>
                        <td className="py-3 pr-3 text-[var(--pp-text-muted)]">{c.ultimo ? new Date(c.ultimo).toLocaleDateString("pt-BR") : "—"}</td>
                        <td className="py-3 text-right font-semibold text-dash-navy">{formatCurrency(c.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Coluna lateral */}
        <div className="space-y-5">
          {/* Como funciona */}
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <h3 className="text-base font-semibold text-dash-navy">Como funciona?</h3>
            <div className="mt-4 space-y-4">
              {COMO.map((c, i) => (
                <div key={c.n} className="relative flex gap-3">
                  {i < COMO.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-4px)] w-px bg-[var(--pp-border)]" />}
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: c.cor }}>{c.n}</span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-dash-navy"><span className="[&>svg]:h-4 [&>svg]:w-4" style={{ color: c.cor }}><c.Icone /></span> {c.t}</p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--pp-text-muted)]">{c.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Dicas */}
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <h3 className="text-base font-semibold text-dash-navy">Dicas para engajar mais</h3>
            <ul className="mt-3 space-y-2.5">
              {DICAS.map((d) => (
                <li key={d} className="flex items-start gap-2 text-sm text-dash-navy">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#5E8C31]/15 text-[#3F6021] [&>svg]:h-3 [&>svg]:w-3"><FidIco.check /></span>
                  {d}
                </li>
              ))}
            </ul>
          </section>

          {/* Exportar Relatórios */}
          <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-5">
            <h3 className="text-base font-semibold text-dash-navy">Exportar Relatórios</h3>
            <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Baixe relatórios detalhados do programa.</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button onClick={exportarClientes} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)] [&>svg]:h-4 [&>svg]:w-4"><FidIco.download /> Clientes</button>
              <button onClick={exportarMovimentacoes} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)] [&>svg]:h-4 [&>svg]:w-4"><FidIco.download /> Movimentações</button>
            </div>
          </section>
        </div>
      </div>

      </>)}

      {clienteHistorico != null && (
        // fallback={null} fazia o clique em "ver histórico" não mostrar nada
        // até o chunk baixar (sem feedback nenhum) — agora aparece já a
        // moldura do modal (fundo escurecido + spinner) na hora do clique.
        <React.Suspense fallback={
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
            <FallbackPainel rotulo="Abrindo o histórico…" />
          </div>
        }>
          <HistoricoDoCliente supabase={supabase} lojaId={lojaId} clienteId={clienteHistorico} onFechar={() => setClienteHistorico(null)} />
        </React.Suspense>
      )}

      {/* Modal nova/editar recompensa */}
      {modalRec && (
        <RecompensaModal recompensa={modalRec.id ? modalRec : null}
          onFechar={() => setModalRec(null)}
          onSalvar={(dados) => { if (modalRec.id) api?.editarRecompensa?.(modalRec.id, dados); else api?.addRecompensa?.(dados); setModalRec(null); }} />
      )}

      {/* Confirmar exclusão */}
      {confirmarExcluir && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(33,24,20,0.4)] p-4 backdrop-blur-sm" onClick={() => setConfirmarExcluir(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--pp-border)] bg-white p-6 shadow-xl">
            <div>
              <h2 className="text-lg font-semibold text-dash-navy">Excluir recompensa?</h2>
              <p className="mt-1 text-sm text-[var(--pp-text-muted)]">A recompensa <b className="text-dash-navy">{confirmarExcluir.nome}</b> será removida do programa.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmarExcluir(null)} className="flex-1 rounded-xl border border-[var(--pp-border)] bg-white py-3 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]">Cancelar</button>
              <button onClick={() => { api?.removerRecompensa?.(confirmarExcluir.id); setConfirmarExcluir(null); }} className="flex-[1.5] rounded-xl bg-[#C81E4A] py-3 text-sm font-semibold text-white transition hover:opacity-90">Excluir</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

// Modal de cadastro/edição de recompensa (tema claro)
function RecompensaModal({ recompensa, onFechar, onSalvar }) {
  const [f, setF] = useState({ nome: recompensa?.nome || "", descricao: recompensa?.descricao || "", pontosNecessarios: recompensa?.pontosNecessarios != null ? String(recompensa.pontosNecessarios) : "" });
  const inp = CAMPO_INPUT_CLS;
  const lbl = CAMPO_LABEL_CLS;
  const valido = f.nome.trim().length > 0 && Number(f.pontosNecessarios) > 0;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(33,24,20,0.4)] p-4 backdrop-blur-sm" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-6 py-4">
          <h2 className="text-lg font-semibold text-dash-navy">{recompensa ? "Editar recompensa" : "Nova recompensa"}</h2>
          <button onClick={onFechar} className="rounded-lg border border-[var(--pp-border)] bg-white px-3 py-1.5 text-sm font-semibold text-dash-navy hover:bg-[var(--pp-bg)]">✕</button>
        </div>
        <div className="space-y-4 px-6 py-5">
          <div><span className={lbl}>Nome *</span><input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Sobremesa grátis" className={inp} autoFocus /></div>
          <div><span className={lbl}>Descrição</span><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Opcional (ex.: A escolher)" className={inp} /></div>
          <div><span className={lbl}>Pontos necessários *</span><input inputMode="numeric" value={f.pontosNecessarios} onChange={(e) => setF({ ...f, pontosNecessarios: e.target.value.replace(/\D/g, "") })} placeholder="100" className={inp} /></div>
        </div>
        <div className="flex gap-3 border-t border-[var(--pp-border)] px-6 py-4">
          <button onClick={onFechar} className="flex-1 rounded-xl border border-[var(--pp-border)] bg-white py-3 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]">Cancelar</button>
          <button onClick={() => valido && onSalvar({ nome: f.nome.trim(), descricao: f.descricao.trim(), pontosNecessarios: Number(f.pontosNecessarios) || 0 })} disabled={!valido} className="btn-laranja flex-[2] rounded-xl py-3 text-sm font-semibold disabled:opacity-50">{recompensa ? "Salvar alterações" : "Criar recompensa"}</button>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Admin — Painel de Chamados de Mesa (migration 044)
// ════════════════════════════════════════════════════════════
// Tipos de chamado — tema CLARO do painel (paleta oficial): laranja de ação
// (garçom), âmbar (conta), roxo (ajuda) e verde (limpeza).
const CHAMADO_TIPOS = {
  garcom:  { label: "Garçom",  emoji: "🔔", cor: LARANJA, cls: SELO_CHAMADO_LARANJA },
  conta:   { label: "Conta",   emoji: "🧾", cor: LARANJA, cls: SELO_CHAMADO_LARANJA_TEXTO_PETROLEO },
  ajuda:   { label: "Ajuda",   emoji: "🆘", cor: "#7C3AED", cls: "border-[#7C3AED]/30 bg-[#7C3AED]/10 text-[#6D28D9]" },
  limpeza: { label: "Limpeza", emoji: "🧹", cor: "#5E8C31", cls: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] text-[#3F6420]" },
};
// Prioridade pelo tempo de espera (SLA): crítico ≥ 10 min, atenção ≥ 5 min.
const CHAMADO_SLA_CRITICO = 10, CHAMADO_SLA_ATENCAO = 5;
const CHAMADO_PRIOS = {
  critico: { label: "Crítico", cor: "#C81E4A" },
  atencao: { label: "Atenção", cor: LARANJA },
  normal:  { label: "Normal",  cor: "#5E8C31" },
};
const CHAMADO_PRIO_PESO = { critico: 3, atencao: 2, normal: 1 };
function chamadoPrioridade(esperaMin) {
  if (esperaMin >= CHAMADO_SLA_CRITICO) return "critico";
  if (esperaMin >= CHAMADO_SLA_ATENCAO) return "atencao";
  return "normal";
}
function fmtEsperaChamado(min) {
  const m = Math.max(0, Math.round(min));
  if (m < 1) return "agora mesmo";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return `há ${h}h${r ? ` ${r}min` : ""}`;
}
function fmtRespostaChamado(min) {
  const seg = Math.max(0, Math.round(min * 60));
  if (seg < 60) return `${seg}s`;                 // respostas rápidas: segundos
  const totalMin = Math.floor(seg / 60), s = seg % 60;
  if (totalMin < 60) return `${totalMin}min${s ? ` ${String(s).padStart(2, "0")}s` : ""}`;
  const h = Math.floor(totalMin / 60), m = totalMin % 60; // ≥ 1h: horas e minutos
  return `${h}h ${String(m).padStart(2, "0")}min`;
}
function fmtHoraChamado(iso) {
  if (!iso) return "—";
  const d = new Date(iso); return isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// ── Painel gerencial de Chamados de Mesa (dados reais · migration 044) ──
function ChamadosPainel({ chamados = [], atenderChamado, assumirChamado = async () => {}, usuarios = [] }) {
  const [busca, setBusca] = useState("");
  const [fTipo, setFTipo] = useState("todos");
  const [fEstado, setFEstado] = useState("abertos");     // abertos | pendente | em_atendimento | atendido
  const [fPrio, setFPrio] = useState("todas");
  const [fEspera, setFEspera] = useState("todos");        // todos | 5 | 10
  const [fResp, setFResp] = useState("todos");            // todos | nao | <userId>
  const [ordenacao, setOrdenacao] = useState("prioridade");
  const [periodoAnalise, setPeriodoAnalise] = useState("hoje"); // rege KPIs de análise + Visão analítica
  const [periodoIni, setPeriodoIni] = useState("");
  const [periodoFim, setPeriodoFim] = useState("");
  const [pagina, setPagina] = useState(1);
  const [expandido, setExpandido] = useState(null);
  const [alertasAbertos, setAlertasAbertos] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState(() => Date.now());
  const agora = Date.now();
  const POR_PAGINA = 8;
  const comReset = (setter) => (v) => { setter(v); setPagina(1); };
  const nomeResp = (id) => { if (id == null) return null; const u = usuarios.find((x) => String(x.id) === String(id)); return u ? (u.name || u.email || `#${id}`) : `#${id}`; };

  // Enriquecimento: espera/resposta, estado e prioridade — só dados reais.
  const enriquecidos = useMemo(() => chamados
    .filter((c) => c.status !== "cancelado")
    .map((c) => {
      const criadoMs = c.criadoEmISO ? new Date(c.criadoEmISO).getTime() : agora;
      const atendido = c.status === "atendido";
      const esperaMin = atendido ? null : Math.max(0, (agora - criadoMs) / 60000);
      const respostaMin = (atendido && c.atendidoEmISO) ? Math.max(0, (new Date(c.atendidoEmISO).getTime() - criadoMs) / 60000) : null;
      const estado = atendido ? "atendido" : (c.atendidoPor != null ? "em_atendimento" : "pendente");
      const prioridade = atendido ? null : chamadoPrioridade(esperaMin);
      return { ...c, criadoMs, atendido, esperaMin, respostaMin, estado, prioridade, responsavel: nomeResp(c.atendidoPor), origem: c.origem || "QR da mesa" };
    }), [chamados, agora, usuarios]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── KPIs operacionais AO VIVO (independem do período): fila aberta agora ──
  const h1 = agora - 3600000;
  const abertos = enriquecidos.filter((c) => !c.atendido);
  const criticos = abertos.filter((c) => c.prioridade === "critico").length;
  const novosUltimaHora = abertos.filter((c) => c.criadoMs >= h1).length;

  // ── Período de análise (rege KPIs de análise + Visão analítica) ──
  const [aData, bData] = intervaloPeriodo(periodoAnalise, periodoIni, periodoFim);
  const aMs = aData.getTime(), bMs = bData.getTime();
  const durMs = Math.max(1, bMs - aMs);
  const prevAMs = aMs - durMs; // período anterior de mesma duração (para o comparativo)
  const noPeriodo = (ms) => ms >= aMs && ms <= bMs;
  const atendMs = (c) => (c.atendido && c.atendidoEmISO) ? new Date(c.atendidoEmISO).getTime() : null;

  const chamadosPeriodo = enriquecidos.filter((c) => noPeriodo(c.criadoMs));
  const atendidosPeriodo = enriquecidos.filter((c) => { const t = atendMs(c); return t != null && noPeriodo(t); });
  const atendidosAnterior = enriquecidos.filter((c) => { const t = atendMs(c); return t != null && t >= prevAMs && t < aMs; });
  const media = (arr) => arr.length ? arr.reduce((s, c) => s + c.respostaMin, 0) / arr.length : null;
  const tmr = media(atendidosPeriodo), tmrPrev = media(atendidosAnterior);
  const deltaTmr = (tmr != null && tmrPrev != null) ? tmr - tmrPrev : null;
  const deltaAtend = atendidosAnterior.length ? atendidosPeriodo.length - atendidosAnterior.length : null;

  // Ranking de mesas e análise por tipo / SLA / tendência — no período.
  const porMesa = {}; chamadosPeriodo.forEach((c) => { const m = c.mesa || "—"; porMesa[m] = (porMesa[m] || 0) + 1; });
  const mesasRank = Object.entries(porMesa).map(([mesa, n]) => ({ mesa, n })).sort((a, b) => b.n - a.n);
  const mesaTop = mesasRank[0] || null;

  const porTipo = Object.keys(CHAMADO_TIPOS).map((t) => ({ t, ...CHAMADO_TIPOS[t], n: chamadosPeriodo.filter((c) => c.tipo === t).length }));
  const totalTipo = porTipo.reduce((s, x) => s + x.n, 0);
  const dentroPrazo = atendidosPeriodo.filter((c) => c.respostaMin <= CHAMADO_SLA_CRITICO).length;
  const slaPct = atendidosPeriodo.length ? Math.round((dentroPrazo / atendidosPeriodo.length) * 100) : 0;
  const acimaPrazo = atendidosPeriodo.length - dentroPrazo;

  // Tendência adaptativa: divide o período em faixas iguais e conta os chamados
  // criados em cada faixa. Rótulos por hora (1 dia) ou por data (vários dias).
  const umDia = 86400000;
  const multiDias = durMs > umDia * 1.5;
  const nFaixas = Math.min(12, Math.max(4, multiDias ? Math.ceil(durMs / umDia) : 6));
  const faixaMs = durMs / nFaixas;
  const buckets = [];
  for (let i = 0; i < nFaixas; i++) {
    const ini = aMs + i * faixaMs, fim = i === nFaixas - 1 ? bMs + 1 : aMs + (i + 1) * faixaMs;
    const d = new Date(ini);
    const rot = multiDias ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : fmtHoraChamado(d.toISOString());
    buckets.push({ n: enriquecidos.filter((c) => c.criadoMs >= ini && c.criadoMs < fim).length, rot });
  }
  const maxBucket = Math.max(1, ...buckets.map((b) => b.n));
  const PERIODO_LABEL = { mes: "Este mês", tudo: "Todo o período", hoje: "Hoje", ontem: "Ontem", "7": "Últimos 7 dias", "15": "Últimos 15 dias", "30": "Últimos 30 dias", periodo: (periodoIni || periodoFim) ? `${periodoIni || "—"} a ${periodoFim || "—"}` : "Período" };
  const periodoLabel = PERIODO_LABEL[periodoAnalise] || "Período";

  // ── Fila filtrada + ordenada ──
  const q = busca.trim().toLowerCase();
  const ORDENADORES = {
    prioridade: (a, b) => (CHAMADO_PRIO_PESO[b.prioridade] || 0) - (CHAMADO_PRIO_PESO[a.prioridade] || 0) || a.criadoMs - b.criadoMs,
    antigos: (a, b) => a.criadoMs - b.criadoMs,
    recentes: (a, b) => b.criadoMs - a.criadoMs,
  };
  const fila = enriquecidos
    .filter((c) => fEstado === "abertos" ? !c.atendido : c.estado === fEstado)
    .filter((c) => fTipo === "todos" || c.tipo === fTipo)
    .filter((c) => fPrio === "todas" || c.prioridade === fPrio)
    .filter((c) => fEspera === "todos" || (c.esperaMin != null && c.esperaMin >= Number(fEspera)))
    .filter((c) => fResp === "todos" || (fResp === "nao" ? c.atendidoPor == null : String(c.atendidoPor) === fResp))
    .filter((c) => !q || `${c.mesa || ""} ${CHAMADO_TIPOS[c.tipo]?.label || ""} ${c.responsavel || ""}`.toLowerCase().includes(q))
    .sort(ORDENADORES[ordenacao] || ORDENADORES.prioridade);
  const totalFila = fila.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFila / POR_PAGINA));
  const pgAtual = Math.min(pagina, totalPaginas);
  const inicio = (pgAtual - 1) * POR_PAGINA;
  const visiveis = fila.slice(inicio, inicio + POR_PAGINA);
  const recentes = enriquecidos.filter((c) => c.atendido && c.atendidoEmISO).sort((a, b) => new Date(b.atendidoEmISO) - new Date(a.atendidoEmISO)).slice(0, 6);
  const respOpcoes = [...new Set(enriquecidos.map((c) => c.atendidoPor).filter((x) => x != null).map(String))];

  function limparFiltros() { setBusca(""); setFTipo("todos"); setFEstado("abertos"); setFPrio("todas"); setFEspera("todos"); setFResp("todos"); setOrdenacao("prioridade"); setPeriodoAnalise("hoje"); setPeriodoIni(""); setPeriodoFim(""); setPagina(1); }
  const horaAtualizacao = `${String(new Date(atualizadoEm).getHours()).padStart(2, "0")}:${String(new Date(atualizadoEm).getMinutes()).padStart(2, "0")}`;
  const periodoBaixo = periodoLabel.toLowerCase();

  const KPIS = [
    { rot: "Pendentes agora", val: abertos.length, cor: LARANJA, Icone: IconComanda, sub: novosUltimaHora > 0 ? `+${novosUltimaHora} na última hora` : "estável na última hora" },
    { rot: "Críticos", val: criticos, cor: "#C81E4A", Icone: IconAlerta, sub: `acima de ${CHAMADO_SLA_CRITICO} min de espera` },
    { rot: "Tempo médio de resposta", val: tmr != null ? fmtRespostaChamado(tmr) : "—", cor: "#012E46", Icone: IconRelogio, sub: deltaTmr != null ? `${deltaTmr <= 0 ? "−" : "+"}${fmtRespostaChamado(Math.abs(deltaTmr))} vs. período anterior` : `${periodoBaixo} · sem base anterior`, subCor: deltaTmr != null ? (deltaTmr <= 0 ? "#3F6420" : "#C81E4A") : null },
    { rot: "Mesa com mais chamados", val: mesaTop ? mesaTop.mesa : "—", cor: PETROLEO, Icone: IconUsuarios, sub: mesaTop ? `${mesaTop.n} ${mesaTop.n === 1 ? "chamado" : "chamados"} · ${periodoBaixo}` : `sem chamados · ${periodoBaixo}` },
    { rot: "Atendidos", val: atendidosPeriodo.length, cor: "#5E8C31", Icone: IconCheck, sub: deltaAtend != null ? `${deltaAtend >= 0 ? "+" : "−"}${Math.abs(deltaAtend)} vs. período anterior` : `${dentroPrazo} no prazo · ${periodoBaixo}`, subCor: deltaAtend != null ? (deltaAtend >= 0 ? "#3F6420" : "#C81E4A") : null },
  ];
  const selBox = "flex min-w-0 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5";
  const CHIP_ESTADOS = [["pendente", "Pendentes"], ["em_atendimento", "Em atendimento"], ["atendido", "Atendidos"]];
  const CHIP_TIPOS = [["todos", "Todos"], ...Object.keys(CHAMADO_TIPOS).map((t) => [t, CHAMADO_TIPOS[t].label])];

  return (
    <main className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="page-title flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-dash-navy">
            <span className={ICONE_LARANJA_10}><IconMesas /></span>
            Chamados de Mesa
          </h2>
          <p className="mt-1 text-sm text-[var(--pp-text-muted)]">Solicitações dos clientes em tempo real — garçom, conta, ajuda e limpeza.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden items-center gap-1.5 text-sm text-[var(--pp-text-muted)] sm:inline-flex">Última atualização: hoje às {horaAtualizacao} <span className="h-1.5 w-1.5 rounded-full bg-[#5E8C31]" /></span>
          <button onClick={() => setAtualizadoEm(Date.now())} className="inline-flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3.5 py-2 text-sm font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]"><IconRelogio /> Atualizar</button>
          <button onClick={() => setAlertasAbertos((v) => !v)} className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${alertasAbertos ? "border-[#F38525] bg-[#F38525]/10 text-[#F38525]" : "border-[#F38525]/40 bg-[#F38525]/8 text-[#F38525] hover:bg-[#F38525]/15"}`}><IconAlerta /> Configurar alertas</button>
        </div>
      </div>

      {alertasAbertos && (
        <div className={AVISO_LARANJA_SUAVE}>
          <p className="font-semibold">Regras de alerta por tempo de espera (SLA)</p>
          <p className="mt-1 text-[var(--pp-text-muted)]">Um chamado entra em <b className="text-[#012E46]">Atenção</b> ao passar de {CHAMADO_SLA_ATENCAO} min sem atendimento e vira <b className="text-[#C81E4A]">Crítico</b> a partir de {CHAMADO_SLA_CRITICO} min. Esses limites definem os KPIs "Críticos" e "SLA de atendimento".</p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {KPIS.map((k) => (
          <div key={k.rot} className="flex items-start gap-3 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_2px_8px_rgba(43,35,32,0.04)]">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl [&>svg]:h-6 [&>svg]:w-6" style={{ background: `${k.cor}1A`, color: k.cor }}><k.Icone /></span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--pp-text-muted)]">{k.rot}</p>
              <p className="page-title text-xl font-semibold text-dash-navy">{k.val}</p>
              {k.sub && <p className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: k.subCor || "var(--pp-text-muted)" }}>{k.sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* Barra de filtros */}
      <div className="space-y-3 rounded-2xl border border-[var(--pp-border)] bg-white p-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <label className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2">
            <span className="text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input value={busca} onChange={(e) => comReset(setBusca)(e.target.value)} placeholder="Buscar por mesa, tipo ou responsável"
              className="w-full bg-transparent text-sm text-dash-navy outline-none placeholder:text-[var(--pp-text-muted)]" />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {CHIP_TIPOS.map(([id, label]) => (
              <button key={id} onClick={() => comReset(setFTipo)(id)}
                className={`inline-flex items-center rounded-full border px-3 py-1.5 text-[13px] font-semibold transition ${fTipo === id ? "border-[#F38525] bg-[#F38525] text-[#012E46] shadow-sm" : "border-[var(--pp-border)] bg-white text-dash-navy hover:border-[#F38525]/50"}`}>{label}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CHIP_ESTADOS.map(([id, label]) => (
              <button key={id} onClick={() => comReset(setFEstado)(fEstado === id ? "abertos" : id)}
                className={`inline-flex items-center rounded-full border px-3 py-1.5 text-[13px] font-semibold transition ${fEstado === id ? "border-[#012E46] bg-[#012E46] text-white shadow-sm" : "border-[var(--pp-border)] bg-white text-dash-navy hover:border-[#012E46]/40"}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:items-center">
          {[
            { rot: "Prioridade", val: fPrio, set: setFPrio, ops: [["todas", "Todas"], ["critico", "Crítico"], ["atencao", "Atenção"], ["normal", "Normal"]] },
            { rot: "Tempo de espera", val: fEspera, set: setFEspera, ops: [["todos", "Qualquer"], ["5", "Acima de 5 min"], ["10", "Acima de 10 min"]] },
            { rot: "Responsável", val: fResp, set: setFResp, ops: [["todos", "Todos"], ["nao", "Não atribuído"], ...respOpcoes.map((id) => [id, nomeResp(id)])] },
            { rot: "Ordenar por", val: ordenacao, set: setOrdenacao, ops: [["prioridade", "Prioridade"], ["antigos", "Mais antigos"], ["recentes", "Mais recentes"]] },
          ].map((s) => (
            <label key={s.rot} className={selBox}>
              <div className="min-w-0 flex-1">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{s.rot}</span>
                <select value={s.val} onChange={(e) => comReset(s.set)(e.target.value)} className="w-full cursor-pointer bg-transparent text-[13px] font-semibold text-dash-navy outline-none">
                  {s.ops.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </label>
          ))}
          <FiltroPeriodo valor={periodoAnalise} onMudar={comReset(setPeriodoAnalise)} ini={periodoIni} fim={periodoFim} onIni={comReset(setPeriodoIni)} onFim={comReset(setPeriodoFim)} className="col-span-full" />
          <button onClick={limparFiltros} className={BOTAO_LIMPAR_FILTROS}>Limpar filtros</button>
        </div>
      </div>

      {/* Fila de chamados + Visão analítica */}
      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        {/* Fila */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="page-title flex items-center gap-2 text-lg font-semibold text-dash-navy">Fila de chamados
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F38525]/12 px-1.5 text-xs font-semibold text-[#F38525]">{totalFila}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--pp-text-muted)]">Ordenar por: <b className="text-dash-navy">{({ prioridade: "Prioridade", antigos: "Mais antigos", recentes: "Mais recentes" })[ordenacao]}</b></span>
          </div>

          {totalFila === 0 ? (
            <EmptyState titulo="Nenhum chamado nesta fila" dica="Ajuste os filtros ou aguarde novas solicitações das mesas." />
          ) : (
            <div className="space-y-2.5">
              {visiveis.map((c) => {
                const t = CHAMADO_TIPOS[c.tipo] || CHAMADO_TIPOS.garcom;
                const p = c.atendido ? null : (CHAMADO_PRIOS[c.prioridade] || CHAMADO_PRIOS.normal);
                const critico = c.prioridade === "critico";
                const aberto = expandido === c.id;
                return (
                  <div key={c.id} className={`rounded-2xl border bg-white p-4 shadow-[0_2px_8px_rgba(43,35,32,0.04)] transition ${critico ? "border-[rgba(200,30,74,0.4)] bg-[rgba(200,30,74,0.04)]" : "border-[var(--pp-border)]"}`}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="min-w-[120px]">
                        <p className="page-title text-base font-semibold text-dash-navy">{c.mesa || "Mesa —"}</p>
                        <p className="text-[11px] text-[var(--pp-text-muted)]">Origem: {c.origem}</p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${t.cls}`}>{t.emoji} {t.label}</span>
                      <div className="min-w-[110px] text-[13px]">
                        <p className="flex items-center gap-1.5 font-semibold text-dash-navy"><IconRelogio /> {fmtEsperaChamado(c.esperaMin ?? 0)}</p>
                        <p className="text-[11px] text-[var(--pp-text-muted)]">Responsável: {c.responsavel || "Não atribuído"}</p>
                      </div>
                      {p && <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: p.cor }}><span className="h-2 w-2 rounded-full" style={{ background: p.cor }} />{p.label}</span>}
                      <div className="ml-auto flex items-center gap-2">
                        {c.estado === "em_atendimento"
                          ? <button onClick={() => atenderChamado(c.id)} className="btn-verde rounded-xl px-4 py-2 text-[13px] font-semibold">Marcar atendido</button>
                          : <button onClick={() => assumirChamado(c.id)} className="btn-laranja rounded-xl px-4 py-2 text-[13px] font-semibold">Assumir</button>}
                        <button onClick={() => setExpandido(aberto ? null : c.id)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] font-semibold text-dash-navy transition hover:bg-[var(--pp-bg)]">Ver detalhes</button>
                      </div>
                    </div>
                    {aberto && (
                      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--pp-border)] pt-3 text-[13px] sm:grid-cols-4">
                        <div><p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Comanda</p><p className="font-semibold text-dash-navy">{c.comanda || "—"}</p></div>
                        <div><p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Aberto às</p><p className="font-semibold text-dash-navy">{fmtHoraChamado(c.criadoEmISO)}</p></div>
                        <div><p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Estado</p><p className="font-semibold text-dash-navy">{c.estado === "em_atendimento" ? "Em atendimento" : c.estado === "atendido" ? "Atendido" : "Pendente"}</p></div>
                        <div><p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Origem</p><p className="font-semibold text-dash-navy">{c.origem}</p></div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Paginação */}
              {totalFila > POR_PAGINA && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-sm text-[var(--pp-text-muted)]">Mostrando {inicio + 1}–{Math.min(inicio + POR_PAGINA, totalFila)} de {totalFila} chamados</p>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setPagina(Math.max(1, pgAtual - 1))} disabled={pgAtual <= 1} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-white text-dash-navy transition hover:bg-[var(--pp-bg)] disabled:opacity-40">‹</button>
                    {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((pp) => (
                      <button key={pp} onClick={() => setPagina(pp)} className={`flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm font-semibold transition ${pp === pgAtual ? "border-[#F38525] bg-[#F38525] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-dash-navy hover:bg-[var(--pp-bg)]"}`}>{pp}</button>
                    ))}
                    <button onClick={() => setPagina(Math.min(totalPaginas, pgAtual + 1))} disabled={pgAtual >= totalPaginas} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pp-border)] bg-white text-dash-navy transition hover:bg-[var(--pp-bg)] disabled:opacity-40">›</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Visão analítica */}
        <div className="space-y-4 rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_2px_8px_rgba(43,35,32,0.04)]">
          <h3 className="page-title text-lg font-semibold text-dash-navy">Visão analítica <span className="text-xs font-semibold text-[var(--pp-text-muted)]">· {periodoBaixo}</span></h3>

          {/* Chamados por tipo (rosca) */}
          <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Chamados por tipo</p>
            <div className="flex items-center gap-4">
              <div className="relative h-[130px] w-[130px] shrink-0">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle cx="70" cy="70" r="54" fill="none" stroke="#EAE0D6" strokeWidth="18" />
                  {totalTipo > 0 && (() => {
                    const C = 2 * Math.PI * 54; let acc = 0;
                    return porTipo.filter((x) => x.n > 0).map((x) => {
                      const len = (x.n / totalTipo) * C; const el = <circle key={x.t} cx="70" cy="70" r="54" fill="none" stroke={x.cor} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} strokeLinecap="butt" />; acc += len; return el;
                    });
                  })()}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Total</span>
                  <span className="page-title text-2xl font-semibold text-dash-navy">{totalTipo}</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                {porTipo.map((x) => (
                  <div key={x.t} className="flex items-center gap-2 text-[13px]">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.cor }} />
                    <span className="text-dash-navy">{x.label}</span>
                    <span className="ml-auto font-semibold text-dash-navy">{x.n} <span className="font-semibold text-[var(--pp-text-muted)]">({totalTipo ? Math.round((x.n / totalTipo) * 100) : 0}%)</span></span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Mesas com mais chamados */}
          <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Mesas com mais chamados</p>
            {mesasRank.length === 0 ? <p className="text-sm text-[var(--pp-text-muted)]">Sem chamados no período.</p> : (
              <div className="space-y-2">
                {mesasRank.slice(0, 4).map((m) => (
                  <div key={m.mesa} className="flex items-center gap-2 text-[13px]">
                    <span className="w-16 shrink-0 font-semibold text-dash-navy">{m.mesa}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#EAE0D6]"><div className={BARRA_PETROLEO} style={{ width: `${Math.max(8, (m.n / mesasRank[0].n) * 100)}%` }} /></div>
                    <span className="w-5 shrink-0 text-right font-semibold text-dash-navy">{m.n}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SLA + Tendência */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">SLA de atendimento</p>
              <div className="flex items-center gap-3">
                <div className="relative h-[76px] w-[76px] shrink-0">
                  <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                    <circle cx="40" cy="40" r="32" fill="none" stroke="#EAE0D6" strokeWidth="10" />
                    <circle cx="40" cy="40" r="32" fill="none" stroke={slaPct >= 80 ? "#5E8C31" : slaPct >= 50 ? "#F38525" : "#C81E4A"} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(slaPct / 100) * 2 * Math.PI * 32} ${2 * Math.PI * 32}`} />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center"><span className="page-title text-base font-semibold text-dash-navy">{slaPct}%</span></div>
                </div>
                <div className="min-w-0 text-[12px]">
                  <p className="font-semibold text-[#3F6420]">Dentro do prazo <b>{slaPct}%</b></p>
                  <p className="mt-1 text-[var(--pp-text-muted)]">Acima de {CHAMADO_SLA_CRITICO} min</p>
                  <p className="font-semibold text-[#C81E4A]">{acimaPrazo} {acimaPrazo === 1 ? "chamado" : "chamados"}</p>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Tendência <span className="normal-case text-[var(--pp-text-muted)]">· {periodoBaixo}</span></p>
              <svg viewBox="0 0 240 80" className="h-[70px] w-full">
                {(() => {
                  const pts = buckets.map((b, i) => { const x = 10 + (i / (buckets.length - 1)) * 220; const y = 70 - (b.n / maxBucket) * 56; return [x, y]; });
                  const linha = pts.map((p) => p.join(",")).join(" ");
                  const area = `10,70 ${linha} 230,70`;
                  return <>
                    <polygon points={area} fill={PETROLEO} opacity="0.08" />
                    <polyline points={linha} fill="none" stroke={PETROLEO} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2.5" fill={PETROLEO} />)}
                  </>;
                })()}
              </svg>
              <div className="mt-1 flex justify-between text-[10px] font-semibold text-[var(--pp-text-muted)]"><span>{buckets[0]?.rot}</span><span>{buckets[buckets.length - 1]?.rot}</span></div>
            </div>
          </div>

          {/* Sugestão do sistema */}
          {mesaTop && mesaTop.n >= 3 && (
            <div className={CAIXA_PETROLEO_SUAVE}>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#012E46]">💡 Sugestão do sistema</p>
              <p className="mt-1.5 text-[13px] text-dash-navy">{mesaTop.mesa} concentrou {mesaTop.n} chamados ({periodoBaixo}). Verificar necessidade de apoio no salão.</p>
            </div>
          )}
        </div>
      </div>

      {/* Atendidos recentemente */}
      {recentes.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-5 py-3">
            <h3 className="page-title flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-dash-navy"><IconCheck /> Atendidos recentemente</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-[var(--pp-border)] text-left text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">
                  <th className="py-2.5 pl-5 pr-3">Mesa</th><th className="py-2.5 pr-3">Tipo</th><th className="py-2.5 pr-3">Responsável</th>
                  <th className="py-2.5 pr-3">Horário</th><th className="py-2.5 pr-3">Tempo de resposta</th><th className="py-2.5 pr-5">Origem</th>
                </tr>
              </thead>
              <tbody>
                {recentes.map((c) => {
                  const t = CHAMADO_TIPOS[c.tipo] || CHAMADO_TIPOS.garcom;
                  return (
                    <tr key={c.id} className="border-b border-[var(--pp-border)] last:border-0">
                      <td className="py-2.5 pl-5 pr-3 font-semibold text-dash-navy">{c.mesa || "—"}</td>
                      <td className="py-2.5 pr-3"><span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${t.cls}`}>{t.emoji} {t.label}</span></td>
                      <td className="py-2.5 pr-3 text-dash-navy">{c.responsavel || "—"}</td>
                      <td className="py-2.5 pr-3 text-[var(--pp-text-muted)]">{fmtHoraChamado(c.atendidoEmISO)}</td>
                      <td className="py-2.5 pr-3 font-semibold text-dash-navy">{c.respostaMin != null ? fmtRespostaChamado(c.respostaMin) : "—"}</td>
                      <td className="py-2.5 pr-5 text-[var(--pp-text-muted)]">{c.origem}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}


// Reautenticação pontual: pede de novo a senha do admin quando ela não está
// mais em memória (depois de um F5/navegação direta), só para autorizar a
// RPC administrativa em curso — nunca persiste em storage (ver obterSenhaAdminAtual).
function ReautenticarAdminModal({ onConfirmar, onCancelar }) {
  const [senha, setSenha] = useState("");
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <form
        onSubmit={(e) => { e.preventDefault(); onConfirmar(senha); }}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
      >
        <p className="text-[15px] font-semibold text-[#012E46]">Confirme sua senha</p>
        <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">
          Por segurança, essa ação precisa confirmar sua senha de administrador novamente nesta sessão.
        </p>
        <input
          type="password"
          autoFocus
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          placeholder="Sua senha"
          className="mt-3 w-full rounded-xl border border-[var(--pp-border)] px-3 py-2 text-[14px] outline-none focus:border-[#012E46]"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancelar} className="rounded-xl border border-[var(--pp-border)] px-3 py-2 text-[13px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]">Cancelar</button>
          <button type="submit" disabled={!senha} className="rounded-xl bg-[#F38525] px-3 py-2 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F38525] disabled:opacity-40">Confirmar</button>
        </div>
      </form>
    </div>
  );
}

// Campo de tags reutilizável (ingredientes, etc.)
function TagsInput({ tags, setTags, placeholder = "Adicionar + Enter" }) {
  const [input, setInput] = useState("");
  function add() {
    const novos = input.split(",").map((s) => s.trim()).filter((s) => s && !tags.includes(s));
    if (novos.length) setTags([...tags, ...novos]);
    setInput("");
  }
  return (
    <div>
      <div className="flex gap-2">
        <input value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={placeholder} className={`${PP_INP} flex-1`} />
        <button type="button" onClick={add} className={BOTAO_ADICIONAR_BRANCO}>Adicionar</button>
      </div>
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {tags.map((t) => (
            <span key={t} className={TAG_PETROLEO}>
              {t}
              <button type="button" aria-label={`Remover ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))} className="relative flex h-7 w-7 items-center justify-center rounded-full bg-[rgba(1,46,70,0.15)] text-xs text-[#012E46] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[rgba(200,30,74,0.2)] hover:text-[#C81E4A]">✕</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Editor de adicionais (extras) do produto: lista de { nome, preco }
function AdicionaisEditor({ value = [], onChange }) {
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const inp = PP_INP;
  function add() {
    const n = nome.trim();
    // Preço opcional: vazio = R$ 0,00 (adicional sem custo / grátis)
    const p = moedaParaNum(String(preco));
    if (!n || isNaN(p) || p < 0) return;
    if (value.some((a) => a.nome.toLowerCase() === n.toLowerCase())) { setNome(""); setPreco(""); return; }
    onChange([...(value || []), { nome: n, preco: p }]);
    setNome(""); setPreco("");
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <input value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          aria-label="Nome do adicional" placeholder="Adicional (ex.: Bacon)" className={`${inp} flex-1 basis-full sm:basis-0`} />
        <input value={preco} onChange={(e) => { const { display } = handleMoeda(e); setPreco(display); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          aria-label="Preço do adicional" inputMode="numeric" placeholder="R$ 0,00" className={`${inp} min-w-0 flex-1 sm:w-28 sm:flex-none`} />
        <button type="button" onClick={add} className="flex h-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] px-4 text-sm font-semibold text-[#012E46] transition hover:bg-[#F38525]">＋ Incluir</button>
      </div>
      {(value || []).length > 0 && (
        <div className="mt-2 space-y-1.5">
          {value.map((a, i) => (
            <div key={i} className={LINHA_ITEM_BRANCA}>
              <span className="min-w-0 break-words text-sm font-semibold text-[var(--pp-text)]">{a.nome}</span>
              <span className="flex shrink-0 items-center gap-2 text-sm"><span className="font-semibold text-[#2F9E52]">{(Number(a.preco) || 0) > 0 ? formatCurrency(Number(a.preco)) : "Grátis"}</span>
                <button type="button" aria-label={`Remover ${a.nome}`} onClick={() => onChange(value.filter((_, idx) => idx !== i))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[rgba(200,30,74,0.12)] text-xs text-[#C81E4A] transition hover:bg-[rgba(200,30,74,0.24)]">✕</button></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductAdmin({ products, categories, categoriasDb = [], addProduct, toggleProduct, editarProduto, removerProduto, lojaId, opcoesApi = null, setores = [], impressoras = [], fiscalNcm = [], fiscalIcms = [], fiscalCfop = [], fiscalPis = [], fiscalCofins = [], fiscalIpi = [], fiscalCest = [], lojaFiscalRegras = [] }) {
  const fiscalVinc = { ncm: fiscalNcm, icms: fiscalIcms, cfop: fiscalCfop, pis: fiscalPis, cofins: fiscalCofins, ipi: fiscalIpi, cest: fiscalCest };
  const [editando, setEditando] = useState(null); // { produto, aba }
  const [excluir, setExcluir]   = useState(null);
  const [criando, setCriando]   = useState(false);
  const cats = categories.filter((c) => c !== "Todos");
  // Categorias cadastradas e ativas — únicas selecionáveis ao criar/editar
  // produto (migration 068: vínculo obrigatório por ID, nunca por nome).
  const categoriasAtivas = categoriasDb.filter((c) => c.active !== false);

  function abrirCadastro() {
    // O ProdutoAdminModal (modo="criar") mantém o próprio estado local.
    setCriando(true);
  }
  async function salvarNovo(obj) {
    const ok = await addProduct(obj);
    if (ok) setCriando(false);
  }

  return (
    <main className="space-y-4">
      <PageHeader
        icone={<IconProdutos />}
        titulo="Produtos"
        descricao="Gerencie os itens vendidos no tablet, QR Code e cardápio externo."
      />

      <ListaProdutos produtos={products} categorias={cats} imagemPadrao={fallbackImage} usaParametroFiscal={lojaFiscalRegras.length > 0}
        onNovo={abrirCadastro} onAlternar={(p) => toggleProduct(p.id)} onExcluir={setExcluir}
        onEditar={(p) => setEditando({ produto: p, aba: "geral" })}
        onOpcoes={opcoesApi ? (p) => setEditando({ produto: p, aba: "opcoes" }) : null} />

      {criando && (
        <ProdutoAdminModal modo="criar" categoriasAtivas={categoriasAtivas} lojaId={lojaId}
          setores={setores} impressoras={impressoras} opcoesApi={opcoesApi} fiscalNcm={fiscalNcm} fiscalIcms={fiscalIcms} fiscalVinc={fiscalVinc} lojaFiscalRegras={lojaFiscalRegras}
          onSalvar={salvarNovo} onFechar={() => setCriando(false)} />
      )}
      {editando && <ProdutoAdminModal modo="editar" produto={editando.produto} abaInicial={editando.aba} categoriasAtivas={categoriasAtivas} lojaId={lojaId} setores={setores} impressoras={impressoras} opcoesApi={opcoesApi} fiscalNcm={fiscalNcm} fiscalIcms={fiscalIcms} fiscalVinc={fiscalVinc} lojaFiscalRegras={lojaFiscalRegras} onSalvar={async (d) => { await editarProduto(editando.produto.id, d); setEditando(null); }} onFechar={() => setEditando(null)} />}
      {excluir && (
        <ConfirmModal tema="claro" titulo="Excluir produto?"
          mensagem={`Tem certeza que deseja excluir "${excluir.name}"? Esta ação não pode ser desfeita. Dica: você pode apenas inativar o produto.`}
          confirmar="Sim, excluir"
          onConfirmar={() => { removerProduto(excluir.id); setExcluir(null); }}
          onCancelar={() => setExcluir(null)} />
      )}
    </main>
  );
}

// Modal de cadastro de novo produto (layout minimalista, bound ao adminForm)
// Converte string raw (só dígitos) para exibição "R$ 0,00"
function rawParaMoeda(raw) {
  const digits = raw.replace(/\D/g, "").padStart(3, "0");
  const cents = digits.slice(-2);
  const reais = digits.slice(0, -2).replace(/^0+/, "") || "0";
  return `R$ ${reais},${cents}`;
}
// Converte string de exibição "R$ 1.234,56" para número
function moedaParaNum(raw) {
  const digits = raw.replace(/\D/g, "");
  if (!digits || digits === "000") return 0;
  return Number((parseInt(digits, 10) / 100).toFixed(2));
}
// Handler de campo moeda: recebe o evento e retorna { display, num }
function handleMoeda(e) {
  const digits = e.target.value.replace(/\D/g, "");
  return { display: rawParaMoeda(digits), num: moedaParaNum(digits) };
}

// ── Seletor de imagem (arquivo local + URL) ────────────────────
// Aceita PNG e JPEG, máx 2 MB. Mostra prévia e progresso de upload.
// onImageUrl(url) → chamado com a URL final (blob para prévia, publicUrl após upload)
// onFileChange(file|null) → arquivo selecionado (para upload no salvar)
function SeletorImagem({ urlAtual, onImageUrl, onFileChange, uploading = false, erroUpload = "" }) {
  const fileRef = React.useRef(null);
  const [previa, setPrevia] = React.useState("");
  const [erroArquivo, setErroArquivo] = React.useState("");

  function handleFile(e) {
    const f = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (!f) return;
    const erroVal = validarImagemProduto(f);
    setErroArquivo(erroVal || "");
    if (erroVal) return; // mantém a foto que já estava
    const blob = URL.createObjectURL(f);
    setPrevia(blob);
    onFileChange(f);
    onImageUrl(blob); // prévia imediata
  }

  const exibir = previa || urlAtual;

  return (
    <div className="space-y-2">
      <div className="flex gap-3">
        {/* Miniatura */}
        <div className={MOLDURA_FOTO_80}>
          {exibir
            ? <img src={exibir} alt="prévia" className="h-full w-full object-cover" onError={() => {}} />
            : <div className="flex h-full w-full items-center justify-center text-2xl">🖼️</div>
          }
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
            </div>
          )}
        </div>
        {/* Controles */}
        <div className="flex-1 space-y-2">
          {/* Arquivo local */}
          <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" className="hidden" onChange={handleFile} />
          <div className="flex gap-2">
            <button type="button" onClick={() => fileRef.current?.click()}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[rgba(1,46,70,0.25)] bg-white px-3 py-2.5 text-[13px] font-semibold text-[#012E46] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.05)]">
              ⬆ {exibir ? "Trocar foto" : "Escolher foto"}
            </button>
            {exibir && (
              <button type="button" onClick={() => { setPrevia(""); setErroArquivo(""); onFileChange(null); onImageUrl(""); }}
                className="min-h-11 shrink-0 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[#C81E4A]">Remover</button>
            )}
          </div>
          {/* OU URL */}
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--pp-text-muted)]">🔗</span>
            <input
              value={previa ? "" : (urlAtual || "")}
              onChange={(e) => { setPrevia(""); onFileChange(null); onImageUrl(e.target.value); }}
              placeholder="ou cole uma URL de imagem..."
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white py-2.5 pl-8 pr-3 text-xs text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]"
            />
          </div>
        </div>
      </div>
      {previa && <p className="text-[11px] font-semibold text-[#1F7A3D]">✅ Arquivo selecionado — será enviado ao salvar.</p>}
      {(erroArquivo || erroUpload) && <p role="alert" className="text-[12px] font-semibold text-[#C81E4A]">❌ {erroArquivo || erroUpload}</p>}
    </div>
  );
}

// Modal ÚNICO de produto (cadastro = edição), 5 abas — Geral · Comercial &
// Estoque · Operação · Fiscal · NF-e/NFC-e. Padrão branco/petróleo do admin.
function ProdutoAdminModal({ modo = "criar", abaInicial = "geral", produto = null, categoriasAtivas = [], onSalvar, onFechar, lojaId, setores = [], impressoras = [], opcoesApi = null, fiscalNcm = [], fiscalIcms = [], fiscalVinc = null, lojaFiscalRegras = [] }) {
  const ehEdicao = modo === "editar";
  const toDisplay = (v) => {
    if (!v && v !== 0) return "";
    if (String(v).startsWith("R$")) return v;
    const digits = String(Math.round(Number(v) * 100)).padStart(3, "0");
    return rawParaMoeda(digits);
  };
  const op = produto?.operacao || {};
  const [aba, setAba] = useState(abaInicial);
  // Cada aba começa do topo.
  const conteudoRef = useRef(null);
  useEffect(() => { if (conteudoRef.current) conteudoRef.current.scrollTop = 0; }, [aba]);
  // Celular: a janela ocupa só a área visível (teclado aberto) e o fundo não rola junto.
  const { estilo: estiloJanela, baixa } = useJanelaNoCelular();
  // Abrir o teclado sozinho no toque cobre metade da tela: o foco automático é só para quem usa mouse.
  const [focarNome] = useState(() => modo === "criar" && !!window.matchMedia?.("(pointer: fine)").matches);
  const [f, setF] = useState(() => ({
    name: produto?.name || "", category: produto?.category || "", categoriaId: produto?.categoriaId ?? null,
    price: produto ? toDisplay(produto.price) : "", cost: produto ? toDisplay(produto.cost) : "",
    precoPromo: produto?.precoPromocional ? toDisplay(produto.precoPromocional) : "",
    time: produto?.time || "", imageUrl: produto?.imageUrl || "", description: produto?.description || "",
    estoque: produto?.estoque ?? 0, controlaEstoque: produto?.controlaEstoque ?? false, estoqueMinimo: produto?.estoqueMinimo ?? 0,
    visivelTablet: produto?.visivelTablet !== false, visivelQr: produto?.visivelQr !== false, visivelExterno: produto?.visivelExterno !== false,
    isFeatured: produto?.isFeatured ?? false, featuredLabel: produto?.featuredLabel || "", showOnHome: produto?.showOnHome !== false,
    disponivel: produto?.disponivel !== false, active: produto ? produto.active !== false : true,
    diasDisponibilidade: Array.isArray(produto?.diasDisponibilidade) ? produto.diasDisponibilidade : [],
    setorId: produto?.setorId || "", impressoraId: produto?.impressoraId || "",
    prioridade: op.prioridade || "Normal", exibirNoPainel: op.exibirNoPainel ?? true,
    canalSalao: op.canalSalao ?? true, canalRetirada: op.canalRetirada ?? true, canalDelivery: op.canalDelivery ?? true,
    impressaoAutomatica: op.impressaoAutomatica ?? true, permitirObservacoes: op.permitirObservacoes ?? true, separarFila: op.separarFila ?? true,
    permitirPromo: op.permitirPromo ?? true, exibirMargemAutorizados: op.exibirMargemAutorizados ?? false, alertaEstoqueMinimo: op.alertaEstoqueMinimo ?? true,
    vendaPorPeso: op.vendaPorPeso === true,
  }));
  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }));
  const [tags, setTags] = useState([...(produto?.ingredients || [])]);
  const [adicionais, setAdicionais] = useState([...(produto?.adicionais || [])]);
  const [fis, setFis] = useState(() => ({ ...(produto?.fiscal || {}) }));
  const setF2 = (k, v) => setFis((cur) => ({ ...cur, [k]: v }));
  // Migration 081 — vínculo com o cadastro de NCM (Produto → NCM → Regra ICMS).
  const [ncmId, setNcmId] = useState(produto?.ncmId ?? null);
  const ncmSel = fiscalNcm.find((n) => String(n.id) === String(ncmId)) || null;
  const icmsDoNcm = ncmSel ? fiscalIcms.find((r) => String(r.id) === String(ncmSel.icmsId)) || null : null;
  // Migration 082 — vínculos fiscais por FK (CFOP, PIS, COFINS, IPI, CEST).
  const [vinc, setVinc] = useState(() => ({ cfopId: produto?.cfopId ?? null, pisId: produto?.pisId ?? null, cofinsId: produto?.cofinsId ?? null, ipiId: produto?.ipiId ?? null, cestId: produto?.cestId ?? null }));
  const setV = (k, v) => setVinc((cur) => ({ ...cur, [k]: v ? Number(v) : null }));
  // CEST vem do cadastro vinculado (vinc.cestId) ou do NCM selecionado — nessa ordem.
  const cestVinculado = (fiscalVinc?.cest || []).find((x) => String(x.id) === String(vinc.cestId)) || null;
  const cestResolvido = cestVinculado?.codigo || ncmSel?.cest || "";
  // Migration 105 — vínculo com a configuração fiscal da loja (Fase 5).
  const [lojaFiscalRegraId, setLojaFiscalRegraId] = useState(produto?.lojaFiscalRegraId ?? null);
  const configFiscalSel = lojaFiscalRegras.find((c) => String(c.id) === String(lojaFiscalRegraId)) || null;
  const [arquivoImg, setArquivoImg] = useState(null);
  const [uploadando, setUploadando] = useState(false);
  const [erroUpload, setErroUpload] = useState("");

  const precoNum = moedaParaNum(String(f.price));
  const custoNum = moedaParaNum(String(f.cost));
  const promoNum = moedaParaNum(String(f.precoPromo));
  const margem = precoNum > 0 ? ((precoNum - custoNum) / precoNum) * 100 : 0;
  const lucro = precoNum - custoNum;
  const estoqueN = Number(f.estoque) || 0;
  const estoqueMinN = Number(f.estoqueMinimo) || 0;
  const estoqueSaudavel = !f.controlaEstoque || estoqueN > estoqueMinN;
  const catNome = categoriasAtivas.find((c) => c.id === f.categoriaId)?.nome || f.category || "Sem categoria";
  const opcoesTempo = TEMPOS_PREPARO.includes(f.time) || !f.time ? TEMPOS_PREPARO : [f.time, ...TEMPOS_PREPARO];
  const fiscalPreparado = !!(lojaFiscalRegraId || fis.sku || fis.ncm || fis.cfopInterno);
  // Obrigatório só o essencial para vender: nome, categoria e preço.
  const faltam = [!f.name.trim() && "nome", f.categoriaId == null && "categoria", !(precoNum > 0) && "preço de venda"].filter(Boolean);
  const valido = faltam.length === 0;

  // ── Opções / personalização (aba "Opções") ──────────────────────────
  // Tipo auto-detectado pelo nome da categoria; sticky se o admin escolher.
  const [tipoOverride, setTipoOverride] = useState(op.tipoProduto || null);
  const tipoProduto = tipoOverride || detectarTipoProduto(catNome);
  // Modo CRIAR: grupos ficam em memória (sem id ainda). Modo EDITAR: usa opcoesApi.
  const [gruposNovos, setGruposNovos] = useState([]);
  const [novaOpcao, setNovaOpcao] = useState({}); // { [grupoKey]: { nome, precoDelta } }
  const [grupoExcluindo, setGrupoExcluindo] = useState(null);
  // Fechar sem perder o que foi digitado: compara o formulário com o que estava ao abrir.
  const retrato = JSON.stringify([f, tags, adicionais, fis, ncmId, vinc, lojaFiscalRegraId, gruposNovos]);
  const [retratoInicial] = useState(retrato);
  const alterado = retrato !== retratoInicial;
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);
  const tentarFechar = () => { if (alterado && !salvando) setConfirmarSaida(true); else onFechar(); };
  const fecharRef = useRef(tentarFechar);
  useEffect(() => { fecharRef.current = tentarFechar; });
  useEffect(() => {
    const tecla = (e) => { if (e.key === "Escape") fecharRef.current(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  const grupos = ehEdicao
    ? (opcoesApi?.grupos || []).filter((g) => g.produtoId === produto?.id).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    : gruposNovos;
  const opcoesDe = (g) => ehEdicao
    ? (opcoesApi?.opcoes || []).filter((o) => o.grupoId === g.id).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    : (g.opcoes || []);
  const chaveGrupo = (g) => (ehEdicao ? g.id : g._tid);
  async function addGrupo(preset) {
    const base = { nome: preset.nome, obrigatorio: !!preset.obrigatorio, minSelect: preset.minSelect ?? 0, maxSelect: preset.maxSelect ?? 1 };
    if (ehEdicao && opcoesApi) {
      const g = await opcoesApi.addGrupo(produto.id, { ...base, ordem: grupos.length });
      if (g?.id) for (const o of (preset.opcoes || [])) await opcoesApi.addOpcao(g.id, { nome: o.nome, precoDelta: Number(o.precoDelta) || 0 });
    } else {
      setGruposNovos((cur) => [...cur, { ...base, _tid: gerarTid(), ordem: cur.length, opcoes: (preset.opcoes || []).map((o) => ({ _tid: gerarTid(), nome: o.nome, precoDelta: Number(o.precoDelta) || 0 })) }]);
    }
  }
  function editGrupo(g, patch) {
    // app_atualizar_grupo_opcoes é full-replace: manda o grupo inteiro com o campo alterado por
    // cima, senão falta "p_nome" (sem default) e os demais campos com default voltariam ao padrão.
    if (ehEdicao && opcoesApi) opcoesApi.editarGrupo(g.id, { ...g, ...patch });
    else setGruposNovos((cur) => cur.map((x) => (x._tid === g._tid ? { ...x, ...patch } : x)));
  }
  function removeGrupo(g) {
    if (ehEdicao && opcoesApi) opcoesApi.removerGrupo(g.id);
    else setGruposNovos((cur) => cur.filter((x) => x._tid !== g._tid));
  }
  async function addOpcaoG(g) {
    const d = novaOpcao[chaveGrupo(g)] || {};
    const nome = (d.nome || "").trim();
    if (!nome) return;
    const precoDelta = Number(String(d.precoDelta || "0").replace(",", ".")) || 0;
    if (ehEdicao && opcoesApi) await opcoesApi.addOpcao(g.id, { nome, precoDelta });
    else setGruposNovos((cur) => cur.map((x) => (x._tid === g._tid ? { ...x, opcoes: [...(x.opcoes || []), { _tid: gerarTid(), nome, precoDelta }] } : x)));
    setNovaOpcao((c) => ({ ...c, [chaveGrupo(g)]: { nome: "", precoDelta: "" } }));
  }
  function removeOpcaoG(g, o) {
    if (ehEdicao && opcoesApi) opcoesApi.removerOpcao(o.id);
    else setGruposNovos((cur) => cur.map((x) => (x._tid === g._tid ? { ...x, opcoes: (x.opcoes || []).filter((y) => y._tid !== o._tid) } : x)));
  }
  const nomesGrupos = new Set(grupos.map((g) => String(g.nome || "").toLowerCase()));
  const sugestoes = (PRESETS_OPCOES[tipoProduto] || []).filter((p) => !nomesGrupos.has(p.nome.toLowerCase()));

  async function handleSalvar() {
    if (salvandoRef.current) return; // toque duplo não cadastra o mesmo produto duas vezes
    salvandoRef.current = true;
    setSalvando(true);
    try { await enviar(); } finally { salvandoRef.current = false; setSalvando(false); }
  }
  async function enviar() {
    setErroUpload("");
    let imgFinal = f.imageUrl;
    if (arquivoImg) {
      setUploadando(true);
      try { imgFinal = await uploadImagemProduto(arquivoImg, lojaId || "geral"); }
      catch (e) { setUploadando(false); setErroUpload(e.message || "Falha no upload da imagem."); return; }
      setUploadando(false);
    }
    const operacao = {
      prioridade: f.prioridade, exibirNoPainel: f.exibirNoPainel,
      canalSalao: f.canalSalao, canalRetirada: f.canalRetirada, canalDelivery: f.canalDelivery,
      impressaoAutomatica: f.impressaoAutomatica, permitirObservacoes: f.permitirObservacoes, separarFila: f.separarFila,
      permitirPromo: f.permitirPromo, exibirMargemAutorizados: f.exibirMargemAutorizados, alertaEstoqueMinimo: f.alertaEstoqueMinimo,
      tipoProduto, vendaPorPeso: f.vendaPorPeso,
    };
    await onSalvar({
      name: f.name, category: f.category, categoriaId: f.categoriaId, price: precoNum, cost: custoNum,
      time: f.time, imageUrl: imgFinal, description: f.description, ingredients: tags, adicionais,
      estoque: estoqueN, precoPromocional: promoNum, controlaEstoque: f.controlaEstoque, estoqueMinimo: estoqueMinN,
      visivelTablet: f.visivelTablet, visivelQr: f.visivelQr, visivelExterno: f.visivelExterno,
      isFeatured: f.isFeatured, featuredLabel: f.isFeatured ? (f.featuredLabel || "Destaque") : "", showOnHome: f.showOnHome,
      disponivel: f.disponivel, diasDisponibilidade: f.diasDisponibilidade, active: f.active, setorId: f.setorId || null, impressoraId: f.impressoraId || null,
      fiscal: fis, operacao, ncmId: ncmId ?? null,
      cfopId: vinc.cfopId ?? null, pisId: vinc.pisId ?? null, cofinsId: vinc.cofinsId ?? null, ipiId: vinc.ipiId ?? null, cestId: vinc.cestId ?? null,
      lojaFiscalRegraId: lojaFiscalRegraId ?? null,
      // Modo criar: grupos de opções montados na aba "Opções" (criados após o insert)
      ...(ehEdicao ? {} : { gruposNovos }),
    });
  }

  // ── helpers de render (funções, não componentes: seguras p/ lint) ──
  // before:-inset-2 aumenta a área de toque sem aumentar o desenho.
  const toggle = (on, onClick, rotulo) => (
    <button type="button" role="switch" aria-checked={!!on} aria-label={rotulo} onClick={onClick} className={`relative h-7 w-12 shrink-0 rounded-full transition before:absolute before:-inset-2 before:content-[''] ${on ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
  // Bloco recolhido: o que é opcional ou avançado fica a um toque, sem encher a tela.
  const mais = (titulo, desc, children) => (
    <details className="group rounded-2xl border border-[var(--pp-border)] bg-white" data-testid="produto-mais">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0"><span className="block text-sm font-semibold text-[var(--pp-text)]">{titulo}</span><span className="block text-[12px] leading-snug text-[var(--pp-text-muted)]">{desc}</span></span>
        <span aria-hidden="true" className="shrink-0 text-lg text-[var(--pp-text-muted)] transition group-open:rotate-180">⌄</span>
      </summary>
      <div className="space-y-3 border-t border-[var(--pp-border)] p-2 sm:space-y-4 sm:p-4">{children}</div>
    </details>
  );
  const secao = (icon, titulo, desc, children) => (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.04)] sm:p-4">
      <div className="mb-3 flex items-start gap-2.5">
        <span className={ICONE_PETROLEO_7}>{icon}</span>
        <div className="min-w-0"><h4 className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</h4>{desc && <p className="text-[12px] leading-snug text-[var(--pp-text-muted)]">{desc}</p>}</div>
      </div>
      {children}
    </section>
  );
  // Linha "texto + chave": o texto quebra de linha e nunca encosta na chave.
  const linha = (rotulo, on, onClick) => (
    <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 sm:px-4"><span className="min-w-0 text-sm font-semibold text-[var(--pp-text-body)]">{rotulo}</span>{toggle(on, onClick, rotulo)}</div>
  );
  const regra = (on, onClick, titulo, desc) => (
    <div className="flex items-start gap-2.5">
      {toggle(on, onClick, titulo)}
      <div className="min-w-0"><p className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</p><p className="text-[11px] leading-snug text-[var(--pp-text-muted)]">{desc}</p></div>
    </div>
  );
  const fIn = (k, label, ph, full = false) => (
    <div className={full ? "sm:col-span-2" : ""}><label className={PP_LBL}>{label}</label>
      <input value={fis[k] || ""} onChange={(e) => setF2(k, e.target.value)} placeholder={ph} className={PP_INP} /></div>
  );
  const fSel = (k, label, opts, full = false) => (
    <div className={full ? "sm:col-span-2" : ""}><label className={PP_LBL}>{label}</label>
      <select value={fis[k] || ""} onChange={(e) => setF2(k, e.target.value)} className={PP_INP}>
        <option value="">Selecione...</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select></div>
  );
  const chipCanal = (k, label) => (
    <button type="button" aria-pressed={!!f[k]} onClick={() => set(k, !f[k])} className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${f[k] ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
      <span>{f[k] ? "✓" : "○"}</span>{label}
    </button>
  );

  // [id, nome completo, nome curto do celular] — no celular as cinco cabem na tela, sem rolar de lado.
  const ABAS = [["geral", "Produto", "Produto"], ["comercial", "Preço e estoque", "Preço"], ["operacao", "Venda e preparo", "Venda"], ["opcoes", "Opções", "Opções"], ["fiscal", "Nota fiscal", "Nota"]];

  return (
    // !mt-0: a tela de produtos usa space-y e empurrava a janela fixa 20px para baixo (o rodapé sumia no celular).
    <div style={estiloJanela} className="fixed inset-0 z-[100] !mt-0 flex items-stretch justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="Fechar" tabIndex={-1} onClick={tentarFechar} className="absolute inset-0 bg-black/50 sm:backdrop-blur-sm" />
      {/* No celular ocupa a área visível; do tablet para cima vira janela. pdv-toque: sem zoom ao focar campos. */}
      <div role="dialog" aria-modal="true" aria-label={ehEdicao ? "Editar produto" : "Cadastrar produto"} className={`pdv-toque relative flex h-full w-full max-w-4xl flex-col overflow-hidden border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl sm:border ${baixa ? "" : "sm:h-[95%]"}`}>
        {/* Cabeçalho */}
        <div className={`flex shrink-0 items-center justify-between gap-3 border-b border-[var(--pp-border)] px-4 sm:px-6 ${baixa ? "py-1" : "py-2.5 sm:py-3"}`} style={{ paddingTop: `max(${baixa ? 4 : 10}px, env(safe-area-inset-top))` }}>
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden h-10 w-10 items-center justify-center rounded-2xl bg-[rgba(243,133,37,0.12)] text-lg text-[#F38525] sm:flex">{ehEdicao ? "✏️" : "＋"}</span>
            <div className="min-w-0"><h2 className="truncate text-lg font-semibold text-[var(--pp-text)]">{ehEdicao ? "Editar produto" : "Cadastrar produto"}</h2>
              {!baixa && <p className="truncate text-[13px] text-[var(--pp-text-muted)]">{ehEdicao ? produto?.name : "Para vender basta nome, categoria e preço."}</p>}</div>
          </div>
          <button type="button" aria-label="Fechar janela" onClick={tentarFechar} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-lg text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)]">✕</button>
        </div>
        {/* Abas — barra fixa (fora da rolagem), alinhada ao conteúdo, com respiro */}
        <div role="tablist" aria-label="Partes do cadastro" className="grid shrink-0 grid-cols-5 border-b border-[var(--pp-border)] bg-white px-1 sm:flex sm:gap-1 sm:px-6">
          {ABAS.map(([id, rot, curto]) => (
            <button key={id} type="button" role="tab" aria-label={rot} aria-selected={aba === id} onClick={() => setAba(id)}
              className={`relative min-h-11 min-w-0 whitespace-nowrap border-b-2 px-0.5 text-[12px] font-semibold transition sm:px-3.5 sm:text-[13px] ${aba === id ? "border-[#012E46] text-[#012E46]" : "border-transparent text-[var(--pp-text-muted)] hover:text-[var(--pp-text-body)]"}`}><span className="sm:hidden">{curto}</span><span className="hidden sm:inline">{rot}</span>{id === "geral" && !valido && <span aria-label="falta preencher" className="absolute right-0.5 top-2 h-2 w-2 rounded-full bg-[#F38525] sm:static sm:ml-1.5 sm:inline-block sm:align-middle" />}</button>
          ))}
        </div>

        <div ref={conteudoRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-2 py-3 sm:space-y-4 sm:px-6 sm:py-5" data-testid="produto-conteudo">
          {/* Card do produto (topo de todas as abas; no celular some para sobrar espaço) */}
          <div className={`hidden ${CARTAO_PRODUTO_TOPO} sm:flex`}>
            <div className={MOLDURA_FOTO_64}><img src={f.imageUrl || fallbackImage} alt="prévia" className="h-full w-full object-cover" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-[var(--pp-text)]">{f.name || "Novo produto"}</p>
              <p className={CATEGORIA_LINHA}><span className={PONTO_LARANJA_6} />{catNome}{f.time && <span className="ml-1.5">🕐 {f.time}</span>}</p>
              {f.description && <p className="mt-0.5 truncate text-[12px] text-[var(--pp-text-muted)]">{f.description}</p>}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <button type="button" onClick={() => set("active", !f.active)} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition ${f.active ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"}`}>{f.active ? "✓ Produto ativo" : "○ Inativo"}</button>
              <span className={`${SELO_FISCAL_BASE} ${fiscalPreparado ? SELO_FISCAL_PRONTO : CHIP_NEUTRO}`}>📄 {fiscalPreparado ? "Fiscal preparado" : "Fiscal pendente"}</span>
            </div></div>

          {/* ══ ABA GERAL ══ */}
          {aba === "geral" && (<>
            {secao("ℹ️", "O essencial", "Os campos com * são os únicos obrigatórios.", <>
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                <div><label className={PP_LBL}>Nome do produto *</label><input autoFocus={focarNome} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: X-Salada" className={PP_INP} />
                  {(() => {
                    // A nota fiscal só aceita texto no padrão da SEFAZ (até 120 caracteres, sem emoji/aspas especiais): o sistema ajusta sozinho na emissão.
                    const nf = descricaoProdutoFiscal(f.name);
                    const nome = String(f.name || "").trim();
                    if (!nome || nf === nome) return null;
                    return <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]" data-testid="nome-na-nota">{nf ? <>Na nota fiscal sairá: <b className="text-[var(--pp-text)]">{nf}</b> (ajustado ao padrão da SEFAZ; o cardápio mantém o nome acima).</> : <span className="font-semibold text-[#C81E4A]">Este nome não tem texto válido para a nota fiscal: use letras ou números.</span>}</p>;
                  })()}
                </div>
                <div><label className={PP_LBL}>{f.vendaPorPeso ? "Preço por kg *" : "Preço de venda *"}</label><input inputMode="numeric" value={f.price} onChange={(e) => { const { display } = handleMoeda(e); set("price", display); }} placeholder="R$ 0,00" className={PP_INP} /></div>
              </div>
              <div className="mt-3"><label className={PP_LBL}>Categoria *</label>
                {categoriasAtivas.length === 0 ? <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[#F38525]">Nenhuma categoria ativa. Cadastre em Gestão › Categorias.</p>
                  : <SeletorCategoria valorId={f.categoriaId} aoMudar={(c) => setF((cur) => ({ ...cur, categoriaId: c.id, category: c.nome }))} categorias={categoriasAtivas} />}
              </div>
              <div className="mt-3"><label className={PP_LBL}>Descrição (aparece no cardápio)</label>
                <textarea value={f.description} onChange={(e) => set("description", e.target.value.slice(0, 500))} rows={2} placeholder="Descreva o produto…" className={`${PP_INP} resize-none`} />
                <p className="mt-1 text-right text-[11px] text-[var(--pp-text-muted)]">{f.description.length}/500</p></div>
            </>)}
            {secao("🖼️", "Foto", "Opcional. Sem foto, o cardápio mostra uma imagem padrão.", <>
              <SeletorImagem urlAtual={f.imageUrl} onImageUrl={(u) => set("imageUrl", u)} onFileChange={setArquivoImg} uploading={uploadando} erroUpload={erroUpload} />
              <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Formatos suportados: PNG, JPG · Tamanho máximo: 2 MB</p>
            </>)}
            {mais("Preparo, ingredientes e adicionais", "Opcional: tempo de preparo, o que vai no produto e extras pagos.", <>
              <div className="sm:max-w-xs"><label className={PP_LBL}>Tempo de preparo</label><select value={f.time || ""} onChange={(e) => set("time", e.target.value)} className={PP_INP}><option value="">Não informar</option>{opcoesTempo.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
              {secao("🌿", "Ingredientes", "Enter para adicionar cada item. O cliente pode pedir para retirar.", <TagsInput tags={tags} setTags={setTags} placeholder="Ex.: Parmesão" />)}
              {secao("⭐", "Adicionais", "Extras com preço que o cliente pode adicionar ao produto.", <AdicionaisEditor value={adicionais} onChange={setAdicionais} />)}
            </>)}
          </>)}

          {/* ══ ABA COMERCIAL & ESTOQUE ══ */}
          {aba === "comercial" && (<>
            {secao("⚖️", "Venda por peso (balança)", "Para comida por quilo: o caixa pesa o prato na balança e o sistema cobra o peso × o preço por kg.", <>
              {linha("Vendido por peso", f.vendaPorPeso, () => {
                const liga = !f.vendaPorPeso;
                set("vendaPorPeso", liga);
                // A nota sai em KG: preenche a unidade comercial se ainda estiver vazia.
                if (liga && !fis.unidadeComercial) setF2("unidadeComercial", "KG - Quilograma");
              })}
              {f.vendaPorPeso && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">O preço de venda passa a ser o <b className="font-semibold text-[var(--pp-text)]">preço por kg</b>. O peso vem sempre da balança, nunca digitado.</p>}
            </>)}
            {secao("🏷️", "Custo e promoção", "Opcional. Com o custo informado, a margem é calculada sozinha.", <>
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div><label className={PP_LBL}>Custo</label><input inputMode="numeric" value={f.cost} onChange={(e) => { const { display } = handleMoeda(e); set("cost", display); }} placeholder="R$ 0,00" className={PP_INP} /></div>
                <div><label className={PP_LBL}>Preço promocional</label><input inputMode="numeric" value={f.precoPromo} onChange={(e) => { const { display } = handleMoeda(e); set("precoPromo", display); }} placeholder="R$ 0,00" className={PP_INP} /></div>
                <div className="rounded-xl border border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.07)] px-4 py-2 text-center"><p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Margem estimada</p><p className="text-lg font-semibold tabular-nums text-[#2F9E52]">{precoNum > 0 && custoNum > 0 ? `${margem.toFixed(0)}% · ${formatCurrency(lucro)}` : "—"}</p></div>
              </div>
            </>)}
            {secao("📦", "Controle de estoque", "Gerencie o estoque e receba alertas quando o produto estiver com baixo estoque.", <>
              <div className="mb-3">{linha("Controlar estoque deste produto", f.controlaEstoque, () => set("controlaEstoque", !f.controlaEstoque))}</div>
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div><label className={PP_LBL}>Estoque atual</label><input value={f.estoque} onChange={(e) => set("estoque", e.target.value.replace(/\D/g, ""))} placeholder="0" className={PP_INP} /></div>
                <div><label className={PP_LBL}>Estoque mínimo — alerta</label><input value={f.estoqueMinimo} onChange={(e) => set("estoqueMinimo", e.target.value.replace(/\D/g, ""))} placeholder="0" disabled={!f.controlaEstoque} className={`${PP_INP} disabled:opacity-50`} /></div>
                <div className={`${CAIXA_ESTOQUE_BASE} ${estoqueSaudavel ? CAIXA_ESTOQUE_OK : CAIXA_ESTOQUE_BAIXO}`}><p className={`text-[12px] font-semibold ${estoqueSaudavel ? "text-[#2F9E52]" : "text-[#F38525]"}`}>🛡 {estoqueSaudavel ? "Estoque saudável" : "Estoque baixo"}</p><p className={TEXTO_MUTED_11}>{estoqueSaudavel ? "Níveis dentro do esperado." : "Abaixo do mínimo."}</p></div>
              </div>
            </>)}
            {mais("Regras de preço e estoque", "Ajustes avançados; o padrão atende a maioria das lojas.",
              <div className="grid gap-4 sm:grid-cols-3">
                {regra(f.permitirPromo, () => set("permitirPromo", !f.permitirPromo), "Permitir preço promocional", "Permite cadastrar e aplicar preço promocional.")}
                {regra(f.exibirMargemAutorizados, () => set("exibirMargemAutorizados", !f.exibirMargemAutorizados), "Exibir margem apenas para usuários autorizados", "Restringe a visualização da margem do produto.")}
                {regra(f.alertaEstoqueMinimo, () => set("alertaEstoqueMinimo", !f.alertaEstoqueMinimo), "Aplicar alerta de estoque mínimo", "Ativa alertas quando o estoque atingir o mínimo definido.")}
              </div>)}
          </>)}

          {/* ══ ABA OPERAÇÃO ══ */}
          {aba === "operacao" && (<>
            {secao("🌐", "Onde vender", "Controle onde o produto aparece para os clientes.", <>
              {linha("Disponível para venda", f.disponivel, () => set("disponivel", !f.disponivel))}
              <div className="mt-3">
                <p className={PP_LBL}>Dias da semana em que vende</p>
                <SeletorDiasSemana
                  selecionados={f.diasDisponibilidade}
                  onToggle={(d) => set("diasDisponibilidade", f.diasDisponibilidade.includes(d) ? f.diasDisponibilidade.filter((x) => x !== d) : [...f.diasDisponibilidade, d].sort())}
                  legenda="Nenhum selecionado = vende todos os dias. Ex.: marque só Terça e Quinta para um prato que só sai nesses dias."
                />
              </div>
              <p className={`${PP_LBL} mt-3`}>Visível em</p>
              <div className="flex flex-wrap gap-2">{chipCanal("visivelTablet", "📲 Tablet")}{chipCanal("visivelQr", "🔳 QR Code")}{chipCanal("visivelExterno", "🌐 Cardápio externo")}</div>
            </>)}
            {secao("⭐", "Destaque do produto", "Destaque o produto para aumentar vendas e visibilidade.", <>
              {linha("Produto em destaque", f.isFeatured, () => set("isFeatured", !f.isFeatured))}
              {f.isFeatured && (<div className="mt-3"><p className={PP_LBL}>Etiqueta do destaque</p><div className="flex flex-wrap gap-2">{["Mais vendido", "Sugestão do chef", "Novo", "Especial da casa", "Promoção", "Destaque"].map((lab) => <FilterChip key={lab} size="sm" selected={f.featuredLabel === lab} label={lab} onClick={() => set("featuredLabel", lab)} />)}</div></div>)}
            </>)}
            {mais("Cozinha e atendimento", "Setor, impressora, prioridade e regras. Vazio segue a categoria.", <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className={PP_LBL}>Setor de preparo</label><select value={f.setorId} onChange={(e) => set("setorId", e.target.value ? Number(e.target.value) : "")} className={PP_INP}><option value="">— da categoria —</option>{setores.filter((s) => s.ativo !== false).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
                <div><label className={PP_LBL}>Impressora</label><select value={f.impressoraId} onChange={(e) => set("impressoraId", e.target.value ? Number(e.target.value) : "")} className={PP_INP}><option value="">— da categoria —</option>{impressoras.filter((i) => i.ativo !== false).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></div>
                <div><label className={PP_LBL}>Prioridade de produção</label><select value={f.prioridade} onChange={(e) => set("prioridade", e.target.value)} className={PP_INP}>{["Baixa", "Normal", "Alta"].map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
              </div>
              {linha("Exibir no painel de preparo", f.exibirNoPainel, () => set("exibirNoPainel", !f.exibirNoPainel))}
              <div className="grid gap-5 sm:grid-cols-3 sm:gap-3">
                <div className="flex items-center gap-2.5">{toggle(f.canalSalao, () => set("canalSalao", !f.canalSalao), "Pedido no salão")}<span className="min-w-0 text-[13px] font-semibold text-[var(--pp-text-body)]">Pedido no salão</span></div>
                <div className="flex items-center gap-2.5">{toggle(f.canalRetirada, () => set("canalRetirada", !f.canalRetirada), "Retirada / balcão")}<span className="min-w-0 text-[13px] font-semibold text-[var(--pp-text-body)]">Retirada / balcão</span></div>
                <div className="flex items-center gap-2.5">{toggle(f.canalDelivery, () => set("canalDelivery", !f.canalDelivery), "Delivery")}<span className="min-w-0 text-[13px] font-semibold text-[var(--pp-text-body)]">Delivery</span></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {regra(f.impressaoAutomatica, () => set("impressaoAutomatica", !f.impressaoAutomatica), "Impressão automática ao confirmar pedido", "O item será impresso automaticamente.")}
                {regra(f.permitirObservacoes, () => set("permitirObservacoes", !f.permitirObservacoes), "Permitir observações do cliente", "Observações serão enviadas para o painel de preparo.")}
                {regra(f.separarFila, () => set("separarFila", !f.separarFila), "Separar item na fila de produção", "O item recebe prioridade conforme a ordem do pedido.")}
              </div>
            </>)}
          </>)}

          {/* ══ ABA OPÇÕES (personalização inteligente) ══ */}
          {aba === "opcoes" && (<>
            {mais(`Tipo de produto: ${TIPOS_PRODUTO.find((t) => t.id === tipoProduto)?.nome || "Outro"}`, "Detectado pela categoria. Muda só as sugestões abaixo.", <>
              <div className="flex flex-wrap gap-2">
                {TIPOS_PRODUTO.map((t) => (
                  <button key={t.id} type="button" aria-pressed={tipoProduto === t.id} onClick={() => setTipoOverride(t.id)}
                    className={`min-h-11 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition ${tipoProduto === t.id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:border-[#012E46]"}`}>{t.nome}</button>
                ))}
              </div>
              <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Categoria: <b className="font-semibold text-[var(--pp-text)]">{catNome}</b>{!tipoOverride && <span> · tipo automático</span>}</p>
            </>)}

            {sugestoes.length > 0 && secao("✨", "Sugestões para este tipo", "Um clique cria o grupo de opções já configurado — você pode editar depois.",
              <div className="flex flex-wrap gap-2">
                {sugestoes.map((p) => (
                  <button key={p.nome} type="button" onClick={() => addGrupo(p)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.06)] px-3.5 py-2 text-[13px] font-semibold text-[#F38525] transition hover:bg-[rgba(243,133,37,0.12)]">
                    <span className="text-base leading-none">＋</span>{p.nome}
                    {p.obrigatorio && <span className={SELO_OBRIGATORIO}>obrigatório</span>}
                  </button>
                ))}
              </div>)}

            {secao("⭐", "Grupos de opções", ehEdicao ? "Aparecem para o cliente ao pedir. Neste produto já cadastrado, cada alteração aqui é salva na hora." : "Ex.: Ponto da carne, Número de fatias, Tamanho, Borda. Aparecem para o cliente ao pedir.", <>
              {grupos.length === 0 && <p className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text-muted)]">Nenhum grupo ainda. Use as sugestões acima ou crie um grupo abaixo.</p>}
              <div className="space-y-3">
                {grupos.map((g) => {
                  const ops = opcoesDe(g);
                  const nd = novaOpcao[chaveGrupo(g)] || { nome: "", precoDelta: "" };
                  return (
                    <div key={chaveGrupo(g)} className="rounded-2xl border border-[var(--pp-border)] bg-white p-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)] sm:p-3.5">
                      {/* Celular: duas colunas alinhadas; do tablet para cima, uma linha só. */}
                      <div className="grid grid-cols-2 items-end gap-2 sm:flex">
                        <div className="col-span-2 min-w-0 sm:flex-1"><label className={PP_LBL}>Nome do grupo</label><InputAoSair valor={g.nome} onConfirmar={(v) => editGrupo(g, { nome: v })} aria-label="Nome do grupo" className={PP_INP} /></div>
                        <div className="min-w-0 sm:w-20"><label className={PP_LBL}>Mínimo</label><InputAoSair inputMode="numeric" valor={g.minSelect} onConfirmar={(v) => editGrupo(g, { minSelect: Number(String(v).replace(/\D/g, "")) || 0 })} aria-label="Mínimo de escolhas" className={PP_INP} /></div>
                        <div className="min-w-0 sm:w-20"><label className={PP_LBL}>Máximo</label><InputAoSair inputMode="numeric" valor={g.maxSelect} onConfirmar={(v) => editGrupo(g, { maxSelect: Number(String(v).replace(/\D/g, "")) || 1 })} aria-label="Máximo de escolhas" className={PP_INP} /></div>
                        <button type="button" aria-pressed={!!g.obrigatorio} onClick={() => editGrupo(g, { obrigatorio: !g.obrigatorio })} className={`min-h-11 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${g.obrigatorio ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>{g.obrigatorio ? "Obrigatório" : "Opcional"}</button>
                        {/* Excluir o grupo apaga as opções dele: pede um segundo toque. */}
                        <button type="button" aria-label={grupoExcluindo === chaveGrupo(g) ? `Confirmar exclusão do grupo ${g.nome}` : `Excluir o grupo ${g.nome}`} onBlur={() => setGrupoExcluindo(null)}
                          onClick={() => { if (grupoExcluindo === chaveGrupo(g)) { removeGrupo(g); setGrupoExcluindo(null); } else setGrupoExcluindo(chaveGrupo(g)); }}
                          className={`min-h-11 min-w-11 rounded-xl border px-3 text-xs font-semibold transition ${grupoExcluindo === chaveGrupo(g) ? "border-[#C81E4A] bg-[#C81E4A] text-white" : "border-[rgba(200,30,74,0.24)] bg-white text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)]"}`}>{grupoExcluindo === chaveGrupo(g) ? "Excluir grupo?" : "🗑"}</button>
                      </div>
                      <div className="mt-2.5 space-y-1.5">
                        {ops.map((o) => (
                          <div key={ehEdicao ? o.id : o._tid} className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
                            <span className="min-w-0 flex-1 break-words text-sm text-[var(--pp-text)]">{o.nome}</span>
                            <span className="text-xs font-semibold text-[#2F9E52]">{o.precoDelta > 0 ? `+ ${formatCurrency(o.precoDelta)}` : (o.precoDelta < 0 ? formatCurrency(o.precoDelta) : "Grátis")}</span>
                            <button type="button" aria-label={`Remover a opção ${o.nome}`} onClick={() => removeOpcaoG(g, o)} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--pp-text-muted)] transition hover:text-[#C81E4A]">🗑</button>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap">
                        <input value={nd.nome} onChange={(e) => setNovaOpcao((c) => ({ ...c, [chaveGrupo(g)]: { ...nd, nome: e.target.value } }))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOpcaoG(g))} aria-label="Nova opção" placeholder="Nova opção (ex.: Ao ponto)" className={`${PP_INP} flex-1 basis-full sm:basis-0`} />
                        <input value={nd.precoDelta} onChange={(e) => setNovaOpcao((c) => ({ ...c, [chaveGrupo(g)]: { ...nd, precoDelta: e.target.value.replace(/[^\d.,-]/g, "") } }))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOpcaoG(g))} aria-label="Preço extra da opção" inputMode="decimal" placeholder="+ R$" className={`${PP_INP} min-w-0 flex-1 sm:w-24 sm:flex-none`} />
                        <button type="button" onClick={() => addOpcaoG(g)} className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl bg-[#012E46] px-4 text-sm font-semibold text-white transition hover:bg-[#012E46]">＋ Incluir</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={() => addGrupo({ nome: "Novo grupo", obrigatorio: false, minSelect: 0, maxSelect: 1, opcoes: [] })}
                className={BOTAO_CRIAR_GRUPO}><span className="text-base leading-none">＋</span> Criar grupo em branco</button>
              <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Preço 0 aparece como “Grátis”. Diferente de <b className="font-semibold">Adicionais</b> (aba Produto), que são extras pagos avulsos.</p>
            </>)}
          </>)}

          {/* ══ ABA FISCAL ══ */}
          {aba === "fiscal" && (<>
            {secao("🧾", "Imposto deste produto", "Escolha um parâmetro pronto da loja. Os parâmetros ficam em Configurações › Tributação.", <>
              {lojaFiscalRegras.length === 0
                ? <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[#8A5200]">A loja ainda não tem parâmetro fiscal. Crie em <b>Configurações › Tributação</b> (aba Biblioteca Fiscal Prime) ou deixe para depois: o produto pode ser vendido, mas não sai na nota.</p>
                : (<>
                    <div className="min-w-[220px]"><label className={PP_LBL}>Parâmetro fiscal</label>
                      <select value={lojaFiscalRegraId ?? ""} onChange={(e) => setLojaFiscalRegraId(e.target.value ? Number(e.target.value) : null)} className={PP_INP} data-testid="produto-parametro-fiscal">
                        <option value="">Escolher depois</option>
                        {lojaFiscalRegras.map((c) => <option key={c.id} value={c.id}>{c.regraNome || `Config #${c.id}`}{c.versaoImportada ? ` (v${c.versaoImportada})` : ""}</option>)}
                      </select>
                    </div>
                    {configFiscalSel && (
                      <div className="mt-3 rounded-xl border border-[rgba(1,46,70,0.2)] bg-[rgba(1,46,70,0.05)] p-3 text-[12px] text-[var(--pp-text-body)]">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-[#012E46]">🔗 {configFiscalSel.regraNome || "Configuração"}
                          <span className="rounded-full bg-[rgba(1,46,70,0.1)] px-2 py-0.5 text-[11px] font-semibold">v{configFiscalSel.versaoImportada}</span>
                          {configFiscalSel.customizada && <span className="rounded-full bg-[rgba(243,133,37,0.15)] px-2 py-0.5 text-[11px] font-semibold text-[#F38525]">Customizada</span>}
                        </p>
                        <p className="mt-1">{[configFiscalSel.cfopCodigo && `CFOP ${configFiscalSel.cfopCodigo}`, (configFiscalSel.cstIcms || configFiscalSel.csosn) && `ICMS ${configFiscalSel.cstIcms || configFiscalSel.csosn} · ${Number(configFiscalSel.icmsAliquota || 0).toFixed(2)}%`, configFiscalSel.ncmCodigo && `NCM ${configFiscalSel.ncmCodigo}`].filter(Boolean).join(" · ") || "Sem parâmetros preenchidos"}</p>
                      </div>
                    )}
                  </>)}
            </>)}
            {mais("Dados avançados (para o contador)", "NCM, vínculos, código de barras, unidade, origem e textos da nota.", <>
            {secao("🗂️", "NCM do produto", "Vincule um NCM cadastrado no módulo Fiscal. A regra de ICMS vem do NCM (Produto → NCM → ICMS) — altere a regra uma vez e reflete em todos os produtos do mesmo NCM.", <>
              {fiscalNcm.length === 0
                ? <p className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-xs font-semibold text-[#F38525]">Nenhum NCM cadastrado. Cadastre NCMs e regras de ICMS em <b>Configurações › Cadastros fiscais</b>.</p>
                : (<>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[220px] flex-1"><label className={PP_LBL}>NCM vinculado</label>
                        <select value={ncmId ?? ""} onChange={(e) => setNcmId(e.target.value ? Number(e.target.value) : null)} className={PP_INP}>
                          <option value="">Sem NCM vinculado</option>
                          {fiscalNcm.filter((n) => n.ativo !== false || String(n.id) === String(ncmId)).map((n) => <option key={n.id} value={n.id}>{n.codigo}{n.descricao ? ` — ${n.descricao}` : ""}</option>)}
                        </select>
                      </div>
                    </div>
                    {ncmSel && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <div className={CAIXA_INFO_PETROLEO}>
                          <p className={TITULO_PETROLEO}>🔗 NCM {ncmSel.codigo}</p>
                          <p className="mt-0.5">{[ncmSel.descricao, ncmSel.unidade && `Unid. ${ncmSel.unidade}`, ncmSel.cest && `CEST ${ncmSel.cest}`].filter(Boolean).join(" · ") || "Sem detalhes"}</p>
                        </div>
                        <div className={CAIXA_INFO_LARANJA}>
                          <p className={TITULO_LARANJA}>⚖ Regra de ICMS</p>
                          <p className="mt-0.5">{icmsDoNcm ? `${icmsDoNcm.nome} · ${(icmsDoNcm.cst || icmsDoNcm.csosn || "—")} · ${Number(icmsDoNcm.aliquota || 0).toFixed(2)}%` : "Este NCM ainda não tem regra de ICMS vinculada."}</p>
                        </div>
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">O NCM centraliza NCM + CEST + regra de ICMS. Os demais vínculos (CFOP, PIS, COFINS, IPI, CEST) estão logo abaixo.</p>
                  </>)}
            </>)}
            {fiscalVinc && secao("🔗", "Vínculos fiscais", "Selecione os cadastros reutilizáveis do módulo Fiscal. Alterar a regra no cadastro reflete em todos os produtos vinculados.", <>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["cfopId", "CFOP", fiscalVinc.cfop, (x) => `${x.codigo}${x.descricao ? ` — ${x.descricao}` : ""}`],
                  ["cestId", "CEST", fiscalVinc.cest, (x) => `${x.codigo}${x.descricao ? ` — ${x.descricao}` : ""}`],
                  ["pisId", "PIS", fiscalVinc.pis, (x) => x.descricao],
                  ["cofinsId", "COFINS", fiscalVinc.cofins, (x) => x.descricao],
                  ["ipiId", "IPI", fiscalVinc.ipi, (x) => x.descricao],
                ].map(([campo, rot, lista, textoDe]) => (
                  <div key={campo}><label className={PP_LBL}>{rot}</label>
                    {lista.length === 0
                      ? <p className={AVISO_SEM_CADASTRO}>Nenhum {rot} cadastrado — crie no menu <b>Fiscal</b>.</p>
                      : <select value={vinc[campo] ?? ""} onChange={(e) => setV(campo, e.target.value)} className={PP_INP}>
                          <option value="">Sem {rot} vinculado</option>
                          {lista.filter((x) => x.ativo !== false || String(x.id) === String(vinc[campo])).map((x) => <option key={x.id} value={x.id}>{textoDe(x)}</option>)}
                        </select>}
                  </div>
                ))}
              </div>
            </>)}
            {secao("🧾", "Dados fiscais do item (inerentes à mercadoria)", "Só o que pertence ao PRODUTO. A tributação (CFOP, CST, alíquotas) vem da Configuração/Regra Fiscal da loja — não se repete por produto.", <>
              <div className="grid gap-3 sm:grid-cols-4">
                {fIn("sku", "Código interno / SKU", "Ex.: XSALADA")}
                {fIn("gtin", "GTIN / EAN (código de barras)", "Ex.: 7891234567890")}
                {ncmSel
                  ? <div><label className={PP_LBL}>NCM</label><div className={`${PP_INP} flex items-center text-[var(--pp-text-muted)]`}>{ncmSel.codigo} <span className="ml-1.5 text-[11px]">(do cadastro vinculado acima)</span></div></div>
                  : fIn("ncm", "NCM", "Ex.: 2106.90.30")}
                {cestResolvido
                  ? <div><label className={PP_LBL}>CEST</label><div className={`${PP_INP} flex items-center text-[var(--pp-text-muted)]`}>{cestResolvido} <span className="ml-1.5 text-[11px]">(do cadastro vinculado)</span></div></div>
                  : fIn("cest", "CEST", "Ex.: 17.015.00")}
                {fSel("unidadeComercial", "Unidade comercial", ["UN - Unidade", "KG - Quilograma", "L - Litro", "PC - Pacote"])}
                {fSel("unidadeTributavel", "Unidade tributável", ["UN - Unidade", "KG - Quilograma", "L - Litro", "PC - Pacote"])}
                {fSel("origem", "Origem da mercadoria", ["0 - Nacional", "1 - Estrangeira (importação direta)", "2 - Estrangeira (mercado interno)", "3 - Nacional (importação entre 40% e 70%)", "4 - Nacional (processos produtivos básicos)", "5 - Nacional (importação até 40%)", "6 - Estrangeira (importação direta, sem similar nacional)", "7 - Estrangeira (mercado interno, sem similar nacional)", "8 - Nacional (importação acima de 70%)"], true)}
                {fIn("creditoSnAliquota", "Crédito do Simples (%)", "Ex.: 1,25")}
              </div>
              <div className="mt-3"><label className={PP_LBL}>Observações fiscais</label><textarea value={fis.observacoesFiscais || ""} onChange={(e) => setF2("observacoesFiscais", e.target.value.slice(0, 500))} rows={2} placeholder="Informações complementares para fiscais e integração com ERP…" className={`${PP_INP} resize-none`} /></div>
              <div className="mt-3 rounded-xl border border-[rgba(1,46,70,0.2)] bg-[rgba(1,46,70,0.05)] p-3 text-[12px] text-[var(--pp-text-body)]"><p className="font-semibold text-[#012E46]">ⓘ Tributação centralizada</p><p className="mt-0.5">CRT/regime, CFOP, CST e alíquotas são resolvidos pela <b>Regra Fiscal</b> da loja e pela <b>operação</b> da venda — não pelo produto. Vincule o produto a uma configuração fiscal acima.</p></div>
              {/* Tributação manual permanece disponível como LEGADO/exceção — dados no JSONB do produto, nunca apagados. Prefira a regra fiscal. */}
              <details className="mt-3 rounded-xl border border-[var(--pp-border)] bg-white p-3">
                <summary className="min-h-11 cursor-pointer content-center text-[12px] font-semibold text-[var(--pp-text-body)]">Tributação manual do produto (legado — sobrepõe a regra; use só em exceção)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  {fSel("cstIcms", "CST / CSOSN ICMS", ["102 - Tributada pelo Simples", "101 - Tributada com permissão de crédito", "500 - ICMS cobrado por ST", "00 - Tributada integralmente"])}
                  {fIn("aliquotaIcms", "Alíquota ICMS (%)", "18,00")}
                  {fSel("cstPis", "CST PIS", ["01 - Operação Tributável", "07 - Isenta", "49 - Outras"])}
                  {fIn("aliquotaPis", "Alíquota PIS (%)", "1,65")}
                  {fSel("cstCofins", "CST COFINS", ["01 - Operação Tributável", "07 - Isenta", "49 - Outras"])}
                  {fIn("aliquotaCofins", "Alíquota COFINS (%)", "7,60")}
                  {fSel("cstIpi", "CST IPI", ["53 - Saída não tributada", "50 - Saída tributada", "99 - Outras saídas"])}
                  {fIn("aliquotaIpi", "Alíquota IPI (%)", "0,00")}
                  {fIn("cBenef", "cBenef", "Ex.: 123456")}
                  {fSel("cstIbsCbs", "CST IBS/CBS", ["200 - Tributada pelo regime regular", "400 - Isenta", "000 - Tributada integralmente"])}
                  {fIn("cClassTrib", "cClassTrib", "Ex.: 001")}
                  {fIn("cCredPres", "cCredPres", "Ex.: 001")}
                </div>
                <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">CFOP não é característica fixa da mercadoria — depende da operação. Deixe estes campos vazios para usar a regra fiscal.</p>
              </details>
            </>)}
            {secao("🖨️", "Informações para impressão e documentos", "Dados que aparecem no DANFE / NFC-e.", <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className={PP_LBL}>Descrição resumida no DANFE / NFC-e</label><input value={fis.descricaoDanfe || ""} onChange={(e) => setF2("descricaoDanfe", e.target.value.slice(0, 60))} placeholder="Ex.: X-Salada" className={PP_INP} /><p className="mt-1 text-right text-[11px] text-[var(--pp-text-muted)]">{(fis.descricaoDanfe || "").length}/60</p></div>
                <div><label className={PP_LBL}>Informação complementar</label><input value={fis.informacaoComplementar || ""} onChange={(e) => setF2("informacaoComplementar", e.target.value.slice(0, 200))} placeholder="Aparecerá no DANFE" className={PP_INP} /><p className="mt-1 text-right text-[11px] text-[var(--pp-text-muted)]">{(fis.informacaoComplementar || "").length}/200</p></div>
              </div>
            </>)}
            {secao("💬", "Observações do item no documento", "Mensagens e notas do próprio produto.",
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className={PP_LBL}>Observações internas</label><textarea value={fis.observacoesInternas || ""} onChange={(e) => setF2("observacoesInternas", e.target.value.slice(0, 300))} rows={2} placeholder="Apenas para controle interno" className={`${PP_INP} resize-none`} /></div>
              </div>)}
            <div className={CAIXA_INFO_PETROLEO}>
              <p className="font-semibold text-[#012E46]">ⓘ Regime, ambiente e operação são da LOJA</p>
              <p className="mt-0.5">Regime tributário, ambiente e série das notas ficam em <b>Configurações</b>. Presença, consumidor final, destino e frete são da <b>venda</b>, não do produto.</p>
            </div>
            </>)}
          </>)}
        </div>

        {/* Rodapé */}
        <div className={`shrink-0 space-y-1.5 border-t border-[var(--pp-border)] px-3 sm:px-6 ${baixa ? "py-1.5" : "py-2.5 sm:py-3"}`} style={{ paddingBottom: `max(${baixa ? 6 : 10}px, env(safe-area-inset-bottom))` }}>
          {!valido && !baixa && <button type="button" onClick={() => setAba("geral")} className="block min-h-8 text-left text-xs font-semibold text-[#8A5200] underline-offset-2 hover:underline" data-testid="produto-faltam">Falta preencher: {faltam.join(", ")}.</button>}
          {erroUpload && <p className="text-xs font-semibold text-[#C81E4A]">❌ {erroUpload}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={tentarFechar} className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] sm:px-5">Cancelar</button>
            <PrimeButton onClick={handleSalvar} disabled={!valido || uploadando || salvando} className="min-w-0 flex-1">{uploadando ? "⏳ Enviando imagem…" : salvando ? "Salvando…" : (ehEdicao ? "💾 Salvar alterações" : "＋ Cadastrar produto")}</PrimeButton>
          </div>
        </div>
        {/* A pergunta fica por cima da janela: não aperta o formulário nem empurra os botões. */}
        {confirmarSaida && (
          <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-black/60 p-4">
            <div role="alertdialog" aria-modal="true" aria-label="Descartar alterações" className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-4 shadow-2xl" data-testid="produto-descartar">
              <p className="text-center text-[15px] font-semibold text-[var(--pp-text)]">Há alterações sem salvar. Sair mesmo assim?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" autoFocus onClick={() => setConfirmarSaida(false)} className="min-h-11 flex-1 basis-32 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[#012E46]">Continuar editando</button>
                <button type="button" onClick={onFechar} className="min-h-11 flex-1 basis-32 rounded-xl bg-[#C81E4A] px-3 text-[13px] font-semibold text-white">Descartar</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Seletor de categoria minimalista e gourmet (chips com acento dourado/âmbar)
// Migration 068: seleciona a categoria pelo ID real (nunca pelo nome) —
// `categorias` recebe objetos { id, nome }, `aoMudar` devolve o objeto
// inteiro (o chamador grava categoriaId + o nome de exibição).
function SeletorCategoria({ valorId, aoMudar, categorias }) {
  return (
    <div className="flex flex-wrap gap-2">
      {categorias.map((c) => {
        const ativo = valorId === c.id;
        return (
          <button key={c.id} type="button" onClick={() => aoMudar(c)}
            className={`group inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tracking-tight transition active:scale-95 ${
              ativo
                ? OPCAO_CATEGORIA_MARCADA
                : OPCAO_CATEGORIA_LIVRE
            }`}>
            {ativo && <span className="text-[13px] leading-none">✓</span>}
            {c.nome}
          </button>
        );
      })}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Admin — Cargos / Perfis (cadastro reutilizável)
// ════════════════════════════════════════════════════════════
