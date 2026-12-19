import { Bell, ClipboardList, CreditCard } from "lucide-react";

export const TEMPO_DO_AVISO_MS = 9000;
export const ERRO_AO_CARREGAR = "Não foi possível carregar as notificações.";

const MS_NO_MINUTO = 60000;
const MINUTOS_NA_HORA = 60;
const HORAS_NO_DIA = 24;

// Ícone + tom por tipo: azul (informativo) para novo pedido, âmbar
// (aguardando) para o caixa aguardando pagamento. Tipos ainda não mapeados
// caem no sino neutro, nunca em terracota (reservado a ações).
const VISUAL_POR_TIPO = {
  caixa_aguardando: { Icone: CreditCard, tom: "bg-[var(--pp-warning-soft)] text-[var(--pp-warning-text)]" },
  novo_pedido: { Icone: ClipboardList, tom: "bg-[var(--pp-info-soft)] text-[var(--pp-info)]" },
};
const VISUAL_NEUTRO = { Icone: Bell, tom: "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]" };
export const visualDoTipo = (tipo) => VISUAL_POR_TIPO[tipo] || VISUAL_NEUTRO;

export const ESTILO_FUNDO_MOBILE = { background: "rgba(33, 24, 20, 0.32)" };
export const CLASSES = {
  fundoMobile: "fixed inset-0 z-[95] backdrop-blur-[2px]",
  painelDesktop: "fixed rounded-[20px]",
  painelMobile: "fixed inset-x-0 bottom-0 max-h-[80dvh] w-full rounded-t-[22px]",
  botaoBase:
    "relative grid shrink-0 place-items-center transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]",
  botaoEscuro: "h-10 w-10 rounded-lg text-white/80 hover:bg-white/10 hover:text-white",
  botaoClaro: "h-11 w-11 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]",
  botaoFechar: "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]",
};

/** "agora", "há 5 min", "há 2h 05min" ou a data, conforme a idade. */
export function descreverIdade(iso) {
  const minutos = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / MS_NO_MINUTO));
  if (minutos < 1) return "agora";
  if (minutos < MINUTOS_NA_HORA) return `há ${minutos} min`;
  const horas = Math.floor(minutos / MINUTOS_NA_HORA);
  if (horas >= HORAS_NO_DIA) return new Date(iso).toLocaleDateString("pt-BR");
  const sobra = minutos % MINUTOS_NA_HORA;
  return `há ${horas}h${sobra ? ` ${String(sobra).padStart(2, "0")}min` : ""}`;
}
