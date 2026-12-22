import { useState } from "react";
import { CheckCircle2, Printer } from "lucide-react";
import { PrimeModal } from "../Prime";
import AssistenteAberturaCaixa from "./AssistenteAberturaCaixa";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { abrirJanelaDeImpressao, fecharJanelasDeImpressao } from "../../lib/fiscal/imprimirNota";
import { impressorasAutomaticas, numeroDoCaixa } from "../../pages/pdv/pdvPainelCaixa";
import { enviarCupom } from "../../pages/pdv/pdvImpressoes.js";
import { htmlComprovanteAberturaCaixa } from "../../pages/pdv/pdvCuponsTermicos.js";

// Abertura do caixa de ponta a ponta: assistente → grava → imprime o comprovante → leva ao PDV
// e mostra "Caixa aberto". Fica fora das abas do App para o aviso sobreviver à troca de tela.

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#DDE4E8] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

export default function AberturaDoCaixa({
  assistenteAberto, onFecharAssistente, abrirCaixa, onCaixaAberto, avisoAberto = null, onAviso,
  lojaInfo, impressoras = [], operadores = [], pdvs = [], caixas = [], lojaId = null, politica = null, usuarioNome = "",
}) {
  const [falhaImpressao, setFalhaImpressao] = useState(false);

  async function imprimir(cupom, janelas = null, destinos = null) {
    const ok = await enviarCupom({ ...cupom, janela: janelas, destinos }).catch(() => false);
    setFalhaImpressao(!ok);
  }

  async function confirmar({ valor, operador, pdv, senha }) {
    // Com impressora marcada, as janelas abrem já no clique (depois de gravar o navegador bloquearia).
    const destinos = impressorasAutomaticas(impressoras).comprovante.map((i) => i.destino);
    const janelas = destinos.length ? destinos.map(() => abrirJanelaDeImpressao({ texto: "Abrindo o caixa…" })) : null;
    const extra = pdv || senha ? [{ pdvId: pdv ? Number(pdv.id) : null, ...(senha ? { senha } : {}) }] : [];
    const caixa = await abrirCaixa(valor, operador?.id ?? null, ...extra);
    if (!caixa) { fecharJanelasDeImpressao(janelas); return false; }

    const dados = {
      operadorNome: operador?.nome || usuarioNome || "", operadorCodigo: operador?.codigo || "",
      pdvNome: pdv ? `${pdv.codigo} — ${pdv.nome}` : "", valor: caixa.valorAbertura ?? valor,
    };
    const cupom = {
      titulo: "Abertura de caixa",
      html: htmlComprovanteAberturaCaixa({ ...dados, lojaInfo, caixaNumero: numeroDoCaixa(caixa), usuarioNome, dataHora: caixa.abertoEmISO }),
    };
    setFalhaImpressao(false);
    onFecharAssistente();
    onAviso({ ...dados, cupom });
    onCaixaAberto?.();
    imprimir(cupom, janelas, destinos);
    return true;
  }

  return (
    <>
      {assistenteAberto && (
        <AssistenteAberturaCaixa
          operadores={operadores} pdvs={pdvs} caixas={caixas} lojaId={lojaId} politica={politica}
          usuarioNome={usuarioNome} onConfirmar={confirmar} onFechar={onFecharAssistente}
        />
      )}
      {avisoAberto && (
        <PrimeModal titulo="Caixa aberto" maxWidth="max-w-sm" onFechar={() => onAviso(null)}>
          <div className="text-center" data-testid="aviso-caixa-aberto" role="status">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#1F7A3D]" aria-hidden="true" />
            <p className="mt-2 text-[15px] font-semibold text-[#012E46]">Caixa aberto. Pode começar a vender.</p>
            <p className="mt-1 text-[13px] text-[#667085]">
              {[avisoAberto.operadorNome, avisoAberto.pdvNome, `abertura ${formatCurrency(avisoAberto.valor)}`].filter(Boolean).join(" · ")}
            </p>
            {falhaImpressao && <p role="alert" className="mt-2 text-[13px] font-semibold text-[#C81E4A]">O comprovante não saiu. Permita pop-ups e toque em Imprimir comprovante.</p>}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => imprimir(avisoAberto.cupom)} className={BTN_SECUNDARIO}><Printer className="h-4 w-4" aria-hidden="true" /> Imprimir comprovante</button>
            <button type="button" autoFocus onClick={() => onAviso(null)} className={BTN_PRIMARIO}>Ir para a venda</button>
          </div>
        </PrimeModal>
      )}
    </>
  );
}
