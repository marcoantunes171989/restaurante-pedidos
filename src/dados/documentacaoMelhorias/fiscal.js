// Melhorias do módulo Fiscal. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_FISCAL = [
  {
    id: "monitor-sefaz",
    titulo: "Monitor SEFAZ: situação da emissão de nota em tempo real",
    data: "2026-12-15",
    status: "homologacao",
    pedido: "Saber se a SEFAZ está no ar antes de a nota falhar no caixa, e ser avisado pelo WhatsApp quando a SEFAZ do estado da loja cair.",
    implementado: [
      "Nova tela Fiscal › Monitor SEFAZ: NFC-e, NF-e e CT-e nas 27 UFs, com situação (operando, instável, indisponível ou sem dados), contingência e orientação por estado. A UF da loja fica em destaque.",
      "Atualiza sozinho a cada 1 minuto com a tela aberta; dado com mais de 15 minutos aparece como \"sem dados\".",
      "Gráfico das últimas 24 horas (linha por minuto ou barras por hora) para cada tipo de nota, com indicador \"Ao vivo\".",
      "Aviso por WhatsApp (até 5 celulares): avisa quando a SEFAZ da UF da loja cai há 2 minutos e quando volta estável há 3. No máximo 12 avisos por dia. Sai pelo WhatsApp da própria loja e vem desligado por padrão.",
      "Em homologação (Burger Station): 27 UFs operando na NFC-e, aviso testado de ponta a ponta. Produção ainda depende de migrations, função do WhatsApp e escolha do certificado A1 pela tela \"Atualizar Produção\".",
    ],
    prints: [],
    fonte: "docs/dev/monitor-sefaz.md",
  },
];
