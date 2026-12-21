import { Hourglass, Receipt, Wallet, CalendarCheck } from "lucide-react";
import OperationalMetricCard from "../OperationalMetricCard.jsx";

// Os quatro indicadores do Caixa: aguardando = warning (âmbar), contas em
// aberto = info (azul) e valores = financial (azul petróleo), como na Central
// Operacional. Não calcula nada: os valores chegam prontos de
// CentralDoCaixa.jsx.
export default function CashierSummary({ abertas, aguardando, faturadoHoje, totalReceber }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <OperationalMetricCard title="Aguardando pagamento" value={String(aguardando)} icon={Hourglass} variant="warning" />
      <OperationalMetricCard title="Contas em aberto" value={String(abertas)} icon={Receipt} variant="info" />
      <OperationalMetricCard title="Total a receber" value={totalReceber} icon={Wallet} variant="financial" />
      <OperationalMetricCard title="Faturado hoje" value={faturadoHoje} icon={CalendarCheck} variant="financial" />
    </div>
  );
}
