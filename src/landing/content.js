// =====================================================================
// Conteúdo da landing do Pedido Prime.
//
// Só texto e dados de apresentação: nenhum componente lê outra coisa daqui.
// Regras editoriais: sem números comerciais inventados; condições comerciais
// são tratadas em conversa consultiva; cada afirmação precisa estar
// comprovada no sistema (código ou tela real).
//
// Os blocos de seção seguem o mesmo molde (badge, título, destaque do
// título, descrição); as funções abaixo só evitam repetir esse molde e não
// alteram nenhum texto.
// =====================================================================

/* ------------------------------------------------------------------ */
/* Moldes reaproveitados                                               */
/* ------------------------------------------------------------------ */

// Cabeçalho de seção: selo, título em duas partes e descrição opcional.
const cabecalho = (badge, titulo, tituloAccent, desc) => ({ badge, titulo, tituloAccent, desc });

// Cartão simples (ícone, título e descrição).
const cartao = (icon, titulo, desc) => ({ icon, titulo, desc });

// Etapa numerada do fluxo do produto.
const etapaNumerada = (numero, icon, titulo, desc) => ({ numero, icon, titulo, desc });

// Pergunta e resposta do FAQ.
const duvida = (pergunta, resposta) => ({ pergunta, resposta });

// Imagem de tela real: caminho e texto alternativo.
const tela = (arquivo, alt) => ({ src: `/img/landing/telas/${arquivo}`, alt });

// Campo do formulário de contato.
const campo = (label, placeholder) => ({ label, placeholder });

/* ------------------------------------------------------------------ */
/* Marca e navegação                                                   */
/* ------------------------------------------------------------------ */

export const NOME_SISTEMA = "Pedido Prime";

// Âncoras do menu: cada id aponta para a seção de mesmo id na página.
export const NAV = [
  { label: "Início", id: "topo" },
  { label: "Plataforma", id: "solucoes" },
  { label: "Nota fiscal", id: "nota-fiscal" },
  { label: "Como funciona", id: "como-funciona" },
  { label: "Soluções", id: "planos" },
  { label: "FAQ", id: "faq" },
  { label: "Contato", id: "contato" },
];

/* ------------------------------------------------------------------ */
/* Topo da página                                                      */
/* ------------------------------------------------------------------ */

export const HERO = {
  // Título de benefício: a prova visual é a gestão em tempo real.
  destaqueLaranja: "GESTÃO EM",
  destaqueBranco: "TEMPO REAL",
  subtitulo: "Vendas, operação e desempenho em uma visão clara.",
  apoio:
    "Cardápio digital, pedidos, produção, caixa e gestão na mesma plataforma, feita para a rotina de restaurantes.",
  ctaPrimario: "Conhecer soluções",
  ctaSecundario: "Ver demonstração",
  // Benefícios verificáveis, sem métricas comerciais inventadas.
  kpis: [
    { valor: "Tempo real", label: "pedidos e produção conectados", icon: "barChart" },
    { valor: "Visão única", label: "vendas, caixa e gestão", icon: "wallet" },
  ],
  // Só o que o código comprova: app web em nuvem, telas responsivas,
  // atualização em tempo real (Supabase Realtime) e permissões por função.
  indicadores: [
    { label: "100% em nuvem", icon: "cloud" },
    { label: "Celular, tablet e computador", icon: "globe" },
    { label: "NFC-e e NF-e na venda", icon: "receipt" },
    { label: "Atendimento pelo WhatsApp", icon: "messageCircle" },
  ],
  // Foto de fundo do topo (ambiente, mantida a pedido do responsável).
  bg: "/img/landing/hero-mockup-operacao.webp",
};

// Capturas reais das telas atuais do sistema, com dados fictícios de
// demonstração.
export const TELAS = {
  pdv: tela(
    "pdv-desktop.webp",
    "Tela real da Venda PDV do Pedido Prime com o mapa de mesas e a conta aberta",
  ),
  dashboard: tela(
    "dashboard-desktop.webp",
    "Tela real do Dashboard do Pedido Prime com faturamento, ticket médio e prioridades do dia",
  ),
  cozinha: tela(
    "cozinha-tablet.webp",
    "Tela real da Cozinha do Pedido Prime no tablet, com pedidos novos e em preparo",
  ),
  central: tela(
    "central-celular.webp",
    "Tela real da Central Operacional do Pedido Prime no celular",
  ),
  cardapioCelular: tela(
    "cardapio-celular.webp",
    "Tela real do cardápio digital do Pedido Prime no celular",
  ),
  produtoCelular: tela(
    "produto-celular.webp",
    "Tela real de produto no cardápio digital, com opção de remover ingredientes e observação",
  ),
  cardapioTablet: tela(
    "cardapio-tablet.webp",
    "Tela real do cardápio digital do Pedido Prime no tablet, com itens no carrinho",
  ),
};

/* ------------------------------------------------------------------ */
/* Seções de apresentação                                              */
/* ------------------------------------------------------------------ */

export const SOLUCOES = {
  ...cabecalho("Soluções completas", "Tudo o que seu restaurante precisa,", "em um só sistema."),
  itens: [
    cartao("shoppingCart", "PDV Inteligente", "Vendas rápidas no balcão, mesa e delivery com controle total do caixa."),
    cartao("clipboardList", "Gestão de Pedidos", "Do QR Code à cozinha: pedidos organizados por setor em tempo real."),
    cartao("users", "Gestão de Clientes", "Histórico, recorrência e relacionamento em um CRM pensado para gastronomia."),
    cartao(
      "barChart3",
      "Relatórios Gerenciais",
      "Relatórios de todos os processos: vendas, caixa, estoque, clientes, notas fiscais e auditoria.",
    ),
    cartao("package", "Estoque Inteligente", "Baixa por venda, alertas de reposição e menos desperdício na operação."),
    cartao(
      "settings",
      "Operação por Setores",
      "Direcione itens para cozinha, bar e impressoras, com acompanhamento do preparo.",
    ),
  ],
};

export const FLUXO_PRODUTO = {
  ...cabecalho(
    "Operação conectada",
    "Do pedido à gestão,",
    "tudo conversa.",
    "O Pedido Prime conecta cada etapa da jornada para reduzir retrabalho, dar ritmo à equipe e transformar a operação em informação útil.",
  ),
  etapas: [
    etapaNumerada("01", "qrCode", "Pedido sem atrito", "Receba pedidos pelo cardápio QR, tablet, smartphone, balcão, mesa ou comanda."),
    etapaNumerada("02", "chefHat", "Produção organizada", "Envie cada item ao setor correto e acompanhe cozinha e bar em tempo real."),
    etapaNumerada("03", "creditCard", "Caixa sob controle", "Feche contas, divida pagamentos e registre vendas, sangrias e suprimentos."),
    etapaNumerada("04", "lineChart", "Decisão com dados", "Acompanhe indicadores, clientes, estoque e desempenho em uma visão gerencial."),
  ],
};

export const VISAO_OPERACAO = {
  ...cabecalho(
    "Como o Pedido Prime trabalha",
    "Atendimento simples na operação.",
    "Controle robusto na gestão.",
    "A plataforma conecta os dispositivos usados no estabelecimento a um painel administrativo completo, para que cada pedido gere organização no atendimento e informação confiável para a gestão empresarial e financeira.",
  ),
  contextos: [
    {
      ...cartao(
        "layoutDashboard",
        "Painel administrativo e gerencial",
        "Centralize vendas, pedidos, caixa, estoque, clientes e indicadores em um painel robusto para acompanhar resultados e tomar decisões com mais segurança.",
      ),
      destaque: "Visão clara da operação e do negócio",
    },
    {
      ...cartao(
        "tablet",
        "Tablets no salão e por mesa",
        "A equipe pode registrar e acompanhar pedidos em tablets distribuídos pelo estabelecimento, reduzindo deslocamentos e acelerando o atendimento de cada mesa.",
      ),
      destaque: "Mais agilidade para a equipe",
    },
    {
      ...cartao(
        "qrCode",
        "Comandas identificadas por QR Code",
        "O cliente ou atendente utiliza a comanda com QR Code para identificar pedidos vinculados à mesa, mantendo consumo, produção e acompanhamento corretamente organizados.",
      ),
      destaque: "Pedidos vinculados e rastreáveis",
    },
    {
      ...cartao(
        "monitorSmartphone",
        "Acesso em smartphone e computador",
        "As funcionalidades se adaptam a diferentes telas, permitindo operar e consultar informações pelo celular, tablet ou computador, dentro e fora do estabelecimento.",
      ),
      destaque: "A mesma operação em vários dispositivos",
    },
  ],
  fechamento:
    "Do primeiro pedido ao fechamento da conta, as informações seguem conectadas. Isso facilita o controle do atendimento, agiliza o caixa e transforma a rotina do estabelecimento em dados úteis para uma gestão empresarial e financeira mais eficiente.",
};

export const RECURSOS_PRODUTO = {
  ...cabecalho(
    "Mais que um sistema de pedidos",
    "Recursos para operar hoje",
    "e crescer amanhã.",
    "Uma plataforma modular para centralizar atendimento, produção, gestão e relacionamento com o cliente.",
  ),
  grupos: [
    cartao("layoutDashboard", "PDV, mesas e comandas", "Venda no balcão ou salão, transfira mesas, separe itens e acompanhe contas abertas."),
    cartao("utensils", "Cozinha, bar e impressão", "Organize filas por setor, status de preparo e impressão automática de produção."),
    cartao("scanLine", "Cardápio QR e autoatendimento", "Ofereça cardápio digital para o cliente e atendimento em tablets e smartphones."),
    cartao("boxes", "Produtos e estoque", "Cadastre produtos, adicionais e categorias, com baixa de estoque vinculada às vendas."),
    cartao("heartHandshake", "CRM e fidelidade", "Conheça a recorrência dos clientes e trabalhe pontos, recompensas, promoções e cupons."),
    cartao(
      "barChart3",
      "Relatórios gerenciais",
      "Relatórios de todos os processos: vendas e margem, mesas e comandas, estoque, clientes, permanência, satisfação, financeiro, fidelidade, notas fiscais e auditoria.",
    ),
    cartao(
      "receiptText",
      "NFC-e e NF-e na venda",
      "A nota é emitida automaticamente ao finalizar a venda, conforme a configuração da loja. Cancelamento, XMLs e cadastros tributários no mesmo sistema.",
    ),
    cartao("wallet", "Financeiro e caixa", "Fechamento de caixa, sangrias e suprimentos, lançamentos, contas a pagar e contas a receber."),
    {
      ...cartao(
        "bot",
        "Copiloto de gestão",
        "Pergunte sobre vendas, produtos e estoque da loja e receba a resposta a partir dos dados do sistema.",
      ),
      selo: "A partir do plano Profissional",
    },
    cartao("shieldCheck", "Usuários e permissões", "Defina acessos por função e mantenha cada equipe focada no que precisa executar."),
  ],
};

// Destaque fiscal, comprovado em src/pages/pdv/CashierPdv.jsx e em
// src/lib/fiscal/*.
export const FISCAL = {
  ...cabecalho(
    "Nota fiscal sem retrabalho",
    "NFC-e e NF-e emitidas",
    "direto da venda.",
    "Ao finalizar a venda no PDV, o Pedido Prime emite a nota fiscal automaticamente, conforme a configuração da sua loja. Sem digitar tudo de novo em outro sistema.",
  ),
  etapas: [
    cartao("shoppingCart", "Venda finalizada", "O pagamento é registrado no PDV: mesa, comanda, balcão ou delivery."),
    cartao("receipt", "Nota emitida automaticamente", "NFC-e ou NF-e, de acordo com a configuração fiscal da loja."),
    cartao("fileCheck", "DANFE e XML prontos", "Imprima o documento e envie o XML por e-mail ou WhatsApp."),
  ],
  recursos: [
    "Emissão automática a partir da venda",
    "Contingência com reenvio automático",
    "Cancelamento de NFC-e e NF-e",
    "XMLs guardados e enviados por e-mail ou WhatsApp",
    "Consulta da nota na SEFAZ",
    "Venda Balcão para emitir a nota depois",
    "Cadastros tributários: NCM, CFOP, ICMS, PIS e COFINS",
    "Tributos aproximados (IBPT) na nota",
  ],
  observacao:
    "A emissão segue a configuração fiscal de cada loja (certificado digital e dados do emitente). A NF-e está disponível para estabelecimentos de São Paulo.",
};

// Anúncio de recursos futuros. Pedidos do responsável em 29 e 30/11/2026; o
// anúncio ficou restrito ao iFood a pedido dele em 03/12/2026. O WhatsApp com
// IA está em desenvolvimento (worktree pp-whatsapp-evolution, migration 239) e
// o texto descreve só o que está sendo construído: a IA monta o pedido pelo
// cardápio, o sistema confere preço, horário e opções, o cliente recebe avisos
// de andamento e cada loja usa o seu número.
export const EM_BREVE = {
  selo: "Em breve",
  itens: [
    cartao("bike", "Integração com iFood", "Os pedidos do iFood integrados à operação do Pedido Prime."),
    {
      ...cartao(
        "messageCircle",
        "Atendente com IA no WhatsApp",
        "O cliente faz o pedido conversando com a IA no WhatsApp do estabelecimento. Ela tira dúvidas sobre o cardápio, monta o pedido e o envia para a operação. Atendimento mais rápido, sem fila no telefone.",
      ),
      pontos: [
        "Pedido montado a partir do cardápio da loja",
        "Preço, horário e opções conferidos pelo sistema",
        "Avisos do andamento do pedido para o cliente",
        "Funciona com o número de WhatsApp da própria loja",
      ],
    },
  ],
};

// Pop-up de novidades (pedidos do responsável em 30/11 e 01/12/2026). Abre 2 s
// depois que a página inicial (URL "/") carrega, uma vez por carregamento ou
// atualização. Em outros endereços que também mostram a landing (como um link
// digitado errado) ele não abre.
export const POPUP_NOVIDADES = {
  atrasoMs: 2000,
  selo: "Em breve no Pedido Prime",
  titulo: "Novidades chegando",
  tituloAccent: "para o seu restaurante.",
  desc: "Estamos preparando duas novidades para deixar o atendimento ainda mais rápido.",
  // A chave é o título do item em EM_BREVE.itens.
  resumos: {
    "Integração com iFood": "Os pedidos do iFood entram direto na operação do Pedido Prime.",
    "Atendente com IA no WhatsApp":
      "O cliente conversa com a IA no WhatsApp da loja, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação.",
  },
  cta: "Quero saber mais",
  fechar: "Agora não",
};

export const EXPERIENCIA_POR_PERFIL = {
  ...cabecalho(
    "Uma plataforma para toda a equipe",
    "Cada pessoa vê o que precisa.",
    "A operação inteira trabalha conectada.",
    "O Pedido Prime organiza responsabilidades e informações por perfil, sem perder a visão integrada do negócio.",
  ),
  itens: [
    cartao("userRound", "Cliente", "Consulta o cardápio, escolhe produtos e envia o pedido com menos atrito."),
    cartao("tablet", "Atendimento", "Registra pedidos por mesa, comanda ou balcão usando o dispositivo mais conveniente."),
    cartao("chefHat", "Produção", "Recebe cada item no setor correto e acompanha prioridades e status de preparo."),
    cartao("badgeDollarSign", "Caixa", "Confere contas, divide pagamentos e conclui vendas com informações centralizadas."),
    cartao("chartNoAxesCombined", "Gestão", "Acompanha vendas, estoque, clientes e desempenho para decidir com mais clareza."),
  ],
};

export const FAQ = {
  ...cabecalho(
    "Perguntas frequentes",
    "Tudo o que você precisa saber",
    "antes da apresentação.",
    "Se a sua dúvida não estiver aqui, fale com um consultor e conte como funciona a sua operação.",
  ),
  itens: [
    duvida(
      "Para quais tipos de negócio o Pedido Prime é indicado?",
      "A plataforma atende operações gastronômicas como restaurantes, bares, hamburguerias, pizzarias e cafeterias. A configuração é definida conforme o modelo de atendimento, os setores e a rotina de cada negócio.",
    ),
    duvida(
      "O sistema funciona em celular, tablet e computador?",
      "Sim. O Pedido Prime é uma plataforma web em nuvem e pode ser acessado em smartphones, tablets e computadores compatíveis, permitindo conectar salão, produção, caixa e gestão.",
    ),
    duvida(
      "É possível trabalhar com mesas, comandas e balcão?",
      "Sim. A operação contempla pedidos por mesa, comanda e balcão, além de recursos de PDV, transferência de mesa, separação de itens e fechamento de conta.",
    ),
    duvida(
      "Os pedidos podem ser separados entre cozinha e bar?",
      "Sim. Produtos podem ser vinculados a setores de produção, permitindo organizar filas de cozinha e bar e direcionar impressões para cada setor configurado.",
    ),
    duvida(
      "O Pedido Prime possui cardápio digital e QR Code?",
      "Sim. O projeto inclui cardápio público, acesso por QR Code e experiências para tablet e smartphone, integradas ao fluxo de pedidos do estabelecimento.",
    ),
    duvida(
      "O Pedido Prime emite nota fiscal?",
      "Sim. A NFC-e e a NF-e são emitidas a partir da venda, de forma automática, conforme a configuração da loja. O sistema também faz cancelamento, guarda os XMLs (com envio por e-mail e WhatsApp) e, se a SEFAZ estiver fora do ar, emite em contingência e reenvia sozinho. A NF-e está disponível para estabelecimentos de São Paulo.",
    ),
    duvida(
      "Há integração com iFood?",
      "Está em desenvolvimento e chega em breve. Fale com um consultor para saber mais.",
    ),
    duvida(
      "O cliente vai poder pedir pelo WhatsApp?",
      "Sim, em breve. Estamos lançando um atendente com IA no WhatsApp do estabelecimento: o cliente conversa, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação. Ele também recebe avisos do andamento do pedido.",
    ),
    duvida(
      "Há recursos para relacionamento e fidelização?",
      "Sim. A plataforma reúne cadastro e histórico de clientes, CRM, promoções, cupons e programa de fidelidade com regras de pontos e recompensas.",
    ),
    duvida(
      "Como funcionam implantação, suporte e valores?",
      "A equipe realiza uma apresentação inicial para entender estrutura, quantidade de pontos de atendimento, setores e recursos necessários. A partir desse diagnóstico, orienta a configuração, implantação e proposta comercial mais adequadas.",
    ),
  ],
};

export const DISPOSITIVOS = {
  ...cabecalho(
    "Acesso em qualquer dispositivo",
    "Do salão ao escritório,",
    "tudo conectado.",
    "O Pedido Prime roda no navegador, em nuvem. A mesma operação aparece no computador do caixa, no tablet da cozinha e no celular do cliente.",
  ),
  itens: [
    { label: "Smartphone", icon: "smartphone", detalhe: "Cardápio do cliente e operação" },
    { label: "Tablet", icon: "tablet", detalhe: "Pedido na mesa e cozinha" },
    { label: "Computador", icon: "laptop", detalhe: "Venda PDV e gestão" },
    { label: "Painel de cozinha", icon: "chefHat", detalhe: "Fila por setor em tempo real" },
  ],
};

// Este bloco usa `eyebrow` no lugar de `badge` (o componente lê esse nome).
export const BENEFICIOS = {
  eyebrow: "Gestão com informação real",
  titulo: "Menos rotina,",
  tituloAccent: "mais controle.",
  desc: "Cada pedido alimenta o caixa, o estoque e os indicadores. O dashboard mostra o que está pendente agora e o resultado do período.",
  itens: [
    cartao("zap", "Pedido no setor certo", "Cada item vai para a cozinha ou para o bar assim que o pedido é feito."),
    cartao("trendingDown", "Estoque sob controle", "A baixa acontece na venda e o sistema avisa quando um produto fica abaixo do mínimo."),
    cartao(
      "trendingUp",
      "Caixa sem retrabalho",
      "Conta da mesa, divisão de pagamento, taxa de serviço, cupons e fechamento do turno no mesmo lugar.",
    ),
    cartao("lineChart", "Decisões com dados", "Faturamento, ticket médio, produtos que mais vendem e prioridades do dia no dashboard."),
  ],
};

export const SEGMENTOS = cabecalho(
  "Feito para quem vive a gastronomia",
  "Restaurantes, bares,",
  "cafeterias e pizzarias.",
  "Do cardápio que o cliente abre no celular até a fila da cozinha, tudo é a mesma plataforma.",
);

// Itens comprovados no código (sem números comerciais).
export const METRICAS = {
  itens: [
    cartao("store", "Mesa, comanda e balcão", "Pedidos por QR Code, tablet, PDV e cardápio externo."),
    cartao("receipt", "Produção por setor", "Fila de cozinha e de bar, com impressão por setor."),
    cartao("activity", "Tempo real", "Novos pedidos e status aparecem sem atualizar a tela."),
    cartao("headset", "Atendimento consultivo", "Pelo WhatsApp, de segunda a sexta, das 9h às 18h."),
  ],
};

/* ------------------------------------------------------------------ */
/* Contato                                                             */
/* ------------------------------------------------------------------ */

export const CTA_FINAL = {
  titulo: "Pronto para transformar",
  tituloAccent: "a gestão do seu restaurante?",
  desc: "Conte como funciona sua operação e veja, em uma apresentação personalizada, como o Pedido Prime pode conectar atendimento, produção, caixa e gestão.",
  ctaPrimario: "Agendar uma apresentação",
  ctaSecundario: "Prefiro falar pelo WhatsApp",
};

export const LEAD_FORM = {
  gatilho: "Quero uma proposta",
  titulo: "Vamos profissionalizar seu atendimento",
  desc: "Preencha seus dados — um consultor entra em contato para entender sua operação e indicar o plano ideal.",
  campos: {
    nome: campo("Seu nome", "Como podemos te chamar?"),
    estabelecimento: campo("Nome do restaurante", "Nome do seu estabelecimento"),
    whatsapp: campo("WhatsApp", "(11) 98765-4321"),
    email: campo("E-mail (opcional)", "voce@exemplo.com"),
    mesas: campo("Número de mesas (opcional)", "Ex.: 12"),
  },
  erros: {
    nome: "Informe seu nome.",
    estabelecimento: "Informe o nome do seu restaurante.",
    whatsapp: "Informe um WhatsApp válido, com DDD.",
    email: "Informe um e-mail válido ou deixe em branco.",
  },
  aceite:
    "Quero receber mensagens do Pedido Prime no meu WhatsApp sobre o sistema, inclusive automáticas. Posso parar quando quiser respondendo PARAR.",
  cta: "Enviar meus dados",
  enviando: "Enviando...",
  sucessoTitulo: "Dados enviados com sucesso!",
  sucessoDesc: "Um consultor do Pedido Prime vai falar com você em breve.",
  erroGenerico: "Não foi possível enviar agora. Tente novamente em instantes.",
};

/* ------------------------------------------------------------------ */
/* Rodapé e SEO                                                        */
/* ------------------------------------------------------------------ */

// Link do rodapé que rola até uma seção da página.
const linkParaSecao = (label, id) => ({ label, id });

export const FOOTER = {
  tagline: "Tecnologia que impulsiona restaurantes para o futuro.",
  colunas: [
    {
      titulo: "Soluções",
      links: [
        linkParaSecao("PDV", "solucoes"),
        linkParaSecao("Gestão de pedidos", "solucoes"),
        linkParaSecao("Estoque", "solucoes"),
        linkParaSecao("Clientes e fidelidade", "solucoes"),
        linkParaSecao("Relatórios", "solucoes"),
      ],
    },
    {
      titulo: "Recursos",
      links: [
        linkParaSecao("Painel de cozinha", "dispositivos"),
        linkParaSecao("Cardápio digital", "dispositivos"),
        linkParaSecao("Nota fiscal (NFC-e e NF-e)", "nota-fiscal"),
        linkParaSecao("Financeiro", "recursos"),
        linkParaSecao("Copiloto de gestão", "recursos"),
      ],
    },
    {
      titulo: "Empresa",
      links: [
        linkParaSecao("Sobre", "segmentos"),
        linkParaSecao("Soluções", "planos"),
        linkParaSecao("Contato", "contato"),
      ],
    },
    {
      titulo: "Suporte",
      links: [
        { label: "Central de ajuda", href: "/ajuda/" },
        { label: "Fale com suporte", whatsapp: true },
      ],
    },
  ],
};

export const SEO_TERMOS = [
  "sistema para restaurante",
  "sistema gastronômico",
  "cardápio digital",
  "QR Code para restaurante",
  "gestão de restaurantes",
  "PDV para restaurante",
  "plataforma gastronômica",
  "automação para restaurantes",
];
