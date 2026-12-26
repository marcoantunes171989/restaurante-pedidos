// Conteúdo das seções de apresentação: soluções, fluxo, visão da operação,
// recursos, nota fiscal, anúncio de novidades e experiência por perfil.
import { moldeCabecalho, moldeCartao, moldeEtapa } from "./moldes";

// Acrescenta campos extras ao final de um objeto-base (a ordem das chaves é mantida).
const acrescentar = (base, extras) => ({ ...base, ...extras });

const ITENS_DAS_SOLUCOES = [
  moldeCartao("shoppingCart", "PDV Inteligente", "Vendas rápidas no balcão, mesa e delivery com controle total do caixa."),
  moldeCartao("clipboardList", "Gestão de Pedidos", "Do QR Code à cozinha: pedidos organizados por setor em tempo real."),
  moldeCartao("users", "Gestão de Clientes", "Histórico, recorrência e relacionamento em um CRM pensado para gastronomia."),
  moldeCartao(
    "barChart3",
    "Relatórios Gerenciais",
    "Relatórios de todos os processos: vendas, caixa, estoque, clientes, notas fiscais e auditoria.",
  ),
  moldeCartao("package", "Estoque Inteligente", "Baixa por venda, alertas de reposição e menos desperdício na operação."),
  moldeCartao(
    "settings",
    "Operação por Setores",
    "Direcione itens para cozinha, bar e impressoras, com acompanhamento do preparo.",
  ),
];

export const SOLUCOES = acrescentar(
  moldeCabecalho("Soluções completas", "Tudo o que seu restaurante precisa,", "em um só sistema."),
  { itens: ITENS_DAS_SOLUCOES },
);

const ETAPAS_DO_FLUXO = [
  moldeEtapa("01", "qrCode", "Pedido sem atrito", "Receba pedidos pelo cardápio QR, tablet, smartphone, balcão, mesa ou comanda."),
  moldeEtapa("02", "chefHat", "Produção organizada", "Envie cada item ao setor correto e acompanhe cozinha e bar em tempo real."),
  moldeEtapa("03", "creditCard", "Caixa sob controle", "Feche contas, divida pagamentos e registre vendas, sangrias e suprimentos."),
  moldeEtapa("04", "lineChart", "Decisão com dados", "Acompanhe indicadores, clientes, estoque e desempenho em uma visão gerencial."),
];

export const FLUXO_PRODUTO = acrescentar(
  moldeCabecalho(
    "Operação conectada",
    "Do pedido à gestão,",
    "tudo conversa.",
    "O Pedido Prime conecta cada etapa da jornada para reduzir retrabalho, dar ritmo à equipe e transformar a operação em informação útil.",
  ),
  { etapas: ETAPAS_DO_FLUXO },
);

const CONTEXTOS_DA_OPERACAO = [
  acrescentar(
    moldeCartao(
      "layoutDashboard",
      "Painel administrativo e gerencial",
      "Centralize vendas, pedidos, caixa, estoque, clientes e indicadores em um painel robusto para acompanhar resultados e tomar decisões com mais segurança.",
    ),
    { destaque: "Visão clara da operação e do negócio" },
  ),
  acrescentar(
    moldeCartao(
      "tablet",
      "Tablets no salão e por mesa",
      "A equipe pode registrar e acompanhar pedidos em tablets distribuídos pelo estabelecimento, reduzindo deslocamentos e acelerando o atendimento de cada mesa.",
    ),
    { destaque: "Mais agilidade para a equipe" },
  ),
  acrescentar(
    moldeCartao(
      "qrCode",
      "Comandas identificadas por QR Code",
      "O cliente ou atendente utiliza a comanda com QR Code para identificar pedidos vinculados à mesa, mantendo consumo, produção e acompanhamento corretamente organizados.",
    ),
    { destaque: "Pedidos vinculados e rastreáveis" },
  ),
  acrescentar(
    moldeCartao(
      "monitorSmartphone",
      "Acesso em smartphone e computador",
      "As funcionalidades se adaptam a diferentes telas, permitindo operar e consultar informações pelo celular, tablet ou computador, dentro e fora do estabelecimento.",
    ),
    { destaque: "A mesma operação em vários dispositivos" },
  ),
];

export const VISAO_OPERACAO = acrescentar(
  moldeCabecalho(
    "Como o Pedido Prime trabalha",
    "Atendimento simples na operação.",
    "Controle robusto na gestão.",
    "A plataforma conecta os dispositivos usados no estabelecimento a um painel administrativo completo, para que cada pedido gere organização no atendimento e informação confiável para a gestão empresarial e financeira.",
  ),
  {
    contextos: CONTEXTOS_DA_OPERACAO,
    fechamento:
      "Do primeiro pedido ao fechamento da conta, as informações seguem conectadas. Isso facilita o controle do atendimento, agiliza o caixa e transforma a rotina do estabelecimento em dados úteis para uma gestão empresarial e financeira mais eficiente.",
  },
);

const GRUPOS_DE_RECURSOS = [
  moldeCartao("layoutDashboard", "PDV, mesas e comandas", "Venda no balcão ou salão, transfira mesas, separe itens e acompanhe contas abertas."),
  moldeCartao("utensils", "Cozinha, bar e impressão", "Organize filas por setor, status de preparo e impressão automática de produção."),
  moldeCartao("scanLine", "Cardápio QR e autoatendimento", "Ofereça cardápio digital para o cliente e atendimento em tablets e smartphones."),
  moldeCartao("boxes", "Produtos e estoque", "Cadastre produtos, adicionais e categorias, com baixa de estoque vinculada às vendas."),
  moldeCartao("heartHandshake", "CRM e fidelidade", "Conheça a recorrência dos clientes e trabalhe pontos, recompensas, promoções e cupons."),
  moldeCartao(
    "barChart3",
    "Relatórios gerenciais",
    "Relatórios de todos os processos: vendas e margem, mesas e comandas, estoque, clientes, permanência, satisfação, financeiro, fidelidade, notas fiscais e auditoria.",
  ),
  moldeCartao(
    "receiptText",
    "Módulo de NFC-e e NF-e",
    "Ativado conforme a configuração fiscal da empresa: emissão a partir da venda, cancelamento, XMLs e cadastros tributários no mesmo sistema.",
  ),
  moldeCartao("wallet", "Financeiro e caixa", "Fechamento de caixa, sangrias e suprimentos, lançamentos, contas a pagar e contas a receber."),
  acrescentar(
    moldeCartao(
      "bot",
      "Copiloto de gestão",
      "Pergunte sobre vendas, produtos e estoque da loja e receba a resposta a partir dos dados do sistema.",
    ),
    { selo: "A partir do plano Profissional" },
  ),
  moldeCartao("shieldCheck", "Usuários e permissões", "Defina acessos por função e mantenha cada equipe focada no que precisa executar."),
];

export const RECURSOS_PRODUTO = acrescentar(
  moldeCabecalho(
    "Mais que um sistema de pedidos",
    "Recursos para operar hoje",
    "e crescer amanhã.",
    "Uma plataforma modular para centralizar atendimento, produção, gestão e relacionamento com o cliente.",
  ),
  { grupos: GRUPOS_DE_RECURSOS },
);

const ETAPAS_DA_NOTA = [
  moldeCartao("shoppingCart", "Venda finalizada", "O pagamento é registrado no PDV: mesa, comanda, balcão ou delivery."),
  moldeCartao("receipt", "Nota a partir da venda", "NFC-e ou NF-e, depois da ativação fiscal da empresa."),
  moldeCartao("fileCheck", "DANFE e XML prontos", "Com a nota autorizada, imprima o documento e baixe o XML."),
];

const RECURSOS_DA_NOTA = [
  "Emissão a partir da venda, após a ativação",
  "Contingência da NFC-e",
  "Cancelamento de NFC-e e NF-e",
  "XMLs guardados e prontos para baixar",
  "Consulta da nota na SEFAZ",
  "Venda Balcão para emitir a nota depois",
  "Cadastros tributários: NCM, CFOP, ICMS, PIS e COFINS",
  "Tributos aproximados (IBPT) na nota",
];

// Descreve o que o módulo fiscal faz no código; a emissão depende da ativação fiscal de cada empresa.
export const FISCAL = acrescentar(
  moldeCabecalho(
    "Nota fiscal sem retrabalho",
    "Módulo de NFC-e e NF-e",
    "ligado ao seu PDV.",
    "Depois da configuração fiscal da sua empresa, a nota pode sair direto da venda no PDV, sem digitar tudo de novo em outro sistema. Fale com um consultor sobre a ativação.",
  ),
  {
    etapas: ETAPAS_DA_NOTA,
    recursos: RECURSOS_DA_NOTA,
    observacao:
      "A emissão é ativada por empresa, depois da configuração fiscal (certificado digital, dados do emitente e testes em homologação). Nesta fase, a NF-e é voltada a estabelecimentos de São Paulo.",
  },
);

const PONTOS_DO_ATENDENTE_IA = /** @type {string[]} */ ([
  `Pedido montado a partir do cardápio da loja`,
  `Preço, horário e opções conferidos pelo sistema`,
  `Avisos do andamento do pedido para o cliente`,
  "Funciona com o número de WhatsApp da própria loja",
]);

const ITENS_EM_BREVE = [
  moldeCartao("bike", "Integração com iFood", "Os pedidos do iFood integrados à operação do Pedido Prime."),
  acrescentar(
    moldeCartao(
      "messageCircle",
      "Atendente com IA no WhatsApp",
      "O cliente faz o pedido conversando com a IA no WhatsApp do estabelecimento. Ela tira dúvidas sobre o cardápio, monta o pedido e o envia para a operação. Atendimento mais rápido, sem fila no telefone.",
    ),
    { pontos: PONTOS_DO_ATENDENTE_IA },
  ),
];

// Anúncio de recursos futuros, pedido pelo responsável em 29 e 30/11/2026 e
// limitado ao iFood por ele em 03/12/2026. O WhatsApp com IA segue em
// desenvolvimento (worktree pp-whatsapp-evolution, migration 239); o texto
// descreve só o que está sendo construído: a IA monta o pedido a partir do
// cardápio, o sistema confere preço, horário e opções, o cliente recebe
// avisos do andamento e cada loja usa o próprio número.
export const EM_BREVE = { selo: "Em breve", itens: ITENS_EM_BREVE };

// A chave de cada resumo é o título do item correspondente em EM_BREVE.itens.
const RESUMOS_DO_POPUP = {
  "Integração com iFood":
    "Os pedidos do iFood entram direto na operação do Pedido Prime.",
  "Atendente com IA no WhatsApp":
    "O cliente conversa com a IA no WhatsApp da loja, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação.",
};

// Pop-up de novidades (pedido do responsável em 30/11 e 01/12/2026): abre 2 s
// após o carregamento da página inicial (URL "/"), uma vez por carregamento
// ou atualização. Em outros endereços que também exibem a landing (por
// exemplo, um link digitado errado) ele não abre.
const { badge: seloDoPopup, titulo: tituloDoPopup, tituloAccent: destaqueDoPopup, desc: descDoPopup } = moldeCabecalho(
  "Em breve no Pedido Prime",
  "Novidades chegando",
  "para o seu restaurante.",
  "Estamos preparando duas novidades para deixar o atendimento ainda mais rápido.",
);
const BOTOES_DO_POPUP = { cta: "Quero saber mais", fechar: "Agora não" };

const TEXTOS_DO_POPUP = {
  atrasoMs: 2_000,
  selo: seloDoPopup,
  titulo: tituloDoPopup,
  tituloAccent: destaqueDoPopup,
  desc: descDoPopup,
  resumos: RESUMOS_DO_POPUP,
  ...BOTOES_DO_POPUP,
};

export const POPUP_NOVIDADES = TEXTOS_DO_POPUP;

const ITENS_POR_PERFIL = [
  moldeCartao("userRound", "Cliente", "Consulta o cardápio, escolhe produtos e envia o pedido com menos atrito."),
  moldeCartao("tablet", "Atendimento", "Registra pedidos por mesa, comanda ou balcão usando o dispositivo mais conveniente."),
  moldeCartao("chefHat", "Produção", "Recebe cada item no setor correto e acompanha prioridades e status de preparo."),
  moldeCartao("badgeDollarSign", "Caixa", "Confere contas, divide pagamentos e conclui vendas com informações centralizadas."),
  moldeCartao("chartNoAxesCombined", "Gestão", "Acompanha vendas, estoque, clientes e desempenho para decidir com mais clareza."),
];

export const EXPERIENCIA_POR_PERFIL = acrescentar(
  moldeCabecalho(
    "Uma plataforma para toda a equipe",
    "Cada pessoa vê o que precisa.",
    "A operação inteira trabalha conectada.",
    "O Pedido Prime organiza responsabilidades e informações por perfil, sem perder a visão integrada do negócio.",
  ),
  { itens: ITENS_POR_PERFIL },
);
