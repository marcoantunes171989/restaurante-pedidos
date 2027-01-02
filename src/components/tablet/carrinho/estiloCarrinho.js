// Textos e classes compartilhados pelas partes do carrinho do tablet.

// Etapas de preparo do pedido: o cliente acompanha o avanço sem sair da tela.
export const FASES_DO_PREPARO = ["Recebido", "Em preparo", "Pronto", "Entregue"];

export const CLASSE_FAIXA_POR_TOM = {
  info: "border-[var(--client-info-border)] bg-[var(--client-info-soft)] text-[var(--client-info)]",
  warning: "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)]",
  success: "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success-text)]",
};

// Botão principal (enviar/escanear).
export const CLASSE_ACAO_PRINCIPAL =
  "flex h-14 w-full items-center justify-center gap-2 rounded-xl btn-petroleo text-base font-semibold text-white transition active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[var(--client-disabled-background)] disabled:text-[var(--client-disabled-text)]";
export const CLASSE_ROTULO_DE_CAMPO = "mb-1 block text-[13px] font-medium text-[var(--client-text-primary)]";

// Nome da mesa exibido no cabeçalho do carrinho.
export function rotuloDaMesa({ mesaSelecionada, dadosCompletos, tableNumber }) {
  if (!mesaSelecionada) {
    return dadosCompletos ? `Mesa ${String(tableNumber).padStart(2, "0")}` : "Mesa não definida";
  }
  const numero = String(mesaSelecionada.numero).padStart(2, "0");
  return `Mesa Nº ${numero}${mesaSelecionada.nome ? ` — ${mesaSelecionada.nome}` : ""}`;
}
