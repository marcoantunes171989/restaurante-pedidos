import GraficoBarras from "../../../components/painel/GraficoBarras.jsx";
import { Cartao, Mudanca } from "../../../components/painel/Cartao.jsx";
import { SEM_VALOR, reais } from "../../../components/painel/valores.js";

const SEM_DADOS = "Nenhum movimento no período.";

/** Número com comparação (`par`) ou com um texto pronto embaixo (`detalhe`). */
function Numero({ rotulo, par, texto = reais, valor, detalhe, vazio, ruim, menosEhBom, emValor }) {
  const [agora, antes] = par || [];
  return (
    <div>
      <p className="dp-apoio">{rotulo}</p>
      <p className="dp-valor">{par ? (agora == null ? SEM_VALOR : texto(agora)) : valor}</p>
      <p className={`dp-detalhe${ruim ? " dp-ruim" : ""}`}>{!par ? detalhe : agora == null ? vazio || "Sem dados" : antes == null ? "Sem comparação" : <Mudanca par={par} texto={texto} menosEhBom={menosEhBom} emValor={emValor} />}</p>
    </div>
  );
}

function Topo({ topo: t, semBase }) {
  const { par, texto = reais } = t;
  return (
    <div>
      <p className="dp-apoio">{t.rotulo}</p>
      <p className="dp-total">{par ? (par[0] == null ? SEM_VALOR : texto(par[0])) : t.valor}</p>
      <p className="dp-apoio">{!par ? t.detalhe : par[0] == null ? "Nada no período" : par[1] == null ? semBase : <Mudanca par={par} texto={texto} menosEhBom={t.menosEhBom} emValor={t.emValor} depois=" que no período anterior" igual="Igual ao período anterior" />}</p>
    </div>
  );
}

/** Barras deitadas proporcionais à maior, que fica escura onde estiver. */
export function Barras({ itens, texto = reais }) {
  const maior = Math.max(...itens.map((x) => x.valor));
  const qual = itens.findIndex((x) => x.valor === maior);
  return (
    <ul className="dp-lista rs-barras">
      {itens.map((x, i) => (
        <li key={`${x.nome}-${i}`} className={i === qual ? "rs-maior" : undefined}>
          <p className="dp-linha"><span>{x.nome}{x.nota && <> <span className="dp-detalhe">{x.nota}</span></>}</span><b>{texto(x.valor)}</b></p>
          <div className="dp-trilho" aria-hidden="true"><span style={{ width: `${maior > 0 ? (Math.max(0, x.valor) / maior) * 100 : 0}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

function EmResumo({ titulo = "Em resumo", vazio = SEM_DADOS, avisos, podeAbrir, abrir }) {
  return (
    <Cartao titulo={titulo} vazio={!avisos.length && vazio}>
      <ul className="dp-alertas">
        {avisos.map((a) => (
          <li key={a.id || a.texto}>
            <span className={`dp-ponto${a.bom ? " rs-bom" : ""}`} aria-hidden="true" />
            <p><b>{a.texto}</b><span className="dp-detalhe">{a.detalhe}</span></p>
            {a.abrir && podeAbrir(a.abrir) && <button type="button" onClick={() => abrir(a.abrir)} aria-label={`${a.botao || "Ver"}: ${a.texto}`}>{a.botao || "Ver"}</button>}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

/** A leitura gerencial de uma tela de Resultados: número principal, gráfico, resumo e dois quadros. */
export default function Painel({ dados: d, semBase, chave, podeAbrir, abrir }) {
  const pontos = d.grafico.pontos.some((p) => p.valor > 0) ? d.grafico.pontos : [];
  return (
    <>
      <section className="dp-cartao dp-vendas" aria-label="Resumo do período">
        <div className="dp-topo">
          <Topo topo={d.topo} semBase={semBase} />
          <div className="dp-numeros">{d.numeros.map((n) => <Numero key={n.rotulo} {...n} />)}</div>
        </div>
        {pontos.length ? <GraficoBarras key={chave} emLinha titulo={d.grafico.titulo} melhor={d.grafico.melhor} pontos={pontos} texto={d.grafico.texto} /> : <p className="dp-vazio">{d.grafico.vazio || SEM_DADOS}</p>}
      </section>
      <div className="dp-grade rs-grade">
        <EmResumo {...d.resumo} avisos={d.avisos.slice(0, d.resumo ? 5 : 4)} podeAbrir={podeAbrir} abrir={abrir} />
        {d.quadros.map((q) => <Cartao key={q.titulo} titulo={q.titulo} vazio={!q.itens.length && (q.vazio || SEM_DADOS)}><Barras itens={q.itens} texto={q.texto} /></Cartao>)}
      </div>
    </>
  );
}
