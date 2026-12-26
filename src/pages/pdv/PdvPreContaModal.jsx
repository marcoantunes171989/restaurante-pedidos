import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Janela } from "../../components/caixa/ui.jsx";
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
    <Janela titulo="Pré-conta" ariaLabel={titulo || "Pré-conta"} testid="modal-pre-conta" testidFechar="pre-conta-fechar" camada="z-[130]" fecharNoFundo={false} onFechar={onFechar}
      rodape={(
        <button type="button" onClick={onImprimir} autoFocus data-testid="pre-conta-imprimir" className="btn-imprimir flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold">
          <Printer size={16} aria-hidden="true" /> Imprimir
        </button>
      )}>
      <div className="rounded-xl bg-[#F7F9FA] p-2">
        <iframe title="Pré-visualização da pré-conta" data-testid="pre-conta-iframe" srcDoc={htmlCompleto} onLoad={medirFolha} scrolling={alturaFolha ? "no" : "auto"}
          style={{ width: "80mm", height: alturaFolha || "64dvh" }} className="mx-auto block max-w-full border-0 bg-white shadow-md" />
      </div>
    </Janela>
  );
}
