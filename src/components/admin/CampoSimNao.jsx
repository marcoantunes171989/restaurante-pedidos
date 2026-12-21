import { useId } from "react";
import { CAMPO_LABEL_CLS } from "../Prime";

// Campo de configuração Sim/Não — padrão único das telas de parâmetros (no lugar de checkbox/chave).
// Dois botões em largura total; o escolhido fica em azul petróleo. `valor` é booleano; `null` = ainda não escolhido (nenhum marcado).
export default function CampoSimNao({ rotulo, valor, onChange, disabled = false, ajuda = null, testid = null, className = "" }) {
  const nome = useId();
  const opcoes = [[true, "Sim", "sim"], [false, "Não", "nao"]];
  return (
    <div role="radiogroup" aria-label={rotulo} className={className} data-testid={testid}>
      <span className={CAMPO_LABEL_CLS}>{rotulo}</span>
      {ajuda && <p className="mb-1.5 text-[12px] text-[var(--pp-text-muted)]">{ajuda}</p>}
      <div className="flex gap-2">
        {opcoes.map(([v, texto, sufixo]) => {
          const marcado = valor !== null && !!valor === v;
          return (
            <label key={texto} className={`flex min-h-11 flex-1 items-center justify-center rounded-xl border px-4 text-sm font-semibold ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${marcado ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
              <input type="radio" name={nome} checked={marcado} disabled={disabled} onChange={() => onChange(v)} className="sr-only" data-testid={testid ? `${testid}-${sufixo}` : undefined} />
              {texto}
            </label>
          );
        })}
      </div>
    </div>
  );
}
