import { CONVERSA_DE_EXEMPLO, NOVIDADE_EM_DESTAQUE as DESTAQUE, NOVIDADES } from "../content.js";
import { Lista, Secao } from "./Pecas.jsx";

export default function Novidades() {
  return (
    <Secao id="novidades" titulo="Novidades" desc="Veja o que acabou de chegar e o que vem a seguir.">
      <article className="lp-destaque">
        <div>
          <p className="lp-selo">{DESTAQUE.selo}</p>
          <h3>{DESTAQUE.titulo}</h3>
          <p>{DESTAQUE.desc}</p>
          <Lista itens={DESTAQUE.itens} />
        </div>
        <div className="lp-conversa">
          <p>Exemplo de conversa</p>
          {CONVERSA_DE_EXEMPLO.map(({ de, texto }) => <p key={texto} className={`lp-fala lp-${de}`}>{texto}</p>)}
        </div>
      </article>
      <div className="lp-trilha lp-cartoes">
        {NOVIDADES.map(({ selo, titulo, desc }) => (
          <article key={titulo}><p className="lp-selo">{selo}</p><h3>{titulo}</h3><p>{desc}</p></article>
        ))}
      </div>
    </Secao>
  );
}
