import { TriangleAlert } from "lucide-react";
import { Numeros } from "../../components/Lista.jsx";
import { formatarPct, formatarSegundos, alertaIa } from "../../lib/iaIndicadores";

// Cartão do atendente virtual (IA) no controle do atendimento. Só aparece se a migration 320 estiver aplicada.
export default function IndicadoresIa({ r }) {
  if (!r || r.conversas === 0) return null;
  const alerta = alertaIa(r);
  return (
    <section aria-label="Atendente virtual (IA)" data-testid="indicadores-ia" className="space-y-2">
      <p className="text-[13px] font-semibold text-[#012E46]">Atendente virtual (IA) no período</p>
      <Numeros rotulo="Atendente virtual" itens={[
        { rotulo: "Resolveu sem a equipe", valor: formatarPct(r.taxaIaSozinha), apoio: `${r.iaSozinha} de ${r.comIa} conversas` },
        { rotulo: "Equipe teve de entrar", valor: formatarPct(r.taxaEncaminhamento), apoio: `${r.encaminhadas} conversa(s)` },
        { rotulo: "Pedidos fechados pela IA", valor: r.pedidos, apoio: r.pedidosPorConversa == null ? "" : `${r.pedidosPorConversa.toFixed(1).replace(".", ",")} por conversa da IA` },
        { rotulo: "1ª resposta da IA", valor: formatarSegundos(r.medianaRespostaSeg), apoio: "mediana" },
      ]} />
      {alerta ? <p role="status" className="mt-2 rounded-lg bg-[rgba(243,133,37,0.1)] px-3 py-1.5 text-xs text-[var(--pp-text-body)]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{alerta}</p> : null}
    </section>
  );
}
