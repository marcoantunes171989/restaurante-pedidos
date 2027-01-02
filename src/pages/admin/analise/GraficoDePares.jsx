import { Mudanca } from "../../../components/painel/Cartao.jsx";
import { reais } from "../../../components/painel/valores.js";
import { maiorPonto } from "../dashboard/graficosDoPainel.js";
import { posicaoDoBalao, useEscolhaDeBarra } from "../../../components/painel/useEscolhaDeBarra.js";

const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Duas barras por ponto: antes (clara) e agora. O par em destaque fica fixo, com os dois valores escritos em cima. */
export default function GraficoDePares({ titulo, pontos }) {
  const { escolhida, consulta, controles } = useEscolhaDeBarra(pontos, maiorPonto(pontos));
  const teto = Math.max(...pontos.flatMap((p) => [p.valor, p.antes]));
  const altura = (v) => (Math.max(0, v) / teto) * 100;
  const ponto = pontos[escolhida];
  const visto = consulta != null ? pontos[consulta] : null;
  return (
    <>
      <p className="dp-leitura ag-leitura">
        <b>{maiuscula(ponto.nome)}</b>
        <span><i className="ag-agora" aria-hidden="true" />Agora <b>{reais(ponto.valor)}</b></span>
        <span><i aria-hidden="true" />Antes <b>{reais(ponto.antes)}</b></span>
        <Mudanca par={[ponto.valor, ponto.antes]} />
      </p>
      <div className="dp-barras dp-altas" {...controles} aria-label={titulo} aria-valuetext={`${ponto.nome}: agora ${reais(ponto.valor)}, antes ${reais(ponto.antes)}`}>
        <div className="dp-area" aria-hidden="true">
          {pontos.map((p, i) => (
            <span key={p.id} className={`dp-coluna ag-par${i === escolhida ? " dp-fixa" : ""}${i === consulta ? " dp-vista" : ""}`}>
              <span className="ag-antes" style={{ height: `${altura(p.antes)}%` }} />
              <span className="dp-barra" style={{ height: `${altura(p.valor)}%` }} />
            </span>
          ))}
          {visto && <span className="dp-balao" style={posicaoDoBalao(consulta, pontos.length, altura(Math.max(visto.valor, visto.antes)))}>{maiuscula(visto.nome)}<b>{reais(visto.valor)}</b>antes {reais(visto.antes)}</span>}
        </div>
        <div className="dp-eixo" aria-hidden="true">
          {pontos.map((p, i) => <span key={p.id} className={i === escolhida ? "dp-fixa" : undefined}>{p.rotuloLongo ? <><span className="ag-longo">{p.rotuloLongo}</span><span className="ag-curto">{p.rotulo}</span></> : p.rotulo}</span>)}
        </div>
      </div>
    </>
  );
}
