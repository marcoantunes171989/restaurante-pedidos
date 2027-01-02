import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import GraficoBarras from "../../../components/painel/GraficoBarras.jsx";
import { Cartao, Mudanca } from "../../../components/painel/Cartao.jsx";
import { SEM_VALOR, inteiro, pct, reais } from "../../../components/painel/valores.js";
import GraficoDePares from "./GraficoDePares.jsx";
import "../../../components/painel/estilos/base.css";
import "./analise.css";

const SEM_VENDA = "Nenhuma venda paga no período.";
const comSinal = (v) => `${v < 0 ? "−" : "+"} ${reais(Math.abs(v))}`;
const sentido = (v) => (v < 0 ? "a menos" : "a mais");

/** "Subiram 14,3%"; sem base para percentual, o próprio valor vendido. */
function manchete([agora, antes]) {
  const variacao = variacaoPct(agora, antes);
  if (variacao == null) return reais(agora);
  return Math.abs(agora - antes) < 0.005 ? "Ficaram iguais" : `${variacao > 0 ? "Subiram" : "Caíram"} ${pct(Math.abs(variacao))}`;
}

function Causas({ causas: c, diferenca }) {
  const plural = Math.abs(c.pedidos) === 1 ? "pedido" : "pedidos";
  return (
    <div className="ag-causas">
      <p className="dp-apoio">{diferenca < 0 ? `De onde veio a queda de ${reais(-diferenca)}` : `De onde vieram os ${reais(diferenca)} a mais`}</p>
      <p><span>{c.pedidos ? `${inteiro(Math.abs(c.pedidos))} ${plural} ${sentido(c.pedidos)}` : "Mesma quantidade de pedidos"}</span><b>{comSinal(c.porPedidos)}</b></p>
      <p><span>{Math.abs(c.valor) < 0.005 ? "Mesmo valor por pedido" : `Cada pedido valeu ${reais(Math.abs(c.valor))} ${sentido(c.valor)}`}</span><b>{comSinal(c.porValor)}</b></p>
    </div>
  );
}

function Vendas({ d }) {
  const [agora, antes] = d.vendas;
  const { pontos, compara } = d.evolucao;
  const mudou = antes != null && Math.abs(agora - antes) >= 0.005;
  return (
    <section className="dp-cartao dp-vendas" aria-label="Vendas nos dois períodos">
      <div className="dp-topo">
        <div>
          <p className="dp-apoio">Suas vendas</p>
          <p className="dp-total">{manchete(d.vendas)}</p>
          <p className="ag-resumo">{antes == null ? d.semBase : <><b>{reais(agora)}</b> agora, {reais(antes)} antes</>}</p>
        </div>
        {mudou && d.causas && <Causas causas={d.causas} diferenca={agora - antes} />}
      </div>
      {!pontos.length ? <p className="dp-vazio">{SEM_VENDA}</p>
        : compara ? <GraficoDePares key={d.datas.agora} titulo="Vendas de agora e de antes" pontos={pontos} />
          : <GraficoBarras key={d.datas.agora} emLinha titulo="Vendas do período" melhor="Maior valor" pontos={pontos} />}
    </section>
  );
}

function OQueMudou({ indicadores }) {
  const valor = (v, texto) => (v == null ? SEM_VALOR : texto(v));
  return (
    <Cartao titulo="O que mudou">
      <table className="ag-tabela">
        <thead><tr><th scope="col"><span className="sr-only">Indicador</span></th><th scope="col">Antes</th><th scope="col">Agora</th><th scope="col">Mudança</th></tr></thead>
        <tbody>
          {indicadores.map(({ rotulo, par, texto, menosEhBom }) => (
            <tr key={rotulo}>
              <th scope="row">{rotulo}</th>
              <td className="ag-col-antes">{valor(par[1], texto)}</td>
              <td className="ag-col-agora">{valor(par[0], texto)}</td>
              <td className="ag-col-mudanca">{par.includes(null) ? "Sem comparação" : <Mudanca par={par} texto={texto} menosEhBom={menosEhBom} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Cartao>
  );
}

function EmResumo({ frases, semBase, podeAbrir, abrir }) {
  return (
    <Cartao titulo="Em resumo" vazio={!frases.length && (semBase || "Nada mudou de um período para o outro.")}>
      <ul className="dp-alertas ag-frases">
        {frases.map((f) => {
          const destino = (f.destinos || []).find(podeAbrir);
          return (
            <li key={f.texto}>
              <span className={`dp-ponto${f.bom ? " ag-bom" : ""}`} aria-hidden="true" />
              <p><b>{f.texto}</b><span className="dp-detalhe">{f.detalhe}</span></p>
              {destino && <button type="button" onClick={() => abrir(destino)} aria-label={`${f.acao}: ${f.texto}`}>{f.acao}</button>}
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

function Produtos({ titulo, itens, vazio }) {
  const maior = Math.abs(itens[0]?.diferenca || 1);
  return (
    <Cartao titulo={titulo} vazio={!itens.length && vazio}>
      <ul className="dp-lista">
        {itens.map((x) => (
          <li key={x.rotulo}>
            <p className="dp-linha"><span>{x.rotulo}</span><Mudanca emValor par={[x.atual, x.anterior]} /></p>
            <p className="dp-detalhe">{reais(x.atual)} agora, {reais(x.anterior)} antes</p>
            <div className="dp-trilho" aria-hidden="true"><span style={{ width: `${(Math.abs(x.diferenca) / maior) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

function Grupo({ titulo, itens, compara }) {
  const maior = Math.max(...itens.map((x) => Math.max(x.atual, x.anterior)), 1);
  return (
    <Cartao titulo={titulo} vazio={!itens.length && SEM_VENDA}>
      <ul className="dp-lista ag-pares">
        {itens.map((x) => (
          <li key={x.rotulo}>
            <p className="dp-linha"><span>{x.rotulo}</span><b>{reais(x.atual)}</b></p>
            <div className="ag-barra-agora" style={{ width: `${(x.atual / maior) * 100}%` }} aria-hidden="true" />
            {compara && <div className="ag-barra-antes" style={{ width: `${(x.anterior / maior) * 100}%` }} aria-hidden="true" />}
            {compara && <p className="dp-linha dp-detalhe"><span>antes {reais(x.anterior)}</span><Mudanca par={[x.atual, x.anterior]} /></p>}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

/** Análise Gerencial: as vendas melhoraram ou pioraram, e por quê (docs/dev/analise-gerencial.md). */
export default function AnalisePainel({ dados: d, filtro, podeAbrir, abrir, abaixoDoTopo, carregando }) {
  const compara = d.vendas[1] != null;
  return (
    <div className="dp ag">
      <div className="dp-pagina">
        <header className="dp-cabeca">
          <div>
            <h1>Análise Gerencial</h1>
            <p className="dp-apoio" data-testid="periodos-comparados">{d.datas.agora}{compara && ` comparado com ${d.datas.antes}`}</p>
          </div>
          <FiltroPeriodo valor={filtro.periodo} onMudar={filtro.setPeriodo} ini={filtro.ini} fim={filtro.fim} onIni={filtro.setIni} onFim={filtro.setFim} className="w-full lg:w-auto" />
        </header>
        {abaixoDoTopo}
        {carregando || (
          <>
            <Vendas d={d} />
            <div className="dp-grade ag-grade">
              <OQueMudou indicadores={d.indicadores} />
              <EmResumo frases={d.frases} semBase={d.semBase} podeAbrir={podeAbrir} abrir={abrir} />
              {compara && <Produtos titulo="Produtos que cresceram" itens={d.produtos.altas} vazio="Nenhum produto vendeu mais que antes." />}
              {compara && <Produtos titulo="Produtos que caíram" itens={d.produtos.quedas} vazio="Nenhum produto vendeu menos que antes." />}
              {d.grupos.map((g) => <Grupo key={g.id} titulo={g.titulo} itens={g.itens} compara={compara} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
