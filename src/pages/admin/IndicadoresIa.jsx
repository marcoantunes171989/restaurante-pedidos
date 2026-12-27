import { Bot, TriangleAlert } from "lucide-react";
import { formatarPct, formatarSegundos, alertaIa } from "../../lib/iaIndicadores";

// Cartão do atendente virtual (IA) no controle do atendimento. Só aparece se a migration 320 estiver aplicada.
function Item({ rotulo, valor, detalhe }) {
  return (
    <div className="min-w-[8.5rem] flex-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
      <p className="text-xs text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className="text-[20px] font-semibold text-[var(--pp-text)]">{valor}</p>
      {detalhe ? <p className="text-xs text-[var(--pp-text-muted)]">{detalhe}</p> : null}
    </div>
  );
}

export default function IndicadoresIa({ r }) {
  if (!r || r.conversas === 0) return null;
  const alerta = alertaIa(r);
  return (
    <section aria-label="Atendente virtual (IA)" data-testid="indicadores-ia" className="mt-2 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.03)] p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--pp-text)]"><Bot className="h-4 w-4" aria-hidden="true" />Atendente virtual (IA) no período</p>
      <div className="flex flex-wrap gap-2">
        <Item rotulo="Resolveu sem a equipe" valor={formatarPct(r.taxaIaSozinha)} detalhe={`${r.iaSozinha} de ${r.comIa} conversas`} />
        <Item rotulo="Equipe teve de entrar" valor={formatarPct(r.taxaEncaminhamento)} detalhe={`${r.encaminhadas} conversa(s)`} />
        <Item rotulo="Pedidos fechados pela IA" valor={r.pedidos} detalhe={r.pedidosPorConversa == null ? "" : `${r.pedidosPorConversa.toFixed(1).replace(".", ",")} por conversa da IA`} />
        <Item rotulo="1ª resposta da IA" valor={formatarSegundos(r.medianaRespostaSeg)} detalhe="mediana" />
      </div>
      {alerta ? <p role="status" className="mt-2 rounded-lg bg-[rgba(243,133,37,0.1)] px-3 py-1.5 text-xs text-[var(--pp-text-body)]"><TriangleAlert className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{alerta}</p> : null}
    </section>
  );
}
