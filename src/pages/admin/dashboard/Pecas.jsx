// Peças usadas pelos quadros do Dashboard.
import { reais } from "./formatos.js";

const SEM_DADOS = "Sem dados no período.";

/** Quadro branco com título. `vazio` (texto ou true) mostra o aviso no lugar do conteúdo. */
export function Cartao({ titulo, vazio, children }) {
  return (
    <section className="dp-cartao">
      <h2 className="pp-titulo-item">{titulo}</h2>
      {vazio ? <p className="dp-vazio">{vazio === true ? SEM_DADOS : vazio}</p> : children}
    </section>
  );
}

/** Nome e valor na mesma linha, com uma barra deitada proporcional ao primeiro. */
export function ListaDeBarras({ itens }) {
  return (
    <ul className="dp-lista">
      {itens.map((x) => (
        <li key={x.nome}>
          <p className="dp-linha"><span>{x.nome}</span><b>{reais(x.valor)}</b></p>
          <div className="dp-trilho" aria-hidden="true"><span style={{ width: `${(x.valor / itens[0].valor) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
