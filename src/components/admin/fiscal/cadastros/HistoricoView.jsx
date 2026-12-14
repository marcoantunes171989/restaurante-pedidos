import { useMemo, useState } from "react";
import { EmptyState } from "../../../Prime";
import Paginacao from "../../../Paginacao.jsx";

// ── Histórico das atualizações em lote (com reversão) ───────
const CAMPO_LISTA = { ncmId: "ncm", cfopId: "cfop", cestId: "cest", pisId: "pis", cofinsId: "cofins", ipiId: "ipi" };

const CAMPO_ROT = { ncmId: "NCM", cfopId: "CFOP", cestId: "CEST", pisId: "PIS", cofinsId: "COFINS", ipiId: "IPI" };

export default function FiscalHistoricoView({ loteLog = [], listas = {}, reverter }) {
  const [pag, setPag] = useState(1);
  const [aberto, setAberto] = useState(null); // loteId expandido
  const POR = 8;
  const rotulo = (campo, id) => {
    if (id == null) return "vazio";
    const lista = listas[CAMPO_LISTA[campo]] || [];
    const it = lista.find((x) => String(x.id) === String(id));
    if (!it) return `#${id}`;
    return it.codigo ? `${it.codigo}` : (it.descricao || `#${id}`);
  };
  // Agrupa por lote
  const grupos = useMemo(() => {
    const m = new Map();
    for (const l of loteLog) {
      const g = m.get(l.loteId) || { loteId: l.loteId, criadoEm: l.criadoEm, usuario: l.usuarioNome, itens: [] };
      g.itens.push(l); if (l.criadoEm > g.criadoEm) g.criadoEm = l.criadoEm; m.set(l.loteId, g);
    }
    return [...m.values()].sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }, [loteLog]);
  const totalPag = Math.max(1, Math.ceil(grupos.length / POR));
  const pagAtual = Math.min(pag, totalPag);
  const vis = grupos.slice((pagAtual - 1) * POR, pagAtual * POR);
  const fmtData = (iso) => { try { return new Date(iso).toLocaleString("pt-BR"); } catch { return iso; } };

  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className="mb-4"><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Histórico de atualizações em lote</h3>
        <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Cada lote registra valor anterior → posterior, com data e usuário. Reverta o lote inteiro ou item a item.</p></div>
      {grupos.length === 0 ? (
        <EmptyState titulo="Nenhuma atualização em lote registrada" dica="As alterações feitas na aba “Atualização em lote” aparecem aqui. Requer a migration 084 aplicada no Supabase." />
      ) : (<>
        <div className="space-y-2">
          {vis.map((g) => {
            const pend = g.itens.filter((l) => !l.revertido);
            const exp = aberto === g.loteId;
            return (
              <div key={g.loteId} className="rounded-2xl border border-[var(--pp-border)] p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => setAberto(exp ? null : g.loteId)} className="flex min-w-[160px] flex-1 items-center gap-2 text-left">
                    <span className="text-[var(--pp-text-muted)]">{exp ? "▾" : "▸"}</span>
                    <div>
                      <p className="text-[13px] font-semibold text-[var(--pp-text)]">{fmtData(g.criadoEm)} <span className="ml-1 text-[12px] font-semibold text-[var(--pp-text-muted)]">· {g.usuario}</span></p>
                      <p className="text-[12px] text-[var(--pp-text-muted)]">{g.itens.length} alteração(ões) {pend.length === 0 && <span className="text-[var(--pp-laranja)]">· revertido</span>}</p>
                    </div>
                  </button>
                  {pend.length > 0 && reverter && <button onClick={() => reverter(pend)} className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-3 py-1.5 text-[12px] font-semibold text-[var(--pp-laranja)] transition hover:bg-[rgba(243,133,37,0.16)]">↩ Reverter lote</button>}
                </div>
                {exp && (
                  <div className="mt-3 space-y-1.5">
                    {g.itens.map((l) => (
                      <div key={l.id} className={`flex flex-wrap items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 ${l.revertido ? "opacity-60" : ""}`}>
                        <span className="min-w-[120px] flex-1 truncate text-[13px] font-semibold text-[var(--pp-text)]">{l.produtoNome}</span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pp-text-body)]">
                          <span className="text-[var(--pp-text-muted)]">{CAMPO_ROT[l.campo] || l.campo}:</span>
                          <span className="text-[#C81E4A] line-through">{rotulo(l.campo, l.valorAnterior)}</span>
                          <span className="text-[var(--pp-text-muted)]">→</span>
                          <span className="text-[#1F7A3D]">{rotulo(l.campo, l.valorPosterior)}</span>
                        </span>
                        {l.revertido ? <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">revertido</span>
                          : (reverter && <button onClick={() => reverter([l])} className="rounded-lg border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.08)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pp-laranja)] transition hover:bg-[rgba(243,133,37,0.16)]">↩ reverter</button>)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <Paginacao pagina={pagAtual} totalPaginas={totalPag} total={grupos.length} porPagina={POR} onMudar={setPag} rotulo="lote(s)" tema="claro" />
      </>)}
    </div>
  );
}
