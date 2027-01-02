import { reais } from "./valores.js";
import { maiorPonto } from "../../pages/admin/dashboard/graficosDoPainel.js";
import { minuscula, passoDoEixo, posicaoDoBalao, useEscolhaDeBarra } from "./useEscolhaDeBarra.js";

/**
 * Barras do Dashboard, com o valor em destaque em cima. A barra escura fica fixa e só muda com clique, toque ou setas;
 * o mouse apenas consulta (balão). O gráfico inteiro é um controle só, para o dedo não precisar acertar barra fina.
 * `texto`: como escrever o valor. `emLinha`: o destaque sai em uma linha ("Melhor dia, sáb 19/12 R$ 3.314,76"), e não como número grande.
 */
export default function GraficoBarras({ titulo, pontos, melhor, emLinha = false, texto = reais }) {
  const n = pontos.length;
  const maior = maiorPonto(pontos);
  const { escolhida, consulta, controles } = useEscolhaDeBarra(pontos, maior);
  const ponto = pontos[escolhida];
  const visto = consulta != null ? pontos[consulta] : null;
  const altura = (v) => (Math.max(0, v) / pontos[maior].valor) * 100;
  const passo = passoDoEixo(pontos);

  return (
    <>
      {emLinha ? (
        <p className="dp-leitura"><span>{escolhida === maior ? `${melhor}, ${minuscula(ponto.nome)}` : ponto.nome}</span> <b>{texto(ponto.valor)}</b></p>
      ) : (
        <>
          <p className="dp-numero">{texto(ponto.valor)}</p>
          <p className="dp-apoio">{ponto.nome}{escolhida === maior && `, ${melhor}`}</p>
        </>
      )}
      <div className={`dp-barras${emLinha ? " dp-altas" : ""}`} {...controles} aria-label={titulo} aria-valuetext={`${ponto.nome}: ${texto(ponto.valor)}`}>
        <div className="dp-area" aria-hidden="true">
          {pontos.map((p, i) => (
            <span key={p.id} className={`dp-coluna${i === escolhida ? " dp-fixa" : ""}${i === consulta ? " dp-vista" : ""}`}>
              <span className="dp-barra" style={{ height: `${altura(p.valor)}%` }} />
            </span>
          ))}
          {visto && <span className="dp-balao" style={posicaoDoBalao(consulta, n, altura(visto.valor))}>{visto.nome}<b>{texto(visto.valor)}</b></span>}
        </div>
        <div className={`dp-eixo${passo > 1 ? " dp-espacado" : ""}`} aria-hidden="true">
          {pontos.map((p, i) => <span key={p.id} className={passo === 1 && i === escolhida ? "dp-fixa" : undefined}>{(n - 1 - i) % passo === 0 && p.rotulo}</span>)}
        </div>
      </div>
    </>
  );
}
