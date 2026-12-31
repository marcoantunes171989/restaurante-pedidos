import { NOTA_FISCAL } from "../content.js";
import { Etapas, Secao } from "./Pecas.jsx";

/** Descreve o que o módulo fiscal faz no código; a emissão depende da ativação de cada empresa. */
export default function NotaFiscal() {
  return (
    <Secao id="nota-fiscal" cinza>
      <div className="lp-nota">
        <div>
          <h2>A nota fiscal sai da própria venda</h2>
          <p className="lp-apoio">NFC-e e NF-e no mesmo sistema do caixa, sem digitar tudo de novo em outro lugar.</p>
          <p className="lp-observacao">{NOTA_FISCAL.observacao}</p>
        </div>
        <Etapas itens={NOTA_FISCAL.etapas} className="lp-etapas" />
        <ul>{NOTA_FISCAL.itens.map((item) => <li key={item}>{item}</li>)}</ul>
      </div>
    </Secao>
  );
}
