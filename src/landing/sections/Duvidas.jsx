import { useState } from "react";
import { linkDoWhatsapp } from "../acoes.js";
import { DUVIDAS } from "../content.js";
import { Abre, Secao } from "./Pecas.jsx";

const METADE = Math.ceil(DUVIDAS.length / 2);
const COLUNAS = [DUVIDAS.slice(0, METADE), DUVIDAS.slice(METADE)];

export default function Duvidas() {
  const [aberta, setAberta] = useState(DUVIDAS[0].pergunta);
  return (
    <Secao id="duvidas" titulo="Dúvidas comuns" desc={<>Não achou a sua? <a {...linkDoWhatsapp()}>Fale no WhatsApp</a></>}>
      <div className="lp-duvidas">
        {COLUNAS.map((coluna, lado) => (
          <div key={lado}>
            {coluna.map(({ pergunta, resposta }, indice) => (
              <Abre key={pergunta} id={`duvida-${lado}-${indice}`} className="lp-duvida" titulo={pergunta} aberto={pergunta === aberta}
                onAlternar={() => setAberta(pergunta === aberta ? "" : pergunta)}>
                <p>{resposta}</p>
              </Abre>
            ))}
          </div>
        ))}
      </div>
    </Secao>
  );
}
