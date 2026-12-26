import { X } from "lucide-react";
import PdvPassos from "./PdvPassos.jsx";
import PdvReceberPagamento from "./PdvReceberPagamento";
import PdvPassoFechar from "./PdvPassoFechar.jsx";

/**
 * Recebimento (passo 1) e fechamento da venda (passo 2), em tela cheia por cima da conta:
 * a lista de produtos continua intacta por baixo.
 */
export default function PdvTelaRecebimento({ passo, onPasso, podeFechar, concluindo, onConcluir, receber, fechar }) {
  return (
    <div className="fixed inset-0 z-[116] flex flex-col bg-[var(--pp-surface)]" role="dialog" aria-modal="true" aria-label={passo === 2 ? "Fechar venda" : "Pagamento"}>
      {passo !== 1 && (
        <div className="flex shrink-0 items-center gap-2 border-b border-[var(--pp-border)] p-2">
          <button type="button" onClick={() => onPasso(0)} aria-label="Voltar aos produtos" data-testid="fechamento-voltar"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
            <X size={16} aria-hidden="true" />
          </button>
          <PdvPassos onPasso={onPasso} passo={passo} maxPasso={podeFechar ? 2 : 1} desabilitado={false} />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {passo === 1 ? <PdvReceberPagamento {...receber} /> : null}
        {passo === 2 && <PdvPassoFechar {...fechar} />}
      </div>
      {passo === 2 && (
        <div className="shrink-0 border-t border-[var(--pp-border)] p-3">
          <button type="button" data-testid="btn-concluir-venda" onClick={onConcluir} disabled={concluindo}
            className="btn-laranja flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl text-[14px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50">
            Concluir venda
          </button>
        </div>
      )}
    </div>
  );
}
