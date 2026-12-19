import { tipoDaNota } from "../../lib/fiscal/emissaoPdv";
import { Printer } from "lucide-react";

import PdvNotaFiscalCampos from "./PdvNotaFiscalCampos";
import { formatCurrency } from "./pdvHelpers";

const LINHA = "flex justify-between";

/** Uma linha "rótulo ........ valor" do resumo; `cor` é uma classe de texto opcional. */
function LinhaDoResumo({ rotulo, valor, cor = "", extra = "" }) {
  const classes = [LINHA, cor, extra].filter(Boolean).join(" ");
  return <div className={classes}><span>{rotulo}</span><strong>{valor}</strong></div>;
}

function AvisoDaNota({ nfe }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-[var(--pp-bg)] p-3 text-xs text-[var(--pp-text-body)]" data-testid="aviso-nfce-sozinha">
      <Printer size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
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
    <div className="space-y-1.5 text-sm">
      <LinhaDoResumo rotulo="Subtotal" valor={formatCurrency(subtotal)} />
      {taxaPct > 0 && <LinhaDoResumo rotulo={rotuloTaxa} valor={formatCurrency(taxaValor)} />}
      {taxaEntrega > 0 && <LinhaDoResumo rotulo="Taxa de entrega" valor={formatCurrency(taxaEntrega)} />}
      {acrescimo > 0 && <LinhaDoResumo rotulo="Acréscimo" valor={`+${formatCurrency(acrescimo)}`} cor="text-[#1F7A3D]" />}
      {descontoManual > 0 && <LinhaDoResumo rotulo="Desconto" valor={`−${formatCurrency(descontoManual)}`} cor="text-[var(--pp-danger)]" />}
      {descontoCupom > 0 && <LinhaDoResumo rotulo={`Cupom ${cupomCodigo}`} valor={`−${formatCurrency(descontoCupom)}`} cor="text-[#1F7A3D]" />}
      <div className="flex justify-between border-t border-[var(--pp-border)] pt-1.5 text-base"><span className="font-semibold">Total a pagar</span><strong>{formatCurrency(total)}</strong></div>
      {pagamentos.map((p) => (
        <LinhaDoResumo key={p.id} rotulo={p.forma} valor={formatCurrency(p.valor)} cor="text-[var(--pp-text-body)]" />
      ))}
      <LinhaDoResumo rotulo="Recebido" valor={formatCurrency(recebido)} extra="border-t border-[var(--pp-border)] pt-1.5" />
      {troco > 0 && <LinhaDoResumo rotulo="Troco" valor={formatCurrency(troco)} cor="text-[var(--pp-primary-text)]" />}
      {pontosGanhar > 0 && <LinhaDoResumo rotulo="Pontos ao cliente" valor={pontosGanhar} cor="text-[#1F7A3D]" />}
    </div>
  );
}

/**
 * Etapa 3 (Fechar): valores do fechamento e campos da nota fiscal (CPF/CNPJ, NF-e).
 * O botão que fecha a conta fica na barra de ação, logo abaixo.
 */
export default function PdvPassoFechar({
  conta,
  // valores
  subtotal = 0, taxaPct = 0, taxaRemovida = false, taxaValor = 0, taxaEntrega = 0,
  acrescimo = 0, descontoManual = 0, descontoCupom = 0, cupomCodigo = "",
  total = 0, pagamentos = [], recebido = 0, troco = 0, pontosGanhar = 0,
  // nota fiscal
  mostraNota = false, notaCaixa, onNotaChange, emiteNota = false, nfeDisponivel = false,
  entregaDisponivel = false, pedidoComEndereco = null, entregaConfig = null,
}) {
  // `emiteNota` indica que a loja emite NFC-e.
  const tipo = mostraNota ? tipoDaNota(notaCaixa, { nfceDisponivel: emiteNota, nfeDisponivel }) : null;
  const nfeEscolhida = tipo === "nfe";
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3" data-testid="passo-fechar">
      <p className="text-sm text-[var(--pp-text-body)]">{conta?.mesa} · {conta?.comandas?.join(", ")}</p>
      <ValoresDoFechamento
        subtotal={subtotal} taxaPct={taxaPct} taxaRemovida={taxaRemovida} taxaValor={taxaValor} taxaEntrega={taxaEntrega}
        acrescimo={acrescimo} descontoManual={descontoManual} descontoCupom={descontoCupom} cupomCodigo={cupomCodigo}
        total={total} pagamentos={pagamentos} recebido={recebido} troco={troco} pontosGanhar={pontosGanhar}
      />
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
