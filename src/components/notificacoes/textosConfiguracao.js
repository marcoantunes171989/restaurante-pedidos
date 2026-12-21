// Textos e classes usados pela janela de configuração de notificações.

export const CLASSE_AVISO_POR_TIPO = {
  erro: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger)]",
  warn: "bg-[var(--pp-warning-soft)] text-[var(--pp-warning-text)]",
  info: "bg-[var(--pp-info-soft)] text-[var(--pp-info)]",
  ok: "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]",
};

export const ROTULO_PERMISSAO = {
  unsupported: { txt: "Não suportada neste navegador", cor: "var(--pp-danger)" },
  default: { txt: "Ainda não solicitada", cor: "var(--pp-warning-text)" },
  denied: { txt: "Bloqueada", cor: "var(--pp-danger)" },
  granted: { txt: "Concedida", cor: "var(--pp-success-text)" },
};

// Texto mostrado para cada motivo de falha devolvido por ativarNotificacoes().
const TEXTOS_DE_FALHA = {
  cancelada: "Permissão não concedida.",
  erro_assinatura: "Não foi possível concluir a assinatura agora. Tente novamente.",
  negada: "Permissão bloqueada. Reative nas configurações de notificação do navegador ou do sistema para este site e tente de novo.",
  vapid_ausente: "Notificações ainda não foram configuradas pelo administrador do sistema.",
  sem_suporte: "Este navegador/dispositivo não suporta notificações push.",
  nao_instalado: "No iPhone/iPad, instale o Pedido Prime na Tela de Início e abra pelo ícone para ativar as notificações.",
};
export const TEXTO_FALHA_ATIVACAO = TEXTOS_DE_FALHA;

export const TEXTO_RESULTADO = {
  falhaSalvarPref: "Não foi possível salvar a preferência.",
  falhaAtivar: "Não foi possível ativar agora.",
  falhaDesativar: "Não foi possível desativar agora.",
  falhaTeste: "Não foi possível enviar o teste agora.",
  ativadas: "Notificações ativadas neste aparelho.",
  desativadas: "Notificações desativadas neste aparelho.",
  removido: "Este aparelho foi removido das notificações.",
  appInstalado: "App instalado! Abra o Pedido Prime pelo ícone novo e ative as notificações por lá.",
  testeEnviado: "Teste enviado! Em instantes deve aparecer um aviso neste aparelho (veja também se o som tocou).",
  testeSemEntrega: "O servidor não conseguiu entregar a este aparelho. Desative e ative as notificações de novo, ou use “Remover este dispositivo” e refaça o passo a passo.",
};

export const LIMITE_DETALHE_ERRO = 160;

export const CLASSE_GATILHO =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] transition-colors duration-150 hover:bg-[var(--pp-bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]";
export const CLASSE_BOTAO_PRINCIPAL =
  "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl btn-laranja bg-[var(--pp-primary-hover)] text-sm font-semibold text-[#012E46] transition hover:bg-[var(--pp-primary)] disabled:opacity-40";
export const CLASSE_LINHA_STATUS = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs";

// Opções (interruptores) da lista, além do interruptor do próprio aparelho.
export const OPCOES_DE_PREFERENCIA = [
  { campo: "alertaNovoPedido", titulo: "Alertas de novos pedidos", desc: "Avisar quando um novo pedido chegar" },
  { campo: "alertaCaixa", titulo: "Alertas do Caixa", desc: "Avisar quando um pedido aguardar pagamento" },
  { campo: "som", titulo: "Som das notificações", desc: "Som no aviso do aparelho e um toque dentro do sistema quando chega pedido" },
  { campo: "alertasVisuais", titulo: "Alertas visuais dentro do sistema", desc: "Aviso na tela, contador no sino e na aba enquanto o app está aberto" },
];
