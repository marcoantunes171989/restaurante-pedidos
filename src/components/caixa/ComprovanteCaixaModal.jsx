import { useState } from "react";
import { Printer } from "lucide-react";
import { PrimeModal } from "../Prime";
import { abrirJanelaDeImpressao } from "../../lib/fiscal/imprimirNota";
import { impressorasAutomaticas } from "../../pages/pdv/pdvPainelCaixa";
import { enviarCupom } from "../../pages/pdv/pdvImpressoes.js";
import { montarHtmlCupomTermico } from "../../pages/pdv/pdvCuponsTermicos.js";

// Prévia de um comprovante do caixa (abertura, sangria, reforço) com o botão Imprimir.
// A prévia é o mesmo documento que vai para a impressora de 80mm.
export default function ComprovanteCaixaModal({ titulo, html, impressoras = [], onFechar }) {
  const [altura, setAltura] = useState(0);
  const [falhou, setFalhou] = useState(false);

  async function imprimir() {
    // Com impressora marcada, as janelas abrem já no clique (depois o navegador bloquearia).
    const destinos = impressorasAutomaticas(impressoras).comprovante.map((i) => i.destino);
    const janela = destinos.length ? destinos.map(() => abrirJanelaDeImpressao({ texto: "Preparando o comprovante…" })) : null;
    const ok = await enviarCupom({ titulo, html, janela, destinos: destinos.length ? destinos : null }).catch(() => false);
    setFalhou(!ok);
  }

  return (
    <PrimeModal
      titulo={titulo} maxWidth="max-w-md" onFechar={onFechar}
      footer={(
        <>
          <button type="button" onClick={onFechar} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#DDE4E8] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]">Fechar</button>
          <button type="button" autoFocus onClick={imprimir} className="btn-imprimir inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-[13px] font-semibold"><Printer className="h-4 w-4" aria-hidden="true" /> Imprimir</button>
        </>
      )}
    >
      {falhou && <p role="alert" className="mb-2 text-center text-[13px] font-semibold text-[#C81E4A]">O comprovante não saiu. Permita pop-ups e toque em Imprimir.</p>}
      {/* No celular a moldura avança sobre a margem da janela: a folha de 80mm precisa de ~302px. */}
      <div className="-mx-4 rounded-xl bg-[var(--pp-bg)] p-1 sm:mx-0 sm:p-2">
        <iframe
          title={titulo}
          data-testid="comprovante-caixa"
          srcDoc={montarHtmlCupomTermico(titulo, html)}
          onLoad={(e) => setAltura(e.currentTarget.contentDocument?.body?.scrollHeight || 0)}
          scrolling={altura ? "no" : "auto"}
          style={{ width: "80mm", height: altura || "50dvh" }}
          className="mx-auto block max-w-full border-0 bg-white shadow-md"
        />
      </div>
    </PrimeModal>
  );
}
