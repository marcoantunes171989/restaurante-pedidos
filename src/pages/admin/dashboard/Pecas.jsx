// Peças usadas pelos quadros do Dashboard: cartão, variação e a marca do período anterior.
import { variacao } from "./formatos.js";

const SEM_DADOS = "Sem dados no período.";

/** Cartão branco com título. `vazio` (texto ou true) mostra o aviso no lugar do conteúdo; `lado`: texto à direita do título. */
export function Cartao({ titulo, lado, largura, vazio, children }) {
  return (
    <section className={`dp-cartao dp-${largura}`}>
      <div className="dp-titulo"><h2 className="pp-titulo-item">{titulo}</h2>{lado && <span className="dp-apoio">{lado}</span>}</div>
      {vazio ? <p className="dp-vazio">{vazio === true ? SEM_DADOS : vazio}</p> : children}
    </section>
  );
}

export function Variacao({ valor }) {
  const v = variacao(valor);
  return <span className={`dp-variacao dp-${v.tom}`}>{v.texto}</span>;
}

/** As marcas da legenda, iguais às do gráfico: "agora" (quadrado claro), "antes" (traço) e "fixa" (quadrado escuro). */
export const Marca = ({ tipo }) => <span className={`dp-marca dp-marca-${tipo}`} aria-hidden="true" />;
