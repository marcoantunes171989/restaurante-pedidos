// Bibliotecas, hooks e componentes compartilhados
import {
  IconCheck,
  IconImpressora,
} from "../../components/PrimeIcons";
import AvisoNotaFiscal from "../../components/fiscal/AvisoNotaFiscal";

// Módulos do PDV
import { BotaoGuardado, Tecla, Troco } from "../../components/caixa/ui.jsx";
import { FOCO } from "../../components/caixa/estilos.js";
import { formatCurrency } from "./pdvHelpers";

const BOTAO_PRINCIPAL = `btn-imprimir flex min-h-12 w-full flex-wrap items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold ${FOCO}`;
const BOTAO_SECUNDARIO = `flex min-h-11 w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text-body)] hover:bg-[#F7F9FA] ${FOCO}`;

/** Quem pagou: só quando algum pagamento tem nome ou parte; venda simples fica como antes. */
function LinhaDePagamento({ pagamento }) {
  const descricao = [pagamento.pagador, pagamento.forma].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start justify-between gap-3 text-xs">
      <span className="min-w-0 break-words font-semibold text-[var(--pp-text-body)]">{descricao}</span>
      <span className="shrink-0 font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(pagamento.valor)}</span>
    </li>
  );
}

function QuemPagou({ pagamentos }) {
  return (
    <ul data-testid="sucesso-pagamentos" className="mt-3 space-y-1 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-2 text-left">
      {pagamentos.map((pagamento, posicao) => <LinhaDePagamento key={posicao} pagamento={pagamento} />)}
    </ul>
  );
}

/** Botão secundário com a tecla de atalho ao lado do texto. */
function BotaoSecundario({ onClick, tecla, children }) {
  return (
    <BotaoGuardado onClick={onClick} className={BOTAO_SECUNDARIO}>
      {children}
      <Tecla className="ml-1 hidden sm:inline">{tecla}</Tecla>
    </BotaoGuardado>
  );
}

/**
 * Janela "Pagamento concluído": total, troco, cupom, pontos, quem pagou, a nota fiscal e as impressões.
 * As impressões ficam no rodapé, sempre à vista; só o miolo rola.
 * `aoImprimir(modelo)` recebe "entrega", "completo" ou "simplificado".
 * Parâmetro do caixa (migration 362): sem `impressaoDireta` a janela pergunta "Deseja imprimir o comprovante?" (Sim abre a
 * prévia, Não volta ao PDV); com `impressaoDireta` o comprovante já saiu sozinho e os botões servem para reimprimir.
 */
export default function PdvVendaConcluida({ venda, notaJaNaJanela, aoImprimirNota, aoImprimir, aoVoltar, impressaoDireta = false }) {
  const { externo, notaFiscal, pagamentosCupom } = venda;
  const mostraAvisoDaNota = notaFiscal && notaFiscal.estado !== "fora" && !notaJaNaJanela;
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-[#012E46]/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="status" className="flex max-h-[100dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white text-center shadow-2xl sm:max-h-[94dvh] sm:rounded-2xl">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-4 sm:px-5">
          <div className="flex items-center justify-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--pp-success)] text-white">
              <IconCheck width={22} height={22} />
            </span>
            <div className="min-w-0 text-left">
              <h2 className="pp-cabe text-xl font-semibold text-[#012E46]">Pagamento concluído</h2>
              <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{[venda.mesa, venda.referencia].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <p className="mt-3 rounded-xl bg-[#EEF4F7] py-2 text-3xl font-semibold tabular-nums text-[#012E46]">{formatCurrency(venda.total)}</p>
          {venda.troco > 0 && <Troco valor={formatCurrency(venda.troco)} className="mt-2 text-left" data-testid="sucesso-troco" />}
          {venda.desconto > 0 && (
            <p className="mt-2 text-xs font-semibold text-[#1F7A3D]">Cupom {venda.cupom} · −{formatCurrency(venda.desconto)}</p>
          )}
          {venda.pontosGanhos > 0 && (
            <p className="mt-1 text-xs font-semibold text-[#1F7A3D]">Cliente ganhou {venda.pontosGanhos} pontos</p>
          )}
          {pagamentosCupom?.some((p) => p.pagador) && <QuemPagou pagamentos={pagamentosCupom} />}
          {mostraAvisoDaNota && <AvisoNotaFiscal nota={notaFiscal} onImprimir={aoImprimirNota} />}
        </div>
        <div className="shrink-0 space-y-2 border-t border-[#E5E7EB] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-5">
          {impressaoDireta
            ? <p className="text-xs text-[var(--pp-text-muted)]">Comprovante enviado para impressão.</p>
            : <p className="text-sm font-semibold text-[var(--pp-text)]">Deseja imprimir o comprovante?</p>}
          <BotaoGuardado onClick={() => aoImprimir(externo ? "entrega" : "completo")} className={BOTAO_PRINCIPAL}>
            <IconImpressora width={16} height={16} />
            {impressaoDireta ? "Reimprimir" : "Sim, imprimir"} {externo ? "retirada / entrega" : "comprovante completo"}
            <Tecla clara className="ml-1 hidden sm:inline">P</Tecla>
          </BotaoGuardado>
          {!externo && (
            <BotaoSecundario onClick={() => aoImprimir("simplificado")} tecla="C">
              <IconImpressora width={16} height={16} /> Cupom simplificado do cliente
            </BotaoSecundario>
          )}
          <BotaoGuardado data-testid="sucesso-voltar" onClick={aoVoltar} className={BOTAO_SECUNDARIO}>
            {impressaoDireta ? "Voltar ao PDV" : "Não, voltar ao PDV"} <Tecla className="hidden sm:inline">Esc</Tecla>
          </BotaoGuardado>
        </div>
      </div>
    </div>
  );
}
