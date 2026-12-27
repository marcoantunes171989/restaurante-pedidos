// E9 parte 2 — alertas fiscais (painel Fiscal e PDV). Só leitura.
import { ChevronDown, CircleX, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { PrimeButton } from "../Prime.jsx";

const TOM = {
  erro: "border-[#F5C2CD] bg-[#FDECEF] text-[#C81E4A]",
  alerta: "border-[#F8D9A8] bg-[#FEF3E2] text-[#012E46]",
};

/** Lista de alertas (painel Fiscal). onIr(destino) leva à aba certa. */
export default function AlertasFiscais({ alertas = [], onIr = null }) {
  if (!alertas.length) return null;
  return (
    <div role="alert" aria-label="Alertas fiscais" className="space-y-2" data-testid="alertas-fiscais">
      {alertas.map((a) => (
        <div key={a.id} className={`flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-semibold ${TOM[a.nivel]}`}>
          {a.nivel === "erro" ? <CircleX className="h-4 w-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 flex-[1_1_12rem]">{a.texto}</span>
          {onIr && (
            <PrimeButton onClick={() => onIr(a.destino)} variante="ghost" compacto>
              {a.destino === "emissao" ? "Abrir Emissão" : "Ver notas"}
            </PrimeButton>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Aviso curto no PDV: o mais grave + quantos outros.
 * `onAbrirNotasFiscais`: quando informado, troca o texto estático "Detalhes em
 * Fiscal › Notas Emitidas" por um botão que já abre a tela certa (consulta e
 * manutenção rápida de nota rejeitada), em vez do operador ter de navegar pelo
 * menu do admin sozinho.
 */
export function AvisoFiscalPdv({ alertas = [], onAbrirNotasFiscais = null }) {
  const [aberto, setAberto] = useState(false);
  if (!alertas.length) return null;
  const a = alertas[0];
  return (
    <div role="status" className={`mx-3 mt-2 rounded-xl border px-3 py-2 text-xs font-semibold sm:mx-4 ${TOM[a.nivel]}`}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex min-h-9 w-full items-center gap-2 text-left">
        {a.nivel === "erro" ? <CircleX className="h-4 w-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />}
        <span className="min-w-0 flex-1">Nota fiscal: {a.texto}{alertas.length > 1 ? ` (+${alertas.length - 1})` : ""}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${aberto ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {aberto && (
        <div className="mt-1 pl-5">
          <ul className="list-disc space-y-0.5 font-medium">
            {alertas.map((x) => <li key={x.id}>{x.texto}</li>)}
            {!onAbrirNotasFiscais && <li>Detalhes em Fiscal › Notas Emitidas.</li>}
          </ul>
          {onAbrirNotasFiscais && (
            <PrimeButton
                            onClick={onAbrirNotasFiscais}
              variante="ghost" compacto className="mt-1.5">
              Ver e corrigir em Notas Emitidas
            </PrimeButton>
          )}
        </div>
      )}
    </div>
  );
}
