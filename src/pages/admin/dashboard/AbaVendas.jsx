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
    <Cartao titulo="Faturamento médio por horário" largura="7" apoio={`Melhor horário: ${horas[melhor].rotulo}, com média de ${reais(maior)} por dia`}>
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
    <Cartao titulo="Pedidos por dia da semana e hora" largura="5" apoio="Média de pedidos pagos em cada hora">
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
    <section className="dp-12 dp-indicadores dp-quatro" aria-label="Tempo de preparo">
      <Indicador rotulo="Tempo médio de preparo" valor={duracao(p.media)} menorMelhor variacao={variacaoPct(p.media, p.anterior)} antes={p.anterior == null ? null : duracao(p.anterior)} />
      <Indicador rotulo="Metade dos pedidos" valor={duracao(p.metade)} apoio="fica pronta em até esse tempo" />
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
  return (
    <div className="dp-grade">
      {d.horas ? <Horarios horas={d.horas} /> : <Cartao titulo="Faturamento médio por horário" largura="7" vazio />}
      {d.calor ? <MapaDeCalor calor={d.calor} /> : <Cartao titulo="Pedidos por dia da semana e hora" largura="5" vazio />}
      <Preparo preparo={d.preparo} />
      <Cartao titulo="Produtos: venda e margem" largura="12" vazio={!d.produtos}>
        <Tabela larguraMinima="760px" limite={PRODUTOS_NA_TELA} linhas={d.produtos || []} colunas={[
          { titulo: "Produto", valor: (p) => p.rotulo },
          { titulo: "Qtd.", valor: (p) => quantidade(p.qtd) },
          { titulo: "Preço médio", valor: (p) => reais(p.precoMedio) },
          { titulo: "Faturamento", valor: (p) => reais(p.valor) },
          { titulo: "Participação", valor: (p) => pct(p.participacao) },
          { titulo: "Margem (R$)", valor: (p) => reais(p.margem) },
          { titulo: "Margem (%)", valor: (p) => pct(p.margemPct) },
          { titulo: "Variação", valor: (p) => <Variacao valor={p.variacao} /> },
        ]} />
      </Cartao>
      <Cartao titulo="Formas de pagamento" largura="4" vazio={!d.pagamentos}>
        <Tabela linhas={d.pagamentos || []} colunas={colunasDeParte("Forma", "valor", "Valor", reais, d.faturamento)} total={["Total", reais(d.faturamento), "100%"]} />
      </Cartao>
      <Cartao titulo="Clientes atendidos" largura="4" vazio={d.clientes ? null : "Nenhum cliente identificado no período."}>
        <p className="dp-legenda"><span><Quadrado cor="#012E46" /> Recorrentes</span><span><Quadrado cor="#F38525" /> Novos</span></p>
        <Colunas altura="200px" texto={inteiro} nomes={["recorrentes", "novos"]} descricao="Colunas de clientes novos e recorrentes"
          serie={(d.clientes || []).map((c) => ({ rotulo: c.rotulo, dica: c.dica, base: c.recorrentes, topo: c.novos }))} />
      </Cartao>
      <Cartao titulo="Cancelamentos por motivo" largura="4" vazio={d.cancelamentos ? null : "Nenhum cancelamento no período."}>
        <Tabela linhas={d.cancelamentos || []} colunas={colunasDeParte("Motivo", "qtd", "Pedidos", inteiro, cancelados)} total={["Total", inteiro(cancelados), "100%"]} />
      </Cartao>
    </div>
  );
}
