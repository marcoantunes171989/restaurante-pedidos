import { AvisoErro, Carregando, GradeIndicadores, Variacao } from "../../components/graficos/Graficos.jsx";
import { variacaoPct } from "../../lib/relatorios/analiseVendas.js";
import { formatCurrency as moeda } from "../pdv/pdvHelpers.js";
import { IndicadoresDeOperacao, IndicadoresDeResultado, PaineisGerenciais, Titulo } from "./blocosGerenciais.jsx";
import CabecalhoDoPainel from "./CabecalhoDoPainel.jsx";
import { decimal, inteiro, useFiltroDePeriodo, useIndicadoresGerenciais } from "./indicadoresGerenciais.js";

const LINHAS_COMPARATIVAS = [
  { rotulo: "Faturamento", campo: (r) => r.faturamento, formatar: moeda },
  { rotulo: "Pedidos pagos", campo: (r) => r.qtdPagos, formatar: inteiro },
  { rotulo: "Ticket médio", campo: (r) => r.ticket, formatar: (v) => (v == null ? "—" : moeda(v)) },
  { rotulo: "Itens por pedido", campo: (r) => r.itensPorPedido, formatar: decimal },
  { rotulo: "Cancelados", campo: (r) => r.cancelados.qtd, formatar: inteiro, inverter: true },
];

/** Os dois valores lado a lado, para conferir de onde sai cada variação. */
function TabelaComparativa({ atual, anterior }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB]">
      <table className="w-full min-w-[420px] text-left">
        <thead>
          <tr className="border-b border-[#E5E7EB] text-[#667085]">
            <th className="px-3 py-2">Informação</th>
            <th className="px-3 py-2 text-right">Período atual</th>
            <th className="px-3 py-2 text-right">Período anterior</th>
            <th className="px-3 py-2 text-right">Variação</th>
          </tr>
        </thead>
        <tbody>
          {LINHAS_COMPARATIVAS.map(({ rotulo, campo, formatar, inverter }) => (
            <tr key={rotulo} className="border-b border-[#F1F4F6] last:border-0">
              <td className="px-3 py-2 text-[#012E46]">{rotulo}</td>
              <td className="px-3 py-2 text-right tabular-nums text-[#012E46]">{formatar(campo(atual))}</td>
              <td className="px-3 py-2 text-right tabular-nums text-[#667085]">{anterior ? formatar(campo(anterior)) : "—"}</td>
              <td className="px-3 py-2 text-right">
                {anterior ? <Variacao valor={variacaoPct(campo(atual), campo(anterior))} inverter={inverter} /> : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Leitura gerencial: os mesmos blocos do Dashboard, precedidos do comparativo
// lado a lado com o período anterior.
export default function AnaliseGerencial({ orders = [], products = [], clientes = [], lojaNome = "", supabase = null, lojaId = null, irParaProdutos = () => {}, irParaRelatorio = () => {} }) {
  const filtro = useFiltroDePeriodo();
  const indicadores = useIndicadoresGerenciais({ filtro, orders, products, supabase, lojaId });
  const { dados, atual, anterior, semDados } = indicadores;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <CabecalhoDoPainel titulo="Análise Gerencial" lojaNome={lojaNome} filtro={filtro} dados={dados} />

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && semDados ? <Carregando /> : (
        <>
          <section>
            <Titulo>Comparativo com o período anterior</Titulo>
            <TabelaComparativa atual={atual} anterior={anterior} />
          </section>

          <section>
            <Titulo>Indicadores com detalhes</Titulo>
            <GradeIndicadores colunas={5}>
              <IndicadoresDeOperacao indicadores={indicadores} comDetalhes />
              <IndicadoresDeResultado indicadores={indicadores} comDetalhes />
            </GradeIndicadores>
          </section>

          <PaineisGerenciais indicadores={indicadores} clientes={clientes}
            irParaProdutos={irParaProdutos} irParaRelatorio={irParaRelatorio} />
        </>
      )}
    </div>
  );
}
