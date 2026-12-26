import { Printer as IconeImpressora } from "lucide-react";
import { tipoDaNota } from "../../lib/fiscal/emissaoPdv";

import { Cartao } from "../../components/caixa/ui.jsx";
import PdvNotaFiscalCampos from "./PdvNotaFiscalCampos.jsx";
import { formatCurrency } from "./pdvHelpers";

const LINHA = "flex justify-between gap-3";
const COLUNA_DE_VALORES = "space-y-1.5 text-[13px]";

/** Uma linha "rótulo ........ valor" do resumo; `cor` é uma classe de texto opcional. */
function LinhaDoResumo({ rotulo, valor, cor = "", extra = "" }) {
  const classes = [LINHA, cor, extra].filter(Boolean).join(" ");
  return <div className={classes}><span>{rotulo}</span><strong className="shrink-0 font-semibold tabular-nums">{valor}</strong></div>;
}

function AvisoDaNota({ nfe }) {
  return (
    <div
      className="flex items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-3 text-xs text-[var(--pp-text-body)]"
      data-testid="aviso-nfce-sozinha"
    >
      <IconeImpressora className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
      {nfe
        ? <span><b className="text-[var(--pp-text)]">A NF-e é emitida ao fechar.</b> Depois de autorizada, toque em Imprimir nota fiscal para abrir o DANFE (folha A4).</span>
        : <span><b className="text-[var(--pp-text)]">A NFC-e sai sozinha.</b> Ao fechar, a nota é emitida e o cupom imprime na hora.</span>}
    </div>
  );
}

/** Bloco de valores da etapa Fechar: da soma dos itens até o troco e os pontos. */
function ValoresDoFechamento(props) {
  const {
    subtotal, taxaPct, taxaRemovida, taxaValor, taxaEntrega, acrescimo, descontoManual, descontoCupom, cupomCodigo,
    total, pagamentos, recebido, troco, pontosGanhar,
  } = props;
  const rotuloTaxa = taxaRemovida ? `Taxa ${taxaPct}% (removida)` : `Taxa ${taxaPct}%`;
  return (
    <div className={COLUNA_DE_VALORES}>
      <LinhaDoResumo rotulo="Subtotal" valor={formatCurrency(subtotal)} />
      {taxaPct > 0 && <LinhaDoResumo rotulo={rotuloTaxa} valor={formatCurrency(taxaValor)} />}
      {taxaEntrega > 0 && <LinhaDoResumo rotulo="Taxa de entrega" valor={formatCurrency(taxaEntrega)} />}
      {acrescimo > 0 && <LinhaDoResumo rotulo="Acréscimo" valor={`+${formatCurrency(acrescimo)}`} cor="text-[#1F7A3D]" />}
      {descontoManual > 0 && <LinhaDoResumo rotulo="Desconto" valor={`−${formatCurrency(descontoManual)}`} cor="text-[var(--pp-danger)]" />}
      {descontoCupom > 0 && <LinhaDoResumo rotulo={`Cupom ${cupomCodigo}`} valor={`−${formatCurrency(descontoCupom)}`} cor="text-[#1F7A3D]" />}
      <div className="flex items-end justify-between gap-3 rounded-xl bg-[#EEF4F7] px-3 py-2 text-[#012E46]"><span className="font-semibold">Total a pagar</span><strong className="text-2xl font-semibold tabular-nums">{formatCurrency(total)}</strong></div>
      {pagamentos.map((pagto) => (
        <LinhaDoResumo key={pagto.id} rotulo={pagto.forma} valor={formatCurrency(pagto.valor)} cor="text-[var(--pp-text-body)]" />
      ))}
      <LinhaDoResumo rotulo="Recebido" valor={formatCurrency(recebido)} extra="border-t border-[var(--pp-border)] pt-1.5" />
      {troco > 0 && <LinhaDoResumo rotulo="Troco" valor={formatCurrency(troco)} cor="text-[var(--pp-primary-text)]" />}
      {pontosGanhar > 0 && <LinhaDoResumo rotulo="Pontos ao cliente" valor={pontosGanhar} cor="text-[#1F7A3D]" />}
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
}) {
  // emiteNota = a loja emite NFC-e.
  const tipo = mostraNota ? tipoDaNota(notaCaixa, { nfceDisponivel: emiteNota, nfeDisponivel }) : null;
  const nfeEscolhida = tipo === "nfe";
  const valores = {
    subtotal, taxaPct, taxaRemovida, taxaValor, taxaEntrega, acrescimo,
    descontoManual, descontoCupom, cupomCodigo, total, pagamentos, recebido, troco, pontosGanhar,
  };
  const classeDoPasso = "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-[#F7F9FA] p-3";
  const nomeDaMesa = conta?.mesa;
  const comandasJuntas = conta?.comandas?.join(", ");
  return (
    <div className={classeDoPasso} data-testid="passo-fechar">
      <Cartao>
        <p className="mb-2 pp-cabe text-sm font-semibold text-[#012E46]">{nomeDaMesa} · {comandasJuntas}</p>
        <ValoresDoFechamento {...valores} />
      </Cartao>
      {mostraNota && (
        <PdvNotaFiscalCampos
          valor={notaCaixa}
          onChange={onNotaChange}
          nfceDisponivel={emiteNota}
          nfeDisponivel={nfeDisponivel}
          entregaDisponivel={entregaDisponivel}
          pedidoDeEntrega={/entreg/i.test(conta?.mesa || "")}
          pedidoComEndereco={pedidoComEndereco}
          entregaConfig={entregaConfig}
        />
      )}
      {(tipo === "nfce" || nfeEscolhida) && <AvisoDaNota nfe={nfeEscolhida} />}
    </div>
  );
}

export default PdvPassoFechar;
