import { Cartao, Colunas, Quadrado, Tabela } from "./Pecas.jsx";
import { inteiro, parteDe, pct, reais } from "./formatos.js";

const soma = (lista, k) => lista.reduce((s, x) => s + x[k], 0);
const SEM_NOTAS = "Nenhuma nota no período.";

function Situacao({ n }) {
  const forte = (v, tom) => (v > 0 ? <span className={`dp-forte ${tom}`}>{inteiro(v)}</span> : inteiro(v));
  const linhas = [
    { rotulo: "Autorizadas", valor: inteiro(n.autorizadas) },
    ...(n.canceladas > 0 ? [{ rotulo: "Canceladas depois de autorizar", valor: inteiro(n.canceladas) }] : []),
    { rotulo: "Em contingência", valor: forte(n.contingencia, "dp-aviso") },
    { rotulo: "Rejeitadas", valor: forte(n.rejeitadas, "dp-ruim") },
    { rotulo: "Aguardando envio", valor: inteiro(n.aguardando) },
    ...(n.outras > 0 ? [{ rotulo: "Outras situações", valor: inteiro(n.outras) }] : []),
  ];
  return (
    <Cartao titulo="Situação das notas" largura="4">
      <p className="dp-frase"><span className="dp-destacado">{pct(parteDe(n.autorizadas + n.canceladas, n.emitidas))}</span> aceitas pela SEFAZ</p>
      <Tabela linhas={linhas} colunas={[{ titulo: "Situação", valor: (x) => x.rotulo }, { titulo: "Notas", valor: (x) => x.valor }]} total={["Emitidas", inteiro(n.emitidas)]} />
    </Cartao>
  );
}

function FaturamentoComNota({ c }) {
  const comNota = c.nfce + c.nfe;
  const passou = comNota > c.total + 0.005;
  const cheio = Math.max(c.total, comNota);
  const linhas = [
    { rotulo: "NFC-e", valor: c.nfce, cor: "#012E46" },
    { rotulo: "NF-e", valor: c.nfe, cor: "#F38525" },
    { rotulo: "Sem nota", valor: Math.max(c.total - comNota, 0), cor: "#C3CDD5" },
  ];
  return (
    <Cartao titulo="Faturamento com nota fiscal" largura="12">
      <div className="dp-composicao" role="img" aria-label={`${pct(parteDe(Math.min(comNota, c.total), c.total))} do faturamento tem nota`}>
        {linhas.slice(0, 2).map((l) => <span key={l.rotulo} style={{ width: `${(l.valor / cheio) * 100}%`, backgroundColor: l.cor }} />)}
      </div>
      <Tabela linhas={linhas} colunas={[
        { titulo: "Documento", valor: (l) => <><Quadrado cor={l.cor} /> {l.rotulo}</> },
        { titulo: "Valor", valor: (l) => reais(l.valor) },
        { titulo: "Parte do faturamento", valor: (l) => pct(parteDe(l.valor, c.total)) },
      ]} total={["Faturamento", reais(c.total), "100%"]} />
      {passou && <p className="dp-nota">As notas somam mais do que o faturamento, porque há nota de venda de outro período ou de operação que não é venda paga.</p>}
    </Cartao>
  );
}

export default function AbaFiscal({ d }) {
  const { avisos } = d;
  const dias = d.notasDia || [];
  const temNotas = d.notas?.emitidas > 0;
  return (
    <div className="dp-grade">
      <Cartao titulo={`Notas emitidas por ${d.granularidade}`} largura="8" vazio={avisos.notasDia || (temNotas ? null : SEM_NOTAS)}>
        <p className="dp-legenda"><span><Quadrado cor="#012E46" /> NFC-e <b>{inteiro(soma(dias, "nfce"))}</b></span><span><Quadrado cor="#F38525" /> NF-e <b>{inteiro(soma(dias, "nfe"))}</b></span></p>
        <Colunas altura="260px" estreitas={dias.length > 15} texto={inteiro} nomes={["NFC-e", "NF-e"]} descricao="Colunas de notas emitidas"
          serie={dias.map((x) => ({ rotulo: x.rotulo, dica: x.dica, base: x.nfce, topo: x.nfe }))} />
      </Cartao>
      {temNotas ? <Situacao n={d.notas} /> : <Cartao titulo="Situação das notas" largura="4" vazio={avisos.notas || SEM_NOTAS} />}
      {d.comNota?.total > 0 ? <FaturamentoComNota c={d.comNota} /> : <Cartao titulo="Faturamento com nota fiscal" largura="12" vazio={avisos.cobertura || true} />}
    </div>
  );
}
