import { useState } from "react";
import { Cartao, Variacao } from "./Pecas.jsx";
import { reais, textoDaBarra } from "./formatos.js";
import { maiorPonto } from "./graficosDoPainel.js";

const TECLAS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

/** O valor cabe em cima das barras? Com muitas barras, ou número comprido, ele aparece só na linha de leitura e no balão. */
const cabeOValor = (n, maior) => n <= 5 || (n <= 7 && maior < 1e5) || (n <= 12 && maior < 1000);

/** O balão acompanha a barra e não sai do cartão nas pontas. */
function posicaoDoBalao(i, n, altura) {
  const meio = ((i + 0.5) / n) * 100;
  const bottom = `${Math.min(55, altura + 4)}%`;
  if (meio < 28) return { left: 0, bottom };
  return meio > 72 ? { right: 0, bottom } : { left: `${meio}%`, bottom, transform: "translateX(-50%)" };
}

/**
 * Gráfico de barras do Dashboard. A barra escura é o destaque: fica fixa e só muda com clique, toque ou setas do teclado.
 * Passar o mouse apenas consulta (balão). O gráfico inteiro é um controle só, para o dedo não precisar acertar barra fina.
 */
export default function GraficoBarras({ titulo, pontos, melhor, sufixo = "", largura, vazio }) {
  const [fixo, setFixo] = useState(null);
  const [consulta, setConsulta] = useState(null);
  if (!pontos.length) return <Cartao titulo={titulo} largura={largura} vazio={vazio || true} />;

  const n = pontos.length;
  const maior = maiorPonto(pontos);
  const achado = pontos.findIndex((p) => p.id === fixo);
  const escolhida = achado < 0 ? maior : achado;
  const ponto = pontos[escolhida];
  const visto = consulta != null ? pontos[consulta] : null;
  const teto = Math.max(...pontos.map((p) => Math.max(p.valor ?? 0, p.anterior ?? 0)));
  const altura = (v) => (Math.max(0, v ?? 0) / teto) * 100;
  const comValor = cabeOValor(n, teto);
  const passo = Math.ceil(n / (n > 12 ? 4 : 12));
  const extra = ponto.extra || (escolhida === maior ? melhor : null);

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
    <Cartao titulo={titulo} largura={largura}>
      <p className="dp-leitura">
        {ponto.nome}: <b>{reais(ponto.valor)}{sufixo}</b>{ponto.variacao != null && <> <Variacao valor={ponto.variacao} /></>}{extra && `, ${extra}`}
      </p>
      <div className={`dp-barras${comValor ? " dp-com-valor" : ""}${n > 7 ? " dp-muitas" : ""}${n > 12 ? " dp-finas" : ""}`} role="slider" tabIndex={0} aria-label={titulo}
        aria-valuemin={1} aria-valuemax={n} aria-valuenow={escolhida + 1}
        aria-valuetext={`${ponto.nome}: ${reais(ponto.valor)}${sufixo}${ponto.anterior != null ? `, antes ${reais(ponto.anterior)}` : ""}`}
        onPointerMove={(e) => { if (e.pointerType === "mouse") setConsulta(barraEm(e)); }} onPointerLeave={() => setConsulta(null)}
        onClick={(e) => setFixo(pontos[barraEm(e)].id)} onKeyDown={teclar}>
        <div className="dp-area" aria-hidden="true" style={{ "--dp-vao": `${12 / n}%` }}>
          {pontos.map((p, i) => (
            <span key={p.id} className={`dp-coluna${i === escolhida ? " dp-fixa" : ""}${i === consulta ? " dp-vista" : ""}`}>
              <span className="dp-barra" style={{ height: `${altura(p.valor)}%` }} />
              {p.anterior != null && <span className="dp-traco" style={{ bottom: `${altura(p.anterior)}%` }} />}
              {comValor && p.valor != null && <span className="dp-valor" style={{ bottom: `${Math.max(altura(p.valor), altura(p.anterior))}%` }}>{textoDaBarra(p.valor, n)}</span>}
            </span>
          ))}
          {visto && (
            <span className="dp-balao" style={posicaoDoBalao(consulta, n, Math.max(altura(visto.valor), altura(visto.anterior)))}>
              {visto.nome}<b>{reais(visto.valor)}{sufixo}</b>
              {visto.anterior != null && <>antes {reais(visto.anterior)}{visto.variacao != null && <> <Variacao valor={visto.variacao} /></>}</>}
            </span>
          )}
        </div>
        <div className="dp-eixo" aria-hidden="true">
          {pontos.map((p, i) => <span key={p.id}>{(n - 1 - i) % passo === 0 && <span>{p.rotulo}</span>}</span>)}
        </div>
      </div>
    </Cartao>
  );
}
