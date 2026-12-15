import { useEffect, useState } from "react";
import { Printer, X } from "lucide-react";
import { montarHtmlCupomTermico } from "./pdvCuponsTermicos";

/**
 * Pré-visualização da pré-conta antes de imprimir (pedido do usuário,
 * 04/12/2026): "Imprimir pré-conta" passa a abrir este modal com o cupom
 * térmico renderizado de verdade (mesmo HTML/CSS que vai pra impressora, só
 * dentro de um <iframe>) — só dispara a janela de impressão quando o
 * operador confirma, em vez de imprimir direto sem conferência.
 *
 * A prévia é a folha de 80mm em tamanho real (15/12/2026): o quadro tem a
 * largura do papel e cresce até a altura do cupom, sem rolagem própria, então
 * as linhas quebram nos mesmos pontos da impressão.
 */
export default function PdvPreContaModal({ titulo, corpoHtml, onFechar, onImprimir }) {
  const [alturaFolha, setAlturaFolha] = useState(0);
  const medirFolha = (e) => setAlturaFolha(e.currentTarget.contentDocument?.body?.scrollHeight || 0);
  useEffect(() => {
    function aoTecla(e) { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }
    window.addEventListener("keydown", aoTecla, true);
    return () => window.removeEventListener("keydown", aoTecla, true);
  }, [onFechar]);
  if (!corpoHtml) return null;
  const htmlCompleto = montarHtmlCupomTermico(titulo || "Pré-conta", corpoHtml);
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo || "Pré-conta"}
        data-testid="modal-pre-conta"
        className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-2.5">
          <h2 className="min-w-0 truncate text-base font-semibold text-[var(--pp-text)]">Pré-conta</h2>
          <button
            type="button"
            onClick={onFechar}
            data-testid="pre-conta-fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]"
            aria-label="Fechar"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--pp-bg)] p-2.5">
          <iframe
            title="Pré-visualização da pré-conta"
            data-testid="pre-conta-iframe"
            srcDoc={htmlCompleto}
            onLoad={medirFolha}
            scrolling={alturaFolha ? "no" : "auto"}
            style={{ width: "80mm", height: alturaFolha || "64dvh" }}
            className="mx-auto block max-w-full border-0 bg-white shadow-md"
          />
        </div>
        {/* Sem segundo "Fechar": o X do cabeçalho (e Esc) já fecha. */}
        <div className="border-t border-[var(--pp-border)] p-2.5">
          <button
            type="button"
            onClick={onImprimir}
            data-testid="pre-conta-imprimir"
            className="btn-imprimir flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold"
          >
            <Printer size={16} aria-hidden="true" /> Imprimir
          </button>
        </div>
      </div>
    </div>
  );
}
