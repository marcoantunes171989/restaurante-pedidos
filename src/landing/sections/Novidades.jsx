import { NOVIDADE_EM_DESTAQUE as DESTAQUE, NOVIDADES } from "../content.js";
import { Secao } from "./Pecas.jsx";

const Selo = ({ children }) => <p className={children === "Novo" ? "lp-selo lp-novo" : "lp-selo"}>{children}</p>;

export default function Novidades() {
  return (
    <Secao id="novidades" titulo="Novidades" desc="Veja o que acabou de chegar e o que vem a seguir.">
      <div className="lp-novidades">
        <article className="lp-destaque">
          <Selo>{DESTAQUE.selo}</Selo>
          <h3>{DESTAQUE.titulo}</h3>
          <p>{DESTAQUE.desc}</p>
          <ul>{DESTAQUE.itens.map((item) => <li key={item}>{item}</li>)}</ul>
        </article>
        <div className="lp-trilha lp-cartoes">
          {NOVIDADES.map(({ selo, titulo, desc }) => (
            <article key={titulo}><Selo>{selo}</Selo><h3>{titulo}</h3><p>{desc}</p></article>
          ))}
        </div>
      </div>
    </Secao>
  );
}
