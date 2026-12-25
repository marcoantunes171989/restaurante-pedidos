import { variacaoPct } from "../../../lib/relatorios/analiseVendas.js";
import { Cartao, Tabela, Variacao } from "./Pecas.jsx";
import { parteDe, pct, reais } from "./formatos.js";

const soma = (lista, k) => lista.reduce((s, x) => s + x[k], 0);
const negativo = (v) => (v ? -v : v);

function notaDoResultado(cobertura) {
  const custo = cobertura == null ? ""
    : cobertura <= 0 ? "Nenhum produto vendido tem custo cadastrado, por isso não há margem nem resultado. "
      : cobertura < 99.95 ? `Custo conhecido em ${Math.floor(cobertura)}% das vendas: o que falta fica fora da margem e deixa o resultado maior do que é. ` : "";
  return `${custo}Compra de insumos não entra em despesas, porque já está no custo dos produtos. A taxa de cartão também não entra, porque não há taxa cadastrada por forma de pagamento.`;
}

function Resultado({ resultado, cobertura, vazio }) {
  if (vazio || !resultado) return <Cartao titulo="Resultado do período" largura="7" vazio={vazio || true} />;
  const { atual: a, anterior: b } = resultado;
  const linha = (rotulo, campo, { sai, destaque } = {}) => ({
    rotulo, destaque, menorMelhor: sai,
    valor: sai ? negativo(a[campo]) : a[campo], anterior: sai ? negativo(b?.[campo]) : b?.[campo],
    parte: parteDe(a[campo], a.receita), variacao: variacaoPct(a[campo], b?.[campo]),
  });
  const linhas = [
    linha("Receita", "receita", { destaque: true }),
    ...(a.margem == null ? [] : [linha("Venda de produtos", "vendaComCusto"), linha("Custo dos produtos", "produtos", { sai: true })]),
    linha(a.margemPct == null ? "Margem bruta" : `Margem bruta (${pct(a.margemPct)} da venda)`, "margem", { destaque: true }),
    ...(a.semCusto > 0.005 ? [linha("Produtos sem custo cadastrado", "semCusto")] : []),
    linha("Taxa de serviço e ajustes", "taxas"),
    linha("Impostos", "impostos", { sai: true }), linha("Despesas operacionais", "despesas", { sai: true }),
  ];
  const r = linha("Resultado estimado", "resultado");
  return (
    <Cartao titulo="Resultado do período" largura="7">
      <Tabela linhas={linhas} colunas={[
        { titulo: "Conta", valor: (x) => x.rotulo },
        { titulo: "Valor", valor: (x) => reais(x.valor) },
        { titulo: "% da receita", valor: (x) => pct(x.parte) },
        { titulo: "Período anterior", valor: (x) => reais(x.anterior), some: true },
        { titulo: "Variação", valor: (x) => <Variacao valor={x.variacao} menorMelhor={x.menorMelhor} /> },
      ]} total={[r.rotulo, reais(r.valor), pct(r.parte), reais(r.anterior), <Variacao key="v" valor={r.variacao} />]} />
      <p className="dp-nota">{notaDoResultado(cobertura)}</p>
    </Cartao>
  );
}

export default function AbaFinanceiro({ d }) {
  const { avisos } = d;
  const despesas = d.despesas || [], fluxo = d.fluxo || [], contas = d.contas || [];
  const totalDespesas = soma(despesas, "valor");
  const entradas = soma(fluxo, "entradas"), saidas = soma(fluxo, "saidas");
  const saldo = (v) => <span className={v < -0.005 ? "dp-forte dp-ruim" : "dp-forte"}>{reais(v)}</span>;
  const vencida = (c, v) => (c.rotulo === "Vencidas" && v > 0 ? <span className="dp-forte dp-ruim">{reais(v)}</span> : reais(v));
  return (
    <div className="dp-grade">
      <Resultado resultado={d.resultado} cobertura={d.cobertura} vazio={avisos.resultado} />
      <Cartao titulo="Despesas operacionais" largura="5" vazio={avisos.despesas || (d.despesas ? null : "Nenhuma despesa paga no período.")}>
        <Tabela linhas={despesas} colunas={[
          { titulo: "Categoria", valor: (x) => x.rotulo },
          { titulo: "Valor", valor: (x) => reais(x.valor) },
          { titulo: "Parte", valor: (x) => pct(parteDe(x.valor, totalDespesas)) },
        ]} total={["Total", reais(totalDespesas), "100%"]} />
      </Cartao>
      <Cartao titulo="Fluxo de caixa" largura="7" vazio={avisos.fluxo || !d.fluxo}>
        <Tabela linhas={fluxo} colunas={[
          { titulo: "Intervalo", valor: (x) => x.rotulo },
          { titulo: "Entradas", valor: (x) => reais(x.entradas) },
          { titulo: "Saídas", valor: (x) => reais(x.saidas) },
          { titulo: "Saldo", valor: (x) => saldo(x.entradas - x.saidas) },
        ]} total={["Total", reais(entradas), reais(saidas), saldo(entradas - saidas)]} />
      </Cartao>
      <Cartao titulo="Contas em aberto por vencimento" largura="5" apoio="Contadas a partir de hoje, sem depender do período" vazio={avisos.contas || (d.contas ? null : "Nenhuma conta pendente até 30 dias.")}>
        <Tabela linhas={contas} colunas={[
          { titulo: "Vencimento", valor: (c) => (c.rotulo === "Vencidas" && c.receber + c.pagar > 0 ? <span className="dp-ruim">{c.rotulo}</span> : c.rotulo) },
          { titulo: "A receber", valor: (c) => reais(c.receber) },
          { titulo: "A pagar", valor: (c) => vencida(c, c.pagar) },
        ]} total={["Total até 30 dias", reais(soma(contas, "receber")), reais(soma(contas, "pagar"))]} />
      </Cartao>
    </div>
  );
}
