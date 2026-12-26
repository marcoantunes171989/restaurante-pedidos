import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import { Cartao, Colunas, Indicador, Quadrado, Tabela, Variacao } from "./Pecas.jsx";
import { duracao, inteiro, media, parteDe, pct, quantidade, reais } from "./formatos.js";

const TONS = ["#EDF2F5", "#C9DBE4", "#8FB4C7", "#3A7896", "#012E46"];
const PRODUTOS_NA_TELA = 10;
const soma = (lista, k) => lista.reduce((s, x) => s + x[k], 0);

function Horarios({ horas }) {
  const maior = Math.max(...horas.map((h) => h.valor));
  const melhor = horas.findIndex((h) => h.valor === maior);
  return (
    <Cartao titulo="Vendas por horário" largura="7" apoio={`Melhor horário: ${horas[melhor].rotulo}, com média de ${reais(maior)} por dia`}>
      <div className={`dp-horas${horas.length > 14 ? " dp-muitas" : ""}`} role="img" aria-label="Colunas com o faturamento médio de cada hora">
        {horas.map((h, i) => (
          <div key={h.rotulo} title={`${h.rotulo}: ${reais(h.valor)} por dia`}>
            <span className="dp-topo">{h.valor > 0 ? inteiro(h.valor) : ""}</span>
            <span className={`dp-barra ${i === melhor ? "dp-laranja" : "dp-escura"}`} style={{ height: `${(h.valor / maior) * 76}%` }} />
            <span className="dp-eixo">{h.rotulo}</span>
          </div>
        ))}
      </div>
    </Cartao>
  );
}

function MapaDeCalor({ calor }) {
  const maior = Math.max(...calor.linhas.flatMap((l) => l.valores.map((v) => v || 0)));
  const colunas = { gridTemplateColumns: `32px repeat(${calor.horas.length}, minmax(0, 1fr))` };
  return (
    <Cartao titulo="Dias e horas de mais movimento" largura="5" apoio="Quanto mais escuro, mais pedidos">
      <div className={`dp-calor${calor.horas.length > 14 ? " dp-muitas" : ""}`} role="img" aria-label="Mapa de calor: mais escuro significa mais pedidos">
        {calor.linhas.map((l) => (
          <div key={l.dia} style={colunas}>
            <span>{l.dia.toLowerCase()}</span>
            {l.valores.map((v, i) => {
              const tom = v == null ? -1 : Math.min(4, Math.floor((v / maior) * 5));
              return <b key={calor.horas[i]} title={v == null ? undefined : `${l.dia} ${calor.horas[i]}: ${pedidosEmMedia(v)}`} style={{ backgroundColor: tom < 0 ? "#F6F8FA" : TONS[tom], color: tom > 2 ? "#FFFFFF" : "#012E46" }}>{media(v)}</b>;
            })}
          </div>
        ))}
        <div style={colunas}><span />{calor.horas.map((h) => <span key={h} className="dp-hora">{h.replace("h", "")}</span>)}</div>
      </div>
    </Cartao>
  );
}
const pedidosEmMedia = (v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pedidos em média`;

function Preparo({ preparo: p }) {
  if (!p) return <Cartao titulo="Tempo de preparo" largura="12" vazio="Nenhum pedido com início e fim de preparo registrados no período." />;
  return (
    <section className="dp-12 dp-indicadores" aria-label="Tempo de preparo">
      {/* O do meio, e não a média: um pedido esquecido em "preparo" não muda o número. Abaixo de 1 min não há base para percentual. */}
      <Indicador rotulo="Tempo típico de preparo" valor={duracao(p.metade)} menorMelhor variacao={p.anterior >= 1 ? variacaoPct(p.metade, p.anterior) : null} antes={p.anterior == null ? null : duracao(p.anterior)} />
      <Indicador rotulo="9 em cada 10 pedidos" valor={duracao(p.nove)} apoio="ficam prontos em até esse tempo" />
      <Indicador rotulo="Pedidos medidos" valor={inteiro(p.medidos)} apoio={`de ${inteiro(p.pedidos)} não cancelados, os que passaram por preparo e pronto`} />
    </section>
  );
}

const colunasDeParte = (nome, campo, titulo, texto, total) => [
  { titulo: nome, valor: (x) => x.rotulo },
  { titulo, valor: (x) => texto(x[campo]) },
  { titulo: "Parte", valor: (x) => pct(parteDe(x[campo], total)) },
];

export default function AbaVendas({ d }) {
  const cancelados = soma(d.cancelamentos || [], "qtd");
  const semBase = d.indicadores.faturamento[1] == null;
  return (
    <div className="dp-grade">
      {d.horas ? <Horarios horas={d.horas} /> : <Cartao titulo="Vendas por horário" largura="7" vazio />}
      {d.calor ? <MapaDeCalor calor={d.calor} /> : <Cartao titulo="Dias e horas de mais movimento" largura="5" vazio />}
      <Preparo preparo={d.preparo} />
      <Cartao titulo="Quanto cada produto vendeu e lucrou" largura="12" apoio="Lucro = venda menos o custo cadastrado do produto" vazio={!d.produtos}>
        <Tabela limite={PRODUTOS_NA_TELA} linhas={d.produtos || []} colunas={[
          { titulo: "Produto", valor: (p) => p.rotulo },
          { titulo: "Qtd.", valor: (p) => quantidade(p.qtd), some: true },
          { titulo: "Vendeu", valor: (p) => reais(p.valor) },
          { titulo: "Lucro", valor: (p) => reais(p.margem) },
          { titulo: "Margem", valor: (p) => pct(p.margemPct) },
          { titulo: "Variação", valor: (p) => <Variacao valor={p.variacao} />, some: true },
        ]} />
      </Cartao>
      <Cartao titulo={semBase ? "Canais de venda" : "Canais comparados com antes"} largura="12" vazio={!d.canais}>
        <Tabela linhas={d.canais || []} colunas={[
          { titulo: "Canal", valor: (c) => c.rotulo },
          { titulo: "Vendeu", valor: (c) => reais(c.valor) },
          ...(semBase ? [{ titulo: "Pedidos", valor: (c) => inteiro(c.qtd) }] : [
            { titulo: "Antes", valor: (c) => reais(c.anterior) },
            { titulo: "Variação", valor: (c) => <Variacao valor={c.variacao} /> },
          ]),
        ]} />
      </Cartao>
      <Cartao titulo="Clientes novos e que voltaram" largura="6" vazio={d.clientes ? null : "Nenhum cliente identificado no período."}>
        <p className="dp-legenda"><span><Quadrado cor="#012E46" /> Voltaram</span><span><Quadrado cor="#F38525" /> Novos</span></p>
        <Colunas altura="200px" texto={inteiro} nomes={["voltaram", "novos"]} descricao="Colunas de clientes novos e recorrentes"
          serie={(d.clientes || []).map((c) => ({ rotulo: c.rotulo, dica: c.dica, base: c.recorrentes, topo: c.novos }))} />
      </Cartao>
      <Cartao titulo="Por que cancelaram" largura="6" apoio={`${inteiro(cancelados)} ${cancelados === 1 ? "pedido" : "pedidos"}, ${pct(d.indicadores.cancelamentos[0])} do total`} vazio={d.cancelamentos ? null : "Nenhum cancelamento no período."}>
        <Tabela linhas={d.cancelamentos || []} colunas={colunasDeParte("Motivo", "qtd", "Pedidos", inteiro, cancelados)} total={["Total", inteiro(cancelados), "100%"]} />
      </Cartao>
    </div>
  );
}
