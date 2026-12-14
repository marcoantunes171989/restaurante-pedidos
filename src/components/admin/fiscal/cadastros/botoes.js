// ════════════════════════════════════════════════════════════
//  Módulo FISCAL — cadastros normalizados e reutilizáveis (migration 081)
//  Arquitetura por chave estrangeira: Produto → NCM → Regra de ICMS.
//  Fase 1: NCM + Regras de ICMS. Fases seguintes: CFOP, PIS, COFINS, IPI, CEST.
// ════════════════════════════════════════════════════════════
// Botões da tela Cadastros Fiscais — padrão branco/petróleo do admin (skill admin-acao-petroleo), não o laranja do PrimeButton.
export const FISCAL_BTN = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";

export const FISCAL_BTN_LEVE = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-45";
