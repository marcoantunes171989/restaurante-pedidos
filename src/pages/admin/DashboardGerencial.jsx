import { Armchair, Banknote, CircleCheck, ClipboardList, HandCoins, Receipt, ShoppingBag, Wallet, XCircle } from "lucide-react";
import { AvisoErro, Carregando, GradeIndicadores, Indicador } from "../../components/graficos/Graficos.jsx";
import { formatCurrency as moeda } from "../pdv/pdvHelpers.js";
import CabecalhoDoPainel from "./CabecalhoDoPainel.jsx";
import { decimal, inteiro, useFiltroDePeriodo, useIndicadoresGerenciais } from "./indicadoresGerenciais.js";

function Titulo({ children }) {
  return <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{children}</h2>;
}

// Painel do momento: só o nome e o valor de cada indicador. Comparativos,
// pendências e detalhes ficam na tela Análise Gerencial.
export default function DashboardGerencial({ orders = [], products = [], lojaNome = "", supabase = null, lojaId = null }) {
  const filtro = useFiltroDePeriodo();
  const { dados, extras, atual, mesas, semDados, lucroLiquido } = useIndicadoresGerenciais({ filtro, orders, products, supabase, lojaId });

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <CabecalhoDoPainel titulo="Dashboard" lojaNome={lojaNome} filtro={filtro} dados={dados} />

      {dados.erro && <AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} />}

      {dados.carregando && semDados ? <Carregando /> : (
        <>
          <section>
            <Titulo>Operação</Titulo>
            <GradeIndicadores>
              <Indicador rotulo="Em aberto" valor={inteiro(atual.emAberto.qtd)} icone={ClipboardList} alerta={atual.emAberto.qtd > 0} />
              <Indicador rotulo="Aguardando pagamento" valor={inteiro(atual.aguardando.qtd)} icone={Wallet} alerta={atual.aguardando.qtd > 0} />
              <Indicador rotulo="Mesas abertas" valor={inteiro(mesas)} icone={Armchair} />
              <Indicador rotulo="Cancelados" valor={inteiro(atual.cancelados.qtd)} icone={XCircle} />
            </GradeIndicadores>
          </section>

          <section>
            <Titulo>Resultado do período</Titulo>
            <GradeIndicadores colunas={5}>
              <Indicador rotulo="Faturamento" valor={moeda(atual.faturamento)} icone={Banknote} />
              <Indicador rotulo="Pedidos pagos" valor={inteiro(atual.qtdPagos)} icone={CircleCheck} />
              <Indicador rotulo="Ticket médio" valor={atual.ticket == null ? "—" : moeda(atual.ticket)} icone={Receipt} />
              <Indicador rotulo="Itens por pedido" valor={decimal(atual.itensPorPedido)} icone={ShoppingBag} />
              <Indicador rotulo="Lucro líquido" valor={extras.carregando || lucroLiquido == null ? "—" : moeda(lucroLiquido)} icone={HandCoins} />
            </GradeIndicadores>
          </section>
        </>
      )}
    </div>
  );
}
