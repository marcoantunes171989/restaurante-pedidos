import { planosPedidoPrime } from "../../config/pricing.js";
import { linkDoWhatsapp } from "../acoes.js";
import { COMECO, NOME_SISTEMA, RESUMO_DOS_PLANOS } from "../content.js";
import { Lista, Secao } from "./Pecas.jsx";

/** Planos sem preço: o valor é tratado na apresentação. */
export function Planos() {
  return (
    <Secao id="planos" titulo="Um plano para cada tamanho de operação" desc="Na apresentação, entendemos a sua rotina e indicamos o plano e o valor certos.">
      <div className="lp-trilha lp-planos">
        {planosPedidoPrime.map(({ id, nome, destaque }) => (
          <article key={id} className={destaque ? "lp-recomendado" : undefined}>
            <h3>{nome}</h3>
            <div>
              {destaque && <p className="lp-selo">Mais recomendado</p>}
              <p>{RESUMO_DOS_PLANOS[id].desc}</p>
            </div>
            <Lista itens={RESUMO_DOS_PLANOS[id].itens} />
            <a {...linkDoWhatsapp(`Olá! Gostaria de agendar uma apresentação do plano ${nome} do ${NOME_SISTEMA}.`)}
              className={destaque ? "lp-bt lp-branco" : "lp-bt lp-claro"} aria-label={`Agendar apresentação do plano ${nome}`}>
              Agendar apresentação
            </a>
          </article>
        ))}
      </div>
    </Secao>
  );
}

export function Comeco() {
  return (
    <Secao id="comeco" cinza titulo="Como você começa">
      <ol className="lp-comeco">
        {COMECO.map(({ titulo, desc }, indice) => <li key={titulo}><h3>{indice + 1}. {titulo}</h3><p>{desc}</p></li>)}
      </ol>
    </Secao>
  );
}
