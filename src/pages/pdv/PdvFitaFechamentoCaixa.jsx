import { Printer } from "lucide-react";
import { Janela } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";
import { montarHtmlRelatorioFechamento } from "./pdvCuponsTermicos";

/**
 * Prévia do Relatório de Fechamento de Caixa (F12) antes de imprimir — mesmo padrão do
 * PdvPreContaModal (04/12/2026): mostra o HTML de verdade (o mesmo que vai pra impressora)
 * dentro de um <iframe>, só dispara a impressão quando o operador confirma. A diferença de
 * valores (informado × esperado) só aparece aqui, nunca na tela de conferência cega — é por
 * isso que esta prévia só existe DEPOIS de encerrar o caixa (ver CashierPdv.jsx).
 */
export default function PdvFitaFechamentoCaixa({ relatorio, meta, onFechar, onImprimir }) {
  if (!relatorio) return null;
  const htmlCompleto = montarHtmlRelatorioFechamento(relatorio, meta);
  return (
    <Janela titulo="Fechamento de caixa" ariaLabel="Relatório de Fechamento de Caixa" subtitulo="Caixa fechado. Confira a fita antes de imprimir." testid="modal-fita-fechamento" testidFechar="fita-fechamento-fechar"
      camada="z-[140]" fecharNoFundo={false} onFechar={onFechar}
      rodape={(
        <div className="flex gap-2">
          <button type="button" onClick={onFechar} className={botao("secundario", "medio", "flex-1")}>Fechar</button>
          <button type="button" onClick={onImprimir} autoFocus data-testid="fita-fechamento-imprimir" className="btn-imprimir flex min-h-11 flex-[2] items-center justify-center gap-2 rounded-xl text-[13px] font-semibold">
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        </div>
      )}>
      <div className="rounded-xl bg-[#F7F9FA] p-2">
        <iframe title="Prévia do Relatório de Fechamento de Caixa" data-testid="fita-fechamento-iframe" srcDoc={htmlCompleto}
          className="mx-auto block h-[75dvh] w-full max-w-[340px] rounded-lg border border-[#E5E7EB] bg-white shadow-sm" />
      </div>
    </Janela>
  );
}
