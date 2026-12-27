import { Cartao, ListaDeBarras, Tabela } from "./Pecas.jsx";
import { SEM_VALOR, parteDe, pct, reais } from "./formatos.js";

const soma = (lista, k) => lista.reduce((s, x) => s + x[k], 0);
const negativo = (v) => (v ? -v : v);

function notaDoResultado(cobertura) {
  const custo = cobertura == null ? ""
    : cobertura <= 0 ? "Nenhum produto vendido tem custo cadastrado, por isso não há margem nem resultado. "
      : cobertura < 99.95 ? `Custo conhecido em ${Math.floor(cobertura)}% das vendas: o que falta fica fora da margem e deixa o resultado maior do que é. ` : "";
  return `${custo}Compra de insumos não entra em despesas, porque já está no custo dos produtos. A taxa de cartão também não entra, porque não há taxa cadastrada por forma de pagamento.`;
}

function Resultado({ resultado, cobertura, emHoje, vazio }) {
  if (vazio || !resultado) return <Cartao titulo="Das vendas ao que sobrou" largura="7" vazio={vazio || true} />;
  const { atual: a, anterior: b } = resultado;
  const linha = (rotulo, campo, { sai, destaque } = {}) => ({
    rotulo, destaque,
    valor: sai ? negativo(a[campo]) : a[campo], anterior: sai ? negativo(b?.[campo]) : b?.[campo],
    parte: parteDe(a[campo], a.receita),
  });
  // "De cada R$ 100 vendidos": a parte da venda dita em dinheiro.
  const deCem = (parte) => (parte == null ? SEM_VALOR : reais(parte));
  const linhas = [
    linha("Total vendido", "receita", { destaque: true }),
    ...(a.margem == null ? [] : [linha("Venda de produtos", "vendaComCusto"), linha("Custo dos produtos", "produtos", { sai: true })]),
    linha(a.margemPct == null ? "Lucro nos produtos" : `Lucro nos produtos (margem de ${pct(a.margemPct)})`, "margem", { destaque: true }),
    ...(a.semCusto > 0.005 ? [linha("Produtos sem custo cadastrado", "semCusto")] : []),
    linha("Taxa de serviço e ajustes", "taxas"),
    linha("Impostos", "impostos", { sai: true }), linha("Despesas operacionais", "despesas", { sai: true }),
  ];
  const r = linha("Sobrou (estimado)", "resultado");
  return (
    <Cartao titulo="Das vendas ao que sobrou" largura="7">
      <Tabela linhas={linhas} colunas={[
        { titulo: "Conta", valor: (x) => x.rotulo },
        { titulo: "Valor", valor: (x) => reais(x.valor) },
        { titulo: "De cada R$ 100", valor: (x) => deCem(x.parte), some: true },
        { titulo: "Antes", valor: (x) => reais(x.anterior) },
      ]} total={[r.rotulo, reais(r.valor), deCem(r.parte), reais(r.anterior)]} />
      <p className="dp-nota">{emHoje && "Em Hoje, despesas e sobra não têm \"Antes\": o lançamento não guarda a hora. "}{notaDoResultado(cobertura)}</p>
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
      <Resultado resultado={d.resultado} cobertura={d.cobertura} emHoje={d.emHoje} vazio={avisos.resultado} />
      <Cartao titulo="Para onde foram as despesas" largura="5" apoio={`Total de ${reais(totalDespesas)}`} vazio={avisos.despesas || (d.despesas ? null : "Nenhuma despesa paga no período.")}>
        <ListaDeBarras itens={despesas.map((x) => ({ rotulo: x.rotulo, valor: x.valor, texto: reais(x.valor), detalhe: `${pct(parteDe(x.valor, totalDespesas))} das despesas` }))} />
      </Cartao>
      <Cartao titulo="Entradas e saídas" largura="7" vazio={avisos.fluxo || !d.fluxo}>
        <Tabela linhas={fluxo} colunas={[
          { titulo: "Intervalo", valor: (x) => x.rotulo },
          { titulo: "Entradas", valor: (x) => reais(x.entradas) },
          { titulo: "Saídas", valor: (x) => reais(x.saidas) },
          { titulo: "Saldo", valor: (x) => saldo(x.entradas - x.saidas) },
        ]} total={["Total", reais(entradas), reais(saidas), saldo(entradas - saidas)]} />
        <p className="dp-nota">A conta entra no dia em que foi paga. Venda em convênio entra quando a empresa paga o fechamento.{d.convenioNaoConferido && " Neste período há venda em convênio sem o valor conferido: ela aparece inteira nas entradas."}</p>
      </Cartao>
      <Cartao titulo="Contas a vencer" largura="5" apoio="Contadas a partir de hoje, sem depender do período" vazio={avisos.contas || (d.contas ? null : "Nenhuma conta pendente até 30 dias.")}>
        <Tabela linhas={contas} colunas={[
          { titulo: "Vencimento", valor: (c) => (c.rotulo === "Vencidas" && c.receber + c.pagar > 0 ? <span className="dp-ruim">{c.rotulo}</span> : c.rotulo) },
          { titulo: "A receber", valor: (c) => reais(c.receber) },
          { titulo: "A pagar", valor: (c) => vencida(c, c.pagar) },
        ]} total={["Total até 30 dias", reais(soma(contas, "receber")), reais(soma(contas, "pagar"))]} />
      </Cartao>
    </div>
  );
}
