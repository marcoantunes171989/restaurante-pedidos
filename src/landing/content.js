// ════════════════════════════════════════════════════════════
//  Conteúdo da landing — Pedido Prime (layout referência visual).
//  Sem números comerciais inventados. Condições apresentadas em conversa consultiva.
// ════════════════════════════════════════════════════════════

export const NOME_SISTEMA = "Pedido Prime";

export const NAV = [
  { label: "Início", id: "topo" },
  { label: "Plataforma", id: "solucoes" },
  { label: "Nota fiscal", id: "nota-fiscal" },
  { label: "Como funciona", id: "como-funciona" },
  { label: "Soluções", id: "planos" },
  { label: "FAQ", id: "faq" },
  { label: "Contato", id: "contato" },
];

export const HERO = {
  // Headline de benefício (topo) — prova visual de gestão em tempo real.
  destaqueLaranja: "GESTÃO EM",
  destaqueBranco: "TEMPO REAL",
  subtitulo:
    "Vendas, operação e desempenho em uma visão clara.",
  apoio:
    "Cardápio digital, pedidos, produção, caixa e gestão na mesma plataforma, feita para a rotina de restaurantes.",
  ctaPrimario: "Conhecer soluções",
  ctaSecundario: "Ver demonstração",
  // Benefícios verificáveis da plataforma, sem métricas comerciais inventadas.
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
  // Foto de fundo do cabeçalho (ambiente, mantida a pedido).
  bg: "/img/landing/hero-mockup-operacao.webp",
};

// Capturas reais das telas atuais do sistema (dados fictícios de demonstração).
export const TELAS = {
  pdv: { src: "/img/landing/telas/pdv-desktop.webp", alt: "Tela real da Venda PDV do Pedido Prime com o mapa de mesas e a conta aberta" },
  dashboard: { src: "/img/landing/telas/dashboard-desktop.webp", alt: "Tela real do Dashboard do Pedido Prime com faturamento, ticket médio e prioridades do dia" },
  cozinha: { src: "/img/landing/telas/cozinha-tablet.webp", alt: "Tela real da Cozinha do Pedido Prime no tablet, com pedidos novos e em preparo" },
  central: { src: "/img/landing/telas/central-celular.webp", alt: "Tela real da Central Operacional do Pedido Prime no celular" },
  cardapioCelular: { src: "/img/landing/telas/cardapio-celular.webp", alt: "Tela real do cardápio digital do Pedido Prime no celular" },
  produtoCelular: { src: "/img/landing/telas/produto-celular.webp", alt: "Tela real de produto no cardápio digital, com opção de remover ingredientes e observação" },
  cardapioTablet: { src: "/img/landing/telas/cardapio-tablet.webp", alt: "Tela real do cardápio digital do Pedido Prime no tablet, com itens no carrinho" },
};

export const SOLUCOES = {
  badge: "Soluções completas",
  titulo: "Tudo o que seu restaurante precisa,",
  tituloAccent: "em um só sistema.",
  itens: [
    {
      icon: "shoppingCart",
      titulo: "PDV Inteligente",
      desc: "Vendas rápidas no balcão, mesa e delivery com controle total do caixa.",
    },
    {
      icon: "clipboardList",
      titulo: "Gestão de Pedidos",
      desc: "Do QR Code à cozinha: pedidos organizados por setor em tempo real.",
    },
    {
      icon: "users",
      titulo: "Gestão de Clientes",
      desc: "Histórico, recorrência e relacionamento em um CRM pensado para gastronomia.",
    },
    {
      icon: "barChart3",
      titulo: "Relatórios Gerenciais",
      desc: "Relatórios de todos os processos: vendas, caixa, estoque, clientes, notas fiscais e auditoria.",
    },
    {
      icon: "package",
      titulo: "Estoque Inteligente",
      desc: "Baixa por venda, alertas de reposição e menos desperdício na operação.",
    },
    {
      icon: "settings",
      titulo: "Operação por Setores",
      desc: "Direcione itens para cozinha, bar e impressoras, com acompanhamento do preparo.",
    },
  ],
};

export const FLUXO_PRODUTO = {
  badge: "Operação conectada",
  titulo: "Do pedido à gestão,",
  tituloAccent: "tudo conversa.",
  desc: "O Pedido Prime conecta cada etapa da jornada para reduzir retrabalho, dar ritmo à equipe e transformar a operação em informação útil.",
  etapas: [
    { numero: "01", icon: "qrCode", titulo: "Pedido sem atrito", desc: "Receba pedidos pelo cardápio QR, tablet, smartphone, balcão, mesa ou comanda." },
    { numero: "02", icon: "chefHat", titulo: "Produção organizada", desc: "Envie cada item ao setor correto e acompanhe cozinha e bar em tempo real." },
    { numero: "03", icon: "creditCard", titulo: "Caixa sob controle", desc: "Feche contas, divida pagamentos e registre vendas, sangrias e suprimentos." },
    { numero: "04", icon: "lineChart", titulo: "Decisão com dados", desc: "Acompanhe indicadores, clientes, estoque e desempenho em uma visão gerencial." },
  ],
};

export const VISAO_OPERACAO = {
  badge: "Como o Pedido Prime trabalha",
  titulo: "Atendimento simples na operação.",
  tituloAccent: "Controle robusto na gestão.",
  desc: "A plataforma conecta os dispositivos usados no estabelecimento a um painel administrativo completo, para que cada pedido gere organização no atendimento e informação confiável para a gestão empresarial e financeira.",
  contextos: [
    {
      icon: "layoutDashboard",
      titulo: "Painel administrativo e gerencial",
      desc: "Centralize vendas, pedidos, caixa, estoque, clientes e indicadores em um painel robusto para acompanhar resultados e tomar decisões com mais segurança.",
      destaque: "Visão clara da operação e do negócio",
    },
    {
      icon: "tablet",
      titulo: "Tablets no salão e por mesa",
      desc: "A equipe pode registrar e acompanhar pedidos em tablets distribuídos pelo estabelecimento, reduzindo deslocamentos e acelerando o atendimento de cada mesa.",
      destaque: "Mais agilidade para a equipe",
    },
    {
      icon: "qrCode",
      titulo: "Comandas identificadas por QR Code",
      desc: "O cliente ou atendente utiliza a comanda com QR Code para identificar pedidos vinculados à mesa, mantendo consumo, produção e acompanhamento corretamente organizados.",
      destaque: "Pedidos vinculados e rastreáveis",
    },
    {
      icon: "monitorSmartphone",
      titulo: "Acesso em smartphone e computador",
      desc: "As funcionalidades se adaptam a diferentes telas, permitindo operar e consultar informações pelo celular, tablet ou computador, dentro e fora do estabelecimento.",
      destaque: "A mesma operação em vários dispositivos",
    },
  ],
  fechamento: "Do primeiro pedido ao fechamento da conta, as informações seguem conectadas. Isso facilita o controle do atendimento, agiliza o caixa e transforma a rotina do estabelecimento em dados úteis para uma gestão empresarial e financeira mais eficiente.",
};

export const RECURSOS_PRODUTO = {
  badge: "Mais que um sistema de pedidos",
  titulo: "Recursos para operar hoje",
  tituloAccent: "e crescer amanhã.",
  desc: "Uma plataforma modular para centralizar atendimento, produção, gestão e relacionamento com o cliente.",
  grupos: [
    { icon: "layoutDashboard", titulo: "PDV, mesas e comandas", desc: "Venda no balcão ou salão, transfira mesas, separe itens e acompanhe contas abertas." },
    { icon: "utensils", titulo: "Cozinha, bar e impressão", desc: "Organize filas por setor, status de preparo e impressão automática de produção." },
    { icon: "scanLine", titulo: "Cardápio QR e autoatendimento", desc: "Ofereça cardápio digital para o cliente e atendimento em tablets e smartphones." },
    { icon: "boxes", titulo: "Produtos e estoque", desc: "Cadastre produtos, adicionais e categorias, com baixa de estoque vinculada às vendas." },
    { icon: "heartHandshake", titulo: "CRM e fidelidade", desc: "Conheça a recorrência dos clientes e trabalhe pontos, recompensas, promoções e cupons." },
    { icon: "barChart3", titulo: "Relatórios gerenciais", desc: "Relatórios de todos os processos: vendas e margem, mesas e comandas, estoque, clientes, permanência, satisfação, financeiro, fidelidade, notas fiscais e auditoria." },
    { icon: "receiptText", titulo: "NFC-e e NF-e na venda", desc: "A nota é emitida automaticamente ao finalizar a venda, conforme a configuração da loja. Cancelamento, XMLs e cadastros tributários no mesmo sistema." },
    { icon: "wallet", titulo: "Financeiro e caixa", desc: "Fechamento de caixa, sangrias e suprimentos, lançamentos, contas a pagar e contas a receber." },
    { icon: "bot", titulo: "Copiloto de gestão", desc: "Pergunte sobre vendas, produtos e estoque da loja e receba a resposta a partir dos dados do sistema.", selo: "A partir do plano Profissional" },
    { icon: "shieldCheck", titulo: "Usuários e permissões", desc: "Defina acessos por função e mantenha cada equipe focada no que precisa executar." },
  ],
};

// Destaque fiscal — comprovado em src/pages/pdv/CashierPdv.jsx e src/lib/fiscal/*.
export const FISCAL = {
  badge: "Nota fiscal sem retrabalho",
  titulo: "NFC-e e NF-e emitidas",
  tituloAccent: "direto da venda.",
  desc: "Ao finalizar a venda no PDV, o Pedido Prime emite a nota fiscal automaticamente, conforme a configuração da sua loja. Sem digitar tudo de novo em outro sistema.",
  etapas: [
    { icon: "shoppingCart", titulo: "Venda finalizada", desc: "O pagamento é registrado no PDV: mesa, comanda, balcão ou delivery." },
    { icon: "receipt", titulo: "Nota emitida automaticamente", desc: "NFC-e ou NF-e, de acordo com a configuração fiscal da loja." },
    { icon: "fileCheck", titulo: "DANFE e XML prontos", desc: "Imprima o documento e envie o XML por e-mail ou WhatsApp." },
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
  observacao: "A emissão segue a configuração fiscal de cada loja (certificado digital e dados do emitente). A NF-e está disponível para estabelecimentos de São Paulo.",
};

// Anúncios de recursos futuros (pedidos do responsável em 29 e 30/11/2026;
// anúncio restrito a só iFood a pedido do responsável em 03/12/2026).
// WhatsApp IA: em desenvolvimento (worktree pp-whatsapp-evolution, migration 239).
// O texto descreve só o que está sendo construído: a IA monta o pedido pelo
// cardápio, o sistema confere preço/horário/opções, avisos de andamento e
// número próprio de cada loja.
export const EM_BREVE = {
  selo: "Em breve",
  itens: [
    {
      icon: "bike",
      titulo: "Integração com iFood",
      desc: "Os pedidos do iFood integrados à operação do Pedido Prime.",
    },
    {
      icon: "messageCircle",
      titulo: "Atendente com IA no WhatsApp",
      desc: "O cliente faz o pedido conversando com a IA no WhatsApp do estabelecimento. Ela tira dúvidas sobre o cardápio, monta o pedido e o envia para a operação. Atendimento mais rápido, sem fila no telefone.",
      pontos: [
        "Pedido montado a partir do cardápio da loja",
        "Preço, horário e opções conferidos pelo sistema",
        "Avisos do andamento do pedido para o cliente",
        "Funciona com o número de WhatsApp da própria loja",
      ],
    },
  ],
};

// Pop-up de novidades (pedidos do responsável em 30/11 e 01/12/2026): abre 2 s
// depois que a página inicial (URL "/") carrega, uma vez por carregamento/
// atualização da página. Em outros endereços que também mostram a landing
// (link digitado errado, por exemplo) ele não abre.
export const POPUP_NOVIDADES = {
  atrasoMs: 2000,
  selo: "Em breve no Pedido Prime",
  titulo: "Novidades chegando",
  tituloAccent: "para o seu restaurante.",
  desc: "Estamos preparando duas novidades para deixar o atendimento ainda mais rápido.",
  resumos: {
    "Integração com iFood": "Os pedidos do iFood entram direto na operação do Pedido Prime.",
    "Atendente com IA no WhatsApp": "O cliente conversa com a IA no WhatsApp da loja, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação.",
  },
  cta: "Quero saber mais",
  fechar: "Agora não",
};

export const EXPERIENCIA_POR_PERFIL = {
  badge: "Uma plataforma para toda a equipe",
  titulo: "Cada pessoa vê o que precisa.",
  tituloAccent: "A operação inteira trabalha conectada.",
  desc: "O Pedido Prime organiza responsabilidades e informações por perfil, sem perder a visão integrada do negócio.",
  itens: [
    { icon: "userRound", titulo: "Cliente", desc: "Consulta o cardápio, escolhe produtos e envia o pedido com menos atrito." },
    { icon: "tablet", titulo: "Atendimento", desc: "Registra pedidos por mesa, comanda ou balcão usando o dispositivo mais conveniente." },
    { icon: "chefHat", titulo: "Produção", desc: "Recebe cada item no setor correto e acompanha prioridades e status de preparo." },
    { icon: "badgeDollarSign", titulo: "Caixa", desc: "Confere contas, divide pagamentos e conclui vendas com informações centralizadas." },
    { icon: "chartNoAxesCombined", titulo: "Gestão", desc: "Acompanha vendas, estoque, clientes e desempenho para decidir com mais clareza." },
  ],
};

export const FAQ = {
  badge: "Perguntas frequentes",
  titulo: "Tudo o que você precisa saber",
  tituloAccent: "antes da apresentação.",
  desc: "Se a sua dúvida não estiver aqui, fale com um consultor e conte como funciona a sua operação.",
  itens: [
    { pergunta: "Para quais tipos de negócio o Pedido Prime é indicado?", resposta: "A plataforma atende operações gastronômicas como restaurantes, bares, hamburguerias, pizzarias e cafeterias. A configuração é definida conforme o modelo de atendimento, os setores e a rotina de cada negócio." },
    { pergunta: "O sistema funciona em celular, tablet e computador?", resposta: "Sim. O Pedido Prime é uma plataforma web em nuvem e pode ser acessado em smartphones, tablets e computadores compatíveis, permitindo conectar salão, produção, caixa e gestão." },
    { pergunta: "É possível trabalhar com mesas, comandas e balcão?", resposta: "Sim. A operação contempla pedidos por mesa, comanda e balcão, além de recursos de PDV, transferência de mesa, separação de itens e fechamento de conta." },
    { pergunta: "Os pedidos podem ser separados entre cozinha e bar?", resposta: "Sim. Produtos podem ser vinculados a setores de produção, permitindo organizar filas de cozinha e bar e direcionar impressões para cada setor configurado." },
    { pergunta: "O Pedido Prime possui cardápio digital e QR Code?", resposta: "Sim. O projeto inclui cardápio público, acesso por QR Code e experiências para tablet e smartphone, integradas ao fluxo de pedidos do estabelecimento." },
    { pergunta: "O Pedido Prime emite nota fiscal?", resposta: "Sim. A NFC-e e a NF-e são emitidas a partir da venda, de forma automática, conforme a configuração da loja. O sistema também faz cancelamento, guarda os XMLs (com envio por e-mail e WhatsApp) e, se a SEFAZ estiver fora do ar, emite em contingência e reenvia sozinho. A NF-e está disponível para estabelecimentos de São Paulo." },
    { pergunta: "Há integração com iFood?", resposta: "Está em desenvolvimento e chega em breve. Fale com um consultor para saber mais." },
    { pergunta: "O cliente vai poder pedir pelo WhatsApp?", resposta: "Sim, em breve. Estamos lançando um atendente com IA no WhatsApp do estabelecimento: o cliente conversa, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação. Ele também recebe avisos do andamento do pedido." },
    { pergunta: "Há recursos para relacionamento e fidelização?", resposta: "Sim. A plataforma reúne cadastro e histórico de clientes, CRM, promoções, cupons e programa de fidelidade com regras de pontos e recompensas." },
    { pergunta: "Como funcionam implantação, suporte e valores?", resposta: "A equipe realiza uma apresentação inicial para entender estrutura, quantidade de pontos de atendimento, setores e recursos necessários. A partir desse diagnóstico, orienta a configuração, implantação e proposta comercial mais adequadas." },
  ],
};

export const DISPOSITIVOS = {
  badge: "Acesso em qualquer dispositivo",
  titulo: "Do salão ao escritório,",
  tituloAccent: "tudo conectado.",
  desc: "O Pedido Prime roda no navegador, em nuvem. A mesma operação aparece no computador do caixa, no tablet da cozinha e no celular do cliente.",
  itens: [
    { label: "Smartphone", icon: "smartphone", detalhe: "Cardápio do cliente e operação" },
    { label: "Tablet", icon: "tablet", detalhe: "Pedido na mesa e cozinha" },
    { label: "Computador", icon: "laptop", detalhe: "Venda PDV e gestão" },
    { label: "Painel de cozinha", icon: "chefHat", detalhe: "Fila por setor em tempo real" },
  ],
};

export const BENEFICIOS = {
  eyebrow: "Gestão com informação real",
  titulo: "Menos rotina,",
  tituloAccent: "mais controle.",
  desc: "Cada pedido alimenta o caixa, o estoque e os indicadores. O dashboard mostra o que está pendente agora e o resultado do período.",
  itens: [
    {
      icon: "zap",
      titulo: "Pedido no setor certo",
      desc: "Cada item vai para a cozinha ou para o bar assim que o pedido é feito.",
    },
    {
      icon: "trendingDown",
      titulo: "Estoque sob controle",
      desc: "A baixa acontece na venda e o sistema avisa quando um produto fica abaixo do mínimo.",
    },
    {
      icon: "trendingUp",
      titulo: "Caixa sem retrabalho",
      desc: "Conta da mesa, divisão de pagamento, taxa de serviço, cupons e fechamento do turno no mesmo lugar.",
    },
    {
      icon: "lineChart",
      titulo: "Decisões com dados",
      desc: "Faturamento, ticket médio, produtos que mais vendem e prioridades do dia no dashboard.",
    },
  ],
};

export const SEGMENTOS = {
  badge: "Feito para quem vive a gastronomia",
  titulo: "Restaurantes, bares,",
  tituloAccent: "cafeterias e pizzarias.",
  desc: "Do cardápio que o cliente abre no celular até a fila da cozinha, tudo é a mesma plataforma.",
};

// Itens comprovados no código (sem números comerciais).
export const METRICAS = {
  itens: [
    { icon: "store", titulo: "Mesa, comanda e balcão", desc: "Pedidos por QR Code, tablet, PDV e cardápio externo." },
    { icon: "receipt", titulo: "Produção por setor", desc: "Fila de cozinha e de bar, com impressão por setor." },
    { icon: "activity", titulo: "Tempo real", desc: "Novos pedidos e status aparecem sem atualizar a tela." },
    { icon: "headset", titulo: "Atendimento consultivo", desc: "Pelo WhatsApp, de segunda a sexta, das 9h às 18h." },
  ],
};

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
    nome: { label: "Seu nome", placeholder: "Como podemos te chamar?" },
    estabelecimento: { label: "Nome do restaurante", placeholder: "Nome do seu estabelecimento" },
    whatsapp: { label: "WhatsApp", placeholder: "(11) 98765-4321" },
    email: { label: "E-mail (opcional)", placeholder: "voce@exemplo.com" },
    mesas: { label: "Número de mesas (opcional)", placeholder: "Ex.: 12" },
  },
  erros: {
    nome: "Informe seu nome.",
    estabelecimento: "Informe o nome do seu restaurante.",
    whatsapp: "Informe um WhatsApp válido, com DDD.",
    email: "Informe um e-mail válido ou deixe em branco.",
  },
  aceite: "Quero receber mensagens do Pedido Prime no meu WhatsApp sobre o sistema, inclusive automáticas. Posso parar quando quiser respondendo PARAR.",
  cta: "Enviar meus dados",
  enviando: "Enviando...",
  sucessoTitulo: "Dados enviados com sucesso!",
  sucessoDesc: "Um consultor do Pedido Prime vai falar com você em breve.",
  erroGenerico: "Não foi possível enviar agora. Tente novamente em instantes.",
};

export const FOOTER = {
  tagline: "Tecnologia que impulsiona restaurantes para o futuro.",
  colunas: [
    {
      titulo: "Soluções",
      links: [
        { label: "PDV", id: "solucoes" },
        { label: "Gestão de pedidos", id: "solucoes" },
        { label: "Estoque", id: "solucoes" },
        { label: "Clientes e fidelidade", id: "solucoes" },
        { label: "Relatórios", id: "solucoes" },
      ],
    },
    {
      titulo: "Recursos",
      links: [
        { label: "Painel de cozinha", id: "dispositivos" },
        { label: "Cardápio digital", id: "dispositivos" },
        { label: "Nota fiscal (NFC-e e NF-e)", id: "nota-fiscal" },
        { label: "Financeiro", id: "recursos" },
        { label: "Copiloto de gestão", id: "recursos" },
      ],
    },
    {
      titulo: "Empresa",
      links: [
        { label: "Sobre", id: "segmentos" },
        { label: "Soluções", id: "planos" },
        { label: "Contato", id: "contato" },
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
  "sistema para restaurante", "sistema gastronômico", "cardápio digital",
  "QR Code para restaurante", "gestão de restaurantes", "PDV para restaurante",
  "plataforma gastronômica", "automação para restaurantes",
];
