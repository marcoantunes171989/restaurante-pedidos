import { Clock } from "lucide-react";
import { formatCurrency, tempoAbertoISO } from "./pdvHelpers";

/**
 * Aba "Em aberto" (seção 3.3 da V3): uma tabela só com TODOS os pedidos em
 * aberto de qualquer origem (mesa, delivery, comanda) — origem,
 * identificação, cliente, tempo, status e total. `contas` já vem ordenada
 * da mais antiga para a mais nova (mesmo critério do resto do PDV).
 */
export default function PdvAbertoTabela({ contas = [], filtro = "todos", onFiltroChange, selecionadaKey, onSelecionar, agora }) {
  const aguardando = contas.filter((c) => c.solicitada).length;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 pb-2">
        <h2 className="text-[13px] font-semibold text-[var(--pp-text)]">
          Em aberto
          <span className="ml-1.5 font-semibold text-[var(--pp-text-muted)]">{contas.length}</span>
        </h2>
        <div className="flex gap-1">
          {[["todos", `Todos (${contas.length})`], ["aguardando", `Aguardando pagamento (${aguardando})`]].map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              data-testid={`aberto-filtro-${id}`}
              onClick={() => onFiltroChange?.(id)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${filtro === id ? "btn-laranja text-[#012E46]" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto overscroll-contain pr-0.5">
        {contas.length === 0 ? (
          <div className="grid h-full min-h-[140px] place-items-center rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-surface)] px-4 py-6 text-center">
            <p className="text-[13px] font-semibold text-[var(--pp-text)]">Nenhum pedido em aberto</p>
          </div>
        ) : (
          // min-w evita a tabela espremer as colunas (e cortar o valor) em telas
          // estreitas de celular — rola na horizontal em vez de quebrar o conteúdo.
          <table className="w-full min-w-[480px] border-collapse text-[11px]">
            <thead>
              <tr className="text-left text-[9px] font-semibold uppercase text-[var(--pp-text-muted)]">
                <th className="px-1.5 py-1">Origem</th>
                <th className="px-1.5 py-1">Cliente</th>
                <th className="px-1.5 py-1">Tempo</th>
                <th className="px-1.5 py-1">Status</th>
                <th className="px-1.5 py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {contas.map((c) => {
                const origem = c.externo ? "Delivery/Retirada" : (c.mesa || "Balcão");
                const selecionada = selecionadaKey === c.key;
                return (
                  <tr
                    key={c.key}
                    data-testid="aberto-linha"
                    onClick={() => onSelecionar?.(c)}
                    className={`cursor-pointer border-t border-[var(--pp-border)] transition hover:bg-[var(--pp-bg)] ${selecionada ? "bg-[var(--pp-primary-soft)]" : ""}`}
                  >
                    <td className="px-1.5 py-1.5 font-semibold text-[var(--pp-text)]">{origem}</td>
                    <td className="truncate px-1.5 py-1.5 font-semibold text-[var(--pp-text-body)]">{c.cliente || "—"}</td>
                    <td className="px-1.5 py-1.5 text-[var(--pp-text-muted)]">
                      <span className="inline-flex items-center gap-1"><Clock size={9} aria-hidden="true" />{tempoAbertoISO(c.aberturaISO, agora) || "—"}</span>
                    </td>
                    <td className="px-1.5 py-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${c.solicitada ? "bg-[#FBEFC4] text-[#012E46]" : "bg-[#FCE8D4] text-[#012E46]"}`}>
                        {c.solicitada ? "Aguardando pagamento" : "Em consumo"}
                      </span>
                    </td>
                    <td className="px-1.5 py-1.5 text-right font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(c.total || 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
