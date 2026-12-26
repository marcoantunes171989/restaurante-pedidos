// Bibliotecas, hooks e componentes compartilhados
import {
  IconCheck,
  IconImpressora,
} from "../../components/PrimeIcons";
import AvisoNotaFiscal from "../../components/fiscal/AvisoNotaFiscal";

// Módulos do PDV
import { FOCO } from "../../components/caixa/estilos.js";
import { formatCurrency } from "./pdvHelpers";

const BOTAO_PRINCIPAL = `btn-imprimir flex min-h-12 w-full flex-wrap items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold ${FOCO}`;
const BOTAO_SECUNDARIO = `flex min-h-11 w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)] hover:bg-[#F7F9FA] ${FOCO}`;
const TECLA_SECUNDARIA = "border border-[#E5E7EB] bg-[#F7F9FA] px-1.5 text-[10px]";

/** Quem pagou: só quando algum pagamento tem nome ou parte; venda simples fica como antes. */
function LinhaDePagamento({ pagamento }) {
  const descricao = [pagamento.pagador, pagamento.forma].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start justify-between gap-3 text-[12px]">
      <span className="min-w-0 break-words font-semibold text-[var(--pp-text-body)]">{descricao}</span>
      <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(pagamento.valor)}</span>
    </li>
  );
}

function QuemPagou({ pagamentos }) {
  return (
    <ul data-testid="sucesso-pagamentos" className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-2 text-left">
      {pagamentos.map((pagamento, posicao) => <LinhaDePagamento key={posicao} pagamento={pagamento} />)}
    </ul>
  );
}

/** Quadro com o ícone de sucesso no topo da janela. */
function SeloDeSucesso() {
  return (
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--pp-success)] text-white">
      <IconCheck width={26} height={26} />
    </span>
  );
}

/** Botão secundário com a tecla de atalho ao lado do texto. */
function BotaoSecundario({ onClick, tecla, children }) {
  return (
    <button type="button" onClick={onClick} className={BOTAO_SECUNDARIO}>
      {children}
      <kbd className={`ml-1 rounded ${TECLA_SECUNDARIA}`}>{tecla}</kbd>
    </button>
  );
}

/**
 * Janela "Pagamento concluído": total, cupom, pontos, quem pagou, a nota fiscal e as impressões.
 * `aoImprimir(modelo)` recebe "entrega", "completo" ou "simplificado".
 * Parâmetro do caixa (migration 362): sem `impressaoDireta` a janela pergunta "Deseja imprimir o comprovante?" (Sim abre a
 * prévia, Não volta ao PDV); com `impressaoDireta` o comprovante já saiu sozinho e os botões servem para reimprimir.
 */
export default function PdvVendaConcluida({ venda, notaJaNaJanela, aoImprimirNota, aoImprimir, aoVoltar, impressaoDireta = false }) {
  const { externo, notaFiscal, pagamentosCupom } = venda;
  const mostraAvisoDaNota = notaFiscal && notaFiscal.estado !== "fora" && !notaJaNaJanela;
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-[#012E46]/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="status" className="max-h-[100dvh] w-full max-w-sm overflow-y-auto rounded-t-2xl bg-white p-5 text-center shadow-2xl sm:max-h-[92dvh] sm:rounded-2xl">
        <SeloDeSucesso />
        <h2 className="mt-2 text-xl font-semibold text-[#012E46]">Pagamento concluído</h2>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{venda.mesa}</p>
        <p className="mt-2 rounded-xl bg-[#EEF4F7] py-2 text-2xl font-semibold tabular-nums text-[#012E46]">{formatCurrency(venda.total)}</p>
        {venda.desconto > 0 && (
          <p className="text-xs font-semibold text-[#1F7A3D]">Cupom {venda.cupom} · −{formatCurrency(venda.desconto)}</p>
        )}
        {venda.pontosGanhos > 0 && (
          <p className="text-xs font-semibold text-[#1F7A3D]">Cliente ganhou {venda.pontosGanhos} pontos</p>
        )}
        {pagamentosCupom?.some((p) => p.pagador) && <QuemPagou pagamentos={pagamentosCupom} />}
        {mostraAvisoDaNota && <AvisoNotaFiscal nota={notaFiscal} onImprimir={aoImprimirNota} />}
        {impressaoDireta
          ? <p className="mt-4 text-xs text-[var(--pp-text-muted)]">Comprovante enviado para impressão.</p>
          : <p className="mt-4 text-sm font-semibold text-[var(--pp-text)]">Deseja imprimir o comprovante?</p>}
        <div className="mt-3 space-y-2">
          <button
            type="button"
            onClick={() => aoImprimir(externo ? "entrega" : "completo")}
            className={BOTAO_PRINCIPAL}
          >
            <IconImpressora width={16} height={16} />
            {impressaoDireta ? "Reimprimir" : "Sim, imprimir"} {externo ? "retirada / entrega" : "comprovante completo"}
            <kbd className="ml-1 rounded border border-white/40 bg-white/15 px-1.5 text-[10px]">P</kbd>
          </button>
          {!externo && (
            <BotaoSecundario onClick={() => aoImprimir("simplificado")} tecla="C">
              <IconImpressora width={16} height={16} /> Cupom simplificado do cliente
            </BotaoSecundario>
          )}
          <button type="button" onClick={aoVoltar} className={BOTAO_SECUNDARIO}>
            {impressaoDireta ? "Voltar ao PDV" : "Não, voltar ao PDV"} <kbd className={`rounded ${TECLA_SECUNDARIA}`}>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
