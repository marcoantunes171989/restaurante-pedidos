# Inventário de telas

Retrato de 01/01/2027, sobre o commit `b4234aed`: 81 telas, 26 no visual de referência e 55 pendentes. Atualizar a
situação no mesmo commit que redesenhar a tela.

- **Identificação:** código da tela no menu, usado no lugar de uma rota própria.
- **Estados no teste automático:** quantas situações `e2e/conforto-dispositivos.mjs` abre.
- **Cores fora da paleta:** só no arquivo principal da tela.

## Visão Geral

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Dashboard | `dashboard` | `DashboardGerencial` | 1 | 0 | Visual de referência |
| Análise Gerencial | `analise-gerencial` | `AnaliseGerencial` | 1 | 0 | Visual de referência |
| Copiloto IA | `copiloto` | `CopilotoIA` | 1 | 0 | Visual de referência |
| Resultados (10 telas) | `relatorios` | `RelatoriosAdmin` | 9 | 0 | Visual de referência |

## WhatsApp

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Atendimento | `whatsapp` | `AtendimentoWhatsAppAdmin` | 3 | 0 | Visual de referência |
| Clientes | `whatsapp-crm` | `ClientesWhatsapp` | 2 | 0 | Visual de referência |
| Desempenho | `whatsapp-desempenho` | `DesempenhoWhatsapp` | 1 | 0 | Visual de referência |
| Oportunidades | `whatsapp-oportunidades` | `OportunidadesWhatsapp` | 2 | 0 | Visual de referência |
| Funil de vendas | `whatsapp-funil` | `FunilVendasAdmin` | não testada | 20 | Pendente |
| Configurações | `whatsapp-config` | `WhatsAppConfigAdmin` | 7 | 0 | Visual de referência |

## Operação

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Mesas | `mesas` | `Mesas` | 3 | 0 | Visual de referência |
| Comandas | `comandas-gestao` | `Comandas` | 3 | 0 | Visual de referência |
| QR Code | `comandas` | `ComandasQr` | 3 | 0 | Visual de referência |
| Chamados | `chamados` | `Chamados` | 2 | 0 | Visual de referência |
| Setores de Produtos | `setores` | `Setores` | 3 | 0 | Visual de referência |
| Impressoras | `setor-impressoras` | `Impressoras` | 2 | 0 | Visual de referência |
| Fila de impressão | `impressoes` | `FilaDeImpressao` | 2 | 0 | Visual de referência |

## Telas do sistema

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Cozinha | `op-cozinha` | `CozinhaKds` | 1 | 6 | Pendente |
| PDV (caixa) | `tela-pdv` | `CentralDoCaixa` | não testada | 1 | Pendente |
| Tablet da mesa | `op-tablet` | `TabletCliente` | 2 | 0 | Pendente |
| Celular do garçom | `tela-celular` | `OperacaoMobileView` | não testada | 2 | Pendente |
| Painel de TV | `op-painel` | `PainelPedidos` | 1 | 28 | Pendente |
| Cardápio externo | `op-cardapio` | `CardapioPublico` | 3 | 1 | Pendente |

## Gestão

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Produtos | `products` | `Produtos` | 4 | 0 | Visual de referência |
| Categorias | `categorias` | `Categorias` | 2 | 0 | Visual de referência |
| Promoções | `promocoes` | `Promocoes` | 2 | 0 | Visual de referência |
| Cupons | `cupons` | `Cupons` | 2 | 0 | Visual de referência |
| Clientes | `crm` | `Clientes` | 5 | 0 | Visual de referência |
| Fidelidade | `fidelidade` | `Fidelidade` | 3 | 0 | Visual de referência |
| Cardápio QR | `cardapioqr` | `CardapioQr` | 1 | 0 | Visual de referência |
| Cardápio Externo | `cardapioext` | `CardapioExterno` | 6 | 0 | Visual de referência |
| Entregadores | `entregadores` | `Entregadores` | 4 | 0 | Visual de referência |
| iFood | `ifood` | `Ifood` | 3 | 0 | Visual de referência |

## Fiscal

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Painel Fiscal | `painel-fiscal` | `PainelFiscal` | 1 | 4 | Pendente |
| Monitor SEFAZ | `monitor-sefaz` | `MonitorSefaz` | 1 | 21 | Pendente |
| Atualizações fiscais | `atualizacoes-fiscais` | `AtualizacoesFiscais` | 1 | 4 | Pendente |
| Notas Emitidas | `notas-fiscais` | `NotasFiscaisEmitidas` | 1 | 14 | Pendente |
| Venda Balcão | `vendas-sem-nota` | `VendasSemNotaFiscal` | 1 | 9 | Pendente |
| Cancelar NFC-e | `cancelamento-nfce` | `CancelamentoNfce` | 1 | 0 | Pendente |
| Cancelar NF-e | `cancelamento-nfe` | `CancelamentoNfe` | 1 | 0 | Pendente |
| XMLs fiscais | `xmls-fiscais` | `XmlsFiscais` | 1 | 2 | Pendente |
| Dados da Empresa | `dados-fiscais-empresa` | `DadosEmpresaFiscal` | 1 | 2 | Pendente |
| Emissão | `emissao-fiscal` | `EmissaoFiscalConfig` | 1 | 6 | Pendente |
| Tributação | `config-fiscal` | `TributacaoAdmin` | 1 | 1 | Pendente |
| Tributos (IBPT) | `tributos-ibpt` | `TabelaIbptConfig` | 1 | 7 | Pendente |
| Testes (homologação) | `testes-fiscais` | `TestesNfceAdmin` | 1 | 3 | Pendente |
| Cadastros Fiscais | `fiscal` | `CadastrosFiscaisAdmin` | 1 | 0 | Pendente |
| Como funciona | `como-funciona-fiscal` | `ComoFuncionaFiscal` | 1 | 0 | Pendente |

## Financeiro

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Visão Financeira | `financeiro` | `App` | 1 | no App.jsx | Pendente |
| Lançamentos | `lancamentos` | `App` | 2 | no App.jsx | Pendente |
| Contas a Receber | `contas-receber` | `App` | 1 | no App.jsx | Pendente |
| Contas a Pagar | `contas-pagar` | `App` | 1 | no App.jsx | Pendente |
| Fornecedores | `fornecedores` | `FornecedoresAdmin` | 1 | 3 | Pendente |
| Empresas Convênio | `convenio-empresas` | `EmpresasConvenioAdmin` | 1 | 7 | Pendente |
| Convênio | `convenio` | `App` | 1 | no App.jsx | Pendente |
| Auditoria de recebimentos | `auditoria-recebimentos` | `AuditoriaRecebimentosAdmin` | 1 | 13 | Pendente |
| Fechamento de Caixa | `caixa` | `CaixaSessaoAdmin` | 1 | 16 | Pendente |
| Histórico de Caixas | `caixa-historico` | `HistoricoCaixasAdmin` | 1 | 3 | Pendente |
| Conferência da Tesouraria | `caixa-tesouraria` | `Tesouraria` | 7 | 0 | Visual de referência |
| Formas de Pagamento | `pagamento` | `PagamentoAdmin` | 1 | 0 | Pendente |
| Fiscal de Caixa | `fiscal-caixa` | `FiscalCaixaAdmin` | 1 | 18 | Pendente |
| Cadastro de PDV | `caixa-pdvs` | `PdvsCaixaAdmin` | 1 | 6 | Pendente |
| Cadastro de Operador | `caixa-operadores` | `OperadoresCaixaAdmin` | 1 | 4 | Pendente |

## Administração

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Parâmetros | `config` | `ConfiguracoesAdmin` | 1 | 0 | Pendente |
| Meu Plano | `plano` | `MeuPlanoAdmin` | 1 | 6 | Pendente |
| Documentação de melhorias | `documentacao-melhorias` | `DocumentacaoMelhoriasAdmin` | 1 | 0 | Pendente |
| Minha Empresa | `minhaempresa` | `MinhaEmpresaAdmin` | não testada | 1 | Pendente |

## Acessos

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Usuários | `users` | `UsuariosAdmin` | 2 | 0 | Pendente |
| Cargos / Perfis | `cargos` | `CargosAdmin` | 2 | 0 | Pendente |
| Permissões | `access` | `PermissoesAdmin` | 1 | 0 | Pendente |
| Usuário x Acesso | `link` | `UsuarioAcessoAdmin` | 1 | 4 | Pendente |
| Controle de Acessos | `controle-acessos` | `ControleAcessosAdmin` | 1 | 1 | Pendente |
| Audiência da Landing | `audiencia-landing` | `LandingAnalyticsAdmin` | 1 | 2 | Pendente |
| Auditoria | `auditoria` | `AuditoriaAdmin` | 1 | 6 | Pendente |

## Plataforma

| Tela | Identificação | Componente | Estados no teste automático | Cores fora da paleta | Situação |
|---|---|---|---:|---:|---|
| Empresas | `lojas` | `EmpresasAdmin` | 1 | 0 | Pendente |
| Central Fiscal | `central-fiscal` | `CentralFiscalAdmin` | 1 | 3 | Pendente |
| Licenças de Uso | `licencas` | `LicencasAdmin` | 1 | 1 | Pendente |
| Controle de Versões | `versoes` | `VersoesAdmin` | 1 | 2 | Pendente |
| Atualizar Produção | `atualizar-producao` | `AtualizarProducaoAdmin` | 1 | 12 | Pendente |
| Monitoramento do Banco | `monitoramento-banco` | `MonitoramentoBancoAdmin` | 1 | 3 | Pendente |
| Integrações | `integracoes` | `IntegracoesAdmin` | 1 | 7 | Pendente |
