import { Check, TriangleAlert } from "lucide-react";
// Peças comuns das telas de CRM do WhatsApp (ativo, passivo e captação), no padrão do painel:
// botões = PrimeButton, filtros/abas = FilterChip (components/Prime.jsx); aqui fica só o que é próprio do CRM.
// Escala de fontes: 13px (botão e descrição), 12px (apoio), 11px (rótulo e selo); número de indicador 20px.

export const CRM_CAMPO = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]";
export const CRM_TEXTAREA = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm leading-5 text-[var(--pp-text)] outline-none focus:border-[#012E46]";
export const CRM_ROTULO = "text-[13px] font-semibold text-[#012E46]";

const PONTO_DO_TOM = { alerta: "bg-[var(--pp-laranja)]", verde: "bg-[#1F7A3D]", critico: "bg-[#C81E4A]" };

/** Número do CRM. A cor fica só no ponto ao lado do nome. */
export function Indicador({ rotulo, valor, detalhe, tom = "neutro" }) {
  return (
    <div className="pp-cartao-valor min-w-0 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-left">
      <span className="flex items-center gap-1.5 text-[13px] leading-tight text-[var(--pp-text-muted)]">
        {PONTO_DO_TOM[tom] && <span className={`h-2 w-2 shrink-0 rounded-full ${PONTO_DO_TOM[tom]}`} aria-hidden="true" />}{rotulo}
      </span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="pp-valor-cartao font-semibold leading-none tabular-nums text-[#012E46]">{valor}</span>
        {detalhe && <span className="text-[13px] text-[var(--pp-text-muted)]">{detalhe}</span>}
      </span>
    </div>
  );
}

// Retorno de uma ação (salvar, enviar): { tipo: "ok" | "erro", texto }.
export function AvisoCrm({ aviso }) {
  if (!aviso) return null;
  const erro = aviso.tipo === "erro";
  return (
    <p role={erro ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${erro ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
      {erro ? <TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{aviso.texto}
    </p>
  );
}
