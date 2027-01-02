import { RECURSOS } from "../content.js";
import { Lista, Secao } from "./Pecas.jsx";

/** Seis áreas do sistema. No celular os cartões deslizam para o lado. */
export default function Recursos() {
  return (
    <Secao id="recursos" titulo="O que você resolve com ele" desc="Do cardápio ao fechamento do mês, sem trocar de sistema.">
      <div className="lp-trilha lp-grupos">
        {RECURSOS.map(({ titulo, itens }) => <article key={titulo}><h3>{titulo}</h3><Lista itens={itens} /></article>)}
      </div>
    </Secao>
  );
}
