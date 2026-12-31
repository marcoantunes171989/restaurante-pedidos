import { useId } from "react";
import { CAMPO_LABEL_CLS } from "../Prime";

const SIM_NAO = [{ valor: true, rotulo: "Sim" }, { valor: false, rotulo: "Não" }];

/** Escolha de uma opção, compacta, lado a lado. opcoes: [{ valor, rotulo, teste }]. `valor` null = nada marcado. */
export function EscolhaUnica({ rotulo, opcoes = SIM_NAO, valor, onChange, disabled = false, testid }) {
  const nome = useId();
  return (
    <div role="radiogroup" aria-label={rotulo} data-testid={testid} className={`flex w-full max-w-full flex-wrap gap-1 rounded-xl border border-[var(--pp-border)] bg-white p-1 sm:w-fit ${disabled ? "opacity-60" : ""}`}>
      {opcoes.map((o) => (
        <label key={o.rotulo} className={`relative flex min-h-11 min-w-[4.5rem] flex-1 basis-auto items-center justify-center whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#012E46] sm:min-h-9 ${disabled ? "cursor-not-allowed" : "cursor-pointer"} ${valor === o.valor ? "bg-[#012E46] text-white" : "text-[var(--pp-text)] hover:bg-[rgba(1,46,70,0.06)]"}`}>
          <input type="radio" name={nome} checked={valor === o.valor} disabled={disabled} onChange={() => onChange(o.valor)} className="sr-only" data-testid={o.teste} />
          {o.rotulo}
        </label>
      ))}
    </div>
  );
}

// Campo de configuração Sim/Não: padrão único das telas de parâmetros (no lugar de checkbox/chave).
// `valor` é booleano; `null` = ainda não escolhido (nenhum marcado).
export default function CampoSimNao({ rotulo, valor, onChange, disabled = false, ajuda = null, testid = null, className = "" }) {
  return (
    <div className={className}>
      <span className={CAMPO_LABEL_CLS}>{rotulo}</span>
      {ajuda && <p className="mb-1.5 text-[13px] text-[var(--pp-text-muted)]">{ajuda}</p>}
      <EscolhaUnica rotulo={rotulo} valor={valor === null ? null : !!valor} onChange={onChange} disabled={disabled} testid={testid ?? undefined}
        opcoes={SIM_NAO.map((o) => ({ ...o, teste: testid ? `${testid}-${o.valor ? "sim" : "nao"}` : undefined }))} />
    </div>
  );
}
