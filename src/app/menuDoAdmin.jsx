// Definição do menu lateral do painel administrativo: grupos, telas, ícones e
// quais itens aparecem para cada perfil. Ids e permissões ficam em
// lib/modulos; aqui só se decide a ordem e o que mostrar.
import { Activity, BookOpen, Bike, Bot, CheckCircle2, CircleHelp, ClipboardList, CreditCard, Database, Download, Filter, Globe, Hourglass, KanbanSquare, Landmark, LockKeyhole, MessageCircle, Plug, Receipt, Rocket, SearchX, ShoppingBag, SlidersHorizontal, Smartphone, Store, Tablet as IconeTablet, Timer, TrendingUp, Tv as IconeTv, Users } from "lucide-react";
import {
  IconCardapio, IconCargos, IconCategorias, IconConfig, IconCozinha, IconCrm, IconDashboard, IconEmpresa, IconEmpresas, IconImpressora,
  IconLicencas, IconLink, IconMesas, IconPagamento, IconPermissoes, IconProdutos, IconPromocao, IconQr, IconRelatorios, IconUsuarios, IconVersoes,
} from "../components/PrimeIcons";
import { ADMIN_COZINHA_NAV } from "../lib/adminCozinhaNav";
import { ehDominioProducao } from "../lib/ehDominioProducao.js";
import { ATALHOS_TELAS_EXTERNAS } from "../lib/telasExternasAdmin.js";
import { ehAdministrador } from "../lib/telasExternasFiscais.js";

const pequeno = (Icone) => <Icone className="h-4 w-4" />;
const entrada = (id, icon, label, extras = {}) => ({ id, icon, label, ...extras });
const grupo = (nome, itens) => ({ grupo: nome, itens });

// Ícones das telas que abrem fora do painel (PDV, painel, tablet, celular, cardápio).
const ICONE_DA_TELA_EXTERNA = {
  "tela-pdv": CreditCard,
  "tela-painel": IconeTv,
  "tela-tablet": IconeTablet,
  "tela-celular": Smartphone,
};

// Itens do grupo Fiscal: [id, ícone, rótulo].
const TELAS_FISCAIS = [
  ["painel-fiscal", CheckCircle2, "Painel Fiscal"],
  ["monitor-sefaz", Activity, "Monitor SEFAZ"],
  ["atualizacoes-fiscais", Landmark, "Atualizações fiscais"],
  ["notas-fiscais", ClipboardList, "Notas Emitidas"],
  ["vendas-sem-nota", Receipt, "Venda Balcão"],
  ["cancelamento-nfce", SearchX, "Cancelar NFC-e"],
  ["cancelamento-nfe", SearchX, "Cancelar NF-e"],
  ["xmls-fiscais", Download, "XMLs fiscais"],
  ["dados-fiscais-empresa", Store, "Dados da Empresa"],
  ["emissao-fiscal", LockKeyhole, "Emissão"],
  ["config-fiscal", Receipt, "Tributação"],
  ["tributos-ibpt", TrendingUp, "Tributos (IBPT)"],
  ["testes-fiscais", Hourglass, "Testes (homologação)"],
  ["fiscal", Landmark, "Cadastros Fiscais"],
  ["como-funciona-fiscal", CircleHelp, "Como funciona"],
];

const TELAS_FINANCEIRAS = [
  ["financeiro", "Visão Financeira"], ["lancamentos", "Lançamentos"], ["contas-receber", "Contas a Receber"], ["contas-pagar", "Contas a Pagar"], ["fornecedores", "Fornecedores"],
  ["convenio-empresas", "Empresas Convênio"], ["convenio", "Convênio"], ["auditoria-recebimentos", "Auditoria de recebimentos"], ["caixa", "Fechamento de Caixa"], ["caixa-historico", "Histórico de Caixas"], ["caixa-tesouraria", "Conferência da Tesouraria"], ["pagamento", "Formas de Pagamento"], ["fiscal-caixa", "Fiscal de Caixa"],
];
// Cadastros do controle financeiro do caixa (migration 360): PDV vale nos dois modos; operador e fechamento só com controle LIGADO.
const TELAS_PDV = [["caixa-pdvs", "Cadastro de PDV"]];
const TELAS_OPERADOR = [["caixa-operadores", "Cadastro de Operador"]];

function gruposDeTelasExternas(currentUser) {
  if (!ehAdministrador(currentUser)) return [];
  const itens = ATALHOS_TELAS_EXTERNAS.map((a) => entrada(a.id, pequeno(ICONE_DA_TELA_EXTERNA[a.id] || Globe), a.label));
  return [grupo("Telas do sistema", itens)];
}

function gruposDoSuperAdmin() {
  const acessos = [
    entrada("users", <IconUsuarios />, "Usuários"),
    entrada("cargos", <IconCargos />, "Cargos / Perfis"),
    entrada("access", <IconPermissoes />, "Permissões"),
    entrada("link", <IconLink />, "Usuário x Acesso"),
    // Controle de Acessos: só o administrador geral do projeto vê.
    entrada("controle-acessos", <IconPermissoes />, "Controle de Acessos"),
    entrada("audiencia-landing", <IconDashboard />, "Audiência da Landing"),
    entrada("auditoria", <IconPermissoes />, "Auditoria"),
  ];
  const plataforma = [
    entrada("lojas", <IconEmpresas />, "Empresas"),
    entrada("central-fiscal", pequeno(Landmark), "Central Fiscal"),
    entrada("licencas", <IconLicencas />, "Licenças de Uso"),
    entrada("versoes", <IconVersoes />, "Controle de Versões"),
    // Publicar só faz sentido a partir do site de HML: no domínio de produção o item nem aparece.
    ...(ehDominioProducao() ? [] : [entrada("atualizar-producao", pequeno(Rocket), "Atualizar Produção")]),
    entrada("monitoramento-banco", pequeno(Database), "Monitoramento do Banco"),
    entrada("integracoes", pequeno(Plug), "Integrações"),
  ];
  return [grupo("Acessos", acessos), grupo("Plataforma", plataforma)];
}

// Empresa usada só para vender o Pedido Prime (não é restaurante): menu só com o WhatsApp.
export const PREFIXO_EMPRESA_DE_VENDAS = "PPV";

// naoLidasWhatsapp / naoLidasFunil / foraDaMetaWhatsapp: contadores nos itens do WhatsApp. prefixoLoja: empresa em foco.
export function montarMenuDoAdmin({ naoLidasWhatsapp, naoLidasFunil, foraDaMetaWhatsapp, isSuperAdmin, currentUser, caixaPolitica = null, prefixoLoja = null }) {
  const semControleDeCaixa = caixaPolitica?.controla === false;
  // O funil de vendas só existe no banco de homologação (migrations 334/340/372).
  const soNaHomologacaoDoSuperAdmin = !ehDominioProducao() && isSuperAdmin;
  const empresaDeVendas = prefixoLoja === PREFIXO_EMPRESA_DE_VENDAS;
  const whatsapp = [
    // Cliente esperando além da meta vem antes das não lidas.
    entrada("whatsapp", pequeno(MessageCircle), "Atendimento", foraDaMetaWhatsapp > 0 ? { badge: foraDaMetaWhatsapp, badgeTipo: "espera" } : { badge: naoLidasWhatsapp }),
    // O Funil de vendas é só do Pedido Prime; as outras três telas são dos restaurantes.
    ...(empresaDeVendas ? [] : [
      entrada("whatsapp-crm", pequeno(Users), "Clientes"),
      entrada("whatsapp-desempenho", pequeno(Timer), "Desempenho"),
      entrada("whatsapp-oportunidades", pequeno(KanbanSquare), "Oportunidades"),
    ]),
    ...(soNaHomologacaoDoSuperAdmin ? [entrada("whatsapp-funil", pequeno(Filter), "Funil de vendas", { badge: naoLidasFunil })] : []),
    entrada("whatsapp-config", pequeno(SlidersHorizontal), "Configurações"),
  ];
  if (empresaDeVendas) return [grupo("WhatsApp", whatsapp)];
  // "Operação Mobile" e "Acessos Operacionais" saíram do menu: as rotas seguem
  // existindo (/operacional é o app do celular do garçom e do entregador).
  const operacao = [
    entrada("mesas", <IconMesas />, "Mesas"),
    entrada("comandas-gestao", <IconQr />, "Comandas"),
    entrada("comandas", <IconQr />, "QR Code"),
    entrada("chamados", <IconMesas />, "Chamados"),
    entrada(ADMIN_COZINHA_NAV.id, <IconCozinha />, ADMIN_COZINHA_NAV.label),
    entrada("setores", <IconCategorias />, "Setores de Produtos"),
    entrada("setor-impressoras", <IconImpressora />, "Setor Impressoras"),
    entrada("impressoes", <IconImpressora />, "Impressões Setores"),
  ];
  const gestao = [
    entrada("products", <IconProdutos />, "Produtos"),
    entrada("categorias", <IconCategorias />, "Categorias"),
    entrada("promocoes", <IconPromocao />, "Promoções"),
    entrada("cupons", <IconPromocao />, "Cupons"),
    entrada("crm", <IconCrm />, "Clientes / CRM"),
    entrada("fidelidade", <IconLicencas />, "Fidelidade"),
    entrada("cardapioqr", <IconQr />, "Cardápio QR"),
    entrada("cardapioext", <IconCardapio />, "Cardápio Externo"),
    entrada("entregadores", pequeno(Bike), "Entregadores"),
    // iFood ainda não foi liberado em produção (migration 345 é só de HML).
    ...(!ehDominioProducao() ? [entrada("ifood", pequeno(ShoppingBag), "iFood")] : []),
  ];
  const administracao = [
    entrada("config", <IconConfig />, "Parâmetros"),
    entrada("plano", <IconLicencas />, "Meu Plano"),
    // Consulta do que foi pedido e implementado por módulo: só o administrador vê.
    ...(ehAdministrador(currentUser) ? [entrada("documentacao-melhorias", pequeno(BookOpen), "Documentação de melhorias")] : []),
    // Super admin gerencia as empresas no grupo Plataforma; o usuário comum vê só a sua.
    ...(!isSuperAdmin ? [
      entrada("minhaempresa", <IconEmpresa />, "Minha Empresa"),
      entrada("versoes", <IconVersoes />, "Controle de Versões"),
    ] : []),
  ];
  return [
    grupo("Visão Geral", [
      entrada("dashboard", <IconDashboard />, "Dashboard"),
      entrada("analise-gerencial", pequeno(TrendingUp), "Análise Gerencial"),
      entrada("copiloto", pequeno(Bot), "Copiloto IA"),
      entrada("relatorios", <IconRelatorios />, "Resultados"),
    ]),
    grupo("WhatsApp", whatsapp),
    grupo("Operação", operacao),
    ...gruposDeTelasExternas(currentUser),
    grupo("Gestão", gestao),
    grupo("Fiscal", TELAS_FISCAIS.map(([id, Icone, rotulo]) => entrada(id, pequeno(Icone), rotulo))),
    grupo("Financeiro", [
      ...TELAS_FINANCEIRAS,
      ...TELAS_PDV,
      ...(semControleDeCaixa ? [] : TELAS_OPERADOR),
    ].map(([id, rotulo]) => entrada(id, <IconPagamento />, rotulo))),
    grupo("Administração", administracao),
    ...(isSuperAdmin ? gruposDoSuperAdmin() : []),
  ];
}
