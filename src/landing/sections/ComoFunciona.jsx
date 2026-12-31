import { useState } from "react";
import { PASSOS } from "../content.js";
import { Secao } from "./Pecas.jsx";

/** O caminho de um pedido: a tela muda conforme a etapa escolhida. */
export default function ComoFunciona() {
  const [escolhido, setEscolhido] = useState(0);
  const { tela, texto } = PASSOS[escolhido];
  return (
    <Secao id="sistema" titulo="Acompanhe um pedido, da mesa até o seu resultado" desc="Cada pessoa usa a sua tela. A informação é uma só.">
      <div className="lp-historia">
        <div className="lp-passos">
          {PASSOS.map((passo, indice) => (
            <button key={passo.titulo} type="button" aria-pressed={indice === escolhido} aria-label={passo.titulo} onClick={() => setEscolhido(indice)}>
              <b className="lp-so-grande">{passo.titulo}</b>
              <b className="lp-so-celular">{passo.curto}</b>
              {indice === escolhido && <span className="lp-so-grande">{passo.texto}</span>}
            </button>
          ))}
        </div>
        <figure className={`lp-palco lp-${tela.aparelho}`}>
          <img key={tela.src} src={tela.src} alt={tela.alt} loading="lazy" decoding="async" />
        </figure>
        <p className="lp-so-celular">{texto}</p>
      </div>
      <p className="lp-legenda">Telas reais do Pedido Prime, com dados de demonstração.</p>
    </Secao>
  );
}
