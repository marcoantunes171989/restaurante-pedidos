import { NOTA_FISCAL } from "../content.js";
import { Lista, Secao } from "./Pecas.jsx";

/** Descreve o que o módulo fiscal faz no código; a emissão depende da ativação de cada empresa. */
export default function NotaFiscal() {
  return (
    <Secao id="nota-fiscal" cinza titulo="A nota fiscal sai da própria venda" desc="NFC-e e NF-e no mesmo sistema do caixa, sem digitar tudo de novo em outro lugar.">
      <ol className="lp-etapas">
        {NOTA_FISCAL.etapas.map(({ titulo, desc }, indice) => <li key={titulo}><b>{indice + 1}</b><h3>{titulo}</h3><p>{desc}</p></li>)}
      </ol>
      <div className="lp-nota">
        <Lista itens={NOTA_FISCAL.itens} />
        <p>{NOTA_FISCAL.observacao}</p>
      </div>
    </Secao>
  );
}
