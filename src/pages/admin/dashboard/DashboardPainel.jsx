import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import GraficoBarras from "./GraficoBarras.jsx";
import { Cartao, Marca, Variacao } from "./Pecas.jsx";
import { SEM_VALOR, inteiro, parteDe, pct, reais } from "./formatos.js";
import "./dashboardPainel.css";

/** "02/12 a 31/12/2026": no celular o ano sai, a não ser que o período passe de um ano para o outro. */
function Datas({ texto }) {
  const [, dias, ano] = texto.match(/^(\d\d\/\d\d(?: a \d\d\/\d\d)?)(\/\d{4})$/) || [null, texto, ""];
  return <p className="dp-datas">{dias}{ano && <span className="dp-ano">{ano}</span>}</p>;
}

/** Os dois períodos lado a lado, com as mesmas marcas das barras. Sem com o que comparar, diz o motivo. */
function PeriodosComparados({ periodos: p }) {
  return (
    <section className="dp-cartao dp-periodos" aria-label="Períodos comparados">
      <div>
        <p className="dp-apoio"><Marca tipo="agora" />Este período</p>
        <Datas texto={p.agora} />
        <p className="dp-apoio dp-so-celular">{p.duracao}</p>
      </div>
      {p.antes ? (
        <>
          <span className="dp-apoio dp-versus">comparado com</span>
          <div>
            <p className="dp-apoio"><Marca tipo="antes" />Período anterior</p>
            <Datas texto={p.antes} />
            <p className="dp-apoio dp-so-celular">{p.regra}</p>
          </div>
          <p className="dp-apoio dp-regra">{p.duracao} em cada período<br />{p.regra}</p>
        </>
      ) : <p className="dp-apoio dp-sem-antes">{p.motivo}</p>}
    </section>
  );
}

/** "▲ 12,0% R$ 5.176,90 a mais": o quanto mudou, em percentual e no valor. */
function Mudanca({ par: [agora, antes], texto }) {
  if (agora == null || antes == null) return null;
  const diferenca = agora - antes;
  if (Math.abs(diferenca) < 0.005) return <span>Igual ao período anterior</span>;
  const percentual = variacaoPct(agora, antes);
  return <span>{percentual != null && <><Variacao valor={percentual} /> </>}{texto(Math.abs(diferenca))} a {diferenca > 0 ? "mais" : "menos"}</span>;
}

const Antes = ({ valor, texto }) => <span><Marca tipo="antes" />Antes: <b>{texto(valor)}</b></span>;

function Vendas({ par, hoje, meta, avisoMeta }) {
  const parte = parteDe(par[0], meta);
  return (
    <section className="dp-cartao dp-vendas" aria-label="Vendas">
      <div>
        <p className="dp-linha"><b>Vendas</b>{hoje != null && <span>Hoje: <b>{reais(hoje)}</b></span>}</p>
        <p className="dp-numero-grande">{reais(par[0])}</p>
        <p className="dp-linha dp-apoio">{par[1] == null ? "Só o que já foi pago" : <><Mudanca par={par} texto={reais} /><Antes valor={par[1]} texto={reais} /></>}</p>
      </div>
      {meta > 0 ? (
        <div>
          <div className="dp-trilho" role="img" aria-label={`${pct(parte)} da meta`}><span style={{ width: `${Math.min(100, parte)}%` }} /></div>
          <p className="dp-linha dp-apoio"><span><b>{Math.floor(parte)}%</b> da meta de {reais(meta)}</span><span>{par[0] < meta ? "faltam" : "passou em"} <b>{reais(Math.abs(meta - par[0]))}</b></span></p>
        </div>
      ) : <p className="dp-apoio dp-sem-meta">{avisoMeta || "Meta não cadastrada."}</p>}
    </section>
  );
}

function Numero({ rotulo, par, texto = reais, semBase = "Sem comparação", aviso }) {
  return (
    <section className="dp-cartao dp-numero-cartao" aria-label={rotulo}>
      <p className="dp-rotulo">{rotulo}</p>
      <p className="dp-numero">{par[0] == null ? SEM_VALOR : texto(par[0])}</p>
      <p className="dp-apoio"><Mudanca par={par} texto={texto} /></p>
      {aviso && <p className="dp-apoio dp-aviso">{aviso}</p>}
      <p className="dp-apoio dp-antes">{par[1] == null ? semBase : <Antes valor={par[1]} texto={texto} />}</p>
    </section>
  );
}

function PrecisaDeVoce({ alertas, conferindo, podeAbrir, abrir, largura }) {
  const urgentes = alertas.filter((a) => a.urgente).length;
  return (
    <Cartao titulo="Precisa de você" lado={urgentes > 0 && `${urgentes} ${urgentes === 1 ? "urgente" : "urgentes"}`} largura={largura}
      vazio={alertas.length ? null : conferindo ? "Conferindo contas e notas…" : "Nada precisa de você agora."}>
      <ul className="dp-alertas">
        {alertas.map((a) => {
          const destino = (a.destinos || []).find(podeAbrir);
          return (
            <li key={a.texto}>
              <span className={`dp-ponto${a.urgente ? " dp-urgente" : ""}`} aria-hidden="true" />
              <p><b>{a.texto}</b><span className="dp-apoio">{a.detalhe}</span></p>
              {destino && <button type="button" onClick={() => abrir(destino)} aria-label={`${a.acao}: ${a.texto}`}>{a.acao}</button>}
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

function ContasDaSemana({ contas: c, aviso }) {
  if (!c) return <Cartao titulo="Contas dos próximos 7 dias" largura="4" vazio={aviso || "Nenhuma conta em aberto."} />;
  return (
    <Cartao titulo="Contas dos próximos 7 dias" largura="4">
      <dl className="dp-contas">
        <div><dt>A receber</dt><dd>{reais(c.receber)}</dd></div>
        <div><dt>A pagar até {c.ate}</dt><dd>{reais(c.pagar)}</dd></div>
        <div><dt>Já vencidas</dt><dd className={c.vencidas > 0 ? "dp-ruim" : undefined}>{reais(c.vencidas)}</dd></div>
        <div className="dp-saldo"><dt>Saldo previsto</dt><dd className={c.saldo < 0 ? "dp-ruim" : "dp-bom"}>{reais(c.saldo)}</dd></div>
      </dl>
    </Cartao>
  );
}

/** Largura de cada gráfico em 12 colunas: a primeira linha é da evolução; a segunda se divide entre os que sobraram. */
function larguraDoGrafico(id, ids) {
  if (id === "evolucao") return ids.includes("horario") ? "8" : "12";
  if (id === "horario") return "4";
  return ids.includes("semana") ? "4" : "6";
}

const NENHUMA = () => false;

/**
 * Dashboard em uma tela só: períodos, números, gráficos e, por fim, o que pede ação.
 * `podeAbrir(destino)` e `abrir(destino)`: telas liberadas para quem está usando ("contas-pagar", "relatorios:canais").
 */
export default function DashboardPainel({ dados: d, filtro, comFinanceiro = true, podeAbrir = NENHUMA, abrir, abaixoDoTopo, carregando }) {
  const i = d.indicadores;
  const ids = d.graficos.map((g) => g.id);
  const compara = !!d.periodos.antes;
  return (
    <div className="dp">
      <div className="dp-pagina">
        <header className="dp-cabeca">
          <div>
            <h1>Dashboard</h1>
            {d.atualizado && <p className="dp-apoio">{d.atualizado}</p>}
          </div>
          {filtro && <FiltroPeriodo valor={filtro.periodo} onMudar={filtro.setPeriodo} ini={filtro.ini} fim={filtro.fim} onIni={filtro.setIni} onFim={filtro.setFim} className="w-full lg:w-auto" />}
        </header>
        {abaixoDoTopo}
        {carregando || (
          <div className="dp-grade">
            <PeriodosComparados periodos={d.periodos} />
            <div className={`dp-numeros${comFinanceiro ? "" : " dp-tres"}`}>
              <Vendas par={i.faturamento} hoje={d.vendidoHoje} meta={d.meta} avisoMeta={d.avisos.meta} />
              <Numero rotulo="Pedidos" par={i.pedidos} texto={inteiro} />
              <Numero rotulo="Média por pedido" par={i.ticket} />
              {comFinanceiro && (
                <Numero rotulo="Sobrou (estimado)" par={i.resultado || [null, null]} semBase={d.avisos.resultado || (d.emHoje ? "Hoje não é comparado" : undefined)}
                  aviso={i.resultado?.[0] != null && d.sobrouIncompleto ? "Pode ter sobrado menos" : null} />
              )}
            </div>
            {/* A chave traz o período: ao trocar, o destaque volta para a maior barra. */}
            {d.graficos.map((g) => <GraficoBarras key={`${g.id}:${d.periodos.agora}`} {...g} largura={larguraDoGrafico(g.id, ids)} vazio={d.qtdPagos > 0 ? null : "Nenhuma venda paga no período."} />)}
            {d.qtdPagos > 0 && (
              <p className="dp-legenda dp-apoio">
                <span><Marca tipo="agora" />Este período</span>
                {compara && <span><Marca tipo="antes" />Período anterior</span>}
                <span><Marca tipo="fixa" />Destaque fixo (toque em outra barra para trocar)</span>
              </p>
            )}
            <PrecisaDeVoce alertas={d.alertas} conferindo={d.conferindo} podeAbrir={podeAbrir} abrir={abrir} largura={comFinanceiro ? "8" : "12"} />
            {comFinanceiro && <ContasDaSemana contas={d.contasDaSemana} aviso={d.avisos.contas} />}
          </div>
        )}
      </div>
    </div>
  );
}
