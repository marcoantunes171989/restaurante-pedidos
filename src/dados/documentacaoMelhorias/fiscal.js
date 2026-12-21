// Melhorias do módulo Fiscal. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_FISCAL = [
  {
    id: "cancelar-nfce-sem-pin",
    titulo: "Cancelar NFC-e pelo caixa segue o parâmetro de PIN de supervisor",
    data: "2026-12-20",
    status: "publicado",
    liberadoEm: "2026-12-20 20:30",
    versao: "3086d60a",
    pedido: "O cancelamento de NFC-e pelo caixa deve respeitar a escolha da loja: pedir o PIN do supervisor só quando a empresa exige.",
    implementado: [
      "Com \"Exigir PIN de supervisor\" desmarcado (padrão), o caixa cancela a NFC-e sem PIN e a ação fica registrada com quem estava logado. Marcado, o PIN continua obrigatório.",
      "A conferência é feita no servidor, não só na tela: o PIN vazio só é aceito quando a loja dispensa o PIN.",
      "Testado no HML em 20/12/2026: PIN falso foi recusado; com o PIN certo a NFC-e nº 84 foi cancelada na SEFAZ.",
    ],
    prints: [],
    fonte: "docs/dev/pin-supervisor-parametro.md",
  },
  {
    id: "monitor-sefaz",
    titulo: "Monitor SEFAZ: situação da emissão de nota em tempo real",
    data: "2026-12-15",
    status: "publicado",
    liberadoEm: "2026-12-15 15:23",
    versao: "ba2440d0",
    pedido: "Saber se a SEFAZ está no ar antes de a nota falhar no caixa, e ser avisado pelo WhatsApp quando a SEFAZ do estado da loja cair.",
    implementado: [
      "Nova tela Fiscal › Monitor SEFAZ: NFC-e, NF-e e CT-e nas 27 UFs, com situação (operando, instável, indisponível ou sem dados), contingência e orientação por estado. A UF da loja fica em destaque.",
      "Atualiza sozinho a cada 1 minuto com a tela aberta; dado com mais de 15 minutos aparece como \"sem dados\".",
      "Gráfico das últimas 24 horas (linha por minuto ou barras por hora) para cada tipo de nota, com indicador \"Ao vivo\".",
      "Aviso por WhatsApp (até 5 celulares): avisa quando a SEFAZ da UF da loja cai há 2 minutos e quando volta estável há 3. No máximo 12 avisos por dia. Sai pelo WhatsApp da própria loja e vem desligado por padrão.",
      "Em produção desde 15/12/2026 a tela e as consultas. O aviso por WhatsApp e o histórico com a tela fechada ainda dependem de configuração própria em produção (função do WhatsApp, rotina agendada e certificado A1); em homologação o aviso foi testado de ponta a ponta.",
    ],
    prints: [],
    fonte: "docs/dev/monitor-sefaz.md",
  },
];
