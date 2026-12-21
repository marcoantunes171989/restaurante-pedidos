import { Hourglass, Receipt, Wallet, CalendarCheck } from "lucide-react";
import OperationalMetricCard from "../OperationalMetricCard.jsx";

// Os quatro indicadores do Caixa: aguardando = warning (âmbar), contas em
// aberto = info (azul) e valores = financial (azul petróleo), como na Central
// Operacional. Nenhuma conta é feita aqui: os valores já vêm prontos de
// CentralDoCaixa.jsx (tela do caixa).
const CLASSE_GRADE = "grid grid-cols-2 gap-3 lg:grid-cols-4";

export default function CashierSummary(props) {
  const { aguardando, abertas, totalReceber, faturadoHoje } = props;
  const cartaoAguardando = <OperationalMetricCard title="Aguardando pagamento" value={String(aguardando)} icon={Hourglass} variant="warning" />;
  const cartaoAbertas = <OperationalMetricCard title="Contas em aberto" value={String(abertas)} icon={Receipt} variant="info" />;
  const cartaoAReceber = <OperationalMetricCard title="Total a receber" value={totalReceber} icon={Wallet} variant="financial" />;
  const cartaoFaturado = <OperationalMetricCard title="Faturado hoje" value={faturadoHoje} icon={CalendarCheck} variant="financial" />;

  return (
    <div className={CLASSE_GRADE}>
      {cartaoAguardando}
      {cartaoAbertas}
      {cartaoAReceber}
      {cartaoFaturado}
    </div>
  );
}
