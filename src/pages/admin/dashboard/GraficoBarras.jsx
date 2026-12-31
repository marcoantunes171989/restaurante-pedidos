import { useState } from "react";
import { reais } from "./formatos.js";
import { maiorPonto } from "./graficosDoPainel.js";

const TECLAS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

/** O balão acompanha a barra e não sai do quadro nas pontas. */
function posicaoDoBalao(i, n, altura) {
  const meio = ((i + 0.5) / n) * 100;
  const bottom = `calc(${altura}% + 8px)`;
  if (meio < 22) return { left: 0, bottom };
  return meio > 78 ? { right: 0, bottom } : { left: `${meio}%`, bottom, transform: "translateX(-50%)" };
}

/** De quantas em quantas barras o eixo mostra o rótulo: data comprida não cabe embaixo de todas. */
const passoDoEixo = (pontos) => (pontos.length <= 7 || pontos.every((p) => p.rotulo.length <= 3) ? 1 : Math.ceil(pontos.length / 4));

const minuscula = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Barras do Dashboard, com o valor em destaque em cima. A barra escura fica fixa e só muda com clique, toque ou setas;
 * o mouse apenas consulta (balão). O gráfico inteiro é um controle só, para o dedo não precisar acertar barra fina.
 * `emLinha`: o destaque sai em uma linha ("Melhor dia, sáb 19/12 R$ 3.314,76"), e não como número grande.
 */
export default function GraficoBarras({ titulo, pontos, melhor, emLinha = false }) {
  const [fixo, setFixo] = useState(null);
  const [consulta, setConsulta] = useState(null);
  const n = pontos.length;
  const maior = maiorPonto(pontos);
  const achado = pontos.findIndex((p) => p.id === fixo);
  const escolhida = achado < 0 ? maior : achado;
  const ponto = pontos[escolhida];
  const visto = consulta != null ? pontos[consulta] : null;
  const altura = (v) => (Math.max(0, v) / pontos[maior].valor) * 100;
  const passo = passoDoEixo(pontos);

  const barraEm = (e) => {
    const area = e.currentTarget.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - area.left) / area.width) * n)));
  };
  const teclar = (e) => {
    const alvo = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : TECLAS[e.key] ? escolhida + TECLAS[e.key] : null;
    if (alvo == null) return;
    e.preventDefault();
    setFixo(pontos[Math.min(n - 1, Math.max(0, alvo))].id);
  };

  return (
    <>
      {emLinha ? (
        <p className="dp-leitura"><span>{escolhida === maior ? `${melhor}, ${minuscula(ponto.nome)}` : ponto.nome}</span> <b>{reais(ponto.valor)}</b></p>
      ) : (
        <>
          <p className="dp-numero">{reais(ponto.valor)}</p>
          <p className="dp-apoio">{ponto.nome}{escolhida === maior && `, ${melhor}`}</p>
        </>
      )}
      <div className={`dp-barras${emLinha ? " dp-altas" : ""}`} role="slider" tabIndex={0} aria-label={titulo}
        aria-valuemin={1} aria-valuemax={n} aria-valuenow={escolhida + 1} aria-valuetext={`${ponto.nome}: ${reais(ponto.valor)}`}
        onPointerMove={(e) => { if (e.pointerType === "mouse") setConsulta(barraEm(e)); }} onPointerLeave={() => setConsulta(null)}
        onClick={(e) => setFixo(pontos[barraEm(e)].id)} onKeyDown={teclar}>
        <div className="dp-area" aria-hidden="true">
          {pontos.map((p, i) => (
            <span key={p.id} className={`dp-coluna${i === escolhida ? " dp-fixa" : ""}${i === consulta ? " dp-vista" : ""}`}>
              <span className="dp-barra" style={{ height: `${altura(p.valor)}%` }} />
            </span>
          ))}
          {visto && <span className="dp-balao" style={posicaoDoBalao(consulta, n, altura(visto.valor))}>{visto.nome}<b>{reais(visto.valor)}</b></span>}
        </div>
        <div className={`dp-eixo${passo > 1 ? " dp-espacado" : ""}`} aria-hidden="true">
          {pontos.map((p, i) => <span key={p.id} className={passo === 1 && i === escolhida ? "dp-fixa" : undefined}>{(n - 1 - i) % passo === 0 && p.rotulo}</span>)}
        </div>
      </div>
    </>
  );
}
