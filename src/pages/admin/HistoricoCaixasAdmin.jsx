import { useEffect, useState } from "react";
import { PageHeader, CampoMoeda, PrimeModal, PrimeButton } from "../../components/Prime";
import { IconPagamento } from "../../components/PrimeIcons";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { buscarRegras } from "../../lib/tesouraria.js";

// Admin — Histórico de Caixas: os caixas já fechados e a conferência da tesouraria (migration 278).
// Separado do Fechamento de Caixa, que mostra só a sessão atual. Com a migration 401, quem confere usa a tela
// Conferência da Tesouraria, às cegas: aqui os valores do caixa ainda não conferido ficam escondidos; se a
// empresa permitir (Parâmetros do caixa), um botão os mostra e o uso vai para a Auditoria.


export default function HistoricoCaixasAdmin({ caixas = [], api, operadores = [], supabase = null, lojaId = null, onTesouraria, onMostrarValores }) {
  const [conferindoCaixa, setConferindoCaixa] = useState(null);
  const [proximoFundo, setProximoFundo] = useState(null);
  // Regras da empresa (migration 401). undefined: ainda lendo, e nada aparece; null: banco sem a 401, tudo como antes.
  const [regras, setRegras] = useState(supabase?.rpc && lojaId != null ? undefined : null);
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    let vivo = true;
    // Falha na leitura: vale a regra mais fechada.
    if (supabase?.rpc && lojaId != null) buscarRegras(supabase, lojaId).then((r) => { if (vivo) setRegras(r); }).catch(() => { if (vivo) setRegras({}); });
    return () => { vivo = false; };
  }, [supabase, lojaId]);
  const escondido = (c) => regras !== null && !(regras?.mostrarValores && mostrar) && c.tesourariaStatus !== "conferido";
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
        acao={regras?.mostrarValores && fechados.some((c) => c.tesourariaStatus !== "conferido") ? <PrimeButton variante="ghost" aria-pressed={mostrar} onClick={() => { if (!mostrar) onMostrarValores?.(); setMostrar((v) => !v); }}>{mostrar ? "Esconder valores a conferir" : "Mostrar valores a conferir"}</PrimeButton> : null}
      />

      {fechados.length === 0 ? (
        <p className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-4 text-[13px] text-[var(--pp-text-muted)]">Nenhum caixa fechado ainda.</p>
      ) : (
        <section className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
          <h3 className="border-b border-[var(--pp-border)] px-4 py-3 text-sm font-semibold text-[#012E46]">Caixas fechados</h3>
          <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-2 bg-[#F9FAFB] px-4 py-2 text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)] sm:grid"><span>Período</span><span className="text-right">Esperado</span><span className="text-right">Contado</span><span className="text-right">Diferença</span><span className="text-right">Tesouraria</span></div>
          {fechados.map((c) => (
            <div key={c.id} className="grid grid-cols-3 items-center gap-x-1.5 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2.5 text-[13px] max-[360px]:px-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
              <span className="col-span-3 text-[var(--pp-text)] sm:col-span-1">
                {c.abertoEmISO ? new Date(c.abertoEmISO).toLocaleDateString("pt-BR") : "—"} {c.fechadoEmISO ? `· fechou ${new Date(c.fechadoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
                {(nomeOperador(c.operadorAberturaId) || nomeOperador(c.operadorFechamentoId)) && (
                  <span className="block text-xs text-[var(--pp-text-muted)]">{[nomeOperador(c.operadorAberturaId) && `abriu: ${nomeOperador(c.operadorAberturaId)}`, nomeOperador(c.operadorFechamentoId) && `fechou: ${nomeOperador(c.operadorFechamentoId)}`].filter(Boolean).join(" · ")}</span>
                )}
              </span>
              {/* No celular não há linha de títulos: cada valor leva o próprio nome. */}
              <span className="tabular-nums text-[#475467] sm:text-right"><span className="block text-xs text-[var(--pp-text-muted)] sm:hidden">Esperado</span>{escondido(c) ? "•••" : c.valorEsperado != null ? formatCurrency(c.valorEsperado) : "—"}</span>
              <span className="text-center tabular-nums text-[#475467] sm:text-right"><span className="block text-xs text-[var(--pp-text-muted)] sm:hidden">Contado</span>{escondido(c) ? "•••" : c.valorFechamento != null ? formatCurrency(c.valorFechamento) : "—"}</span>
              <span className={`text-right font-semibold tabular-nums ${escondido(c) ? "text-[var(--pp-text-muted)]" : (c.diferenca ?? 0) < 0 ? "text-[#C81E4A]" : (c.diferenca ?? 0) > 0 ? "text-[#B45309]" : "text-[#1F7A3D]"}`}><span className="block text-xs font-normal text-[var(--pp-text-muted)] sm:hidden">Diferença</span>{escondido(c) ? "•••" : c.diferenca != null ? formatCurrency(c.diferenca) : "—"}</span>
              <span className="col-span-3 text-right sm:col-span-1">
                {c.tesourariaStatus === "conferido" ? (
                  <span className="inline-flex items-center rounded-full bg-[#ECFDF3] px-2 py-0.5 text-xs font-semibold text-[#1F7A3D]">Conferido</span>
                ) : regras !== null && !regras?.confere ? (
                  <span className="text-xs text-[var(--pp-text-muted)]">A conferir</span>
                ) : (
                  <PrimeButton onClick={() => (regras ? onTesouraria() : setConferindoCaixa(c))} variante="ghost" compacto>Conferir</PrimeButton>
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
              <PrimeButton onClick={() => setConferindoCaixa(null)} variante="ghost">Cancelar</PrimeButton>
              <PrimeButton onClick={confirmar} >Confirmar conferência</PrimeButton>
            </>
          )}
        >
          <CampoMoeda modo="reais" rotulo="Fundo de troco do próximo turno" value={proximoFundo} onChange={setProximoFundo} autoFocus />
        </PrimeModal>
      )}
    </main>
  );
}
