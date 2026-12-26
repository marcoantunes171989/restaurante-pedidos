import { useState } from "react";
import { PageHeader, CampoMoeda, PrimeModal } from "../../components/Prime";
import { IconPagamento } from "../../components/PrimeIcons";
import { formatCurrency } from "../../lib/formatCurrency.js";

// Admin — Histórico de Caixas: os caixas já fechados e a conferência da tesouraria (migration 278).
// Separado do Fechamento de Caixa, que mostra só a sessão atual.

const BTN_PRIMARIO = "inline-flex items-center justify-center rounded-xl border border-[#012E46] bg-[#012E46] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/40 hover:bg-[#F7F9FA]";

export default function HistoricoCaixasAdmin({ caixas = [], api, operadores = [] }) {
  const [conferindoCaixa, setConferindoCaixa] = useState(null);
  const [proximoFundo, setProximoFundo] = useState(null);
  const fechados = caixas.filter((c) => c.status === "fechado");
  const nomeOperador = (id) => operadores.find((o) => o.id === id)?.nome || null;

  async function confirmar() {
    const ok = await api.conferir(conferindoCaixa.id, proximoFundo || 0);
    if (ok) { setConferindoCaixa(null); setProximoFundo(null); }
  }

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPagamento />}
        titulo="Histórico de Caixas"
        descricao="Caixas já fechados e a conferência da tesouraria."
      />

      {fechados.length === 0 ? (
        <p className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-4 text-[13px] text-[#667085]">Nenhum caixa fechado ainda.</p>
      ) : (
        <section className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
          <h3 className="border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]">Caixas fechados</h3>
          <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-2 bg-[#F9FAFB] px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-[#667085] sm:grid"><span>Período</span><span className="text-right">Esperado</span><span className="text-right">Contado</span><span className="text-right">Diferença</span><span className="text-right">Tesouraria</span></div>
          {fechados.map((c) => (
            <div key={c.id} className="grid grid-cols-3 items-center gap-x-1.5 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2.5 text-[13px] max-[360px]:px-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
              <span className="col-span-3 text-[#111111] sm:col-span-1">
                {c.abertoEmISO ? new Date(c.abertoEmISO).toLocaleDateString("pt-BR") : "—"} {c.fechadoEmISO ? `· fechou ${new Date(c.fechadoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
                {(nomeOperador(c.operadorAberturaId) || nomeOperador(c.operadorFechamentoId)) && (
                  <span className="block text-[12px] text-[#667085]">{[nomeOperador(c.operadorAberturaId) && `abriu: ${nomeOperador(c.operadorAberturaId)}`, nomeOperador(c.operadorFechamentoId) && `fechou: ${nomeOperador(c.operadorFechamentoId)}`].filter(Boolean).join(" · ")}</span>
                )}
              </span>
              {/* No celular não há linha de títulos: cada valor leva o próprio nome. */}
              <span className="tabular-nums text-[#475467] sm:text-right"><span className="block text-[11px] text-[#667085] sm:hidden">Esperado</span>{c.valorEsperado != null ? formatCurrency(c.valorEsperado) : "—"}</span>
              <span className="text-center tabular-nums text-[#475467] sm:text-right"><span className="block text-[11px] text-[#667085] sm:hidden">Contado</span>{c.valorFechamento != null ? formatCurrency(c.valorFechamento) : "—"}</span>
              <span className={`text-right font-semibold tabular-nums ${(c.diferenca ?? 0) < 0 ? "text-[#C81E4A]" : (c.diferenca ?? 0) > 0 ? "text-[#B45309]" : "text-[#1F7A3D]"}`}><span className="block text-[11px] font-normal text-[#667085] sm:hidden">Diferença</span>{c.diferenca != null ? formatCurrency(c.diferenca) : "—"}</span>
              <span className="col-span-3 text-right sm:col-span-1">
                {c.tesourariaStatus === "conferido" ? (
                  <span className="inline-flex items-center rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-semibold text-[#1F7A3D]">Conferido</span>
                ) : (
                  <button type="button" onClick={() => setConferindoCaixa(c)} className="rounded-lg border border-[#012E46]/30 px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#012E46]/[0.05]">Conferir</button>
                )}
              </span>
            </div>
          ))}
        </section>
      )}

      {conferindoCaixa && (
        <PrimeModal
          titulo="Conferir tesouraria"
          subtitulo={`Código ${conferindoCaixa.codigoConferencia || "—"} · dinheiro informado ${formatCurrency(conferindoCaixa.valorFechamento)}`}
          maxWidth="max-w-sm"
          onFechar={() => setConferindoCaixa(null)}
          footer={(
            <>
              <button type="button" onClick={() => setConferindoCaixa(null)} className={BTN_SECUNDARIO}>Cancelar</button>
              <button type="button" onClick={confirmar} className={BTN_PRIMARIO}>Confirmar conferência</button>
            </>
          )}
        >
          <CampoMoeda modo="reais" rotulo="Fundo de troco do próximo turno" value={proximoFundo} onChange={setProximoFundo} autoFocus />
        </PrimeModal>
      )}
    </main>
  );
}
