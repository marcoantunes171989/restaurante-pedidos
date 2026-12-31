import { useState } from "react";
import { linkDoWhatsapp } from "../acoes.js";
import { DUVIDAS } from "../content.js";
import { Abre, Secao } from "./Pecas.jsx";

export default function Duvidas() {
  const [aberta, setAberta] = useState(0);
  return (
    <Secao id="duvidas" cinza>
      <div className="lp-duvidas">
        <div>
          <h2>Dúvidas comuns</h2>
          <p className="lp-apoio">Não achou a sua? <a {...linkDoWhatsapp()}>Fale no WhatsApp</a></p>
        </div>
        <div>
          {DUVIDAS.map(({ pergunta, resposta }, indice) => (
            <Abre key={pergunta} id={`duvida-${indice}`} className="lp-duvida" titulo={pergunta} aberto={indice === aberta}
              onAlternar={() => setAberta(indice === aberta ? -1 : indice)}>
              <p>{resposta}</p>
            </Abre>
          ))}
        </div>
      </div>
    </Secao>
  );
}
