// Peças usadas pelos quadros do Dashboard e da Análise Gerencial.
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import { pct, reais } from "./formatos.js";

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

/**
 * "12,0% a mais", na cor de melhora ou piora. Sem percentual possível (ou com `emValor`), mostra a diferença no próprio valor.
 * `menosEhBom`: para cancelamento. `depois`: o resto da frase, quando houve mudança; `igual`: a frase quando não houve.
 */
export function Mudanca({ par: [agora, antes], texto = reais, emValor = false, menosEhBom = false, depois = "", igual = "Igual" }) {
  const diferenca = agora - antes;
  if (Math.abs(diferenca) < 0.005) return <span>{igual}</span>;
  const percentual = emValor ? null : variacaoPct(agora, antes);
  if (percentual != null && Math.abs(percentual) < 0.05) return <span>{igual}</span>;
  return <><span className={`dp-mudanca ${diferenca > 0 !== menosEhBom ? "dp-bom" : "dp-ruim"}`}>{percentual != null ? pct(Math.abs(percentual)) : texto(Math.abs(diferenca))} a {diferenca > 0 ? "mais" : "menos"}</span>{depois}</>;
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
