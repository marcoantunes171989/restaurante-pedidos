import { CANAIS } from "../content.js";
import { Secao } from "./Pecas.jsx";

const Ponta = ({ itens, className }) => (
  <ul className={className}>
    {itens.map(({ nome, selo }) => <li key={nome}>{nome}{selo && <span>{selo}</span>}</li>)}
  </ul>
);

/** De onde o pedido vem, um exemplo e para quem ele vai. */
export default function Canais() {
  const { entradas, exemplo, saidas } = CANAIS;
  return (
    <Secao id="canais" cinza titulo="Todo pedido entra no mesmo lugar e sai para quem precisa dele">
      <div className="lp-canais">
        <Ponta itens={entradas} className="lp-ponta lp-entradas" />
        <div className="lp-pedido">
          <div><h3>{exemplo.mesa}</h3><span>Exemplo de pedido</span></div>
          <ul>{exemplo.itens.map(({ item, setor }) => <li key={item}><span>{item}</span><b>{setor}</b></li>)}</ul>
          <p>{exemplo.nota}</p>
        </div>
        <Ponta itens={saidas} className="lp-ponta lp-saidas" />
      </div>
    </Secao>
  );
}
