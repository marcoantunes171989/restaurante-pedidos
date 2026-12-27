import { Check, TriangleAlert } from "lucide-react";
// Peças comuns das telas de CRM do WhatsApp (ativo, passivo e captação), no padrão do painel:
// botões = PrimeButton, filtros/abas = FilterChip (components/Prime.jsx); aqui fica só o que é próprio do CRM.
// Escala de fontes: 13px (botão e descrição), 12px (apoio), 11px (rótulo e selo); número de indicador 20px.

export const CRM_CAMPO = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]";
export const CRM_TEXTAREA = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm leading-5 text-[var(--pp-text)] outline-none focus:border-[#012E46]";
export const CRM_ROTULO = "text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";

const TONS = {
  neutro: "border-[var(--pp-border)] bg-white",
  alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)]",
  verde: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.06)]",
  critico: "border-[rgba(200,30,74,0.35)] bg-[rgba(200,30,74,0.05)]",
};

export function Indicador({ rotulo, valor, detalhe, tom = "neutro", ativo = false, onClick, naGrade = false }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button", onClick, "aria-pressed": ativo } : {})}
      className={`min-h-[44px] ${naGrade ? "pp-cartao-valor min-w-0" : "min-w-[9.5rem] shrink-0 sm:min-w-0"} rounded-xl border px-3.5 py-2.5 text-left transition ${TONS[tom]} ${onClick ? "" : ""} ${ativo ? "ring-2 ring-[#012E46]/70" : ""}`}>
      <span className="block text-xs font-semibold leading-tight text-[var(--pp-text-muted)]">{rotulo}</span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className={`${naGrade ? "pp-valor-cartao" : "text-[20px]"} font-semibold leading-none tabular-nums text-[var(--pp-text)]`}>{valor}</span>
        {detalhe && <span className="text-xs font-medium text-[var(--pp-text-muted)]">{detalhe}</span>}
      </span>
    </Tag>
  );
}

// Retorno de uma ação (salvar, enviar): { tipo: "ok" | "erro", texto }.
export function AvisoCrm({ aviso }) {
  if (!aviso) return null;
  const erro = aviso.tipo === "erro";
  return (
    <p role={erro ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs font-semibold ${erro ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>
      {erro ? <TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <Check className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{aviso.texto}
    </p>
  );
}
