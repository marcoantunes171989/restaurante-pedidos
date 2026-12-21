import { Bell, Clock, CheckCircle2 } from "lucide-react";
import OperationalMetricCard from "../OperationalMetricCard.jsx";

// Os três contadores do fluxo de pedidos, com as variantes semânticas da
// Central Operacional (info = recebido, warning = em preparo, success =
// pronto; docs/design-tokens.md). Não são clicáveis: a tela nunca teve filtro
// por clique nesses cards.
const CLASSE_GRADE = "grid grid-cols-2 gap-3 sm:grid-cols-3";
const CLASSE_CARTAO_LARGO = "col-span-2 sm:col-span-1";

export default function OrdersSummary(props) {
  const { novos = 0, preparo = 0, prontos = 0 } = props;
  const cartaoNovos = <OperationalMetricCard title="Novos" value={String(novos)} icon={Bell} variant="info" />;
  const cartaoPreparo = <OperationalMetricCard title="Em preparo" value={String(preparo)} icon={Clock} variant="warning" />;
  const cartaoProntos = <OperationalMetricCard title="Prontos" value={String(prontos)} icon={CheckCircle2} variant="success" />;

  return (
    <div className={CLASSE_GRADE}>
      {cartaoNovos}
      {cartaoPreparo}
      <div className={CLASSE_CARTAO_LARGO}>
        {cartaoProntos}
      </div>
    </div>
  );
}
