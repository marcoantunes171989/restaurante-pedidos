// Linha do período contra o período anterior, com a meta do dia. O valor de cada ponto aparece por extenso acima.
import { useState } from "react";
import { inteiro, marcasDoEixo, reais } from "./formatos.js";

const METRICAS = [
  { id: "faturamento", botao: "Faturamento", titulo: "Faturamento", agora: (p) => p.valor, antes: (p) => p.anterior, texto: reais },
  { id: "pedidos", botao: "Pedidos", titulo: "Pedidos pagos", agora: (p) => p.qtd, antes: (p) => p.anteriorQtd, texto: inteiro },
  { id: "ticket", botao: "Ticket médio", titulo: "Ticket médio", agora: (p) => (p.qtd ? p.valor / p.qtd : null), antes: (p) => (p.anteriorQtd ? p.anterior / p.anteriorQtd : null), texto: reais },
];
const LARGURA = 1000, ALTURA = 260;

/** Traço que pula os pontos sem valor (dia sem pedido não tem ticket). */
function traco(valores, x, y) {
  let ligado = false;
  return valores.map((v, i) => {
    if (v == null) { ligado = false; return ""; }
    const parte = `${ligado ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    ligado = true;
    return parte;
  }).join("");
}

function Amostra({ cor, tracejada }) {
  return <svg width="16" height="8" aria-hidden="true"><path d="M0 4H16" stroke={cor} strokeWidth={tracejada ? 2 : 2.5} strokeDasharray={tracejada ? "4 3" : undefined} /></svg>;
}

export default function GraficoPrincipal({ serie, granularidade, vazio }) {
  const [idMetrica, setMetrica] = useState("faturamento");
  const [foco, setFoco] = useState(null);
  const m = METRICAS.find((x) => x.id === idMetrica);
  const n = Math.max(serie.length, 1);
  const atual = serie.map(m.agora), antes = serie.map(m.antes);
  const metas = serie.map((p) => (m.id === "faturamento" ? p.meta ?? null : null));
  const temAntes = antes.some((v) => v != null), temMeta = metas.some((v) => v != null);
  const marcas = marcasDoEixo(Math.max(0, ...[...atual, ...antes, ...metas].filter((v) => v != null)), m.id === "pedidos");
  const teto = marcas.at(-1);
  const x = (i) => ((i + 0.5) / n) * LARGURA, y = (v) => ALTURA * (1 - v / teto);
  const i = foco != null && foco < serie.length ? foco : Math.max(0, atual.findLastIndex((v) => v != null));
  const ponto = serie[i];
  const passo = Math.ceil(n / 7);

  return (
    <section className="dp-cartao dp-8">
      <div className="dp-linha-titulo">
        <h2 className="pp-titulo-item">{m.titulo} por {granularidade}</h2>
        <div className="dp-metricas" role="group" aria-label="Indicador do gráfico">
          {METRICAS.map((x2) => <button key={x2.id} type="button" aria-pressed={x2.id === m.id} onClick={() => setMetrica(x2.id)}>{x2.botao}</button>)}
        </div>
      </div>
      {vazio ? <p className="dp-vazio">{vazio}</p> : (
        <>
          <div className="dp-leitura">
            <b>{ponto.dica}</b>
            <span><Amostra cor="#012E46" /> Atual <b>{m.texto(atual[i])}</b></span>
            {temAntes && <span><Amostra cor="#7D8F9C" tracejada /> Anterior <b>{m.texto(antes[i])}</b></span>}
            {temMeta && <span><Amostra cor="#F38525" /> Meta do dia <b>{reais(metas[i])}</b></span>}
          </div>
          <div className="dp-grafico">
            <div className="dp-eixo-y">
              {marcas.map((v) => <span key={v} style={{ top: `${100 - (v / teto) * 100}%` }}>{m.id === "pedidos" ? inteiro(v) : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}`}</span>)}
            </div>
            <div className="dp-area">
              <div className="dp-plano" onMouseLeave={() => setFoco(null)}>
                {marcas.map((v) => <span key={v} className="dp-grade-y" style={{ top: `${100 - (v / teto) * 100}%` }} />)}
                <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} preserveAspectRatio="none" role="img" aria-label={`${m.titulo} no período${temAntes ? " e no período anterior" : ""}`}>
                  {temMeta && <path d={traco(metas, x, y)} fill="none" stroke="#F38525" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
                  {temAntes && <path d={traco(antes, x, y)} fill="none" stroke="#7D8F9C" strokeWidth="1.75" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
                  <path d={traco(atual, x, y)} fill="none" stroke="#012E46" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="dp-cursor" style={{ left: `${x(i) / 10}%` }} />
                {atual[i] != null && <span className="dp-marca" style={{ left: `${x(i) / 10}%`, top: `${100 - (atual[i] / teto) * 100}%` }} />}
                {serie.map((p, k) => <span key={p.dica} className="dp-faixa" style={{ left: `${(k / n) * 100}%`, width: `${100 / n}%` }} onMouseEnter={() => setFoco(k)} onClick={() => setFoco(k)} />)}
              </div>
              <div className="dp-eixo-x">
                {serie.map((p, k) => ((n - 1 - k) % passo === 0 ? <span key={p.dica} style={{ left: `${x(k) / 10}%` }}>{p.rotulo}</span> : null))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
