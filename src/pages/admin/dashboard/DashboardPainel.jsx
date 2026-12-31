import { useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import GraficoBarras from "./GraficoBarras.jsx";
import { Cartao, ListaDeBarras } from "./Pecas.jsx";
import { SEM_VALOR, inteiro, parteDe, pct, reais } from "./formatos.js";
import "./dashboardPainel.css";

const SEM_VENDA = "Nenhuma venda paga no período.";
const AVISOS_A_VISTA = 4;
const NENHUMA = () => false;

/** "02/12 a 31/12/2026" vira "02/12 a 31/12"; período que passa de um ano para o outro fica com os anos. */
const semAno = (texto) => texto.replace(/^(\d\d\/\d\d(?: a \d\d\/\d\d)?)\/\d{4}$/, "$1");
/** "de 02/12 a 31/12" ou, em um dia só, "em 31/12". */
const noPeriodo = (texto) => `${texto.includes(" a ") ? "de" : "em"} ${semAno(texto)}`;

/** "12,0% a mais", na cor de melhora ou piora. Sem percentual possível, mostra a diferença no próprio valor. */
function Mudanca({ par: [agora, antes], texto = reais }) {
  const diferenca = agora - antes;
  if (Math.abs(diferenca) < 0.005) return <span>Igual</span>;
  const percentual = variacaoPct(agora, antes);
  return <span className={`dp-mudanca ${diferenca > 0 ? "dp-bom" : "dp-ruim"}`}>{percentual != null ? pct(Math.abs(percentual)) : texto(Math.abs(diferenca))} a {diferenca > 0 ? "mais" : "menos"}</span>;
}

function Comparacao({ par, periodos: p, emHoje }) {
  if (par[1] == null) return p.motivo;
  const igual = Math.abs(par[0] - par[1]) < 0.005;
  return <><Mudanca par={par} /> {igual ? "a" : "que"} {emHoje ? "ontem até esta hora" : noPeriodo(p.antes)}</>;
}

function Numero({ rotulo, par: [agora, antes], texto = reais, semBase = "Sem comparação", aviso }) {
  return (
    <div>
      <p className="dp-apoio">{rotulo}</p>
      <p className="dp-valor">{agora == null ? SEM_VALOR : texto(agora)}</p>
      <p className="dp-detalhe">{agora == null || antes == null ? semBase : <Mudanca par={[agora, antes]} texto={texto} />}</p>
      {aviso && <p className="dp-detalhe">{aviso}</p>}
    </div>
  );
}

function Meta({ vendido, meta, aviso }) {
  const tem = meta > 0;
  const falta = meta - vendido;
  return (
    <div>
      <p className="dp-apoio">Meta do período</p>
      <p className="dp-valor">{tem ? `${Math.floor(parteDe(vendido, meta))}%` : SEM_VALOR}</p>
      <p className="dp-detalhe">{!tem ? aviso || "Não cadastrada" : falta > 0 ? `faltam ${reais(falta)}` : `passou em ${reais(-falta)}`}</p>
    </div>
  );
}

/** O quadro principal: quanto vendeu, contra o período anterior, os números de apoio e a evolução. */
function Vendas({ d, comFinanceiro }) {
  const i = d.indicadores;
  const { evolucao } = d.graficos;
  return (
    <section className="dp-cartao dp-vendas" aria-label="Vendas">
      <div className="dp-topo">
        <div>
          <p className="dp-apoio">Vendas {noPeriodo(d.periodos.agora)}</p>
          <p className="dp-total">{reais(i.faturamento[0])}</p>
          <p className="dp-apoio"><Comparacao par={i.faturamento} periodos={d.periodos} emHoje={d.emHoje} /></p>
        </div>
        <div className="dp-numeros">
          <Numero rotulo="Pedidos" par={i.pedidos} texto={inteiro} />
          <Numero rotulo="Valor por pedido" par={i.ticket} />
          {comFinanceiro && (
            <Numero rotulo="Sobrou (estimado)" par={i.resultado || [null, null]} semBase={d.avisos.resultado || (d.emHoje ? "Hoje não é comparado" : undefined)}
              aviso={i.resultado?.[0] != null && d.sobrouIncompleto && "Pode ter sobrado menos"} />
          )}
          <Meta vendido={i.faturamento[0]} meta={d.meta} aviso={d.avisos.meta} />
        </div>
      </div>
      {evolucao.pontos.length ? <GraficoBarras key={d.periodos.agora} emLinha {...evolucao} /> : <p className="dp-vazio">{SEM_VENDA}</p>}
    </section>
  );
}

function PrecisaDeVoce({ alertas, conferindo, podeAbrir, abrir }) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? alertas : alertas.slice(0, AVISOS_A_VISTA);
  return (
    <Cartao titulo="Precisa de você" vazio={alertas.length ? null : conferindo ? "Conferindo contas e notas…" : "Nada precisa de você agora."}>
      <ul className="dp-alertas">
        {visiveis.map((a) => {
          const destino = (a.destinos || []).find(podeAbrir);
          return (
            <li key={a.texto}>
              <span className={`dp-ponto${a.urgente ? " dp-urgente" : ""}`} aria-hidden="true" />
              <p><b>{a.texto}</b><span className="dp-detalhe">{a.detalhe}</span></p>
              {destino && <button type="button" onClick={() => abrir(destino)} aria-label={`${a.acao}: ${a.texto}`}>{a.acao}</button>}
            </li>
          );
        })}
      </ul>
      {alertas.length > AVISOS_A_VISTA && <button type="button" className="dp-mais" aria-expanded={todos} onClick={() => setTodos(!todos)}>{todos ? "Mostrar menos" : `Ver mais ${alertas.length - AVISOS_A_VISTA}`}</button>}
    </Cartao>
  );
}

function ProximosDias({ contas: c, aviso }) {
  if (!c) return <Cartao titulo="Próximos 7 dias" vazio={aviso || "Nenhuma conta em aberto."} />;
  return (
    <Cartao titulo="Próximos 7 dias">
      <p className={`dp-numero${c.saldo < 0 ? " dp-ruim" : ""}`}>{reais(c.saldo)}</p>
      <p className="dp-apoio">saldo previsto</p>
      <dl className="dp-contas">
        <div><dt>A receber</dt><dd>{reais(c.receber)}</dd></div>
        <div><dt>A pagar até {c.ate}</dt><dd>{reais(c.pagar)}</dd></div>
        <div><dt>Já vencidas</dt><dd className={c.vencidas > 0 ? "dp-ruim" : undefined}>{reais(c.vencidas)}</dd></div>
      </dl>
    </Cartao>
  );
}

/**
 * Dashboard em uma tela só: vendas, gráficos e, por fim, o que pede ação.
 * `podeAbrir(destino)` e `abrir(destino)`: telas liberadas para quem está usando ("contas-pagar", "relatorios:canais").
 */
export default function DashboardPainel({ dados: d, filtro, comFinanceiro = true, podeAbrir = NENHUMA, abrir, abaixoDoTopo, carregando }) {
  const quadros = d.graficos.ritmo.length + d.listas.length + (comFinanceiro ? 2 : 1);
  return (
    <div className="dp">
      <div className="dp-pagina">
        <header className="dp-cabeca">
          <h1>Dashboard</h1>
          {filtro && <FiltroPeriodo valor={filtro.periodo} onMudar={filtro.setPeriodo} ini={filtro.ini} fim={filtro.fim} onIni={filtro.setIni} onFim={filtro.setFim} className="w-full lg:w-auto" />}
        </header>
        {abaixoDoTopo}
        {carregando || (
          <>
            <Vendas d={d} comFinanceiro={comFinanceiro} />
            <div className={`dp-grade dp-quadros-${quadros}`}>
              {/* A chave do gráfico traz o período: ao trocar, o destaque volta para a maior barra. */}
              {d.graficos.ritmo.map((g) => <Cartao key={g.id} titulo={g.titulo} vazio={!g.pontos.length && SEM_VENDA}><GraficoBarras key={d.periodos.agora} {...g} /></Cartao>)}
              {d.listas.map((l) => <Cartao key={l.id} titulo={l.titulo} vazio={!l.itens.length && SEM_VENDA}><ListaDeBarras itens={l.itens} /></Cartao>)}
              <PrecisaDeVoce alertas={d.alertas} conferindo={d.conferindo} podeAbrir={podeAbrir} abrir={abrir} />
              {comFinanceiro && <ProximosDias contas={d.contasDaSemana} aviso={d.avisos.contas} />}
            </div>
            {d.atualizado && <p className="dp-detalhe dp-atualizado">{d.atualizado}</p>}
          </>
        )}
      </div>
    </div>
  );
}
