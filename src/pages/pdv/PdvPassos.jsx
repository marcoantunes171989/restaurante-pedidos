// Indicador de etapas da conta no painel do caixa.
import { Check } from "lucide-react";
import { FOCO } from "../../components/caixa/estilos.js";

const ETAPAS = ["Produtos", "Pagamento", "Fechar"];

const CLASSE_BOTAO = `flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 min-[400px]:flex-row min-[400px]:gap-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`;
const CLASSE_BOLA = "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold";

function aparenciaDaEtapa(atual, concluida) {
  if (atual) return { botao: "bg-[#EEF4F7] text-[#012E46]", bola: "bg-[#012E46] text-white" };
  return {
    botao: "text-[var(--pp-text-muted)] enabled:hover:bg-[#F7F9FA]",
    bola: concluida ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]" : "bg-[#F2F4F7] text-[var(--pp-text-muted)]",
  };
}

/** Botão de uma etapa: bolinha com o número (ou o visto, se já passou) e o nome. */
function BotaoDaEtapa({ id, rotulo, atual, concluida, travada, onEscolher }) {
  const visual = aparenciaDaEtapa(atual, concluida);
  return (
    <button
      type="button"
      aria-current={atual ? "step" : undefined}
      disabled={travada && !atual}
      onClick={() => onEscolher?.(id)}
      data-passo={id}
      className={`${CLASSE_BOTAO} ${visual.botao}`}
    >
      <span className={`${CLASSE_BOLA} ${visual.bola}`}>
        {concluida ? <Check size={13} aria-hidden="true" /> : id + 1}
      </span>
      {rotulo}
    </button>
  );
}

// Faixa com as 3 etapas da conta (Produtos, Pagamento, Fechar). Mostra em qual o operador está
// e permite voltar. `maxPasso` é a etapa mais distante já liberada; Fechar só abre depois
// que o total está coberto.
export default function PdvPassos({ onPasso, passo = 0, maxPasso = 2, desabilitado = false }) {
  return (
    <nav aria-label="Passos da conta" className="flex w-full min-w-0 max-w-[560px] gap-1.5" data-testid="passos-pdv">
      {ETAPAS.map((rotulo, id) => (
        <BotaoDaEtapa
          key={id}
          id={id}
          rotulo={rotulo}
          atual={id === passo}
          concluida={id < passo}
          travada={desabilitado || id > maxPasso}
          onEscolher={onPasso}
        />
      ))}
    </nav>
  );
}
