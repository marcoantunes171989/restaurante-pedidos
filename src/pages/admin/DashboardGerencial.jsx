import { AvisoErro, Carregando, GradeIndicadores } from "../../components/graficos/Graficos.jsx";
import { IndicadoresDeOperacao, IndicadoresDeResultado, PaineisGerenciais, Titulo } from "./blocosGerenciais.jsx";
import CabecalhoDoPainel from "./CabecalhoDoPainel.jsx";
import { useFiltroDePeriodo, useIndicadoresGerenciais } from "./indicadoresGerenciais.js";

// Painel do momento: pendências, resultado do período e próximas ações.
// A análise detalhada de cada assunto fica nos Relatórios.
export default function DashboardGerencial({ orders = [], products = [], clientes = [], lojaNome = "", supabase = null, lojaId = null, irParaProdutos = () => {}, irParaRelatorio = () => {} }) {
  const filtro = useFiltroDePeriodo();
  const indicadores = useIndicadoresGerenciais({ filtro, orders, products, supabase, lojaId });
  const { dados, semDados } = indicadores;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <CabecalhoDoPainel titulo="Dashboard" lojaNome={lojaNome} filtro={filtro} dados={dados} />

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && semDados ? <Carregando /> : (
        <>
          <section>
            <Titulo>Operação</Titulo>
            <GradeIndicadores>
              <IndicadoresDeOperacao indicadores={indicadores} />
            </GradeIndicadores>
          </section>

          <section>
            <Titulo>Resultado do período</Titulo>
            <GradeIndicadores colunas={5}>
              <IndicadoresDeResultado indicadores={indicadores} />
            </GradeIndicadores>
          </section>

          <PaineisGerenciais indicadores={indicadores} clientes={clientes}
            irParaProdutos={irParaProdutos} irParaRelatorio={irParaRelatorio} />
        </>
      )}
    </div>
  );
}
