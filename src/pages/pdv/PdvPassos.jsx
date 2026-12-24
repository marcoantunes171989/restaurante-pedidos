// Indicador de etapas da conta no painel do caixa.
import { Check } from "lucide-react";

const ETAPAS = ["Produtos", "Pagamento", "Fechar"];

const CLASSE_BOTAO = "flex min-h-10 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 min-[480px]:flex-row min-[480px]:gap-2 text-[12px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60";
const CLASSE_BOLA = "grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold";

function aparenciaDaEtapa(atual, concluida) {
  if (atual) return { botao: "bg-[#012E46] text-white", bola: "pp-badge-laranja-branco bg-[#F38525] text-white" };
  return {
    botao: "bg-[var(--pp-bg)] text-[var(--pp-text-body)]",
    bola: concluida ? "bg-[#1F7A3D] text-white" : "bg-[var(--pp-border)] text-[var(--pp-text)]",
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
        {concluida ? <Check size={12} aria-hidden="true" /> : id + 1}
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
    <nav aria-label="Passos da conta" className="flex min-w-0 max-w-[560px] flex-1 gap-1.5" data-testid="passos-pdv">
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
