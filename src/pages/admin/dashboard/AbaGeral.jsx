import { ChevronRight } from "lucide-react";
import GraficoPrincipal from "./GraficoPrincipal.jsx";
import { Cartao, Indicador, Tabela, Variacao } from "./Pecas.jsx";
import { SEM_VALOR, inteiro, parteDe, pct, quantidade, reais } from "./formatos.js";
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";

/** Reais com os centavos menores, para o número grande caber no cartão. */
function Dinheiro({ valor }) {
  if (valor == null) return SEM_VALOR;
  const [cheio, centavos] = reais(valor).split(",");
  return <>{cheio}<small>,{centavos}</small></>;
}

const diferenca = ([agora, antes]) => (agora == null || antes == null ? null : agora - antes);

function Indicadores({ i }) {
  const emReais = (par) => ({ valor: <Dinheiro valor={par[0]} />, variacao: variacaoPct(par[0], par[1]), antes: par[1] == null ? null : reais(par[1]) });
  const emPontos = (par) => ({ variacao: diferenca(par), unidade: " p.p.", antes: par[1] == null ? null : pct(par[1]) });
  const [canceladosAgora, canceladosAntes] = i.cancelados;
  return (
    <section className={`dp-indicadores${i.resultado ? "" : " dp-cinco"}`} aria-label="Indicadores do período">
      <Indicador rotulo="Faturamento" {...emReais(i.faturamento)} />
      <Indicador rotulo="Pedidos pagos" valor={inteiro(i.pedidos[0])} variacao={variacaoPct(...i.pedidos)} antes={i.pedidos[1] == null ? null : inteiro(i.pedidos[1])} />
      <Indicador rotulo="Ticket médio" {...emReais(i.ticket)} />
      <Indicador rotulo="Margem bruta" valor={pct(i.margem[0])} {...emPontos(i.margem)} />
      {i.resultado && <Indicador rotulo="Resultado estimado" {...emReais(i.resultado)} />}
      <Indicador rotulo="Cancelamentos" menorMelhor {...emPontos(i.cancelamentos)}
        valor={<>{pct(i.cancelamentos[0])}{canceladosAgora > 0 && <small> · {inteiro(canceladosAgora)} {canceladosAgora === 1 ? "pedido" : "pedidos"}</small>}</>}
        antes={i.cancelamentos[1] == null ? null : `${pct(i.cancelamentos[1])} · ${inteiro(canceladosAntes)}`} />
    </section>
  );
}

function Meta({ meta, realizado, aviso }) {
  if (!(meta > 0)) return <Cartao titulo="Meta de faturamento" largura="solto" vazio={aviso || "Meta não cadastrada."} />;
  const parte = parteDe(realizado, meta);
  return (
    <Cartao titulo="Meta de faturamento" largura="solto">
      <p className="dp-frase"><span className="dp-destacado">{pct(parte)}</span> da meta do período</p>
      <div className="dp-trilho" role="img" aria-label={`${pct(parte)} da meta`}><span style={{ width: `${Math.min(100, parte)}%` }} /></div>
      <dl className="dp-pares">
        <dt>Realizado</dt><dd>{reais(realizado)}</dd>
        <dt>Meta</dt><dd>{reais(meta)}</dd>
        <dt>{realizado < meta ? "Falta" : "Acima da meta"}</dt><dd>{reais(Math.abs(meta - realizado))}</dd>
      </dl>
    </Cartao>
  );
}

function Alertas({ alertas, abrirAba }) {
  return (
    <Cartao titulo="Pontos de atenção" largura="cresce" vazio={alertas.length ? null : "Nada pede atenção neste período."}>
      <ul className="dp-alertas">
        {alertas.map((a) => (
          <li key={a.texto}>
            <button type="button" onClick={() => abrirAba(a.aba)}>
              <span><b>{a.texto}</b><span>{a.detalhe}</span></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

export default function AbaGeral({ d, abrirAba }) {
  const semVendas = d.qtdPagos > 0 ? null : "Nenhuma venda paga no período.";
  const i = d.indicadores;
  return (
    <>
      <Indicadores i={i} />
      <div className="dp-grade dp-depois">
        <GraficoPrincipal serie={d.serie} granularidade={d.granularidade} vazio={semVendas} />
        <div className="dp-pilha dp-4">
          <Meta meta={d.meta} realizado={d.faturamento} aviso={d.avisos.meta} />
          <Alertas alertas={d.alertas} abrirAba={abrirAba} />
        </div>
        <Cartao titulo="Canais de venda" largura="6" vazio={!d.canais}>
          <Tabela linhas={d.canais || []} colunas={[
            { titulo: "Canal", valor: (c) => c.rotulo },
            { titulo: "Pedidos", valor: (c) => inteiro(c.qtd) },
            { titulo: "Faturamento", valor: (c) => reais(c.valor) },
            { titulo: "Ticket", valor: (c) => reais(c.ticket), some: true },
            { titulo: "Variação", valor: (c) => <Variacao valor={c.variacao} /> },
          ]} total={["Total", inteiro(d.qtdPagos), reais(d.faturamento), reais(i.ticket[0]), <Variacao key="v" valor={variacaoPct(...i.faturamento)} />]} />
        </Cartao>
        <Cartao titulo="Produtos com maior faturamento" largura="6" vazio={!d.produtos}>
          <Tabela linhas={(d.produtos || []).slice(0, 5)} colunas={[
            { titulo: "Produto", valor: (p) => p.rotulo },
            { titulo: "Qtd.", valor: (p) => quantidade(p.qtd), some: true },
            { titulo: "Faturamento", valor: (p) => reais(p.valor) },
            { titulo: "Margem", valor: (p) => pct(p.margemPct) },
            { titulo: "Variação", valor: (p) => <Variacao valor={p.variacao} /> },
          ]} />
        </Cartao>
      </div>
    </>
  );
}
