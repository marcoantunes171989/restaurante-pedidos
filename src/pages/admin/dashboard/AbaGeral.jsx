import { ChevronRight } from "lucide-react";
import GraficoPrincipal from "./GraficoPrincipal.jsx";
import { Cartao, ListaDeBarras, Variacao } from "./Pecas.jsx";
import { SEM_VALOR, inteiro, parteDe, pct, quantidade, reais } from "./formatos.js";
import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";

/** A diferença dita por extenso: "R$ 120,00 a mais que antes". Sem base de comparação, diz isso. */
function frase([agora, antes], texto) {
  if (agora == null) return "Sem valor neste período";
  if (antes == null) return "Sem base para comparar";
  const diferenca = agora - antes;
  if (Math.abs(diferenca) < 0.005) return "Igual ao período anterior";
  return `${texto(Math.abs(diferenca))} a ${diferenca > 0 ? "mais" : "menos"} que antes`;
}

function Numero({ rotulo, par, texto = reais, explica, semBase }) {
  return (
    <div className="dp-cartao dp-numero-cartao">
      <p className="dp-rotulo">{rotulo}</p>
      <p className="dp-numero">{par[0] == null ? SEM_VALOR : texto(par[0])}</p>
      <p className="dp-comparacao">
        {variacaoPct(par[0], par[1]) != null && <Variacao valor={variacaoPct(par[0], par[1])} />} <span>{par[0] != null && par[1] == null && semBase ? semBase : frase(par, texto)}</span>
      </p>
      <p className="dp-antes">{explica}</p>
    </div>
  );
}

/** Ressalvas do "Sobrou", em uma faixa abaixo dos números: dentro do cartão elas esticavam os vizinhos e deixavam um vazio. */
function NotaDoSobrou({ avisos, aoVerMais }) {
  return (
    <div className={`dp-nota-sobrou${avisos.length ? " dp-com-aviso" : ""}`} role="group" aria-label="Sobre o valor que sobrou">
      <div>{avisos.length ? avisos.map((a) => <p key={a}>{a}</p>) : <p>Veja como chegamos ao valor que sobrou.</p>}</div>
      <button type="button" className="dp-mais" onClick={aoVerMais}>Ver a conta</button>
    </div>
  );
}

/** O que falta para o "Sobrou" ser confiável. */
function avisosDoResultado({ cobertura, semDespesas, resultado }) {
  const semCusto = resultado?.atual?.semCusto ?? 0;
  if (cobertura != null && cobertura <= 0) return ["Cadastre o custo dos produtos para ver este número."];
  return [
    cobertura != null && cobertura < 99.95 && `Só ${Math.floor(cobertura)}% das vendas têm custo cadastrado: ${semCusto > 0.005 ? `os ${reais(semCusto)} vendidos sem custo entram inteiros, e ` : ""}sobrou menos do que isto.`,
    semDespesas && "Nenhum gasto do dia a dia pago no período (fora impostos e insumos): pode ter sobrado menos.",
  ].filter(Boolean);
}

function Meta({ meta, realizado, aviso }) {
  if (!(meta > 0)) return <Cartao titulo="Meta de vendas" largura="4" vazio={aviso || "Meta não cadastrada."} />;
  const parte = parteDe(realizado, meta);
  return (
    <Cartao titulo="Meta de vendas" largura="4">
      <p className="dp-frase"><span className="dp-destacado">{pct(parte)}</span> da meta do período</p>
      <div className="dp-trilho" role="img" aria-label={`${pct(parte)} da meta`}><span style={{ width: `${Math.min(100, parte)}%` }} /></div>
      <dl className="dp-pares">
        <dt>Meta</dt><dd>{reais(meta)}</dd>
        <dt>{realizado < meta ? "Falta vender" : "Passou da meta em"}</dt><dd>{reais(Math.abs(meta - realizado))}</dd>
      </dl>
    </Cartao>
  );
}

function Atencao({ alertas, conferindo, semMais, abrirAba }) {
  return (
    <Cartao titulo="O que precisa da sua atenção" largura="12" vazio={alertas.length ? null : conferindo ? "Conferindo contas e notas…" : semMais ? "Nada além do aviso sobre o valor que sobrou." : "Nada pede atenção neste período."}>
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

/** Primeira aba: quanto vendeu, quanto sobrou, o que pede ação e de onde veio a venda. */
export default function AbaGeral({ d, abrirAba }) {
  const semVendas = d.qtdPagos > 0 ? null : "Nenhuma venda paga no período.";
  const i = d.indicadores;
  const parte = (v) => `${pct(parteDe(v, d.faturamento))} das vendas`;
  return (
    <>
      <section className={`dp-numeros${i.resultado ? "" : " dp-tres"}`} aria-label="Números do período">
        <Numero rotulo="Você vendeu" par={i.faturamento} explica="Só o que já foi pago" />
        <Numero rotulo="Pedidos pagos" par={i.pedidos} texto={inteiro} explica="Quantos pedidos foram pagos" />
        <Numero rotulo="Média por pedido" par={i.ticket} explica="Vendas divididas pelos pedidos" />
        {i.resultado && (
          <Numero rotulo="Sobrou (estimado)" par={i.resultado} explica="Vendas menos custos, impostos e despesas"
            semBase={d.emHoje ? "Hoje não é comparado: as despesas não têm hora" : null} />
        )}
        {i.resultado && <NotaDoSobrou avisos={avisosDoResultado(d)} aoVerMais={() => abrirAba("financeiro")} />}
      </section>
      <div className="dp-grade dp-depois">
        {/* O custo incompleto já está escrito na faixa do "Sobrou": uma informação em um só lugar. */}
        <Atencao alertas={i.resultado ? d.alertas.filter((a) => a.id !== "custo") : d.alertas} conferindo={d.conferindo} semMais={!!i.resultado && d.alertas.some((a) => a.id === "custo")} abrirAba={abrirAba} />
        <GraficoPrincipal serie={d.serie} granularidade={d.granularidade} vazio={semVendas} />
        <Meta meta={d.meta} realizado={d.faturamento} aviso={d.avisos.meta} />
        <Cartao titulo="Mais vendidos" largura="4" vazio={d.produtos ? null : semVendas || true} apoio="Os que mais trouxeram dinheiro">
          <ListaDeBarras itens={(d.produtos || []).slice(0, 5).map((p) => ({ rotulo: p.rotulo, valor: p.valor, texto: reais(p.valor), detalhe: `${quantidade(p.qtd)} ${p.qtd === 1 ? "vendido" : "vendidos"}` }))} />
        </Cartao>
        <Cartao titulo="Por onde você vendeu" largura="4" vazio={d.canais && d.faturamento > 0 ? null : semVendas || true}>
          <ListaDeBarras itens={(d.canais || []).map((c) => ({ rotulo: c.rotulo, valor: c.valor, texto: reais(c.valor), detalhe: `${inteiro(c.qtd)} ${c.qtd === 1 ? "pedido" : "pedidos"} · ${parte(c.valor)}` }))} />
        </Cartao>
        <Cartao titulo="Como o cliente pagou" largura="4" vazio={d.pagamentos ? null : semVendas || true}>
          <ListaDeBarras itens={(d.pagamentos || []).map((f) => ({ rotulo: f.rotulo, valor: f.valor, texto: reais(f.valor), detalhe: parte(f.valor) }))} />
        </Cartao>
      </div>
    </>
  );
}
