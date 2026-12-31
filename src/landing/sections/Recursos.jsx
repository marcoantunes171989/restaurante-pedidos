import { useState } from "react";
import { RECURSOS } from "../content.js";
import { Abre, Secao } from "./Pecas.jsx";

/** Seis áreas do sistema. No celular cada uma abre ao toque; nas telas maiores ficam todas abertas (landing.css). */
export default function Recursos() {
  const [aberto, setAberto] = useState(0);
  return (
    <Secao id="recursos" cinza titulo="O que você resolve com ele" desc="Do cardápio ao fechamento do mês, sem trocar de sistema.">
      <div className="lp-grupos">
        {RECURSOS.map(({ titulo, itens }, indice) => (
          <Abre key={titulo} id={`recurso-${indice}`} className="lp-grupo" titulo={titulo} aberto={indice === aberto}
            onAlternar={() => setAberto(indice === aberto ? -1 : indice)}>
            <h3>{titulo}</h3>
            <ul>{itens.map((item) => <li key={item}>{item}</li>)}</ul>
          </Abre>
        ))}
      </div>
    </Secao>
  );
}
