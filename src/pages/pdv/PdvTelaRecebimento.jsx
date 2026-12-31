import { ArrowLeft } from "lucide-react";
import { BarraDeTela, BotaoGuardado, RodapeDeAcao, Tecla } from "../../components/caixa/ui.jsx";
import { botao, BOTAO_BARRA } from "../../components/caixa/estilos.js";
import PdvPassos from "./PdvPassos.jsx";
import PdvReceberPagamento from "./PdvReceberPagamento";
import PdvPassoFechar from "./PdvPassoFechar.jsx";

/**
 * Recebimento (passo 1) e fechamento da venda (passo 2), em tela cheia por cima da conta:
 * a lista de produtos continua intacta por baixo.
 */
export default function PdvTelaRecebimento({ passo, onPasso, podeFechar, concluindo, onConcluir, teclaConcluir = "F9", receber, fechar }) {
  return (
    <div className="fixed inset-0 z-[116] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={passo === 2 ? "Fechar venda" : "Pagamento"}>
      {passo !== 1 && (
        <>
          <BarraDeTela titulo={`Fechar venda${fechar?.conta?.mesa ? ` · ${fechar.conta.mesa}` : ""}`}>
            <button type="button" onClick={() => onPasso(0)} aria-label="Voltar aos produtos" data-testid="fechamento-voltar" className={BOTAO_BARRA}>
              <ArrowLeft size={15} aria-hidden="true" /> Produtos
            </button>
          </BarraDeTela>
          <div className="flex shrink-0 justify-center border-b border-[var(--pp-border)] px-3 py-2">
            <PdvPassos onPasso={onPasso} passo={passo} maxPasso={podeFechar ? 2 : 1} desabilitado={false} />
          </div>
        </>
      )}
      <div className="min-h-0 flex-1 overflow-hidden">
        {passo === 1 ? <PdvReceberPagamento {...receber} teclaConcluir={teclaConcluir} /> : null}
        {passo === 2 && <PdvPassoFechar {...fechar} />}
      </div>
      {passo === 2 && (
        <RodapeDeAcao>
          <div className="mx-auto max-w-[560px]">
            <BotaoGuardado data-testid="btn-concluir-venda" onClick={onConcluir} disabled={concluindo}
              className={botao("primario", "grande", "w-full")}>
              Concluir venda <Tecla clara className="hidden sm:inline">{teclaConcluir}</Tecla>
            </BotaoGuardado>
          </div>
        </RodapeDeAcao>
      )}
    </div>
  );
}
