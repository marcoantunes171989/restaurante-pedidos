import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { relatorioEntregas, formatarMinutos, mensagemDeErroEntrega } from "../lib/entregadoresApi";

const PERIODOS = [
  { dias: 1, label: "24 horas" },
  { dias: 7, label: "7 dias" },
  { dias: 30, label: "30 dias" },
];

function Indicador({ titulo, valor, ajuda }) {
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
      <p className="text-xs font-semibold text-[var(--pp-text-muted)]">{titulo}</p>
      <p className="mt-1 text-[20px] font-semibold leading-tight text-[var(--pp-text)]">{valor}</p>
      {ajuda && <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{ajuda}</p>}
    </div>
  );
}

/**
 * Tempo médio de entrega (migration 295): do pedido até a saída, da saída até
 * a entrega (rota) e o total, no geral e por entregador. A hora da entrega é a
 * confirmação do entregador com o código do cliente (migration 292).
 */
export default function RelatorioEntregas({ lojaId = null }) {
  const [dias, setDias] = useState(7);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    relatorioEntregas(lojaId, dias)
      .then((r) => { if (vivo) { setDados(r); setErro(""); } })
      .catch((e) => { if (vivo) { setErro(mensagemDeErroEntrega(e)); setDados(null); } });
    return () => { vivo = false; };
  }, [lojaId, dias]);

  const r = dados?.resumo || {};
  const lista = dados?.porEntregador || [];
  const semConfirmar = (Number(r.entregas) || 0) - (Number(r.confirmadas) || 0);

  return (
    <section aria-label="Tempo de entrega" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#012E46] text-white"><Timer size={18} aria-hidden="true" /></span>
          <div>
            <h2 className="text-base font-semibold text-[var(--pp-text)]">Tempo de entrega</h2>
            <p className="text-xs text-[var(--pp-text-muted)]">Entregas despachadas no período. A rota conta só as confirmadas com o código.</p>
          </div>
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.dias} type="button" onClick={() => setDias(p.dias)} aria-pressed={dias === p.dias}
              className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition ${dias === p.dias ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {erro && <p role="alert" className="rounded-xl bg-[#FEF3F2] px-3 py-2 text-xs font-semibold text-[#B42318]">{erro}</p>}

      {!erro && dados && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador titulo="Entregas" valor={r.entregas ?? 0} ajuda={`${r.confirmadas ?? 0} confirmadas com o código${semConfirmar > 0 ? ` · ${semConfirmar} sem confirmar` : ""}`} />
            <Indicador titulo="Pedido até a saída" valor={formatarMinutos(r.mediaSaidaMin)} ajuda="Preparo e espera na loja" />
            <Indicador titulo="Rota (saída até a entrega)" valor={formatarMinutos(r.mediaRotaMin)} ajuda="Média do entregador na rua" />
            <Indicador titulo="Total (pedido até a entrega)" valor={formatarMinutos(r.mediaTotalMin)} ajuda="O que o cliente espera" />
          </div>

          {lista.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--pp-border)] px-4 py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma entrega despachada neste período.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--pp-border)]">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="bg-[#F7F8FA] text-xs text-[var(--pp-text-muted)]">
                  <tr><th className="px-4 py-2.5 font-semibold">Entregador</th><th className="px-4 py-2.5 font-semibold">Entregas</th><th className="px-4 py-2.5 font-semibold">Confirmadas</th><th className="px-4 py-2.5 font-semibold">Rota média</th><th className="px-4 py-2.5 font-semibold">Total médio</th></tr>
                </thead>
                <tbody className="divide-y divide-[var(--pp-border)]">
                  {lista.map((e) => (
                    <tr key={e.entregadorId ?? e.nome}>
                      <td className="px-4 py-2.5 font-semibold text-[var(--pp-text)]">{e.nome}</td>
                      <td className="px-4 py-2.5">{e.entregas}</td>
                      <td className="px-4 py-2.5">{e.confirmadas}</td>
                      <td className="px-4 py-2.5">{formatarMinutos(e.mediaRotaMin)}</td>
                      <td className="px-4 py-2.5">{formatarMinutos(e.mediaTotalMin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
