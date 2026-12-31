import { NEGOCIOS } from "../content.js";
import { Secao } from "./Pecas.jsx";

export default function Negocios() {
  return (
    <Secao id="negocios" titulo="Do jeito que a sua casa trabalha">
      <div className="lp-trilha lp-negocios">
        {NEGOCIOS.map(({ titulo, desc }) => <article key={titulo}><h3>{titulo}</h3><p>{desc}</p></article>)}
      </div>
    </Secao>
  );
}
