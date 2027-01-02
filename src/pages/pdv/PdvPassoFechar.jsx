import { comandaVisivel } from "../../lib/numeroPedido.js";
import { Printer as IconeImpressora } from "lucide-react";
import { tipoDaNota } from "../../lib/fiscal/emissaoPdv";

import { Cartao, LinhaResumo, Total, Troco } from "../../components/caixa/ui.jsx";
import PdvNotaFiscalCampos from "./PdvNotaFiscalCampos.jsx";
import { formatCurrency } from "./pdvHelpers";

function AvisoDaNota({ nfe }) {
  return (
    <div
      className="flex items-start gap-2 rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] p-3 text-xs text-[var(--pp-text-body)]"
      data-testid="aviso-nfce-sozinha"
    >
      <IconeImpressora className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
      {nfe
        ? <span><b className="text-[var(--pp-text)]">A NF-e é emitida ao fechar.</b> Depois de autorizada, toque em Imprimir nota fiscal para abrir o DANFE (folha A4).</span>
        : <span><b className="text-[var(--pp-text)]">A NFC-e sai sozinha.</b> Ao fechar, a nota é emitida e o cupom imprime na hora.</span>}
    </div>
  );
}

/** Uma linha do resumo com a cor do ajuste (acréscimo, desconto, cupom, pontos). */
function Ajuste({ rotulo, valor, cor }) {
  return <div className={`flex items-baseline justify-between gap-3 text-[13px] ${cor}`}><span>{rotulo}</span><strong className="shrink-0 font-semibold tabular-nums">{valor}</strong></div>;
}

/** O que forma o total da conta. */
function ComposicaoDoTotal(props) {
  const { subtotal, taxaPct, taxaRemovida, taxaValor, taxaEntrega, acrescimo, descontoManual, descontoCupom, cupomCodigo, total } = props;
  const rotuloTaxa = taxaRemovida ? `Taxa ${taxaPct}% (removida)` : `Taxa ${taxaPct}%`;
  return (
    <div className="space-y-1.5">
      <LinhaResumo rotulo="Subtotal" valor={formatCurrency(subtotal)} />
      {taxaPct > 0 && <LinhaResumo rotulo={rotuloTaxa} valor={formatCurrency(taxaValor)} />}
      {taxaEntrega > 0 && <LinhaResumo rotulo="Taxa de entrega" valor={formatCurrency(taxaEntrega)} />}
      {acrescimo > 0 && <Ajuste rotulo="Acréscimo" valor={`+${formatCurrency(acrescimo)}`} cor="text-[var(--pp-success)]" />}
      {descontoManual > 0 && <Ajuste rotulo="Desconto" valor={`−${formatCurrency(descontoManual)}`} cor="text-[var(--pp-danger)]" />}
      {descontoCupom > 0 && <Ajuste rotulo={`Cupom ${cupomCodigo}`} valor={`−${formatCurrency(descontoCupom)}`} cor="text-[var(--pp-success)]" />}
      <Total rotulo="Total a pagar" valor={formatCurrency(total)} />
    </div>
  );
}

/** Como a conta foi paga, o troco em destaque e os pontos. */
function Recebimentos({ pagamentos, recebido, troco, pontosGanhar }) {
  return (
    <div className="space-y-1.5">
      {pagamentos.map((pagto) => (
        <LinhaResumo key={pagto.id} rotulo={pagto.forma} valor={formatCurrency(pagto.valor)} />
      ))}
      <div className="border-t border-[var(--pp-border)] pt-1.5"><LinhaResumo rotulo="Recebido" valor={formatCurrency(recebido)} /></div>
      {troco > 0 && <Troco rotulo="Troco" valor={formatCurrency(troco)} />}
      {pontosGanhar > 0 && <Ajuste rotulo="Pontos ao cliente" valor={pontosGanhar} cor="text-[var(--pp-success)]" />}
    </div>
  );
}

// Terceira etapa (Fechar): resumo dos valores e campos da nota fiscal (CPF/CNPJ, NF-e).
// O botão que conclui a conta mora na barra de ação, logo abaixo desta etapa.
function PdvPassoFechar({
  conta,
  // valores do fechamento
  subtotal = 0,
  taxaPct = 0,
  taxaRemovida = false,
  taxaValor = 0,
  taxaEntrega = 0,
  acrescimo = 0,
  descontoManual = 0,
  descontoCupom = 0,
  cupomCodigo = "",
  total = 0,
  pagamentos = [],
  recebido = 0,
  troco = 0,
  pontosGanhar = 0,
  // nota fiscal
  mostraNota = false,
  notaCaixa,
  onNotaChange,
  emiteNota = false,
  nfeDisponivel = false,
  entregaDisponivel = false,
  pedidoComEndereco = null,
  entregaConfig = null,
  atalhosNota = undefined,
}) {
  // emiteNota = a loja emite NFC-e.
  const tipo = mostraNota ? tipoDaNota(notaCaixa, { nfceDisponivel: emiteNota, nfeDisponivel }) : null;
  const nfeEscolhida = tipo === "nfe";
  const valores = {
    subtotal, taxaPct, taxaRemovida, taxaValor, taxaEntrega, acrescimo, descontoManual, descontoCupom, cupomCodigo, total,
  };
  const nomeDaMesa = conta?.mesa;
  const comandasJuntas = conta?.comandas?.map(comandaVisivel).filter(Boolean).join(", ");
  return (
    <div className="h-full overflow-y-auto bg-[#F7F9FA] p-3 sm:p-4" data-testid="passo-fechar">
      {/* Com nota fiscal, duas colunas no computador: valores de um lado, nota do outro. */}
      <div className={`mx-auto grid w-full grid-cols-1 gap-3 lg:items-start ${mostraNota ? "max-w-[960px] lg:grid-cols-2" : "max-w-[560px]"}`}>
        <Cartao className="min-w-0">
          <p className="mb-2 pp-cabe text-sm font-semibold text-[#012E46]">{[nomeDaMesa, comandasJuntas].filter(Boolean).join(" · ")}</p>
          <div className="space-y-3">
            <ComposicaoDoTotal {...valores} />
            <Recebimentos pagamentos={pagamentos} recebido={recebido} troco={troco} pontosGanhar={pontosGanhar} />
          </div>
        </Cartao>
        {mostraNota && (
          <div className="min-w-0 space-y-3">
            <PdvNotaFiscalCampos
              valor={notaCaixa}
              onChange={onNotaChange}
              nfceDisponivel={emiteNota}
              nfeDisponivel={nfeDisponivel}
              entregaDisponivel={entregaDisponivel}
              pedidoDeEntrega={/entreg/i.test(conta?.mesa || "")}
              pedidoComEndereco={pedidoComEndereco}
              entregaConfig={entregaConfig}
              atalhos={atalhosNota}
            />
            {(tipo === "nfce" || nfeEscolhida) && <AvisoDaNota nfe={nfeEscolhida} />}
          </div>
        )}
      </div>
    </div>
  );
}

export default PdvPassoFechar;
