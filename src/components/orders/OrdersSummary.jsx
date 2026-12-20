import { Bell, Clock, CheckCircle2 } from "lucide-react";
import OperationalMetricCard from "../OperationalMetricCard.jsx";

// Os três contadores do fluxo de pedidos, com as variantes semânticas da
// Central Operacional (info = recebido, warning = em preparo, success =
// pronto; docs/design-tokens.md). Não são clicáveis: a tela nunca teve filtro
// por clique nesses cards.
export default function OrdersSummary({ novos = 0, preparo = 0, prontos = 0 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <OperationalMetricCard title="Novos" value={String(novos)} icon={Bell} variant="info" />
      <OperationalMetricCard title="Em preparo" value={String(preparo)} icon={Clock} variant="warning" />
      <div className="col-span-2 sm:col-span-1">
        <OperationalMetricCard title="Prontos" value={String(prontos)} icon={CheckCircle2} variant="success" />
      </div>
    </div>
  );
}
