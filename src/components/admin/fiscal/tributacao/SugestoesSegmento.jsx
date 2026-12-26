import { useState } from "react";
import { LayoutList } from "lucide-react";
import { EmptyState } from "../../../Prime";
import { UFS_BR, REGIMES_FISCAIS, SEGMENTOS_FISCAIS } from "../../../../lib/centralFiscal.js";

// Sugestões por segmento (Fase 4): a loja informa segmento/UF/regime e vê
// templates compatíveis da Central para importar de uma vez. Referência.
export default function LojaFiscalSugestoes({ templates = [], templateRegras = [], regras = [], publicadaDe, importadaDe, api, lojaId = null }) {
  const chave = `pp_perfil_fiscal_${lojaId || "x"}`;
  const [perfil, setPerfil] = useState(() => {
    try { return JSON.parse(localStorage.getItem(chave)) || { segmento: "", uf: "", regime: "" }; }
    catch { return { segmento: "", uf: "", regime: "" }; } // localStorage indisponível
  });
  const setP = (k, v) => {
    const n = { ...perfil, [k]: v };
    try { localStorage.setItem(chave, JSON.stringify(n)); } catch { /* localStorage indisponível */ }
    setPerfil(n);
  };
  // Um template é compatível quando cada campo informado do perfil casa (ou o
  // template não restringe aquele campo).
  const combina = (t) => t.ativo !== false
    && (!perfil.segmento || !t.segmento || t.segmento === perfil.segmento)
    && (!perfil.uf || !t.uf || t.uf === perfil.uf)
    && (!perfil.regime || !t.regime || t.regime === perfil.regime);
  const compativeis = templates.filter(combina);
  const regrasDoTemplate = (tplId) => templateRegras.filter((tr) => tr.templateId === tplId)
    .map((tr) => regras.find((r) => r.id === tr.regraId)).filter((r) => r && r.status === "publicada");

  async function importarTemplate(tpl) {
    for (const r of regrasDoTemplate(tpl.id)) {
      const pub = publicadaDe(r.id); if (!pub) continue;
      await api.importar({ regraGlobalId: r.id, regraNome: r.nome, versao: pub.versao, snapshot: pub });
    }
  }
  const selCls = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]";

  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="mb-3"><p className="text-xs text-[var(--pp-text-muted)]">Informe o perfil da sua loja e veja templates fiscais compatíveis para importar de uma vez.</p></div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="sugestoes-segmento-segmento" className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Segmento</label>
          <select id="sugestoes-segmento-segmento" value={perfil.segmento} onChange={(e) => setP("segmento", e.target.value)} className={selCls}><option value="">Todos</option>{SEGMENTOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="sugestoes-segmento-uf" className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">UF</label>
          <select id="sugestoes-segmento-uf" value={perfil.uf} onChange={(e) => setP("uf", e.target.value)} className={selCls}><option value="">Todas</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="sugestoes-segmento-regime-tributario" className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Regime tributário</label>
          <select id="sugestoes-segmento-regime-tributario" value={perfil.regime} onChange={(e) => setP("regime", e.target.value)} className={selCls}><option value="">Todos</option>{REGIMES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>

      <p className="mb-3 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">As sugestões são referência e não garantem o enquadramento tributário — confirme com o seu contador antes de emitir.</p>

      {compativeis.length === 0 ? (
        <EmptyState titulo="Nenhum template compatível" dica="Ajuste o perfil acima ou aguarde a Central publicar templates para o seu segmento." />
      ) : (
        <div className="space-y-2">
          {compativeis.map((t) => {
            const rs = regrasDoTemplate(t.id);
            return (
              <div key={t.id} className="rounded-xl border border-[var(--pp-border)] bg-white p-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><LayoutList className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                  <div className="min-w-[180px] flex-1">
                    <p className="text-base font-semibold text-[var(--pp-text)]">{t.nome}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--pp-text-muted)]">
                      {t.segmento && <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5">{t.segmento}</span>}
                      {t.regime && <span>{t.regime}</span>}{t.uf && <span>{t.uf}</span>}
                      <span className="text-[#3F6420]">{rs.length} regra(s)</span>
                    </div>
                  </div>
                  {rs.length > 0 && <button onClick={() => importarTemplate(t)} className="ml-auto rounded-xl bg-[#012E46] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B4561]">Importar template</button>}
                </div>
                {rs.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {rs.map((r) => {
                      const imp = importadaDe(r.id); const pub = publicadaDe(r.id);
                      return (
                        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[13px] text-[var(--pp-text-body)]">
                          <span className="flex-1 font-semibold text-[var(--pp-text)]">{r.nome}</span>
                          {imp
                            ? <span className="rounded-full border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] px-2 py-0.5 text-[11px] font-semibold text-[#3F6420]">Importada</span>
                            : <button onClick={() => pub && api.importar({ regraGlobalId: r.id, regraNome: r.nome, versao: pub.versao, snapshot: pub })} className="rounded-lg border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.06)] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">Importar</button>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
