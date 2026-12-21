// Melhorias do módulo Caixa / PDV. Mais recentes primeiro não é necessário: a tela ordena por data.
// Campos: id, titulo, data (AAAA-MM-DD, quando foi feita), status (ver STATUS_MELHORIA),
// liberadoEm ("AAAA-MM-DD HH:MM", hora de São Paulo: quando entrou em produção; vazio se ainda não entrou),
// versao (commit da publicação em produção), pedido, implementado[],
// prints[{ src, legenda }] (imagens em public/docs-melhorias/…), fonte (documento técnico, opcional).
// A data e a hora de liberação vêm do registro de publicações da tela "Atualizar Produção" (app_release_runs).

export const MELHORIAS_CAIXA_PDV = [
  {
    id: "pin-supervisor-parametro",
    titulo: "PIN de supervisor opcional por empresa",
    data: "2026-12-20",
    status: "publicado",
    liberadoEm: "2026-12-20 20:30",
    versao: "3086d60a",
    pedido: "Nem toda loja quer pedir PIN de supervisor a cada ação sensível do caixa. A empresa precisa escolher se exige ou não.",
    implementado: [
      "Novo parâmetro \"Exigir PIN de supervisor\" em Configurações › Geral (cartão \"PIN de supervisor\"). Padrão desmarcado; só o administrador altera.",
      "Desmarcado: encerrar caixa, sangria, desconto ou acréscimo acima do limite, cancelar conta ou item, estorno parcial e cancelar NFC-e não pedem PIN. Quem está logado fica registrado como \"autorizado por\".",
      "Marcado: tudo isso volta a pedir o PIN do supervisor, como antes.",
      "Se o banco não responder ao parâmetro, o PDV continua exigindo o PIN (lado seguro).",
      "Textos de \"senha do supervisor\" (descontos, sangria, ajuda e atalhos) só aparecem quando a loja exige.",
      "Fita de fechamento: \"Fechado por\" no lugar de \"Supervisor\" quando não há supervisor; conferida na térmica real de 80 mm (48 colunas).",
    ],
    prints: [
      { src: "/docs-melhorias/caixa-pdv/pin-supervisor-configuracoes.jpg", legenda: "Configurações › Geral: cartão \"PIN de supervisor\" (padrão desmarcado). HML." },
      { src: "/docs-melhorias/caixa-pdv/prod-cartao-pin.jpg", legenda: "Produção, Configurações › Geral: \"PIN de supervisor\" desmarcado; o aviso diz que ainda não há supervisor com PIN cadastrado." },
      { src: "/docs-melhorias/caixa-pdv/fita-topo.jpg", legenda: "Fita de fechamento (HML, dados de teste): cabeçalho com Operador e \"Fechado por\" no lugar de Supervisor." },
    ],
    fonte: "docs/dev/pin-supervisor-parametro.md",
  },
  {
    id: "usuario-caixa-simplificado",
    titulo: "Usuário Caixa simplificado",
    data: "2026-12-20",
    status: "publicado",
    liberadoEm: "2026-12-20 18:36",
    versao: "eff7f8c1",
    pedido: "O operador de caixa deve ver só o que precisa: sem histórico de caixas fechados nem cadastro de operadores, abrindo e fechando o caixa com o próprio usuário.",
    implementado: [
      "O usuário Caixa não vê \"Caixas fechados\" nem \"Operadores de caixa\"; a gestão (administrador) continua vendo tudo.",
      "Abertura e fechamento com \"Eu mesmo (nome)\"; só a gestão cria, altera ou exclui operadores.",
      "Campos de valor do caixa digitados em reais (\"10\" vale R$ 10,00).",
      "Correção: o fechamento gravava o id do usuário onde o banco espera o operador do caixa e era recusado; agora grava o operador correto.",
    ],
    prints: [
      { src: "/docs-melhorias/caixa-pdv/abertura-eu-mesmo.jpg", legenda: "Abertura do caixa com \"Eu mesmo (nome)\". Visão da gestão: o usuário Caixa não vê \"Operadores de caixa\" nem \"Caixas fechados\"." },
    ],
    fonte: "docs/dev/pin-supervisor-parametro.md",
  },
  {
    id: "sair-da-conta-da-mesa",
    titulo: "\"Sair\" da conta da mesa sem reabrir outra conta",
    data: "2026-12-20",
    status: "publicado",
    liberadoEm: "2026-12-20 18:36",
    versao: "eff7f8c1",
    pedido: "Ao sair de uma conta de mesa no PDV, voltar ao mapa de mesas e não cair de novo na conta mais antiga.",
    implementado: [
      "\"Sair\" volta direto ao mapa de mesas, sem reabrir a conta mais antiga aberta.",
    ],
    prints: [],
    fonte: "docs/dev/pin-supervisor-parametro.md",
  },
  {
    id: "fechamento-so-dinheiro-obrigatorio",
    titulo: "Fechamento de caixa: só o Dinheiro é obrigatório",
    data: "2026-12-20",
    status: "publicado",
    liberadoEm: "2026-12-20 18:36",
    versao: "eff7f8c1",
    pedido: "No fechamento (F12) o operador não deve ser obrigado a conferir todas as formas de pagamento.",
    implementado: [
      "Só o Dinheiro precisa ser informado; as demais finalizadoras são opcionais.",
      "As não informadas saem como \"não inf.\" na fita, fora do total e da quebra de caixa.",
    ],
    prints: [
      { src: "/docs-melhorias/caixa-pdv/fechamento-so-fundo.jpg", legenda: "Fechamento (F12), HML com dados de teste: o botão \"Só o fundo\" preencheu 150,00; só o Dinheiro é obrigatório e as demais finalizadoras aparecem como opcionais." },
      { src: "/docs-melhorias/caixa-pdv/fita-finalizadoras.jpg", legenda: "Fita (HML, dados de teste): conferência por finalizadora, com Dinheiro R$ 150,00 e as demais como \"não inf.\"." },
      { src: "/docs-melhorias/caixa-pdv/fita-fim.jpg", legenda: "Fita (HML, dados de teste): quebra de caixa R$ 0,00, tesouraria e assinatura." },
    ],
    fonte: "docs/dev/pin-supervisor-parametro.md",
  },
];
