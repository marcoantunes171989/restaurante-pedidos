// Seções de apresentação (soluções, fluxo, visão, recursos, fiscal, em breve, novidades, perfis).
import { moldeCabecalho, moldeCartao, moldeEtapa } from "./moldes";

export const SOLUCOES = {
  ...moldeCabecalho("Soluções completas", "Tudo o que seu restaurante precisa,", "em um só sistema."),
  itens: [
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
  ],
};

export const FLUXO_PRODUTO = {
  ...moldeCabecalho(
    "Operação conectada",
    "Do pedido à gestão,",
    "tudo conversa.",
    "O Pedido Prime conecta cada etapa da jornada para reduzir retrabalho, dar ritmo à equipe e transformar a operação em informação útil.",
  ),
  etapas: [
    moldeEtapa("01", "qrCode", "Pedido sem atrito", "Receba pedidos pelo cardápio QR, tablet, smartphone, balcão, mesa ou comanda."),
    moldeEtapa("02", "chefHat", "Produção organizada", "Envie cada item ao setor correto e acompanhe cozinha e bar em tempo real."),
    moldeEtapa("03", "creditCard", "Caixa sob controle", "Feche contas, divida pagamentos e registre vendas, sangrias e suprimentos."),
    moldeEtapa("04", "lineChart", "Decisão com dados", "Acompanhe indicadores, clientes, estoque e desempenho em uma visão gerencial."),
  ],
};

export const VISAO_OPERACAO = {
  ...moldeCabecalho(
    "Como o Pedido Prime trabalha",
    "Atendimento simples na operação.",
    "Controle robusto na gestão.",
    "A plataforma conecta os dispositivos usados no estabelecimento a um painel administrativo completo, para que cada pedido gere organização no atendimento e informação confiável para a gestão empresarial e financeira.",
  ),
  contextos: [
    {
      ...moldeCartao(
        "layoutDashboard",
        "Painel administrativo e gerencial",
        "Centralize vendas, pedidos, caixa, estoque, clientes e indicadores em um painel robusto para acompanhar resultados e tomar decisões com mais segurança.",
      ),
      destaque: "Visão clara da operação e do negócio",
    },
    {
      ...moldeCartao(
        "tablet",
        "Tablets no salão e por mesa",
        "A equipe pode registrar e acompanhar pedidos em tablets distribuídos pelo estabelecimento, reduzindo deslocamentos e acelerando o atendimento de cada mesa.",
      ),
      destaque: "Mais agilidade para a equipe",
    },
    {
      ...moldeCartao(
        "qrCode",
        "Comandas identificadas por QR Code",
        "O cliente ou atendente utiliza a comanda com QR Code para identificar pedidos vinculados à mesa, mantendo consumo, produção e acompanhamento corretamente organizados.",
      ),
      destaque: "Pedidos vinculados e rastreáveis",
    },
    {
      ...moldeCartao(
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
  ...moldeCabecalho(
    "Mais que um sistema de pedidos",
    "Recursos para operar hoje",
    "e crescer amanhã.",
    "Uma plataforma modular para centralizar atendimento, produção, gestão e relacionamento com o cliente.",
  ),
  grupos: [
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
      "NFC-e e NF-e na venda",
      "A nota é emitida automaticamente ao finalizar a venda, conforme a configuração da loja. Cancelamento, XMLs e cadastros tributários no mesmo sistema.",
    ),
    moldeCartao("wallet", "Financeiro e caixa", "Fechamento de caixa, sangrias e suprimentos, lançamentos, contas a pagar e contas a receber."),
    {
      ...moldeCartao(
        "bot",
        "Copiloto de gestão",
        "Pergunte sobre vendas, produtos e estoque da loja e receba a resposta a partir dos dados do sistema.",
      ),
      selo: "A partir do plano Profissional",
    },
    moldeCartao("shieldCheck", "Usuários e permissões", "Defina acessos por função e mantenha cada equipe focada no que precisa executar."),
  ],
};

// Destaque fiscal, comprovado em src/pages/pdv/CashierPdv.jsx e em
// src/lib/fiscal/*.
export const FISCAL = {
  ...moldeCabecalho(
    "Nota fiscal sem retrabalho",
    "NFC-e e NF-e emitidas",
    "direto da venda.",
    "Ao finalizar a venda no PDV, o Pedido Prime emite a nota fiscal automaticamente, conforme a configuração da sua loja. Sem digitar tudo de novo em outro sistema.",
  ),
  etapas: [
    moldeCartao("shoppingCart", "Venda finalizada", "O pagamento é registrado no PDV: mesa, comanda, balcão ou delivery."),
    moldeCartao("receipt", "Nota emitida automaticamente", "NFC-e ou NF-e, de acordo com a configuração fiscal da loja."),
    moldeCartao("fileCheck", "DANFE e XML prontos", "Imprima o documento e envie o XML por e-mail ou WhatsApp."),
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
    moldeCartao("bike", "Integração com iFood", "Os pedidos do iFood integrados à operação do Pedido Prime."),
    {
      ...moldeCartao(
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
  ...moldeCabecalho(
    "Uma plataforma para toda a equipe",
    "Cada pessoa vê o que precisa.",
    "A operação inteira trabalha conectada.",
    "O Pedido Prime organiza responsabilidades e informações por perfil, sem perder a visão integrada do negócio.",
  ),
  itens: [
    moldeCartao("userRound", "Cliente", "Consulta o cardápio, escolhe produtos e envia o pedido com menos atrito."),
    moldeCartao("tablet", "Atendimento", "Registra pedidos por mesa, comanda ou balcão usando o dispositivo mais conveniente."),
    moldeCartao("chefHat", "Produção", "Recebe cada item no setor correto e acompanha prioridades e status de preparo."),
    moldeCartao("badgeDollarSign", "Caixa", "Confere contas, divide pagamentos e conclui vendas com informações centralizadas."),
    moldeCartao("chartNoAxesCombined", "Gestão", "Acompanha vendas, estoque, clientes e desempenho para decidir com mais clareza."),
  ],
};

