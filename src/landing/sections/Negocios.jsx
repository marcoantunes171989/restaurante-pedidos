import { FOTO_DO_TOPO, NEGOCIOS } from "../content.js";

/** Tipos de casa, sobre a mesma foto do topo. */
export default function Negocios() {
  return (
    <section id="negocios" className="lp-secao lp-foto" style={{ backgroundImage: `url(${FOTO_DO_TOPO})` }}>
      <div className="lp-faixa">
        <h2>Do jeito que a sua casa trabalha</h2>
        <div className="lp-trilha lp-negocios">
          {NEGOCIOS.map(({ titulo, desc }) => <article key={titulo}><h3>{titulo}</h3><p>{desc}</p></article>)}
        </div>
      </div>
    </section>
  );
}
