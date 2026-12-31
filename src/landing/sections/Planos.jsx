import { planosPedidoPrime } from "../../config/pricing.js";
import { linkDoWhatsapp } from "../acoes.js";
import { COMECO, NOME_SISTEMA, RESUMO_DOS_PLANOS } from "../content.js";
import { Etapas, Secao } from "./Pecas.jsx";

/** Planos sem preço: o valor é tratado na apresentação. */
export function Planos() {
  return (
    <Secao id="planos" cinza titulo="Um plano para cada tamanho de operação" desc="Na apresentação, entendemos a sua rotina e indicamos o plano e o valor certos.">
      <div className="lp-trilha lp-planos">
        {planosPedidoPrime.map(({ id, nome, destaque }) => (
          <article key={id} className={destaque ? "lp-recomendado" : undefined}>
            <p className="lp-selo">{destaque ? "Mais recomendado" : ""}</p>
            <h3>{nome}</h3>
            <p>{RESUMO_DOS_PLANOS[id].desc}</p>
            <ul>{RESUMO_DOS_PLANOS[id].itens.map((item) => <li key={item}>{item}</li>)}</ul>
            <a {...linkDoWhatsapp(`Olá! Gostaria de agendar uma apresentação do plano ${nome} do ${NOME_SISTEMA}.`)}
              className={destaque ? "lp-bt lp-laranja" : "lp-bt lp-suave"} aria-label={`Agendar apresentação do plano ${nome}`}>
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
    <Secao id="comeco" titulo="Como você começa">
      <Etapas itens={COMECO} className="lp-comeco" />
    </Secao>
  );
}
